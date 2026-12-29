/* The settings page: a menu of subjects, one shown at a time. */
const PAGE_ICONS = { graphics: 'graphics', shaders: 'shaders', sound: 'sound', interface: 'interface', keys: 'keys', skin: 'skin' };
let settingsPage = '';

/** Subjects of the pack first, then what belongs to the launcher. */
function settingsPages() {
  const game = packSettings.state === 'ready' ? packSettings.sections.map(section => ({ page: 'game:' + section.id, title: say(section.title), icon: PAGE_ICONS[section.id] ?? 'settings' }))
    : packSettings.state === 'first-launch' ? [{ page: 'game:first', title: t('packSettingsFirst'), icon: 'graphics' }] : [];
  return [
    ['settingsGame', [...game, { page: 'memory', title: t('memoryAlert'), icon: 'memory' }]],
    ['settingsLauncher', [
      ...shortcuts.length ? [{ page: 'shortcuts', title: t('shortcutsTitle'), icon: 'link' }] : [],
      ...cloudSettings?.backupEnabled ? [{ page: 'backup', title: t('backupPage'), icon: 'backup' }] : [],
      { page: 'files', title: t('filesPage'), icon: 'folder' }
    ]]
  ];
}
function renderSettingsMenu() {
  const menu = el('settings-menu'), groups = settingsPages(), pages = groups.flatMap(([, list]) => list), held = menu.contains(document.activeElement);
  const shown = (pages.find(one => one.page === settingsPage) ?? pages[0]).page;
  menu.replaceChildren(...groups.flatMap(([name, list]) => [make('span', 'menu-group', t(name)), ...list.map(({ page, title, icon }) => {
    const button = make('button', page === shown ? 'selected' : '');
    button.type = 'button';
    button.setAttribute('aria-pressed', String(page === shown));
    button.innerHTML = `<svg aria-hidden="true"><use href="#i-${icon}"/></svg>`;
    button.append(make('span', '', title));
    button.onclick = () => openSettings(page);
    return button;
  })]));
  if (held) menu.querySelector('.selected').focus();
  for (const page of document.querySelectorAll('.settings-page')) page.hidden = page.dataset.page !== shown;
}
function openSettings(page = settingsPage) {
  const moved = page !== settingsPage || document.body.dataset.tab !== 'settings';
  settingsPage = page;
  tab('settings');
  renderSettingsMenu();
  if (moved) { settingsNote(''); document.querySelector('main').scrollTop = 0; }
}

let settingsStatus = { key: '', error: false };
function settingsNote(key, error = false) {
  settingsStatus = { key, error };
  el('settings-status').textContent = key ? t(key) : '';
  el('settings-status').classList.toggle('error', error);
}
const validMemory = () => Number.isInteger(values().ramMb) && values().ramMb >= 1024 && values().ramMb <= settings.maximumMemoryMb;
/** Memory and arguments are kept as soon as they change. */
async function saveLauncherSettings() {
  if (!validMemory()) return settingsNote('memoryError', true);
  try { await api.saveSettings(values()); settingsNote('saved'); }
  catch (error) { log(error.message); settingsNote(/guillemet/i.test(error.message) ? 'argumentError' : 'packSettingFailed', true); }
}
