// A demo session for the Showcase screenshot, run on the mock engine (no LUNA). With the LUNA
// Builder SDK's ua-builder:
//   ua-builder serve &
//   ua-builder probe http://localhost:8790/ --mock tests/screenshot-fixture.js --screenshot screenshot.png --expr null
// Luna.MockEngine has no undo history, so this builds `undo_queues` as LUNA 3.1.2 shows it.
// The action names are names LUNA gives its own entries.
globalThis.LunaMockSetup = (engine) => {
  engine.addSession('demo', { name: 'Demo Song', tracks: ['Lead Vocal', 'Bass', 'Drums'] });
  const base = '/sessions/demo';
  const names = [
    'New Track',
    'Insert Clip',
    'Move Clips',
    'Add Warp',
    'Move Warp',
    'Separate',
    'Delete Clip',
    'Mute Change',
    'Volume Change',
    'Set Plugin',
    'Effect Change',
    'Duplicate',
    'Consolidate',
    'Set Marker',
  ];
  const current = 11; // "Duplicate": the last two can still be redone
  engine.addNode(`${base}/undo_queues`, { properties: { type: 'undo_queues' } });
  const uids = ['00000000000000000000000000000000'];
  engine.addNode(`${base}/undo_queues/${uids[0]}`, { properties: { type: 'undo_queue', rowid: 1, uid: uids[0], name: 'origin' } });
  names.forEach((name, i) => {
    const uid = `demo${String(i + 1).padStart(28, '0')}`;
    uids.push(uid);
    engine.addNode(`${base}/undo_queues/${uid}`, { properties: { type: 'undo_queue', rowid: i + 2, uid, name } });
  });
  engine.setValue(base, 'undo_uid', uids[current + 1]);
  engine.setValue(base, 'can_undo', true);
  engine.setValue(base, 'can_redo', true);
};
