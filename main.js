// Undo History Browser: DOM wiring. Connects to LUNA, follows the focused session, and draws the
// history logic.js follows. A click on a line undoes or redoes up to it.

const $ = (id) => document.getElementById(id);
let luna;
let session;
let releases = [];
let busy = false;
const keep = (u) => releases.push(u);
const release = () => {
  for (const u of releases) u();
  releases = [];
};

function setMessage(text) {
  $('message').textContent = text ?? '';
}

function render(view) {
  const root = $('history');
  root.innerHTML = '';
  // Newest at the top, the origin at the bottom; redoable rows sit above the current one.
  for (const row of AddOnLogic.displayRows(view)) {
    const el = document.createElement('div');
    el.className = `entry ${row.state}${row.origin ? ' origin' : ''}`;
    el.dataset.uid = row.uid;
    el.title = row.state === 'redo' ? 'Can be redone: click to redo up to here' : row.state === 'current' ? 'Current state' : 'Click to undo back to here';
    const num = document.createElement('span');
    num.className = 'num';
    num.textContent = row.state === 'redo' ? 'redo' : row.number === null ? '' : String(row.number);
    const label = document.createElement('span');
    label.className = 'label';
    label.textContent = row.label;
    el.append(num, label);
    root.appendChild(el);
  }
  const undoable = Math.max(0, view.current);
  const redoable = view.current < 0 ? 0 : view.rows.length - 1 - view.current;
  $('counts').textContent = view.rows.length ? `${undoable} undo · ${redoable} redo · ${view.actions}/${AddOnLogic.UNDO_LIMIT}` : '';
  const scope = AddOnLogic.scopeText(view);
  $('scope').textContent = view.rows.length ? scope.text : '';
  $('scope').title = scope.detail;
  keepCurrentInView(root);
}

// Stay at the top, where the newest entries are. Scroll only when the current row is out of
// view (many redoable rows above it, or an undo far back): then it goes to the top edge.
function keepCurrentInView(root) {
  const current = root.querySelector('.entry.current');
  if (!current) return;
  const bottom = current.offsetTop + current.offsetHeight; // offsetParent is the list
  if (bottom <= root.clientHeight) root.scrollTop = 0;
  else root.scrollTop = current.offsetTop;
}

async function jump(uid) {
  if (busy || !session) return;
  busy = true;
  document.body.classList.add('busy');
  setMessage('');
  try {
    const r = await AddOnLogic.jumpTo(session, uid);
    if (r.reason === 'entry gone') setMessage('Nothing done: that entry is no longer in the history.');
    else if (!r.ok) setMessage('LUNA stopped at another step (the history changed meanwhile).');
  } catch (e) {
    setMessage(e.message);
  } finally {
    busy = false;
    document.body.classList.remove('busy');
  }
}

async function bindSession() {
  release();
  session = luna.sessions.current();
  if (!session) {
    $('status').textContent = 'no session open';
    render({ current: -1, actions: 0, full: false, rows: [] });
    return;
  }
  await session.ready();
  $('status').textContent = session.name.value ?? session.uid;
  keep(session.name.onChange(() => ($('status').textContent = session.name.value ?? session.uid)));
  keep(AddOnLogic.watchHistory(session, render, (e) => setMessage(e.message)));
}

async function connect() {
  for (;;) {
    try {
      // Inside LUNA the page URL carries ?port=; in a browser this falls back to LUNA on
      // localhost.
      luna = await Luna.connect();
      break;
    } catch (e) {
      $('status').textContent = e instanceof Luna.NotRunning ? 'waiting for LUNA...' : e.message;
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
  // LUNA's standard undo, redo, play and record keys, for any key this page does not handle.
  Luna.bindShortcuts(luna);
  await luna.sessions.ready();
  luna.sessions.focused.onChange(bindSession);
  luna.sessions.items.onChange(bindSession);
  luna.status.onChange(() => {
    if (luna.status.value === 'disconnected') $('status').textContent = 'reconnecting...';
    if (luna.status.value === 'connected') bindSession();
  });
  await bindSession();
}

$('history').addEventListener('click', (e) => {
  const el = e.target.closest('.entry');
  if (el && !el.classList.contains('current')) jump(el.dataset.uid);
});

connect();
