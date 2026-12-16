// Runs against Luna.MockEngine: no LUNA needed. `npm test`.
//
// Since SDK 3.1.3 the mock engine models LUNA's undo history itself: `undo_queues` with its
// origin, `undo`/`redo` honouring `count`, redone entries keeping their uid, a new action
// cutting the redoable entries, and the newest 64 entries kept. `engine.addUndoEntry` records
// a named entry, as an action in LUNA or in another Add On would.
import { describe, expect, it } from 'vitest';
import { Luna } from '@uaudio/luna-builder-sdk';

globalThis.Luna = Luna; // logic.js is a classic script that reads the Luna global
await import('../logic.js');
const logic = globalThis.AddOnLogic;
const ORIGIN = logic.ORIGIN_UID;

async function connected(names = ['Set Marker', 'Move Clips', 'Volume Change', 'RX: vocal.wav']) {
  const engine = new Luna.MockEngine();
  engine.addSession('abc', { name: 'Demo', tracks: ['Vocal'] });
  await engine.settled();
  for (const n of names) engine.addUndoEntry('abc', n);
  await engine.settled();
  const luna = await Luna.connect({ port_: engine.port() });
  const session = await luna.session();
  await session.undoHistory.load();
  await session.undoHistory.membersReady();
  /** A new undoable action, made in LUNA or by another Add On. */
  const record = async (name) => {
    engine.addUndoEntry('abc', name);
    await engine.settled();
    await luna.settled?.();
  };
  return { engine, luna, session, record };
}

const settle = async (engine) => {
  await engine.settled();
  await new Promise((r) => setTimeout(r, 20));
};
const viewOf = (session) => logic.view(logic.entries(session));
const uidOf = (session, name) => session.undoHistory.items.find((e) => e.name.value === name).id;
const posts = (engine, verb) => engine.requests.filter((r) => r.verb === 'post' && r.path.endsWith(`/${verb}`));
const states = (view) => view.rows.map((r) => `${r.label}:${r.state}`);

describe('reading the history', () => {
  it('lists every entry, origin first, with the current one marked', async () => {
    const { session } = await connected();
    const view = viewOf(session);
    expect(states(view)).toEqual(['Start of history:done', 'Set Marker:done', 'Move Clips:done', 'Volume Change:done', 'RX: vocal.wav:current']);
    expect(view.current).toBe(4);
    expect(view.rows[0]).toMatchObject({ uid: ORIGIN, origin: true });
  });

  it('marks the redoable entries after an undo', async () => {
    const { engine, session } = await connected();
    await session.undo(2);
    await settle(engine);
    expect(viewOf(session).rows.map((r) => r.state)).toEqual(['done', 'done', 'current', 'redo', 'redo']);
  });

  it('marks the origin current once everything is undone', async () => {
    const { engine, session } = await connected();
    await session.undo(4);
    await settle(engine);
    expect(viewOf(session).current).toBe(0);
  });

  it('leaves out an entry LUNA lists but can no longer redo', async () => {
    const { engine, session } = await connected();
    await session.undo(4); // everything undone: four entries left to redo
    await settle(engine);
    expect(logic.entries(session)).toHaveLength(5);
    engine.setValue('/sessions/abc', 'can_redo', false); // as after "Trash Unused Audio..." > Yes
    await settle(engine);
    expect(states(viewOf(session))).toEqual(['Start of history:current']);
  });

  it('marks nothing while the position is not known yet', () => {
    const view = logic.view([{ uid: ORIGIN, name: 'origin', state: undefined }, { uid: 'a', name: 'Clear', state: undefined }]);
    expect(view.current).toBe(-1);
    expect(view.rows.map((r) => r.state)).toEqual(['unknown', 'unknown']);
    expect(logic.displayRows(view).every((r) => r.number === null)).toBe(true);
  });
});

