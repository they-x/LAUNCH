const api = window.packpanel;
const el = id => document.getElementById(id);
const translations = {
  fr: {
    serverTitle: 'Serveur', shortcutDesktop: 'Raccourci sur le Bureau', shortcutDesktopHint: 'Ouvre le launcher depuis le Bureau.', shortcutSteam: 'Dans Steam', shortcutSteamHint: 'Avec sa jaquette, son logo et son icône. Si les images manquent, redémarre Steam.', steamOpen: 'Ferme Steam pour retirer le jeu, ou retire-le depuis Steam.', steamFailed: 'Steam n’a pas ajouté le jeu. Ferme Steam, puis réessaie.', shortcutMenu: 'Dans le menu des applications', shortcutMenuHint: 'Range le launcher avec tes autres applications.', shortcutError: 'Le raccourci n’a pas pu être modifié.',
    minimize: 'Réduire', maximize: 'Agrandir', restore: 'Restaurer', close: 'Fermer', play: 'Jouer', settings: 'Réglages', website: 'Site',
    
    nickname: 'Ton pseudo', nicknamePlaceholder: 'Pseudo Minecraft',
    microsoft: 'Connexion Microsoft', stop: 'Arrêter', 
    settingsDescription: 'Ils restent sur cet ordinateur.', memoryTitle: 'Mémoire du jeu', memoryDescription: 'Ajoutes-en si le jeu saccade ou se ferme tout seul.',
    megabytes: 'Mo', gigabytes: 'Go', memoryHint: 'Ton ordinateur dispose de {total} Go de mémoire.', memoryRecommended: 'Ce pack recommande {recommended} Go.',
    memoryReset: 'Laisser le launcher choisir', memoryAdjust: 'Régler la mémoire', memoryAlert: 'Mémoire',
    memoryShort: 'Ce pack recommande {recommended} Go pour le jeu, trop pour ton ordinateur, qui en a {total}. Le jeu utilisera {memory} Go. Ferme tes autres applications avant de jouer.',
    memoryTooHigh: 'Le jeu est réglé sur {memory} Go, trop pour ton ordinateur, qui en a {total}. Il risque de ralentir ou de se fermer. Reste à {safe} Go ou moins.',
    memoryLow: 'Le jeu est réglé sur {memory} Go, moins que les {automatic} Go conseillés sur ton ordinateur. Il risque de ralentir ou de se fermer.', argumentsTitle: 'Arguments JVM supplémentaires',
    argumentsDescription: 'Ils s’ajoutent aux réglages de l’instance. La mémoire se règle ci-dessus.', save: 'Enregistrer', saved: 'Réglages enregistrés.',
    filesTitle: 'Les fichiers de ton jeu', filesDescription: 'Mods, captures d’écran et mondes : tout est ici.', logs: 'Journal du jeu', 
    packTitle: 'Ton pack', checkPack: 'Chercher une mise à jour', installPack: 'Préparer le pack', updatePack: 'Mettre à jour',
    repairPack: 'Vérifier et réparer', prepared: 'Le pack est prêt à jouer.', releaseNotes: 'Nouveautés',
    packChecking: 'Recherche de la dernière version…', packOffline: 'Impossible de vérifier la dernière version.',
    packNew: 'Prêt à installer.', packCurrent: 'Version à jour.', packUpdate: 'Une mise à jour est disponible.',
    installedRelease: 'Installé {version}', availableRelease: 'Disponible {version}', copyAddress: 'Copier',
    addressCopied: 'Adresse du serveur copiée.', openDiagnostics: 'Ouvrir le journal', copyLog: 'Copier le diagnostic',
    shareLogs: 'Envoyer le diagnostic de fin de partie aux administrateurs',
    backupTitle: 'Sauvegarde des options Minecraft', backupEnable: 'Activer la sauvegarde', backupCopy: 'Copier ma clé',
    backupDescription: 'Tes options sont chiffrées et sauvegardées à la fermeture du jeu. Garde ta clé pour les retrouver sur un autre poste.',
    backupRestoreHint: 'La clé restaure la sauvegarde et remplace les options locales au prochain lancement.', backupRestore: 'Utiliser cette clé',
    backupKeyCopied: 'Clé copiée. Garde-la dans un endroit sûr.', backupRestored: 'La sauvegarde sera restaurée au prochain lancement.',
    backupFailed: 'Sauvegarde indisponible ou clé invalide. Vérifie la clé et réessaie.',
    backupSyncFailed: 'Les options n’ont pas été synchronisées. Vérifie ton connexion. Pour récupérer la copie distante, réimporte ta clé.',
    logPrivacy: 'Relis le journal avant de le transmettre. Il peut contenir des messages de jeu.',
    logCopied: 'Diagnostic copié.', logEmpty: 'Aucun diagnostic disponible.',
    optionalTitle: 'Fichiers facultatifs', optionalHint: 'Tes choix s’appliqueront lors de la prochaine préparation ou du prochain lancement.',
    progressTab: 'Progression', progressOpen: 'Voir', progressNext: 'À faire maintenant', progressRecent: 'Derniers succès', progressCount: '{done} sur {total}',
    progressFirst: 'Joue une première fois avec ce launcher. Ta progression s’affichera ici.', progressOffline: 'Hors ligne. Voici la dernière progression reçue.', progressAt: 'Reçue {when}', progressUntitled: 'Chapitres',
    ready: 'Prêt à jouer.', preparing: 'Préparation…', runningButton: 'Jeu en cours', stopping: 'Arrêt en cours…', cancelling: 'Annulation après l’étape en cours…', cancel: 'Annuler le lancement', stopped: 'Minecraft est arrêté.',
    stopUnavailable: 'Ferme Minecraft depuis sa fenêtre ou réessaie quand le jeu répond.',
    programUpdateTitle: 'Mise à jour du launcher', programUpdateApply: 'Redémarrer et mettre à jour',
    programUpdateDownload: 'Téléchargement · {percent} %', programUpdateReady: 'La mise à jour est prête.',
    programUpdateBusy: 'Disponible dès la fermeture de Minecraft.', programUpdateFailed: 'Mise à jour indisponible. Le launcher actuel reste utilisable.',
    programUpdateInstalling: 'Préparation du redémarrage…',
    resolving_version: 'Vérification de Minecraft et du modloader…', syncing_files: 'Mise à jour des fichiers du jeu…', checking_java: 'Vérification de Java…',
    downloading_java: 'Téléchargement de Java…', downloading_assets: 'Préparation des fichiers Minecraft…', launching: 'Démarrage de Minecraft…', running: 'Minecraft est en cours d’exécution.',
    downloadingFile: 'Téléchargement : {file}', assets: 'Textures et sons {count}', libraries: 'Bibliothèques {count}',
    crash: 'Le jeu s’est arrêté avec une erreur ({code}). Consulte le journal dans les réglages.', nicknameError: 'Choisis un pseudo de 3 à 16 caractères : lettres, chiffres et tiret bas.',
    memoryError: 'Choisis une allocation mémoire valide, entre 1024 Mo et la mémoire disponible.', argumentError: 'Vérifie les guillemets de tes arguments JVM.',
    genericError: 'Une erreur est survenue. Consulte le journal dans les réglages.', manifestError: 'Impossible de charger la version publiée. Vérifie ton connexion ou contacte la personne qui gère le pack.', missingInstance: 'Aucune instance configurée.', device: 'Ouvre {url} et saisis le code {code}.'
  },
  en: {
    serverTitle: 'Server', shortcutDesktop: 'Desktop shortcut', shortcutDesktopHint: 'Opens the launcher from your desktop.', shortcutSteam: 'In Steam', shortcutSteamHint: 'With its cover, logo and icon. Restart Steam if the pictures are missing.', steamOpen: 'Close Steam to remove the game, or remove it from Steam.', steamFailed: 'Steam did not add the game. Close Steam, then try again.', shortcutMenu: 'In the applications menu', shortcutMenuHint: 'Lists the launcher with your other applications.', shortcutError: 'The shortcut could not be changed.',
    minimize: 'Minimize', maximize: 'Maximize', restore: 'Restore', close: 'Close', play: 'Play', settings: 'Settings', website: 'Website',
    
    nickname: 'Your nickname', nicknamePlaceholder: 'Minecraft nickname',
    microsoft: 'Sign in with Microsoft', stop: 'Stop game', 
    settingsDescription: 'They stay on this computer.', memoryTitle: 'Game memory', memoryDescription: 'Add some if the game stutters or closes on its own.',
    megabytes: 'MB', gigabytes: 'GB', memoryHint: 'Your computer has {total} GB of memory.', memoryRecommended: 'This pack recommends {recommended} GB.',
    memoryReset: 'Let the launcher choose', memoryAdjust: 'Adjust memory', memoryAlert: 'Memory',
    memoryShort: 'This pack recommends {recommended} GB for the game, too much for your computer, which has {total}. The game will use {memory} GB. Close your other apps before playing.',
    memoryTooHigh: 'The game is set to {memory} GB, too much for your computer, which has {total}. It may slow down or close. Stay at {safe} GB or less.',
    memoryLow: 'The game is set to {memory} GB, less than the {automatic} GB advised on your computer. It may slow down or close.', argumentsTitle: 'Additional JVM arguments',
    argumentsDescription: 'These are added to the instance settings. Adjust memory above.', save: 'Save settings', saved: 'Settings saved.',
    filesTitle: 'Your game files', filesDescription: 'Mods, screenshots and saves: everything is here.', logs: 'Game log', 
    packTitle: 'Your pack', checkPack: 'Check for updates', installPack: 'Prepare pack', updatePack: 'Update pack',
    repairPack: 'Check and repair', prepared: 'The pack is ready to play.', releaseNotes: 'What’s new',
    packChecking: 'Checking the latest release…', packOffline: 'Could not check the latest release.',
    packNew: 'Ready to install.', packCurrent: 'Up to date.', packUpdate: 'An update is available.',
    installedRelease: 'Installed {version}', availableRelease: 'Available {version}', copyAddress: 'Copy',
    addressCopied: 'Server address copied.', openDiagnostics: 'Open game log', copyLog: 'Copy diagnostics',
    shareLogs: 'Send end-of-session diagnostics to administrators',
    backupTitle: 'Back up Minecraft options', backupEnable: 'Enable backup', backupCopy: 'Copy my recovery key',
    backupDescription: 'Your options are encrypted and backed up when the game closes. Keep your key to recover them on another device.',
    backupRestoreHint: 'The key restores your backup and replaces local options the next time you play.', backupRestore: 'Use this key',
    backupKeyCopied: 'Key copied. Keep it somewhere safe.', backupRestored: 'Your backup will be restored the next time you play.',
    backupFailed: 'Backup unavailable or invalid key. Check the key and try again.',
    backupSyncFailed: 'Options could not be synced. Check your connection. To recover the cloud copy, import your key again.',
    logPrivacy: 'Review the log before sharing it. It can contain in-game messages.',
    logCopied: 'Diagnostics copied.', logEmpty: 'No diagnostics yet.',
    optionalTitle: 'Optional files', optionalHint: 'Your choices will take effect the next time you prepare or launch the pack.',
    progressTab: 'Progress', progressOpen: 'View', progressNext: 'Do next', progressRecent: 'Latest achievements', progressCount: '{done} of {total}',
    progressFirst: 'Play once with this launcher. Your progress will show here.', progressOffline: 'Offline. This is the last progress received.', progressAt: 'Received {when}', progressUntitled: 'Chapters',
    ready: 'Ready to play.', preparing: 'Preparing…', runningButton: 'Game running', stopping: 'Stopping…', cancelling: 'Cancelling after the current step…', cancel: 'Cancel launch', stopped: 'Minecraft has stopped.',
    stopUnavailable: 'Close Minecraft from its window or try again once the game is responding.',
    programUpdateTitle: 'Launcher update', programUpdateApply: 'Restart and update',
    programUpdateDownload: 'Downloading · {percent}%', programUpdateReady: 'The update is ready.',
    programUpdateBusy: 'Available when Minecraft closes.', programUpdateFailed: 'Update unavailable. You can keep using this launcher.',
    programUpdateInstalling: 'Preparing to restart…',
    resolving_version: 'Checking Minecraft and the mod loader…', syncing_files: 'Updating game files…', checking_java: 'Checking Java…',
    downloading_java: 'Downloading Java…', downloading_assets: 'Preparing Minecraft files…', launching: 'Starting Minecraft…', running: 'Minecraft is running.',
    downloadingFile: 'Downloading: {file}', assets: 'Textures and sounds {count}', libraries: 'Libraries {count}',
    crash: 'The game stopped with an error ({code}). Check the game log in Settings.', nicknameError: 'Choose a nickname with 3–16 characters: letters, numbers and underscores.',
    memoryError: 'Choose a valid memory allocation, between 1024 MB and your available memory.', argumentError: 'Check the quotation marks in your JVM arguments.',
    genericError: 'Something went wrong. Check the game log in Settings.', manifestError: 'Could not load the published release. Check your connection or contact the pack administrator.', missingInstance: 'No instance configured.', device: 'Open {url} and enter the code {code}.'
  }
};
let language = localStorage.getItem('packpanel_language') || (navigator.language.startsWith('fr') ? 'fr' : 'en');
if (!translations[language]) language = 'en';
const t = (key, variables = {}) => (translations[language][key] || key).replace(/\{(\w+)\}/g, (_, name) => variables[name] ?? '');
let busy = false;
let stopping = false;
let config;
let settings;
let automaticMemory = true;
let microsoftProfile = false;
let maximized = false;
let progressEvent;
let statusKey = 'ready';
let statusVariables = {};
let statusError = false;
let saved = false;
let packStatus = { installed: null, latest: null };
let checkingPack = false;
let logCopyStatus = '';
let optionalFiles = [];
let programUpdate = { state: 'idle' };
let applyingProgramUpdate = false;
let cloudSettings;
let cloudBusy = false;
let backupStatus = '';
let backupWarning = false;
let integrations = { integrations: [], offline: false };
const log = line => { el('logs').textContent = (el('logs').textContent + line + '\n').slice(-60000); el('logs').scrollTop = el('logs').scrollHeight; };
function status(key, variables = {}, error = false) {
  statusKey = key; statusVariables = variables; statusError = error;
  el('status').textContent = t(key, variables); el('status').className = error ? 'error' : '';
  el('troubleshoot').hidden = !error;
}
function renderProgress(event) {
  el('progress').value = event.progress; el('progress-value').textContent = Math.round(event.progress) + '%';
  const count = event.message?.match(/\(\d+\/\d+\)/)?.[0];
  if (event.step === 'syncing_files' && event.message?.startsWith('Téléchargement : ')) status('downloadingFile', { file: event.message.slice('Téléchargement : '.length) });
  else if (event.step === 'downloading_assets' && count) status(event.message.startsWith('Textures') ? 'assets' : 'libraries', { count });
  else status(event.step === 'idle' ? 'cancelling' : event.step in translations.en ? event.step : 'preparing');
}
function updateButtons() {
  el('play').disabled = !config || !settings || busy || checkingPack || applyingProgramUpdate || (!config.auth.offline && !microsoftProfile);
  el('username').disabled = busy; el('stop').hidden = !busy; document.body.dataset.busy = String(busy);
  el('stop').disabled = stopping;
  el('stop').lastElementChild.textContent = t(progressEvent?.step === 'running' ? 'stop' : 'cancel');
  el('play-label').textContent = t(busy ? (progressEvent?.step === 'running' ? 'runningButton' : 'preparing') : 'play');
  renderPack();
  renderProgramUpdate();
  renderCloud();
}
function renderProgramUpdate() {
  const { state, percent } = programUpdate;
  el('program-update').hidden = state === 'idle';
  el('program-update-apply').hidden = state !== 'ready';
  el('program-update-apply').disabled = busy || applyingProgramUpdate;
  el('program-update-status').textContent = applyingProgramUpdate ? t('programUpdateInstalling') : state === 'downloading'
    ? t('programUpdateDownload', { percent }) : state === 'failed' ? t('programUpdateFailed')
      : state === 'ready' ? t(busy ? 'programUpdateBusy' : 'programUpdateReady') : '';
}
function setProgramUpdate(value) { programUpdate = value; renderProgramUpdate(); }
api.onProgramUpdate(setProgramUpdate);
el('program-update-apply').onclick = async () => {
  applyingProgramUpdate = true;
  updateButtons();
  try { await api.applyProgramUpdate(); }
  catch (error) { log(error.message); setProgramUpdate({ state: 'failed' }); }
  finally { applyingProgramUpdate = false; updateButtons(); }
};
const releaseKey = pack => pack?.releaseId || pack?.updatedAt;
const LOADERS = { neoforge: 'NeoForge', forge: 'Forge', fabric: 'Fabric', quilt: 'Quilt', vanilla: 'Vanilla' };
function renderPack() {
  const { installed, latest } = packStatus;
  const display = latest || installed;
  const updateAvailable = installed && latest && releaseKey(installed) !== releaseKey(latest);
  el('pack-state').textContent = t(checkingPack ? 'packChecking' : !latest ? 'packOffline' :
    !installed ? 'packNew' : updateAvailable ? 'packUpdate' : 'packCurrent');
  el('pack-version').textContent = [
    display && `Minecraft ${display.minecraftVersion} · ${LOADERS[display.loader] || display.loader}`,
    installed?.releaseId && t('installedRelease', { version: installed.releaseId }),
    latest?.releaseId && (!installed || updateAvailable) && t('availableRelease', { version: latest.releaseId })
  ].filter(Boolean).join(' · ');
  el('prepare-pack').textContent = t(!installed ? 'installPack' : updateAvailable ? 'updatePack' : 'repairPack');
  el('prepare-pack').disabled = !config || busy || checkingPack;
  el('check-pack').disabled = !config || busy || checkingPack;
  el('release-details').hidden = !display?.notes;
  el('pack-notes').textContent = display?.notes ?? '';
  el('pack-server').hidden = !display?.serverAddress;
  el('pack-address').textContent = display?.serverAddress ?? '';
  el('optional-files').disabled = busy;
}
function renderOptionalFiles() {
  el('optional-details').hidden = !optionalFiles.length;
  el('optional-files').replaceChildren(...optionalFiles.map(file => {
    const label = document.createElement('label');
    const choice = document.createElement('input');
    choice.type = 'checkbox';
    choice.checked = file.enabled;
    choice.onchange = () => action(async () => {
      const enabled = choice.checked;
      choice.disabled = true;
      try { await api.setOptionalFile({ path: file.path, enabled }); file.enabled = enabled; }
      catch (error) { choice.checked = file.enabled; throw error; }
      finally { choice.disabled = false; }
    });
    label.append(choice, document.createTextNode(file.path));
    return label;
  }));
}
async function refreshPack(autoUpdate = false) {
  if (checkingPack) return;
  checkingPack = true;
  updateButtons();
  try {
    const result = await api.getPackStatus();
    packStatus = result;
    optionalFiles = result.optionalFiles;
    renderOptionalFiles();
    setMemoryPlan(result.memory);
  } catch {
    packStatus.latest = null;
  } finally {
    checkingPack = false;
    updateButtons();
  }
  const { installed, latest } = packStatus;
  if (autoUpdate && installed && latest?.releaseId && releaseKey(installed) !== latest.releaseId && !busy && !applyingProgramUpdate) {
    await action(preparePack);
  }
}
function setMemoryPlan(plan) {
  settings.memory = plan;
  if (automaticMemory) el('ram').value = plan.automaticMb;
  updateMemory();
}
function updateMemory() {
  const memory = Number(el('ram').value);
  const gigabytes = megabytes => new Intl.NumberFormat(language, { maximumFractionDigits: 2 }).format(megabytes / 1024);
  el('memory-value').textContent = gigabytes(memory) + ' ';
  const unit = document.createElement('small'); unit.textContent = t('gigabytes'); el('memory-value').append(unit);
  el('ram-range').value = memory;
  if (!settings) return;
  const { recommendedMb, safeMb, automaticMb, insufficient } = settings.memory;
  const amounts = {
    total: Math.round(settings.maximumMemoryMb / 1024), memory: gigabytes(memory), safe: gigabytes(safeMb),
    recommended: recommendedMb && gigabytes(recommendedMb), automatic: gigabytes(automaticMb)
  };
  el('memory-hint').textContent = [t('memoryHint', amounts), recommendedMb && t('memoryRecommended', amounts)].filter(Boolean).join(' ');
  const warning = memory > safeMb ? 'memoryTooHigh' : memory < automaticMb ? 'memoryLow' : insufficient ? 'memoryShort' : '';
  for (const id of ['memory-warning', 'home-memory-text']) el(id).textContent = warning && t(warning, amounts);
  el('memory-warning').hidden = el('home-memory').hidden = !warning;
  el('memory-reset').hidden = automaticMemory;
}
function setLanguage(value) {
  language = value; localStorage.setItem('packpanel_language', value); document.documentElement.lang = value;
  document.querySelectorAll('[data-i18n]').forEach(node => { node.textContent = t(node.dataset.i18n); });
  document.querySelectorAll('[data-i18n-title]').forEach(node => { node.title = t(node.dataset.i18nTitle); node.setAttribute('aria-label', node.title); });
  document.querySelectorAll('[data-i18n-placeholder]').forEach(node => { node.placeholder = t(node.dataset.i18nPlaceholder); });
  el('language-fr').setAttribute('aria-pressed', String(value === 'fr')); el('language-en').setAttribute('aria-pressed', String(value === 'en'));
  el('window-maximize').title = t(maximized ? 'restore' : 'maximize'); el('window-maximize').setAttribute('aria-label', el('window-maximize').title);
  if (saved) el('settings-status').textContent = t('saved');
  el('log-copy-status').textContent = logCopyStatus ? t(logCopyStatus) : '';
  if (progressEvent && busy) renderProgress(progressEvent); else status(statusKey, statusVariables, statusError);
  updateMemory(); updateButtons(); renderShortcuts(); renderProgressPage();
}
el('language-fr').onclick = () => setLanguage('fr'); el('language-en').onclick = () => setLanguage('en');
for (const name of ['minimize', 'maximize', 'close']) el('window-' + name).onclick = () => action(() => api.windowControl(name));
function windowState(state) {
  maximized = state.maximized;
  el('window-maximize').title = t(maximized ? 'restore' : 'maximize'); el('window-maximize').setAttribute('aria-label', el('window-maximize').title);
  el('maximize-icon').classList.toggle('maximized', maximized);
}
api.onWindowState(windowState); api.getWindowState().then(windowState).catch(error => log(error.message));
const values = () => ({ ramMb: Number(el('ram').value), automaticMemory, customJvmArgs: el('jvm-args').value.trim() });
function setAccent(color) {
  document.documentElement.style.setProperty('--accent', color);
  // Black or white text, whichever reads better on this colour.
  const [r, g, b] = [1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16) / 255).map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
  document.documentElement.style.setProperty('--accent-ink', .2126 * r + .7152 * g + .0722 * b > .3 ? '#0a0a0b' : '#fff');
}
async function action(fn) {
  try { await fn(); } catch (error) {
    log(error.message);
    const message = error.message || '';
    const key = message.includes('PACKPANEL_MANIFEST_UNAVAILABLE') ? 'manifestError'
      : message.includes('PACKPANEL_STOP_UNAVAILABLE') ? 'stopUnavailable'
      : /pseudo|username|nom d.utilisateur/i.test(message) ? 'nicknameError' : /guillemet/i.test(message) ? 'argumentError' : /mémoire|ramMb/i.test(message) ? 'memoryError' : 'genericError';
    status(key, {}, true);
  }
}
const TABS = ['home', 'progress', 'settings'];
function tab(name) {
  for (const one of TABS) {
    el(one + '-panel').hidden = one !== name;
    el(one + '-tab').classList.toggle('selected', one === name); el(one + '-tab').setAttribute('aria-pressed', String(one === name));
  }
  document.body.dataset.tab = name;
}
el('home-tab').onclick = () => tab('home');
el('progress-tab').onclick = el('home-progress-open').onclick = () => { tab('progress'); void refreshProgress(); };
el('settings-tab').onclick = () => { tab('settings'); void refreshCloud(); void refreshShortcuts().catch(error => log(error.message)); };
function renderCloud() {
  el('share-game-logs').hidden = !cloudSettings?.available;
  if (cloudSettings) el('share-logs').checked = cloudSettings.shareLogs;
  el('cloud-backup').hidden = !cloudSettings?.backupEnabled;
  el('backup-enable').hidden = !!cloudSettings?.backupActive;
  el('backup-copy').hidden = !cloudSettings?.backupActive;
  el('backup-enable').disabled = busy || cloudBusy;
  el('backup-key').disabled = busy || cloudBusy;
  el('backup-restore').querySelector('button').disabled = busy || cloudBusy;
  el('backup-status').textContent = backupStatus ? t(backupStatus) : '';
  el('cloud-warning').hidden = !backupWarning;
  el('cloud-warning').textContent = backupWarning ? t('backupSyncFailed') : '';
}
async function refreshCloud() {
  if (!config) return;
  try { cloudSettings = await api.getCloudSettings(); renderCloud(); }
  catch (error) { log(error.message); }
}
el('share-logs').onchange = event => {
  const checkbox = event.currentTarget;
  const enabled = checkbox.checked;
  checkbox.disabled = true;
  action(async () => {
    try {
      await api.setShareLogs(enabled);
      cloudSettings.shareLogs = enabled;
    } finally {
      checkbox.disabled = false;
      renderCloud();
    }
  });
};
async function changeBackup(key) {
  cloudBusy = true;
  backupStatus = '';
  renderCloud();
  try {
    await api.configureBackup(key);
    if (key !== undefined) {
      el('backup-key').value = '';
      backupStatus = 'backupRestored';
    }
    await refreshCloud();
  } catch { backupStatus = 'backupFailed'; }
  finally { cloudBusy = false; renderCloud(); }
}
el('backup-enable').onclick = () => changeBackup();
el('backup-restore').onsubmit = event => {
  event.preventDefault();
  void changeBackup(el('backup-key').value);
};
el('backup-copy').onclick = () => action(async () => {
  if (await api.copyBackupKey()) backupStatus = 'backupKeyCopied';
  renderCloud();
});
api.onCloudIssue(() => { backupWarning = true; renderCloud(); });
function chooseMemory() { automaticMemory = false; updateMemory(); }
el('ram').oninput = chooseMemory;
el('ram-range').oninput = () => { el('ram').value = el('ram-range').value; chooseMemory(); };
el('memory-reset').onclick = () => { automaticMemory = true; setMemoryPlan(settings.memory); };
el('memory-adjust').onclick = () => { tab('settings'); el('ram').focus(); };
el('settings-form').onsubmit = event => { event.preventDefault(); action(async () => { await api.saveSettings(values()); saved = true; el('settings-status').textContent = t('saved'); }); };
/* Progress reported by the pack's server: see docs/INTEGRATIONS.md. */
const say = value => typeof value === 'string' ? value : value[language] ?? value.en ?? Object.values(value)[0];
function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function bar(done, total) {
  const node = document.createElement('progress');
  node.max = total || 1; node.value = Math.min(done, total);
  return node;
}
/** The nickname chosen here, or the last player seen with this launcher. */
const playerOf = players => players.find(player => player.name.toLowerCase() === el('username').value.trim().toLowerCase()) ?? players[0];
function totals({ catalog, players }) {
  const player = playerOf(players);
  const total = catalog.groups.reduce((sum, group) => sum + group.total, 0);
  const done = catalog.groups.reduce((sum, group) => sum + Math.min(group.total, player?.done[group.id] ?? 0), 0);
  return { player, total, done };
}
function ago(date) {
  const minutes = Math.round((new Date(date) - Date.now()) / 60000);
  const [value, unit] = Math.abs(minutes) < 60 ? [minutes, 'minute'] : Math.abs(minutes) < 1440 ? [Math.round(minutes / 60), 'hour'] : [Math.round(minutes / 1440), 'day'];
  return new Intl.RelativeTimeFormat(language, { numeric: 'auto' }).format(value, unit);
}
function steps(title, list, groups) {
  const card = make('section', 'steps-card');
  const rows = make('ul');
  rows.append(...list.map(step => {
    const row = make('li');
    const group = groups.get(step.group);
    row.append(make('strong', '', say(step.title)), make('small', '', [group && say(group.title), step.at && ago(step.at)].filter(Boolean).join(' · ')));
    return row;
  }));
  card.append(make('h2', '', title), rows);
  return card;
}
function renderIntegration(integration) {
  const { catalog } = integration;
  const { player, total, done } = totals(integration);
  const groups = new Map(catalog.groups.map(group => [group.id, group]));
  const page = make('article', 'integration');
  const heading = make('header', 'page-heading');
  heading.append(make('h1', '', say(catalog.title)), make('p', '', player
    ? `${player.name} · ${t('progressCount', { done, total })} · ${t('progressAt', { when: ago(player.updatedAt) })}` : t('progressFirst')), bar(done, total));
  page.append(heading);
  const lists = make('div', 'steps');
  if (player?.next.length) lists.append(steps(t('progressNext'), player.next, groups));
  if (player?.recent.length) lists.append(steps(t('progressRecent'), player.recent, groups));
  if (lists.children.length) page.append(lists);
  const sections = new Map();
  for (const group of catalog.groups) {
    const name = group.section ? say(group.section) : t('progressUntitled');
    if (!sections.has(name)) sections.set(name, []);
    sections.get(name).push(group);
  }
  for (const [name, list] of sections) {
    const grid = make('ul', 'chapters');
    grid.append(...list.map(group => {
      const count = Math.min(group.total, player?.done[group.id] ?? 0);
      const card = make('li', count && count === group.total ? 'chapter complete' : 'chapter');
      card.append(make('strong', '', say(group.title)), make('small', '', `${count}/${group.total}`), bar(count, group.total));
      return card;
    }));
    page.append(make('h2', 'section-title', name), grid);
  }
  return page;
}
function renderProgressPage() {
  const list = integrations.integrations;
  el('progress-tab').hidden = !list.length;
  if (!list.length && document.body.dataset.tab === 'progress') tab('home');
  el('progress-offline').hidden = !integrations.offline;
  el('progress-list').replaceChildren(...list.map(renderIntegration));
  const first = list.find(integration => integration.players.length);
  el('home-progress').hidden = !first;
  if (!first) return;
  const { player, total, done } = totals(first);
  el('home-progress-title').textContent = `${say(first.catalog.title)} · ${t('progressCount', { done, total })}`;
  el('home-progress-detail').textContent = player.next.length ? `${t('progressNext')} : ${say(player.next[0].title)}` : '';
  el('home-progress-bar').max = total || 1; el('home-progress-bar').value = done;
}
let readingProgress = false;
async function refreshProgress() {
  if (!config || readingProgress) return;
  readingProgress = true;
  try { integrations = await api.getIntegrations(); renderProgressPage(); }
  catch (error) { log(error.message); }
  finally { readingProgress = false; }
}
setInterval(() => { if (!document.hidden) void refreshProgress(); }, 60_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) void refreshProgress(); });

