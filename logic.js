// Undo History Browser: logic that does not touch the DOM, so tests can exercise it against Luna.MockEngine.
//
// LUNA keeps the session's whole undo history at `<session>/undo_queues`: one child per entry,
// `{ uid, rowid, name }`, ordered by rowid, starting with a root entry named `origin` whose uid
// is all zeros. The list holds the applied entries AND the ones that can still be redone; the
// session's `undo_uid` (`session.undoUid`) is the uid of the last applied entry, so it marks the
// current position. A new action after an undo removes the redoable entries. `undo(count)` and
// `redo(count)` move several entries in one call. Measured on LUNA 3.1.2, 2026-12-09.
//
// The SDK types `session.undoUid` and `undo`/`redo` but not the list, so it is read with
// `luna.raw`.
//
// Scope, measured on LUNA 3.1.2 on 2026-12-09:
// - LUNA stores the history in the session's database. The entries, the position and even the
//   redoable entries survive closing and reopening the session, and restarting LUNA.
// - LUNA keeps the last 64 actions: each new one past that deletes the oldest. The origin then
//   stands for the oldest state still reachable, not for the start of the session.
// - "Trash Unused Audio..." clears the history. Auto-backups are saved without it.

const ORIGIN_UID = '00000000000000000000000000000000';
/** How many actions LUNA 3.1.2 keeps (the origin not counted). */
const UNDO_LIMIT = 64;

/** True for the root of the history: LUNA's all-zero uid, or no uid at all. */
function isOrigin(uid) {
  return uid === null || uid === undefined || uid === '' || /^0+$/.test(uid);
}

function sameEntry(a, b) {
  return isOrigin(a) ? isOrigin(b) : a === b;
}

const AddOnLogic = {
  ORIGIN_UID,
  UNDO_LIMIT,
  isOrigin,

  /** The session's undo entries, oldest first, the origin first of all. */
  async readHistory(luna, session) {
    const q = await luna.raw.get(`${session.path}/undo_queues`, { children: true, levels: 2, commands: false, flatvalue: true });
    const rows = (q?.children ?? [])
      .map((c) => c?.properties)
      .filter((p) => p && typeof p.uid === 'string' && typeof p.rowid === 'number')
      .map((p) => ({ uid: p.uid, rowid: p.rowid, name: String(p.name ?? '') }))
      .sort((a, b) => a.rowid - b.rowid);
    const origin = rows.findIndex((r) => isOrigin(r.uid));
    if (origin > 0) rows.unshift(...rows.splice(origin, 1));
    if (origin < 0) rows.unshift({ uid: ORIGIN_UID, rowid: 0, name: 'origin' });
    return rows;
  },

  /**
   * What the page draws: each entry with its state relative to the current position.
   * `done` entries are applied, `current` is the last applied one, `redo` can be redone.
   * `current` is -1 when `undoUid` names no listed entry (the list is catching up).
   */
  view(entries, undoUid) {
    const current = entries.findIndex((e) => sameEntry(e.uid, undoUid));
    const actions = entries.filter((e) => !isOrigin(e.uid)).length;
    // At the limit LUNA has dropped older actions, so the origin is no longer the session start.
    const full = actions >= UNDO_LIMIT;
    return {
      current,
      actions,
      full,
      rows: entries.map((e, index) => ({
        uid: e.uid,
        index,
        origin: isOrigin(e.uid),
        label: isOrigin(e.uid) ? (full ? 'Oldest kept state' : 'Start of history') : e.name || '(unnamed)',
        state: current < 0 ? 'unknown' : index < current ? 'done' : index === current ? 'current' : 'redo',
      })),
    };
  },

  /**
   * The rows in display order: newest at the top, the origin at the bottom. Redoable rows come
   * first, above the current one. Numbers count back from the current state: the current
   * entry is 1, the action before it 2, and so on down to the oldest kept. Redoable rows and
   * the origin have no number (`number` is null); the page marks redoable rows "redo".
   */
  displayRows(view) {
    return view.rows
      .map((r) => ({ ...r, number: r.origin || r.state === 'redo' || view.current < 0 ? null : view.current - r.index + 1 }))
      .reverse();
  },

  /** The line that tells what the list covers, and its tooltip. */
  scopeText(view) {
    return {
      text: `Saved with the session · LUNA keeps the last ${UNDO_LIMIT} actions${view.full ? ' (older ones dropped)' : ''}`,
      detail:
        `LUNA keeps this history in the session: it survives closing the session and restarting LUNA. ` +
        `It holds the last ${UNDO_LIMIT} actions; each new one past that removes the oldest. ` +
        `This limit is LUNA's own, not this Add On's. ` +
        `"Trash Unused Audio..." clears it, and auto-backups are saved without it.`,
    };
  },

  /** The command that moves from one position to another, or null when already there. */
  stepsBetween(fromIndex, toIndex) {
    if (fromIndex === toIndex) return null;
    return fromIndex > toIndex ? { command: 'undo', count: fromIndex - toIndex } : { command: 'redo', count: toIndex - fromIndex };
  },

  /**
   * Undo or redo until `targetUid` is the current entry, in one call. The history is read
   * again first, so an action made meanwhile (in LUNA or another Add On) is counted. Resolves
   * to `{ ok, command, count, reached }`; `ok` is false when LUNA stopped elsewhere, or
   * `reason` says why nothing was sent.
   */
  async jumpTo(luna, session, targetUid) {
    const v = AddOnLogic.view(await AddOnLogic.readHistory(luna, session), session.undoUid.value);
    if (v.current < 0) return { ok: false, reason: 'position unknown' };
    const target = v.rows.findIndex((r) => sameEntry(r.uid, targetUid));
    if (target < 0) return { ok: false, reason: 'entry gone' };
    const step = AddOnLogic.stepsBetween(v.current, target);
    if (!step) return { ok: true, command: null, count: 0, reached: session.undoUid.value };
    await session[step.command](step.count);
    const reached = session.undoUid.value;
    return { ok: sameEntry(reached, targetUid), ...step, reached };
  },

  /**
   * Follow the history: calls `onView(view)` now and whenever an entry is added or removed or
   * the position moves. Reads are coalesced, so a burst of pushes costs one read. Returns the
   * unsubscribe function.
   */
  watchHistory(luna, session, onView, onError = () => {}) {
    let stopped = false;
    let running = false;
    let again = false;
    const refresh = async () => {
      if (running) {
        again = true;
        return;
      }
      running = true;
      let retries = 0;
      try {
        do {
          again = false;
          const entries = await AddOnLogic.readHistory(luna, session);
          if (stopped) return;
          const v = AddOnLogic.view(entries, session.undoUid.value);
          onView(v);
          // The position can name an entry the list does not hold yet: read again, a few times.
          if (v.current < 0 && !again && retries < 3) {
            retries++;
            again = true;
            await new Promise((r) => setTimeout(r, 100));
          }
        } while (again && !stopped);
      } catch (e) {
        if (!stopped) onError(e);
      } finally {
        running = false;
      }
    };
    const offList = luna.raw.subscribe(`${session.path}/undo_queues`, (e) => {
      if (e?.operation === 'added' || e?.operation === 'removed') refresh();
    });
    const offPosition = session.undoUid.onChange(refresh);
    refresh();
    return () => {
      stopped = true;
      offList();
      offPosition();
    };
  },
};

globalThis.AddOnLogic = AddOnLogic;