describe('jumping to an entry', () => {
  it('undoes back to an entry in one undo call', async () => {
    const { engine, session } = await connected();
    const target = uidOf(session, 'Set Marker');
    expect(await logic.jumpTo(session, target)).toEqual({ ok: true });
    expect(posts(engine, 'undo').map((p) => p.data.count)).toEqual([3]);
    expect(session.undoUid.value).toBe(target);
  });

  it('redoes forward to a redoable entry in one redo call', async () => {
    const { engine, session } = await connected();
    const target = uidOf(session, 'Volume Change');
    await logic.jumpTo(session, ORIGIN);
    expect(await logic.jumpTo(session, target)).toEqual({ ok: true });
    expect(posts(engine, 'redo').map((p) => p.data.count)).toEqual([3]);
    expect(session.undoUid.value).toBe(target);
    await settle(engine);
    expect(viewOf(session).rows.map((r) => r.state)).toEqual(['done', 'done', 'done', 'current', 'redo']);
  });

  it('undoes everything when the origin is clicked', async () => {
    const { engine, session } = await connected();
    expect(await logic.jumpTo(session, ORIGIN)).toEqual({ ok: true });
    expect(posts(engine, 'undo').map((p) => p.data.count)).toEqual([4]);
    await settle(engine);
    expect(viewOf(session).current).toBe(0);
  });

  it('sends nothing for the current entry', async () => {
    const { engine, session } = await connected();
    expect(await logic.jumpTo(session, uidOf(session, 'RX: vocal.wav'))).toEqual({ ok: true });
    expect(posts(engine, 'undo').length + posts(engine, 'redo').length).toBe(0);
  });

  it('counts from the history as it is now, not from what the page last drew', async () => {
    const { engine, session, record } = await connected();
    const target = uidOf(session, 'Move Clips');
    await record('Mute Change'); // made in LUNA after the page drew
    expect(await logic.jumpTo(session, target)).toEqual({ ok: true });
    expect(posts(engine, 'undo').map((p) => p.data.count)).toEqual([3]);
  });

  it('refuses an entry that is no longer in the history', async () => {
    const { engine, session, record } = await connected();
    const redoable = uidOf(session, 'RX: vocal.wav');
    await session.undo(1);
    await record('Clear'); // cuts the redoable entry
    await settle(engine);
    expect(await logic.jumpTo(session, redoable)).toEqual({ ok: false, reason: 'entry gone' });
  });

  it('reports when LUNA stops at another entry', async () => {
    const { engine, session } = await connected();
    engine.overrideCommand('/sessions/abc/undo', () => null); // LUNA did nothing
    expect(await logic.jumpTo(session, uidOf(session, 'Set Marker'))).toEqual({ ok: false, reason: 'stopped' });
  });
});

describe('following the history', () => {
  it('redraws on new entries, on undo, and when redoable entries are cut', async () => {
    const { engine, session, record } = await connected(['Set Marker']);
    const views = [];
    const stop = logic.watchHistory(session, (v) => views.push(states(v)));
    await settle(engine);
    expect(views.at(-1)).toEqual(['Start of history:done', 'Set Marker:current']);
    await record('Move Clips');
    await settle(engine);
    expect(views.at(-1)).toEqual(['Start of history:done', 'Set Marker:done', 'Move Clips:current']);
    await session.undo(1);
    await settle(engine);
    expect(views.at(-1)).toEqual(['Start of history:done', 'Set Marker:current', 'Move Clips:redo']);
    await record('Clear');
    await settle(engine);
    expect(views.at(-1)).toEqual(['Start of history:done', 'Set Marker:done', 'Clear:current']);
    engine.setValue('/sessions/abc', 'can_redo', false);
    await settle(engine);
    expect(views.at(-1)).toEqual(['Start of history:done', 'Set Marker:done', 'Clear:current']);
    stop();
    const n = views.length;
    await record('Separate');
    await settle(engine);
    expect(views.length).toBe(n);
  });

  it('shows the entries made before the page opened', async () => {
    const { engine, session } = await connected(['Insert Clip', 'Move Warp']); // made before
    const views = [];
    const stop = logic.watchHistory(session, (v) => views.push(states(v)));
    await settle(engine);
    stop();
    expect(views[0]).toEqual(['Start of history:done', 'Insert Clip:done', 'Move Warp:current']);
  });
});

