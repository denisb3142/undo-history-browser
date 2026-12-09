// Runs against Luna.MockEngine: no LUNA needed. `npm test`.
import { describe, expect, it } from 'vitest';
import { Luna } from '@uaudio/luna-builder-sdk';

globalThis.Luna = Luna; // logic.js is a classic script that reads the Luna global
await import('../logic.js');
const logic = globalThis.AddOnLogic;
const ORIGIN = logic.ORIGIN_UID;

/**
 * LUNA's undo history as measured on LUNA 3.1.2 (2026-12-09), which Luna.MockEngine does not
 * model: `<session>/undo_queues` lists `origin` and every entry, redoable ones included;
 * `undo_uid` is the current entry; `undo`/`redo` honour `count`, keep each entry's uid and
 * answer `{ uid }` (or null with nothing to do); a new action removes the redoable entries;
 * past 64 actions the oldest is deleted.
 */
function fakeHistory(engine, sid) {
  const base = `/sessions/${sid}`;
  const entries = [];
  let pos = 0;
  let rowid = 0;
  const addEntry = (uid, name) => {
    rowid++;
    entries.push({ uid, name });
    engine.addNode(`${base}/undo_queues/${uid}`, { properties: { type: 'undo_queue', rowid, uid, name }, readOnly: ['rowid', 'uid'] });
  };
  const publish = () => {
    engine.setValue(base, 'undo_uid', entries[pos].uid);
    engine.setValue(base, 'can_undo', pos > 0);
    engine.setValue(base, 'can_redo', pos < entries.length - 1);
  };
  engine.addNode(`${base}/undo_queues`, { properties: { type: 'undo_queues' } });
  addEntry(ORIGIN, 'origin');
  publish();
  const move = (to) => {
    if (to === pos) return null;
    pos = to;
    publish();
    return { uid: entries[pos].uid };
  };
  engine.overrideCommand(`${base}/undo`, (d) => move(Math.max(0, pos - (d?.count ?? 1))));
  engine.overrideCommand(`${base}/redo`, (d) => move(Math.min(entries.length - 1, pos + (d?.count ?? 1))));
  return {
    /** A new undoable action, as LUNA or another Add On would make. */
    record(name) {
      for (const e of entries.splice(pos + 1)) engine.removeNode(`${base}/undo_queues/${e.uid}`);
      addEntry(`e${rowid + 1}`, name);
      // LUNA keeps the last 64 actions: the oldest after the origin goes (measured 2026-12-09).
      while (entries.length - 1 > logic.UNDO_LIMIT) engine.removeNode(`${base}/undo_queues/${entries.splice(1, 1)[0].uid}`);
      pos = entries.length - 1;
      publish();
    },
    get position() {
      return entries[pos].uid;
    },
  };
}

async function connected(names = ['Set Marker', 'Move Clips', 'Volume Change', 'RX: vocal.wav']) {
  const engine = new Luna.MockEngine();
  engine.addSession('abc', { name: 'Demo', tracks: ['Vocal'] });
  await engine.settled();
  const history = fakeHistory(engine, 'abc');
  for (const n of names) history.record(n);
  await engine.settled();
  const luna = await Luna.connect({ port_: engine.port() });
  const session = await luna.session();
  return { engine, luna, session, history };
}

const posts = (engine, verb) => engine.requests.filter((r) => r.verb === 'post' && r.path.endsWith(`/${verb}`));
const states = (view) => view.rows.map((r) => `${r.label}:${r.state}`);

describe('reading the history', () => {
  it('lists every entry, origin first, with the current one marked', async () => {
    const { luna, session } = await connected();
    const view = logic.view(await logic.readHistory(luna, session), session.undoUid.value);
    expect(states(view)).toEqual(['Start of history:done', 'Set Marker:done', 'Move Clips:done', 'Volume Change:done', 'RX: vocal.wav:current']);
    expect(view.current).toBe(4);
  });

  it('marks the redoable entries after an undo', async () => {
    const { luna, session } = await connected();
    await session.undo(2);
    const view = logic.view(await logic.readHistory(luna, session), session.undoUid.value);
    expect(view.rows.map((r) => r.state)).toEqual(['done', 'done', 'current', 'redo', 'redo']);
  });

  it('treats an empty or all-zero position as the origin', () => {
    const entries = [{ uid: ORIGIN, rowid: 1, name: 'origin' }, { uid: 'a', rowid: 2, name: 'Clear' }];
    for (const pos of [null, '', ORIGIN]) expect(logic.view(entries, pos).current).toBe(0);
    expect(logic.view(entries, 'gone').rows.map((r) => r.state)).toEqual(['unknown', 'unknown']);
  });

  it('works out the command and count between two positions', () => {
    expect(logic.stepsBetween(4, 1)).toEqual({ command: 'undo', count: 3 });
    expect(logic.stepsBetween(1, 3)).toEqual({ command: 'redo', count: 2 });
    expect(logic.stepsBetween(2, 2)).toBeNull();
  });
});

