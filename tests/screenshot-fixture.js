// A demo session for the Showcase screenshot, run on the mock engine (no LUNA). With the LUNA
// Builder SDK's ua-builder:
//   ua-builder serve &
//   ua-builder probe http://localhost:8790/ --mock tests/screenshot-fixture.js --screenshot screenshot.png --expr null
// Luna.MockEngine models LUNA's undo history (SDK 3.1.3), so this records the entries and
// undoes the last two, which leaves them to redo. The action names are LUNA's own.
globalThis.LunaMockSetup = (engine) => {
  engine.addSession('demo', { name: 'Demo Song', tracks: ['Lead Vocal', 'Bass', 'Drums'] });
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
  for (const name of names) engine.addUndoEntry('demo', name);
  engine.undoRedo('demo', 'undo', 2); // "Duplicate" is current: the last two can be redone
};
