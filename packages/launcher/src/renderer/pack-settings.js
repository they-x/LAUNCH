/* Game settings described by the pack, changed before playing: see docs/PACK-SETTINGS.md. */
let packSettings = { state: 'loading', damaged: [], sections: [], running: false, installed: false };
let settingNote = {};
const isSwitch = one => one.type === 'choice' && one.choices.length === 2 && ['true', 'false'].every(value => one.choices.some(choice => choice.value === value));
const everySetting = () => packSettings.sections.flatMap(section => section.settings);

/** Positions on the keyboard, as Minecraft names them. */
const KEY_NAMES = {
  Space: 'space', Tab: 'tab', Enter: 'enter', Backspace: 'backspace', Delete: 'delete', Insert: 'insert', Home: 'home', End: 'end', PageUp: 'page.up', PageDown: 'page.down', CapsLock: 'caps.lock',
  ShiftLeft: 'left.shift', ShiftRight: 'right.shift', ControlLeft: 'left.control', ControlRight: 'right.control', AltLeft: 'left.alt', AltRight: 'right.alt',
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Minus: 'minus', Equal: 'equal', BracketLeft: 'left.bracket', BracketRight: 'right.bracket', Backslash: 'backslash',
  Semicolon: 'semicolon', Quote: 'apostrophe', Backquote: 'grave.accent', Comma: 'comma', Period: 'period', Slash: 'slash', IntlBackslash: 'world.1',
  NumpadAdd: 'keypad.add', NumpadSubtract: 'keypad.subtract', NumpadMultiply: 'keypad.multiply', NumpadDivide: 'keypad.divide', NumpadDecimal: 'keypad.decimal', NumpadEnter: 'keypad.enter'
};
for (let i = 0; i < 26; i++) KEY_NAMES['Key' + String.fromCharCode(65 + i)] = String.fromCharCode(97 + i);
for (let i = 0; i < 10; i++) { KEY_NAMES['Digit' + i] = String(i); KEY_NAMES['Numpad' + i] = 'keypad.' + i; }
for (let i = 1; i < 25; i++) KEY_NAMES['F' + i] = 'f' + i;
const KEY_CODES = Object.fromEntries(Object.entries(KEY_NAMES).map(([code, name]) => [name, code]));
const KEY_WORDS = {
  en: { space: 'Space', 'left.shift': 'Left Shift', 'right.shift': 'Right Shift', 'left.control': 'Left Ctrl', 'right.control': 'Right Ctrl', 'left.alt': 'Left Alt', 'right.alt': 'Right Alt', tab: 'Tab', enter: 'Enter' },
  fr: { space: 'Espace', 'left.shift': 'Maj gauche', 'right.shift': 'Maj droite', 'left.control': 'Ctrl gauche', 'right.control': 'Ctrl droite', 'left.alt': 'Alt gauche', 'right.alt': 'Alt Gr', tab: 'Tab', enter: 'Entrée', up: 'Haut', down: 'Bas', left: 'Gauche', right: 'Droite', delete: 'Suppr' }
};
/** Letters printed on this keyboard: the position of W reads Z in France. */
let layout = new Map();
navigator.keyboard?.getLayoutMap?.().then(map => { layout = map; renderPackSettings(); }).catch(() => {});
function keyLabel(value) {
  const [, kind, name] = value.match(/^key\.(keyboard|mouse)\.([^:]+)/) ?? [];
  if (kind === 'mouse') return { left: t('mouseLeft'), right: t('mouseRight'), middle: t('mouseMiddle') }[name] ?? t('mouseOther', { number: name });
  if (!name || name === 'unknown') return '—';
  const printed = layout.get(KEY_CODES[name]);
  return printed?.trim() ? printed.trim().toUpperCase() : KEY_WORDS[language]?.[name] ?? name.replaceAll('.', ' ').toUpperCase();
}

async function refreshPackSettings() {
  try { packSettings = await api.getPackSettings(); }
  catch (error) { log(error.message); }
  renderPackSettings();
}
async function saveSetting(one, value) {
  try {
    await api.setPackSetting(one.id, value);
    settingNote = { id: one.id, text: 'packSettingSaved' };
  } catch (error) {
    log(error.message);
    settingNote = { id: one.id, text: 'packSettingFailed', error: true };
  }
  await refreshPackSettings();
}