describe('jumping to an entry', () => {
  it('undoes back to an entry in one undo call', async () => {
    const { engine, luna, session, history } = await connected();
    const target = (await logic.readHistory(luna, session))[1].uid; // Set Marker
    const r = await logic.jumpTo(luna, session, target);
    expect(r).toMatchObject({ ok: true, command: 'undo', count: 3 });
    expect(posts(engine, 'undo').map((p) => p.data.count)).toEqual([3]);
    expect(history.position).toBe(target);
    expect(session.undoUid.value).toBe(target);
  });

  it('redoes forward to a redoable entry in one redo call', async () => {
    const { engine, luna, session, history } = await connected();
    const entries = await logic.readHistory(luna, session);
    await logic.jumpTo(luna, session, ORIGIN);
    const r = await logic.jumpTo(luna, session, entries[3].uid); // Volume Change
    expect(r).toMatchObject({ ok: true, command: 'redo', count: 3 });
    expect(posts(engine, 'redo').map((p) => p.data.count)).toEqual([3]);
    expect(history.position).toBe(entries[3].uid);
  });

  it('undoes everything when the origin is clicked', async () => {
    const { luna, session, history } = await connected();
    expect(await logic.jumpTo(luna, session, ORIGIN)).toMatchObject({ ok: true, command: 'undo', count: 4 });
    expect(history.position).toBe(ORIGIN);
  });

  it('sends nothing for the current entry', async () => {
    const { engine, luna, session } = await connected();
    expect(await logic.jumpTo(luna, session, session.undoUid.value)).toMatchObject({ ok: true, count: 0 });
    expect(posts(engine, 'undo').length + posts(engine, 'redo').length).toBe(0);
  });

  it('counts from the fresh history, not from what the page last drew', async () => {
    const { luna, session, history, engine } = await connected();
    const target = (await logic.readHistory(luna, session))[2].uid; // Move Clips
    history.record('Mute Change'); // made in LUNA after the page drew
    await engine.settled();
    expect(await logic.jumpTo(luna, session, target)).toMatchObject({ ok: true, command: 'undo', count: 3 });
  });

  it('refuses an entry that is no longer in the history', async () => {
    const { engine, luna, session, history } = await connected();
    const redoable = (await logic.readHistory(luna, session))[4].uid;
    await session.undo(1);
    history.record('Clear'); // cuts the redoable entry
    await engine.settled();
    expect(await logic.jumpTo(luna, session, redoable)).toEqual({ ok: false, reason: 'entry gone' });
  });

  it('reports when LUNA stops at another entry', async () => {
    const { engine, luna, session } = await connected();
    const target = (await logic.readHistory(luna, session))[1].uid;
    engine.overrideCommand('/sessions/abc/undo', () => null); // LUNA did nothing
    expect(await logic.jumpTo(luna, session, target)).toMatchObject({ ok: false, command: 'undo', count: 3 });
  });
});

describe('following the history', () => {
  it('redraws on new entries, on undo, and when redoable entries are cut', async () => {
    const { engine, luna, session, history } = await connected(['Set Marker']);
    const views = [];
    const stop = logic.watchHistory(luna, session, (v) => views.push(states(v)));
    const last = async () => {
      await engine.settled();
      await new Promise((r) => setTimeout(r, 20));
      return views.at(-1);
    };
    expect(await last()).toEqual(['Start of history:done', 'Set Marker:current']);
    history.record('Move Clips');
    expect(await last()).toEqual(['Start of history:done', 'Set Marker:done', 'Move Clips:current']);
    await session.undo(1);
    expect(await last()).toEqual(['Start of history:done', 'Set Marker:current', 'Move Clips:redo']);
    history.record('Clear');
    expect(await last()).toEqual(['Start of history:done', 'Set Marker:done', 'Clear:current']);
    stop();
    const n = views.length;
    history.record('Separate');
    await last();
    expect(views.length).toBe(n);
  });
});

