// Undo History Browser: logic that does not touch the DOM, so tests can exercise it against Luna.MockEngine.
//
// The history comes from the SDK (3.1.3 and later): `session.undoHistory` lists LUNA's undo
// entries, origin first, each with its `name` and its `state` ('done', 'current' or 'redo'),
// whoever made them (LUNA, this Add On, another Add On). `session.undoTo(uid)` undoes or redoes
// to any entry in one step.
//
// Scope, measured on LUNA 3.1.3:
// - LUNA stores the history in the session: it survives closing and reopening the session and
//   restarting LUNA, redoable entries included.
// - LUNA keeps the last 64 actions: each new one past that deletes the oldest. The origin then
//   stands for the oldest state still reachable, not for the start of the session.
// - "Trash Unused Audio..." asks whether to clear the history first: Yes clears it, No keeps
//   it. Auto-backups are saved without it.

const ORIGIN_UID = Luna.UNDO_ORIGIN_UID;
/** How many actions LUNA keeps (the origin not counted). LUNA's limit, not this Add On's. */
const UNDO_LIMIT = 64;

/** True for the root of the history: LUNA's all-zero uid, or no uid at all. */
function isOrigin(uid) {
  return uid === null || uid === undefined || uid === '' || /^0+$/.test(uid);
}

const AddOnLogic = {
  ORIGIN_UID,
  UNDO_LIMIT,
  isOrigin,

  /**
   * The session's undo entries as plain rows, origin first, from `session.undoHistory`.
   * Entries left to redo are dropped while LUNA says nothing can be redone (`canRedo` false):
   * right after "Trash Unused Audio..." clears the history, LUNA 3.1.3 can still list one of
   * them until the session is reopened, and redoing it does nothing.
   */
  entries(session) {
    const rows = session.undoHistory.items.map((e) => ({ uid: e.id, name: String(e.name.value ?? ''), state: e.state.value }));
    return session.canRedo.value === false ? rows.filter((r) => r.state !== 'redo') : rows;
  },

  /**
   * What the page draws: each entry with its state relative to the current position.
   * `done` entries are applied, `current` is the last applied one, `redo` can be redone.
   * `current` is -1 while the position is not known yet (the list is catching up).
   */
  view(entries) {
    const current = entries.findIndex((e) => e.state === 'current');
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
        `Answering Yes to "Trash Unused Audio..." clears it, and auto-backups are saved without it.`,
    };
  },

  /**
   * Undo or redo until `targetUid` is the current entry, in one step (`session.undoTo`).
   * Resolves to `{ ok: true }`, `{ ok: false, reason: 'entry gone' }` when the entry left the
   * history meanwhile, or `{ ok: false, reason: 'stopped' }` when LUNA ended on another entry.
   */
  async jumpTo(session, targetUid) {
    try {
      await session.undoTo(isOrigin(targetUid) ? ORIGIN_UID : targetUid);
      return { ok: true };
    } catch (e) {
      if (e?.code === 'not_found') return { ok: false, reason: 'entry gone' };
      if (e?.code === 'undo_stopped') return { ok: false, reason: 'stopped' };
      throw e;
    }
  },

  /**
   * Follow the history: calls `onView(view)` once it is loaded, then whenever an entry is
   * added or removed or the position moves (several changes in one turn draw once). Returns
   * the unsubscribe function.
   */
  watchHistory(session, onView, onError = () => {}) {
    let stopped = false;
    const draw = () => {
      if (!stopped) onView(AddOnLogic.view(AddOnLogic.entries(session)));
    };
    const offList = session.undoHistory.onAnyChange(draw, { props: ['name', 'state'] });
    const offRedo = session.canRedo.onChange(draw);
    session.undoHistory.load().then(draw, (e) => {
      if (!stopped) onError(e);
    });
    return () => {
      stopped = true;
      offList();
      offRedo();
    };
  },
};

globalThis.AddOnLogic = AddOnLogic;