describe('what the list covers', () => {
  it('says the history is kept with the session and capped at 64 actions by LUNA', async () => {
    const { session } = await connected();
    const view = viewOf(session);
    expect(view).toMatchObject({ actions: 4, full: false });
    expect(logic.scopeText(view).text).toBe('Saved with the session · LUNA keeps the last 64 actions');
    expect(logic.scopeText(view).detail).toMatch(/This limit is LUNA's own, not this Add On's/);
    expect(logic.scopeText(view).detail).toMatch(/survives closing the session and restarting LUNA/);
  });

  it('names the origin "Oldest kept state" once LUNA has dropped older actions', async () => {
    const names = Array.from({ length: 70 }, (_, i) => `Set Marker ${i + 1}`);
    const { engine, session } = await connected(names);
    const view = viewOf(session);
    expect(view.rows).toHaveLength(65);
    expect(view).toMatchObject({ actions: 64, full: true, current: 64 });
    expect(view.rows[0].label).toBe('Oldest kept state');
    expect(view.rows[1].label).toBe('Set Marker 7');
    expect(logic.scopeText(view).text).toBe('Saved with the session · LUNA keeps the last 64 actions (older ones dropped)');
    expect(await logic.jumpTo(session, ORIGIN)).toEqual({ ok: true });
    expect(posts(engine, 'undo').map((p) => p.data.count)).toEqual([64]);
  });
});

describe('display order', () => {
  const shown = (view) => logic.displayRows(view).map((r) => `${r.number ?? '-'} ${r.label} ${r.state}`);

  it('puts the newest action at the top as 1, and the origin at the bottom', async () => {
    const { session } = await connected();
    expect(shown(viewOf(session))).toEqual(['1 RX: vocal.wav current', '2 Volume Change done', '3 Move Clips done', '4 Set Marker done', '- Start of history done']);
  });

  it('shows redoable entries above the current one, unnumbered, and counts back from the current state', async () => {
    const { engine, session } = await connected();
    await session.undo(2);
    await settle(engine);
    expect(shown(viewOf(session))).toEqual(['- RX: vocal.wav redo', '- Volume Change redo', '1 Move Clips current', '2 Set Marker done', '- Start of history done']);
  });

  it('numbers a full history from 1 at the top to 64 at the bottom, above "Oldest kept state"', async () => {
    const { session } = await connected(Array.from({ length: 70 }, (_, i) => `Set Marker ${i + 1}`));
    const rows = logic.displayRows(viewOf(session));
    expect(rows[0]).toMatchObject({ number: 1, label: 'Set Marker 70', state: 'current' });
    expect(rows[63]).toMatchObject({ number: 64, label: 'Set Marker 7' });
    expect(rows[64]).toMatchObject({ number: null, label: 'Oldest kept state' });
  });

  it('a new action lands at the top as 1', async () => {
    const { engine, session, record } = await connected(['Set Marker']);
    await record('Move Clips');
    await settle(engine);
    expect(logic.displayRows(viewOf(session)).map((r) => `${r.number ?? '-'} ${r.label}`)).toEqual(['1 Move Clips', '2 Set Marker', '- Start of history']);
  });
});

describe('package', async () => {
  const { readFileSync, existsSync } = await import('node:fs');
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const manifest = JSON.parse(read('manifest.json'));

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

  it('carries the published identity and asks for LUNA 3.1.3', () => {
    expect(manifest).toMatchObject({ id: 'com.denisb3142.undo-history-browser', title: 'Undo History Browser', manufacturer: 'Denis', version: '1.1.0', homepage: 'https://github.com/denisb3142/undo-history-browser', sdk_version: '3.1.3', min_luna_version: '3.1.3' });
    expect(manifest).not.toHaveProperty('engines');
    if (manifest.icon) expect(existsSync(new URL(`../${manifest.icon}`, import.meta.url))).toBe(true);
  });

  it('reads the history only through the SDK, never the raw wire', () => {
    for (const f of ['logic.js', 'main.js']) {
      expect(read(f)).not.toMatch(/luna\.raw|undo_queues/);
    }
  });
});