let shortcuts = [];
let shortcutBusy = '';
const SHORTCUT_TEXT = { desktop: 'shortcutDesktop', menu: 'shortcutMenu', steam: 'shortcutSteam' };
function renderShortcuts() {
  el('shortcuts').replaceChildren(...shortcuts.map(({ kind, enabled }) => {
    const card = document.createElement('label');
    card.className = 'setting-card switch-row';
    const text = document.createElement('span');
    const title = document.createElement('strong'); title.textContent = t(SHORTCUT_TEXT[kind]);
    const hint = document.createElement('small'); hint.textContent = t(SHORTCUT_TEXT[kind] + 'Hint');
    const choice = document.createElement('input');
    choice.type = 'checkbox'; choice.setAttribute('role', 'switch'); choice.checked = enabled; choice.disabled = shortcutBusy === kind; choice.dataset.kind = kind;
    text.append(title, hint);
    choice.onchange = async () => {
      const wanted = choice.checked;
      choice.disabled = true; shortcutBusy = kind;
      let failure = '';
      try { shortcuts = await api.setShortcut(kind, wanted); }
      catch (error) { log(error.message); failure = /STEAM_OPEN/.test(error.message) ? 'steamOpen' : /STEAM/.test(error.message) ? 'steamFailed' : 'shortcutError'; }
      shortcutBusy = '';
      renderShortcuts();
      el('shortcuts').querySelector(`[data-kind=${kind}]`)?.focus();
      if (failure) {
        const message = document.createElement('small'); message.className = 'error'; message.setAttribute('role', 'alert'); message.textContent = t(failure);
        el('shortcuts').querySelector(`[data-kind=${kind}]`).previousElementSibling.append(message);
      }
    };
    card.append(text, choice);
    return card;
  }));
}
async function refreshShortcuts() { shortcuts = await api.getShortcuts(); renderShortcuts(); }
el('open-folder').onclick = () => action(() => api.openGameDirectory());
el('troubleshoot').onclick = () => {
  tab('settings');
  el('logs-card').open = true;
  el('logs-card').scrollIntoView({ block: 'nearest' });
};
el('copy-log').onclick = () => action(async () => {
  logCopyStatus = await api.copyDiagnostics() ? 'logCopied' : 'logEmpty';
  el('log-copy-status').textContent = t(logCopyStatus);
});
el('check-pack').onclick = () => void refreshPack();
el('copy-server').onclick = () => action(async () => {
  const address = (packStatus.latest || packStatus.installed)?.serverAddress;
  if (address) {
    await api.copyServerAddress(address);
    status('addressCopied');
  }
});
function beginWork() {
  busy = true;
  progressEvent = undefined;
  logCopyStatus = '';
  backupWarning = false;
  el('logs').textContent = '';
  el('log-copy-status').textContent = '';
  el('progress').value = 0;
  el('progress-value').textContent = '0%';
  el('progress-area').hidden = false;
  status('preparing');
  updateButtons();
}
function endWork() {
  busy = false;
  stopping = false;
  el('progress-area').hidden = true;
  updateButtons();
}
async function preparePack() {
  beginWork();
  try { await api.prepareInstance(); }
  finally { endWork(); }
}
el('prepare-pack').onclick = () => action(preparePack);
el('username').value = localStorage.getItem('packpanel_username') || '';
el('username').onkeydown = event => { if (event.key === 'Enter' && !el('play').disabled) el('play').click(); };
el('microsoft').onclick = () => action(async () => {
  const device = await api.startMicrosoftLogin(); el('device').hidden = false;
  el('device').textContent = t('device', { url: device.verificationUri, code: device.userCode });
  await api.completeMicrosoftLogin(); microsoftProfile = true; el('device').hidden = true; updateButtons();
});
el('play').onclick = () => action(async () => {
  if (config.auth.offline && !/^[a-zA-Z0-9_]{3,16}$/.test(el('username').value.trim())) { status('nicknameError', {}, true); return; }
  if (!Number.isInteger(values().ramMb) || values().ramMb < 1024 || values().ramMb > settings.maximumMemoryMb) { tab(true); status('memoryError', {}, true); return; }
  beginWork();
  try {
    if (config.auth.offline) { const name = el('username').value.trim(); await api.loginOffline(name); localStorage.setItem('packpanel_username', name); }
    await api.saveSettings(values()); await api.launchInstance({});
  } catch (error) { endWork(); throw error; }
});
el('stop').onclick = () => action(async () => {
  stopping = true;
  updateButtons();
  status(progressEvent?.step === 'running' ? 'stopping' : 'cancelling');
  try { await api.stopInstance(); }
  catch (error) { stopping = false; updateButtons(); throw error; }
});
api.onProgress(event => {
  progressEvent = event; renderProgress(event);
  if (event.step === 'stopped') endWork();
  else updateButtons();
});
api.onPackReady((pack, memory) => { packStatus = { installed: pack, latest: pack }; renderPack(); setMemoryPlan(memory); });
api.onLog(log);
api.onCrash(crash => { endWork(); status('crash', { code: crash.exitCode }, true); });
document.body.dataset.platform = api.platform;
document.body.dataset.gameMode = String(api.gameMode);
setLanguage(language);
action(async () => {
  config = await api.getConfig(); settings = await api.getSettings();
  automaticMemory = settings.automaticMemory;
  document.title = config.branding.title; el('title').textContent = config.branding.title; el('window-title').textContent = config.branding.title;
  const instance = config.instances.find(instance => instance.isDefault) || config.instances[0];
  if (!instance) throw new Error(t('missingInstance'));
  el('instance-name').textContent = instance.name; el('instance-name').hidden = instance.name === config.branding.title;
  if (/^#[0-9a-f]{6}$/i.test(config.branding.accentColor)) setAccent(config.branding.accentColor);
  if (config.branding.logoUrl && /^https?:/.test(config.branding.logoUrl)) {
    el('logo').onload = () => {
      // A wide logo already says the name. A square one sits above it.
      const wide = el('logo').naturalWidth / el('logo').naturalHeight > 1.6;
      el('logo').className = wide ? 'wide' : 'square';
      el('title').classList.toggle('visually-hidden', wide);
      el('logo').hidden = false;
    };
    el('logo').src = config.branding.logoUrl;
  }
  if (config.branding.backgroundUrl && /^https?:/.test(config.branding.backgroundUrl)) { el('custom-background').style.backgroundImage = 'url(' + JSON.stringify(config.branding.backgroundUrl) + ')'; el('custom-background').hidden = false; }
  el('ram').value = settings.ramMb; el('ram').max = settings.maximumMemoryMb; el('ram-range').max = settings.maximumMemoryMb; el('jvm-args').value = settings.customJvmArgs;
  el('microsoft').hidden = !config.auth.microsoft; el('username-field').hidden = !config.auth.offline;
  for (const [id, url] of [['discord', config.branding.discordUrl], ['website', config.branding.websiteUrl]]) if (url && /^https?:\/\//.test(url)) { el(id).href = url; el(id).hidden = false; }
  void refreshProgress();
  await refreshCloud();
  el('logs').textContent = await api.getLastLog();
  updateMemory(); updateButtons();
  void refreshPack(true);
  void api.checkProgramUpdate().then(setProgramUpdate).catch(() => setProgramUpdate({ state: 'failed' }));
});

/* Gamepad, for the Steam Deck: stick or cross to move, A to press, B to go back, L1 and R1 to change page. */
const pressed = new Set();
let nextMove = 0;
const reachable = () => [...document.querySelectorAll('button, a[href], input, textarea, summary')]
  .filter(node => !node.disabled && node.checkVisibility() && !node.closest('.titlebar .language-switch, .window-controls'));
function moveFocus(x, y) {
  const current = document.activeElement;
  const nodes = reachable();
  const panel = document.body.dataset.tab === 'home' ? null : el(document.body.dataset.tab + '-panel');
  if (!nodes.includes(current)) { (panel ? nodes.find(node => panel.contains(node)) ?? el(document.body.dataset.tab + '-tab') : el('play').disabled ? nodes[0] : el('play'))?.focus(); return; }
  const from = current.getBoundingClientRect();
  const gap = (start, end, otherStart, otherEnd) => Math.max(0, otherStart - end, start - otherEnd);
  let best, score = Infinity;
  for (const node of nodes) {
    // Up and down stay in the menu or in the page: left and right go from one to the other.
    if (node === current || (y && !node.closest('nav') !== !current.closest('nav'))) continue;
    const to = node.getBoundingClientRect();
    const ahead = x ? (to.x + to.width / 2 - from.x - from.width / 2) * x : (to.y + to.height / 2 - from.y - from.height / 2) * y;
    if (ahead <= 4) continue;
    const along = x ? gap(from.left, from.right, to.left, to.right) : gap(from.top, from.bottom, to.top, to.bottom);
    const aside = x ? gap(from.top, from.bottom, to.top, to.bottom) * 4 : gap(from.left, from.right, to.left, to.right) * .1;
    if (along + aside < score) { score = along + aside; best = node; }
  }
  if (best) { best.focus(); best.scrollIntoView({ block: 'center' }); }
}
function press(button) {
  const node = document.activeElement;
  if (button === 0) {
    if (node.matches?.('input:not([type=checkbox], [type=range]), textarea')) void api.openKeyboard();
    else if (node === document.body) moveFocus(0, 0); else node.click();
  } else if (button === 1) { tab('home'); node.blur(); }
  else {
    const shown = TABS.filter(name => !el(name + '-tab').hidden);
    const at = shown.indexOf(document.body.dataset.tab) + (button === 5 ? 1 : -1);
    if (shown[at]) { el(shown[at] + '-tab').click(); node.blur(); }
  }
}
function readGamepads(now) {
  requestAnimationFrame(readGamepads);
  if (!document.hasFocus()) return;
  let x = 0, y = 0;
  for (const pad of navigator.getGamepads()) {
    if (!pad) continue;
    for (const button of [0, 1, 4, 5]) {
      const key = `${pad.index}:${button}`;
      if (!pad.buttons[button]?.pressed) pressed.delete(key);
      else if (!pressed.has(key)) { pressed.add(key); document.body.dataset.pad = 'true'; press(button); }
    }
    x ||= pad.buttons[15]?.pressed ? 1 : pad.buttons[14]?.pressed ? -1 : Math.abs(pad.axes[0]) > .6 ? Math.sign(pad.axes[0]) : 0;
    y ||= pad.buttons[13]?.pressed ? 1 : pad.buttons[12]?.pressed ? -1 : Math.abs(pad.axes[1]) > .6 ? Math.sign(pad.axes[1]) : 0;
  }
  if (!x && !y) { nextMove = 0; return; }
  if (now < nextMove) return;
  nextMove = now + (nextMove ? 160 : 380);
  document.body.dataset.pad = 'true';
  const range = document.activeElement;
  if (x && range.type === 'range') { range.valueAsNumber += x * 512; range.dispatchEvent(new Event('input')); }
  else if (x) moveFocus(x, 0); else moveFocus(0, y);
}
window.addEventListener('gamepadconnected', () => requestAnimationFrame(readGamepads), { once: true });
