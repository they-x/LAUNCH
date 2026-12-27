'use strict';
const byId = id => document.getElementById(id);
const states = [
  ['v12', 'v12', 'Ready', 'Stage new message', 'Stage a new welcome message. Players will still see v12.'],
  ['v13', 'v12', '1 change', 'Publish v13', 'The workspace changed. The public file still points to the old bridge.'],
  ['v13', 'v13', 'Published', 'Restore v12', 'The next sync points to the new spawn. Wrong location? Restore v12.'],
  ['v12', 'v12', 'Restored', 'Try again', 'Back to the bridge. The original file and checksum are live again.']
];
let step = 0;
function show(next) {
  step = next;
  const [draft, live, status, action, explain] = states[step];
  byId('draft').textContent = samples[draft].message;
  byId('workspace').textContent = status;
  byId('version').textContent = live;
  byId('message').textContent = samples[live].message;
  byId('json').textContent = JSON.stringify(samples[live].manifest, null, 2);
  byId('raw').href = 'northstar/releases/' + live + '/index.json';
  byId('raw').textContent = 'Open ' + live + ' JSON ↗';
  byId('explain').textContent = explain;
  byId('action').textContent = action;
  byId('reset').disabled = step === 0;
  byId('action').disabled = false;
  document.querySelectorAll('.steps span').forEach((el, i) => {
    el.className = i === step ? 'active' : i < step ? 'done' : '';
  });
}
byId('action').addEventListener('click', () => show((step + 1) % states.length));
byId('reset').addEventListener('click', () => {
  show(0);
  byId('action').focus({preventScroll:true});
});
show(0);