function choiceControl(one) {
  const group = make('div', one.images ? 'choice-cards' : 'choices');
  group.setAttribute('role', 'radiogroup');
  group.setAttribute('aria-label', say(one.title));
  for (const choice of one.choices) {
    const button = make('button', choice.value === one.value ? 'selected' : '');
    button.type = 'button';
    button.disabled = packSettings.running;
    button.setAttribute('role', 'radio');
    button.setAttribute('aria-checked', String(choice.value === one.value));
    if (one.images?.[choice.value]) { const image = make('img'); image.src = one.images[choice.value]; image.alt = ''; button.append(image); }
    button.append(make('strong', '', say(choice.title)));
    if (choice.text) button.append(make('small', '', say(choice.text)));
    if (choice.value === one.advised) button.append(make('small', 'advised', t('packSettingAdvised')));
    button.onclick = () => saveSetting(one, choice.value);
    group.append(button);
  }
  return group;
}
function selectControl(one) {
  const list = make('select');
  list.disabled = packSettings.running;
  list.setAttribute('aria-label', say(one.title));
  if (!one.choices.some(choice => choice.value === one.value)) list.append(new Option(one.value, one.value));
  for (const choice of one.choices) list.append(new Option(say(choice.title), choice.value));
  list.value = one.value;
  list.onchange = () => saveSetting(one, list.value);
  return list;
}
function switchControl(one) {
  const box = make('input');
  box.type = 'checkbox';
  box.setAttribute('role', 'switch');
  box.setAttribute('aria-label', say(one.title));
  box.checked = one.value === 'true';
  box.disabled = packSettings.running;
  box.onchange = () => saveSetting(one, String(box.checked));
  return box;
}
function rangeControl(one) {
  const line = make('span', 'range-control'), slider = make('input'), shown = make('output');
  const label = value => one.labels?.[value] ? say(one.labels[value]) : one.unit === '%' ? Math.round(value * 100) + ' %' : value;
  slider.type = 'range';
  Object.assign(slider, { min: one.min, max: one.max, step: one.step });
  slider.value = one.value;
  slider.disabled = packSettings.running;
  slider.setAttribute('aria-label', say(one.title));
  shown.textContent = label(one.value);
  slider.oninput = () => { shown.textContent = label(slider.value); };
  slider.onchange = () => saveSetting(one, slider.value);
  line.append(slider, shown);
  return line;
}
function keyControl(one) {
  const button = make('button', 'key-cap', keyLabel(one.value));
  button.type = 'button';
  button.disabled = packSettings.running;
  button.setAttribute('aria-label', `${say(one.title)}, ${keyLabel(one.value)}`);
  button.onclick = () => {
    button.textContent = t('packSettingPress');
    const stop = new AbortController(), options = { capture: true, signal: stop.signal };
    const end = value => { stop.abort(); if (value) void saveSetting(one, value); else renderPackSettings(); };
    window.addEventListener('keydown', event => {
      event.preventDefault(); event.stopPropagation();
      if (event.code === 'Escape') end();
      else if (KEY_NAMES[event.code]) end('key.keyboard.' + KEY_NAMES[event.code]);
    }, options);
    window.addEventListener('mousedown', event => {
      event.preventDefault(); event.stopPropagation();
      // The click that follows must not open the capture again.
      window.addEventListener('click', click => { click.preventDefault(); click.stopPropagation(); }, { capture: true, once: true });
      setTimeout(() => end('key.mouse.' + (['left', 'middle', 'right'][event.button] ?? event.button + 1)));
    }, options);
    window.addEventListener('blur', () => end(), options);
  };
  return button;
}