describe('what the list covers', () => {
  it('shows the entries made before the page opened', async () => {
    const { luna, session } = await connected(['Insert Clip', 'Move Warp']); // made before
    const views = [];
    const stop = logic.watchHistory(luna, session, (v) => views.push(states(v)));
    await new Promise((r) => setTimeout(r, 30));
    stop();
    expect(views[0]).toEqual(['Start of history:done', 'Insert Clip:done', 'Move Warp:current']);
  });

  it('says the history is kept with the session and capped at 64 actions', async () => {
    const { luna, session } = await connected();
    const view = logic.view(await logic.readHistory(luna, session), session.undoUid.value);
    expect(view).toMatchObject({ actions: 4, full: false });
    expect(logic.scopeText(view).text).toBe('Saved with the session · LUNA keeps the last 64 actions');
    expect(logic.scopeText(view).detail).toMatch(/This limit is LUNA's own, not this Add On's/);
    expect(logic.scopeText(view).detail).toMatch(/survives closing the session and restarting LUNA/);
  });

  it('names the origin "Oldest kept state" once LUNA has dropped older actions', async () => {
    const names = Array.from({ length: 70 }, (_, i) => `Set Marker ${i + 1}`);
    const { luna, session } = await connected(names);
    const view = logic.view(await logic.readHistory(luna, session), session.undoUid.value);
    expect(view.rows).toHaveLength(65);
    expect(view).toMatchObject({ actions: 64, full: true, current: 64 });
    expect(view.rows[0].label).toBe('Oldest kept state');
    expect(view.rows[1].label).toBe('Set Marker 7');
    expect(logic.scopeText(view).text).toBe('Saved with the session · LUNA keeps the last 64 actions (older ones dropped)');
    expect(await logic.jumpTo(luna, session, logic.ORIGIN_UID)).toMatchObject({ ok: true, command: 'undo', count: 64 });
  });
});

describe('display order', () => {
  const shown = (view) => logic.displayRows(view).map((r) => `${r.number ?? '-'} ${r.label} ${r.state}`);

  it('puts the newest action at the top as 1, and the origin at the bottom', async () => {
    const { luna, session } = await connected();
    const view = logic.view(await logic.readHistory(luna, session), session.undoUid.value);
    expect(shown(view)).toEqual(['1 RX: vocal.wav current', '2 Volume Change done', '3 Move Clips done', '4 Set Marker done', '- Start of history done']);
  });

  it('shows redoable entries above the current one, unnumbered, and counts back from the current state', async () => {
    const { luna, session } = await connected();
    await session.undo(2);
    const view = logic.view(await logic.readHistory(luna, session), session.undoUid.value);
    expect(shown(view)).toEqual(['- RX: vocal.wav redo', '- Volume Change redo', '1 Move Clips current', '2 Set Marker done', '- Start of history done']);
  });

  it('numbers a full history from 1 at the top to 64 at the bottom, above "Oldest kept state"', async () => {
    const { luna, session } = await connected(Array.from({ length: 70 }, (_, i) => `Set Marker ${i + 1}`));
    const rows = logic.displayRows(logic.view(await logic.readHistory(luna, session), session.undoUid.value));
    expect(rows[0]).toMatchObject({ number: 1, label: 'Set Marker 70', state: 'current' });
    expect(rows[63]).toMatchObject({ number: 64, label: 'Set Marker 7' });
    expect(rows[64]).toMatchObject({ number: null, label: 'Oldest kept state' });
  });

  it('a new action lands at the top as 1', async () => {
    const { engine, luna, session, history } = await connected(['Set Marker']);
    history.record('Move Clips');
    await engine.settled();
    const rows = logic.displayRows(logic.view(await logic.readHistory(luna, session), session.undoUid.value));
    expect(rows.map((r) => `${r.number ?? '-'} ${r.label}`)).toEqual(['1 Move Clips', '2 Set Marker', '- Start of history']);
  });
});

describe('manifest', async () => {
  const { readFileSync } = await import('node:fs');
  const manifest = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));

  it('opens as a browser panel by default and can be switched to a window', () => {
    expect(manifest.target).toBe('browser');
    expect(manifest.targets).toEqual(['browser', 'window']);
  });

  it('gives the window a size, and leaves it floating and resizable', () => {
    // LUNA drops an Add On that can open as a window without width and height.
    expect(Number.isInteger(manifest.width) && Number.isInteger(manifest.height)).toBe(true);
    expect(manifest.width).toBeGreaterThanOrEqual(320);
    expect(manifest.floating).not.toBe(false); // default true: floats with plugin windows
    expect(manifest.fixed_size).not.toBe(true); // default false: the user can resize it
  });

  it('carries the published identity', () => {
    expect(manifest).toMatchObject({ id: 'com.denisb3142.undo-history-browser', title: 'Undo History Browser', manufacturer: 'Denis', version: '1.0.0', homepage: 'https://github.com/denisb3142/undo-history-browser' });
  });
});