/** Front view of a skin: x, y, width, height in the picture, then where it goes. */
function drawSkin(canvas, source) {
  const picture = new Image();
  picture.onload = () => {
    const pen = canvas.getContext('2d'), old = picture.height < 64;
    if (picture.width !== 64 || ![32, 64].includes(picture.height)) return;
    pen.imageSmoothingEnabled = false;
    pen.drawImage(picture, 0, 0);
    const arm = !old && pen.getImageData(54, 20, 1, 1).data[3] === 0 ? 3 : 4;
    pen.clearRect(0, 0, 64, 64);
    canvas.width = 16; canvas.height = 32;
    const part = (x, y, w, h, toX, toY) => pen.drawImage(picture, x, y, w, h, toX, toY, w, h);
    part(8, 8, 8, 8, 4, 0); part(20, 20, 8, 12, 4, 8); part(44, 20, arm, 12, 4 - arm, 8); part(4, 20, 4, 12, 4, 20);
    if (old) { part(44, 20, 4, 12, 12, 8); part(4, 20, 4, 12, 8, 20); }
    else {
      part(36, 52, arm, 12, 12, 8); part(20, 52, 4, 12, 8, 20);
      part(20, 36, 8, 12, 4, 8); part(44, 36, arm, 12, 4 - arm, 8); part(52, 52, arm, 12, 12, 8); part(4, 36, 4, 12, 4, 20); part(4, 52, 4, 12, 8, 20);
    }
    part(40, 8, 8, 8, 4, 0);
  };
  picture.src = source;
}
function skinControl(one) {
  const line = make('form', 'skin-control'), field = make('input'), use = make('button', 'secondary', t('packSettingApply'));
  if (one.images?.current) { const canvas = make('canvas'); canvas.width = canvas.height = 64; canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', t('packSettingSkinNow')); drawSkin(canvas, one.images.current); line.append(canvas); }
  const tools = make('div');
  Object.assign(field, { type: 'text', value: one.value, maxLength: 200, spellcheck: false, placeholder: t('packSettingSkinHint'), disabled: packSettings.running });
  field.setAttribute('aria-label', say(one.title));
  use.type = 'submit';
  use.disabled = packSettings.running;
  line.onsubmit = event => { event.preventDefault(); void saveSetting(one, field.value.trim()); };
  tools.append(field, use);
  if (one.link) {
    const link = make('a', 'text-action', say(one.link.title));
    link.href = one.link.url; link.target = '_blank'; link.rel = 'noreferrer';
    tools.append(link);
  }
  if (one.value) tools.append(make('small', 'done', t('packSettingSkinNext')));
  line.append(tools);
  return line;
}

function settingRow(one) {
  const wide = one.type === 'skin' || one.type === 'choice' && !isSwitch(one) && (one.images || one.choices.length <= 5), row = make('div', wide ? 'pack-setting wide' : 'pack-setting'), words = make('span', 'pack-setting-text');
  row.dataset.setting = one.id;
  words.append(make('strong', '', say(one.title)));
  if (one.text) words.append(make('small', '', say(one.text)));
  const twin = one.type === 'key' && everySetting().find(other => other.type === 'key' && other.id !== one.id && other.value === one.value);
  if (twin) words.append(make('small', 'error', t('packSettingShared', { name: say(twin.title) })));
  if (settingNote.id === one.id) { const note = make('small', settingNote.error ? 'error' : 'done', t(settingNote.text)); note.setAttribute('role', 'status'); if (settingNote.error) words.append(note); else words.firstChild.append(note); }
  row.append(words);
  if (one.changed && one.type !== 'skin' && !packSettings.running && (one.type !== 'choice' || one.choices.some(choice => choice.value === one.default))) {
    const back = make('button', 'reset');
    back.innerHTML = '<svg aria-hidden="true"><use href="#i-reset"/></svg>';
    back.title = t('packSettingReset');
    back.type = 'button';
    back.setAttribute('aria-label', `${t('packSettingReset')}, ${say(one.title)}`);
    back.onclick = () => saveSetting(one, one.default);
    row.append(back);
  }
  row.append(one.type === 'range' ? rangeControl(one) : one.type === 'key' ? keyControl(one) : one.type === 'skin' ? skinControl(one) : isSwitch(one) ? switchControl(one) : wide ? choiceControl(one) : selectControl(one));
  return row;
}
function renderPackSettings() {
  const root = el('pack-settings'), held = document.activeElement?.closest?.('[data-setting]')?.dataset.setting;
  const page = (id, title, ...content) => {
    const section = make('section', 'settings-page'), header = make('header');
    section.dataset.page = 'game:' + id;
    header.append(make('h1', '', title));
    section.append(header, ...content);
    return section;
  };
  const card = (...content) => { const box = make('div', 'setting-card'); box.append(...content); return box; };
  const note = () => {
    const text = packSettings.running ? t('packSettingsRunning') : packSettings.damaged.length ? t('packSettingsDamaged', { files: packSettings.damaged.join(', ') }) : '';
    if (!text) return [];
    const box = make('div', 'setting-card pack-settings-note', text);
    if (!packSettings.running) {
      const repair = make('button', 'secondary', t('packSettingsRepair'));
      repair.type = 'button';
      repair.onclick = () => action(async () => { await api.repairPackSettings(); await refreshPackSettings(); });
      box.append(repair);
    }
    return [box];
  };
  if (packSettings.state === 'ready') root.replaceChildren(...packSettings.sections.map(section => {
    const rows = card(...section.settings.map(settingRow));
    if (section.settings.every(one => one.type === 'key')) rows.classList.add('keys');
    return page(section.id, say(section.title), ...note(), rows);
  }));
  else if (packSettings.state === 'first-launch') root.replaceChildren(page('first', t('packSettingsFirst'), card(make('p', '', t(packSettings.installed ? 'packSettingsFirstLaunch' : 'packSettingsMissing')))));
  else root.replaceChildren();
  renderSettingsMenu();
  if (held) root.querySelector(`[data-setting="${CSS.escape(held)}"] :is(.selected, input, select, .key-cap)`)?.focus();
  // Asked once, until the player or the game has chosen.
  const open = !packSettings.running && everySetting().find(one => one.advised && one.value === one.default && !one.choices.some(choice => choice.value === one.value));
  el('home-setting').hidden = !open;
  if (open) {
    const name = say(open.choices.find(choice => choice.value === open.advised).title);
    el('home-setting-title').textContent = say(open.title);
    el('home-setting-text').textContent = t('packSettingAdvice', { name });
    el('home-setting-use').textContent = t('packSettingUse', { name });
    el('home-setting-use').onclick = () => saveSetting(open, open.advised);
    el('home-setting-choose').onclick = () => { openSettings('game:' + packSettings.sections.find(section => section.settings.includes(open)).id); el('pack-settings').querySelector(`[data-setting="${CSS.escape(open.id)}"] button`)?.focus(); };
  }
}
