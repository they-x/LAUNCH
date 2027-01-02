const api = window.packpanel;
const el = id => document.getElementById(id);
const translations = {
  fr: {
    settingsGame: 'Jeu', settingsLauncher: 'Launcher', shortcutsTitle: 'Raccourcis', backupPage: 'Sauvegarde', filesPage: 'Fichiers et journal', advanced: 'Avancé',
    serverTitle: 'Serveur', shortcutDesktop: 'Raccourci sur le Bureau', shortcutDesktopHint: 'Ouvre le launcher depuis le Bureau.', shortcutSteam: 'Dans Steam', shortcutSteamHint: 'Avec sa jaquette, son logo et son icône. Si les images manquent, redémarre Steam.', steamOpen: 'Ferme Steam pour retirer le jeu, ou retire-le depuis Steam.', steamFailed: 'Steam n’a pas ajouté le jeu. Ferme Steam, puis réessaie.', shortcutMenu: 'Dans le menu des applications', shortcutMenuHint: 'Range le launcher avec tes autres applications.', shortcutError: 'Le raccourci n’a pas pu être modifié.',
    packSettingsRunning: 'Ferme le jeu pour changer ces réglages.', packSettingsFirst: 'Réglages du jeu', packSettingsFirstLaunch: 'Lance le jeu une première fois. Ses graphismes, son volume, sa langue et ses touches se règleront ensuite ici.', packSettingsMissing: 'Installe le pack une première fois pour régler le jeu ici.', packSettingsDamaged: 'Un fichier de réglages est abîmé : {files}.', packSettingsRepair: 'Le remplacer',
    packSettingSaved: 'Enregistré.', packSettingFailed: 'Ce réglage n’a pas pu être enregistré.', packSettingAdvised: 'Conseillé pour ce PC', packSettingChoose: 'Choisir', packSettingUse: 'Prendre {name}', packSettingAdvice: 'Conseillé pour ce PC : {name}.', packSettingReset: 'Valeur d’origine', packSettingApply: 'Appliquer', packSettingSkinNow: 'Ton skin actuel', packSettingSkinHint: 'Pseudo ou lien https vers une image', packSettingSkinNext: 'Il sera mis à ta prochaine entrée sur le serveur.',
    packSettingPress: 'Appuie sur une touche…', packSettingShared: 'Déjà utilisée par {name}.', on: 'Oui', off: 'Non', mouseLeft: 'Clic gauche', mouseRight: 'Clic droit', mouseMiddle: 'Clic molette', mouseOther: 'Bouton de souris {number}',
    minimize: 'Réduire', maximize: 'Agrandir', restore: 'Restaurer', close: 'Fermer', play: 'Jouer', settings: 'Réglages', website: 'Site',
    
    nickname: 'Ton pseudo', nicknamePlaceholder: 'Pseudo Minecraft',
    microsoft: 'Connexion Microsoft', stop: 'Arrêter', 
    memoryTitle: 'Mémoire du jeu', memoryDescription: 'Ajoutes-en si le jeu saccade ou se ferme tout seul.',
    megabytes: 'Mo', gigabytes: 'Go', memoryHint: 'Ton ordinateur dispose de {total} Go de mémoire.', memoryRecommended: 'Ce pack recommande {recommended} Go.',
    standbyTitle: 'Préparer le jeu à l’ouverture du launcher', standbyDescription: 'Il se charge en arrière-plan et s’affiche dès que tu cliques sur Jouer. Il occupe de la mémoire en attendant, et s’arrête seul si tu ne joues pas.',
    memoryReset: 'Laisser le launcher choisir', memoryAdjust: 'Régler la mémoire', memoryAlert: 'Mémoire',
    memoryShort: 'Ce pack recommande {recommended} Go pour le jeu, trop pour ton ordinateur, qui en a {total}. Le jeu utilisera {memory} Go. Ferme tes autres applications avant de jouer.',
    memoryTooHigh: 'Le jeu est réglé sur {memory} Go, trop pour ton ordinateur, qui en a {total}. Il risque de ralentir ou de se fermer. Reste à {safe} Go ou moins.',
    memoryLow: 'Le jeu est réglé sur {memory} Go, moins que les {automatic} Go conseillés sur ton ordinateur. Il risque de ralentir ou de se fermer.', argumentsTitle: 'Arguments JVM supplémentaires',
    argumentsDescription: 'Ils s’ajoutent aux réglages de l’instance.', saved: 'Réglages enregistrés.',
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
    mapTab: 'Carte', mapWhere: 'Où je suis', mapMiddle: 'Au centre', progressTab: 'Progression', progressOpen: 'Voir', progressNext: 'À faire maintenant', progressRecent: 'Derniers succès', progressCount: '{done} sur {total}',
    progressFirst: 'Joue une première fois avec ce launcher. Ta progression s’affichera ici.', progressOffline: 'Hors ligne. Voici la dernière progression reçue.', progressAt: 'Reçue {when}', progressUntitled: 'Chapitres',
    questTasks: 'Objectifs', quest_done: 'Terminée', quest_started: 'Commencée', quest_open: 'Disponible', quest_locked: 'Verrouillée', questZoomIn: 'Agrandir', questZoomOut: 'Réduire', questFit: 'Tout voir',
    questUnknown: 'Rien de découvert ici pour l’instant.', questOffline: 'Ce chapitre s’affichera une fois en ligne.',
    ready: 'Prêt à jouer.', preparing: 'Préparation…', runningButton: 'Jeu en cours', stopping: 'Arrêt en cours…', cancelling: 'Annulation après l’étape en cours…', cancel: 'Annuler le lancement', stopped: 'Minecraft est arrêté.',
    stopUnavailable: 'Ferme Minecraft depuis sa fenêtre ou réessaie quand le jeu répond.',
    programUpdateTitle: 'Mise à jour du launcher', programUpdateApply: 'Redémarrer et mettre à jour',
    programUpdateDownload: 'Téléchargement · {percent} %', programUpdateReady: 'La mise à jour est prête.',
    programUpdateBusy: 'Disponible dès la fermeture de Minecraft.', programUpdateFailed: 'Mise à jour indisponible. Le launcher actuel reste utilisable.',
    programUpdateInstalling: 'Préparation du redémarrage…',
    resolving_version: 'Vérification de Minecraft et du modloader…', syncing_files: 'Mise à jour des fichiers du jeu…', checking_java: 'Vérification de Java…',
    downloading_java: 'Téléchargement de Java…', downloading_assets: 'Préparation des fichiers Minecraft…', launching: 'Démarrage de Minecraft…', running: 'Minecraft est en cours d’exécution.',
    downloadingFile: 'Téléchargement : {file}', assets: 'Textures et sons {count}', libraries: 'Bibliothèques {count}',
    crashIntro: 'Le jeu s’est arrêté', crashDetails: 'Détails', crashFile: 'Voir le rapport', crashAgain: 'Rejouer', crashSent: 'Le rapport a été envoyé à l’équipe du pack.',
    crash_memory: 'Le jeu a manqué de mémoire', crash_memory_text: 'Donne-lui un peu plus de mémoire, ou baisse la distance de vue et les textures.', crash_memory_fix: 'Régler la mémoire',
    crash_computer_memory: 'Ton PC a manqué de mémoire', crash_computer_memory_text: 'Ferme ton navigateur et les autres programmes, puis relance le jeu. S’il recommence, donne moins de mémoire au jeu.', crash_computer_memory_fix: 'Régler la mémoire',
    crash_graphics: 'La carte graphique a lâché', crash_graphics_text: 'Mets à jour le pilote de ta carte graphique, puis redémarre ton PC. Si cela recommence, coupe les shaders.', crash_graphics_fix: 'Régler les graphismes',
    crash_disk: 'Ton disque est plein', crash_disk_text: 'Libère quelques gigaoctets, puis relance le jeu.', crash_disk_fix: 'Ouvrir le dossier',
    crash_damaged: 'Un fichier du jeu est abîmé', crash_damaged_text: 'La réparation vérifie tous les fichiers et remplace ceux qui sont abîmés.', crash_damaged_fix: 'Réparer',
    crash_mod: 'Un mod a échoué', crash_mod_text: 'Tu peux rejouer tout de suite. Si cela recommence au même endroit, dis ce que tu faisais à l’équipe du pack.', crash_mod_fix: 'Réparer',
    crash_java: 'Java s’est arrêté', crash_java_text: 'Relance le jeu. Si cela recommence, redémarre ton PC et répare le pack.', crash_java_fix: 'Réparer',
    crash_unknown: 'Une erreur sans cause connue', crash_unknown_text: 'Relance le jeu. Si cela recommence, copie le diagnostic et envoie-le à l’équipe du pack.', crash_unknown_fix: 'Réparer',
    crash: 'Le jeu s’est arrêté avec une erreur ({code}). Consulte le journal dans les réglages.', nicknameError: 'Choisis un pseudo de 3 à 16 caractères : lettres, chiffres et tiret bas.',
    memoryError: 'Choisis une allocation mémoire valide, entre 1024 Mo et la mémoire disponible.', argumentError: 'Vérifie les guillemets de tes arguments JVM.',
    diskFull: 'Il manque {gb} Go sur ce disque. Fais de la place, puis recommence.',
    genericError: 'Une erreur est survenue. Consulte le journal dans les réglages.', manifestError: 'Impossible de charger la version publiée. Vérifie ta connexion ou contacte la personne qui gère le pack.', missingInstance: 'Aucune instance configurée.', device: 'Ouvre {url} et saisis le code {code}.'
  },
  en: {
    settingsGame: 'Game', settingsLauncher: 'Launcher', shortcutsTitle: 'Shortcuts', backupPage: 'Backup', filesPage: 'Files and log', advanced: 'Advanced',
    serverTitle: 'Server', shortcutDesktop: 'Desktop shortcut', shortcutDesktopHint: 'Opens the launcher from your desktop.', shortcutSteam: 'In Steam', shortcutSteamHint: 'With its cover, logo and icon. Restart Steam if the pictures are missing.', steamOpen: 'Close Steam to remove the game, or remove it from Steam.', steamFailed: 'Steam did not add the game. Close Steam, then try again.', shortcutMenu: 'In the applications menu', shortcutMenuHint: 'Lists the launcher with your other applications.', shortcutError: 'The shortcut could not be changed.',
    packSettingsRunning: 'Close the game to change these settings.', packSettingsFirst: 'Game settings', packSettingsFirstLaunch: 'Start the game once. Its graphics, volume, language and keys can then be changed here.', packSettingsMissing: 'Install the pack once to set up the game here.', packSettingsDamaged: 'A settings file is damaged: {files}.', packSettingsRepair: 'Replace it',
    packSettingSaved: 'Saved.', packSettingFailed: 'This setting could not be saved.', packSettingAdvised: 'Recommended for this PC', packSettingChoose: 'Choose', packSettingUse: 'Use {name}', packSettingAdvice: 'Recommended for this PC: {name}.', packSettingReset: 'Default', packSettingApply: 'Apply', packSettingSkinNow: 'Your current skin', packSettingSkinHint: 'Nickname or https link to a picture', packSettingSkinNext: 'It will be set the next time you join the server.',
    packSettingPress: 'Press a key…', packSettingShared: 'Already used by {name}.', on: 'On', off: 'Off', mouseLeft: 'Left click', mouseRight: 'Right click', mouseMiddle: 'Middle click', mouseOther: 'Mouse button {number}',
    minimize: 'Minimize', maximize: 'Maximize', restore: 'Restore', close: 'Close', play: 'Play', settings: 'Settings', website: 'Website',
    
    nickname: 'Your nickname', nicknamePlaceholder: 'Minecraft nickname',
    microsoft: 'Sign in with Microsoft', stop: 'Stop game', 
    memoryTitle: 'Game memory', memoryDescription: 'Add some if the game stutters or closes on its own.',
    megabytes: 'MB', gigabytes: 'GB', memoryHint: 'Your computer has {total} GB of memory.', memoryRecommended: 'This pack recommends {recommended} GB.',
    standbyTitle: 'Get the game ready when the launcher opens', standbyDescription: 'It loads in the background and appears as soon as you press Play. It uses memory while it waits, and stops by itself if you do not play.',
    memoryReset: 'Let the launcher choose', memoryAdjust: 'Adjust memory', memoryAlert: 'Memory',
    memoryShort: 'This pack recommends {recommended} GB for the game, too much for your computer, which has {total}. The game will use {memory} GB. Close your other apps before playing.',
    memoryTooHigh: 'The game is set to {memory} GB, too much for your computer, which has {total}. It may slow down or close. Stay at {safe} GB or less.',
    memoryLow: 'The game is set to {memory} GB, less than the {automatic} GB advised on your computer. It may slow down or close.', argumentsTitle: 'Additional JVM arguments',
    argumentsDescription: 'These are added to the instance settings.', saved: 'Settings saved.',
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
    mapTab: 'Map', mapWhere: 'Where I am', mapMiddle: 'Centre', progressTab: 'Progress', progressOpen: 'View', progressNext: 'Do next', progressRecent: 'Latest achievements', progressCount: '{done} of {total}',
    progressFirst: 'Play once with this launcher. Your progress will show here.', progressOffline: 'Offline. This is the last progress received.', progressAt: 'Received {when}', progressUntitled: 'Chapters',
    questTasks: 'Tasks', quest_done: 'Completed', quest_started: 'Started', quest_open: 'Available', quest_locked: 'Locked', questZoomIn: 'Zoom in', questZoomOut: 'Zoom out', questFit: 'Show all',
    questUnknown: 'Nothing discovered here yet.', questOffline: 'This chapter will show once you are online.',
    ready: 'Ready to play.', preparing: 'Preparing…', runningButton: 'Game running', stopping: 'Stopping…', cancelling: 'Cancelling after the current step…', cancel: 'Cancel launch', stopped: 'Minecraft has stopped.',
    stopUnavailable: 'Close Minecraft from its window or try again once the game is responding.',
    programUpdateTitle: 'Launcher update', programUpdateApply: 'Restart and update',
    programUpdateDownload: 'Downloading · {percent}%', programUpdateReady: 'The update is ready.',
    programUpdateBusy: 'Available when Minecraft closes.', programUpdateFailed: 'Update unavailable. You can keep using this launcher.',
    programUpdateInstalling: 'Preparing to restart…',
    resolving_version: 'Checking Minecraft and the mod loader…', syncing_files: 'Updating game files…', checking_java: 'Checking Java…',
    downloading_java: 'Downloading Java…', downloading_assets: 'Preparing Minecraft files…', launching: 'Starting Minecraft…', running: 'Minecraft is running.',
    downloadingFile: 'Downloading: {file}', assets: 'Textures and sounds {count}', libraries: 'Libraries {count}',
    crashIntro: 'The game stopped', crashDetails: 'Details', crashFile: 'Show the report', crashAgain: 'Play again', crashSent: 'The report was sent to the pack’s team.',
    crash_memory: 'The game ran out of memory', crash_memory_text: 'Give it a little more memory, or lower the view distance and the textures.', crash_memory_fix: 'Set the memory',
    crash_computer_memory: 'Your PC ran out of memory', crash_computer_memory_text: 'Close your browser and other programs, then start the game again. If it happens again, give the game less memory.', crash_computer_memory_fix: 'Set the memory',
    crash_graphics: 'The graphics card failed', crash_graphics_text: 'Update your graphics driver, then restart your PC. If it happens again, turn shaders off.', crash_graphics_fix: 'Graphics settings',
    crash_disk: 'Your disk is full', crash_disk_text: 'Free a few gigabytes, then start the game again.', crash_disk_fix: 'Open the folder',
    crash_damaged: 'A game file is damaged', crash_damaged_text: 'Repairing checks every file and replaces the damaged ones.', crash_damaged_fix: 'Repair',
    crash_mod: 'A mod failed', crash_mod_text: 'You can play again right away. If it happens again at the same place, tell the pack’s team what you were doing.', crash_mod_fix: 'Repair',
    crash_java: 'Java stopped', crash_java_text: 'Start the game again. If it happens again, restart your PC and repair the pack.', crash_java_fix: 'Repair',
    crash_unknown: 'An error with no known cause', crash_unknown_text: 'Start the game again. If it happens again, copy the diagnostics and send them to the pack’s team.', crash_unknown_fix: 'Repair',
    crash: 'The game stopped with an error ({code}). Check the game log in Settings.', nicknameError: 'Choose a nickname with 3–16 characters: letters, numbers and underscores.',
    memoryError: 'Choose a valid memory allocation, between 1024 MB and your available memory.', argumentError: 'Check the quotation marks in your JVM arguments.',
    diskFull: 'This disk needs {gb} GB more free space. Make some room, then try again.',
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
let lastCrash;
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
  settingsNote(settingsStatus.key, settingsStatus.error);
  renderPackSettings();
  el('log-copy-status').textContent = logCopyStatus ? t(logCopyStatus) : '';
  if (progressEvent && busy) renderProgress(progressEvent); else status(statusKey, statusVariables, statusError);
  updateMemory(); updateButtons(); renderShortcuts(); renderProgressPage(); renderCrash();
  if (config) renderMaps();
}
el('language-fr').onclick = () => setLanguage('fr'); el('language-en').onclick = () => setLanguage('en');
for (const name of ['minimize', 'maximize', 'close']) el('window-' + name).onclick = () => action(() => api.windowControl(name));
function windowState(state) {
  maximized = state.maximized;
  el('window-maximize').title = t(maximized ? 'restore' : 'maximize'); el('window-maximize').setAttribute('aria-label', el('window-maximize').title);
  el('maximize-icon').classList.toggle('maximized', maximized);
}
api.onWindowState(windowState); api.getWindowState().then(windowState).catch(error => log(error.message));
const values = () => ({ ramMb: Number(el('ram').value), automaticMemory, customJvmArgs: el('jvm-args').value.trim(), standby: el('standby').checked });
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
    const room = /PACKPANEL_DISK_FULL ([\d.]+)/.exec(message);
    if (room) return status('diskFull', { gb: language === 'fr' ? room[1].replace('.', ',') : room[1] }, true);
    const key = message.includes('PACKPANEL_MANIFEST_UNAVAILABLE') ? 'manifestError'
      : message.includes('PACKPANEL_STOP_UNAVAILABLE') ? 'stopUnavailable'
      : /pseudo|username|nom d.utilisateur/i.test(message) ? 'nicknameError' : /guillemet/i.test(message) ? 'argumentError' : /mémoire|ramMb/i.test(message) ? 'memoryError' : 'genericError';
    status(key, {}, true);
  }
}
const TABS = ['home', 'progress', 'map', 'settings'];
function tab(name) {
  for (const one of TABS) {
    el(one + '-panel').hidden = one !== name;
    el(one + '-tab').classList.toggle('selected', one === name); el(one + '-tab').setAttribute('aria-pressed', String(one === name));
  }
  document.body.dataset.tab = name;
}
el('home-tab').onclick = () => tab('home');
el('progress-tab').onclick = el('home-progress-open').onclick = () => { tab('progress'); void renderBook(); void refreshProgress(); };
el('map-tab').onclick = () => { tab('map'); void refreshMaps(); };
el('settings-tab').onclick = () => { openSettings(); void refreshPackSettings(); void refreshCloud(); void refreshShortcuts().catch(error => log(error.message)); };
function renderCloud() {
  el('share-game-logs').hidden = !cloudSettings?.available;
  if (cloudSettings) el('share-logs').checked = cloudSettings.shareLogs;
  renderSettingsMenu();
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
el('standby').onchange = () => void saveLauncherSettings();
el('memory-reset').onclick = () => { automaticMemory = true; setMemoryPlan(settings.memory); void saveLauncherSettings(); };
for (const id of ['ram', 'ram-range', 'jvm-args']) el(id).onchange = () => void saveLauncherSettings();
el('memory-adjust').onclick = () => { openSettings('memory'); el('ram').focus(); };
el('settings-form').onsubmit = event => { event.preventDefault(); void saveLauncherSettings(); };
let shortcuts = [];
let shortcutBusy = '';
const SHORTCUT_TEXT = { desktop: 'shortcutDesktop', menu: 'shortcutMenu', steam: 'shortcutSteam' };
function renderShortcuts() {
  el('shortcuts').replaceChildren(...shortcuts.map(({ kind, enabled }) => {
    const card = document.createElement('label');
    card.className = 'pack-setting switch-row';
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
async function refreshShortcuts() { shortcuts = await api.getShortcuts(); renderShortcuts(); renderSettingsMenu(); }
el('open-folder').onclick = () => action(() => api.openGameDirectory());
el('troubleshoot').onclick = () => {
  openSettings('files');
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
/** Lets the launcher get the game ready for this player. */
function expectPlayer() { if (!busy) void api.expectPlayer(el('username').value.trim()).catch(() => { /* The click starts the game as usual. */ }); }
el('username').onchange = expectPlayer;
el('microsoft').onclick = () => action(async () => {
  const device = await api.startMicrosoftLogin(); el('device').hidden = false;
  el('device').textContent = t('device', { url: device.verificationUri, code: device.userCode });
  await api.completeMicrosoftLogin(); microsoftProfile = true; el('device').hidden = true; updateButtons(); expectPlayer();
});
el('play').onclick = () => action(async () => {
  if (config.auth.offline && !/^[a-zA-Z0-9_]{3,16}$/.test(el('username').value.trim())) { status('nicknameError', {}, true); return; }
  if (!validMemory()) { openSettings('memory'); settingsNote('memoryError', true); return; }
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
  if (event.step === 'stopped') { endWork(); void refreshMaps(); }
  else updateButtons();
});
api.onPackReady((pack, memory) => { packStatus = { installed: pack, latest: pack }; renderPack(); setMemoryPlan(memory); void refreshPackSettings(); });
api.onLog(log);
/** What went wrong in plain words, then the one thing to do about it. */
function renderCrash() {
  if (!lastCrash) return;
  const key = 'crash_' + lastCrash.kind.replace('-', '_');
  el('crash-title').textContent = t(key);
  el('crash-text').textContent = t(key + '_text');
  el('crash-fix').textContent = t(key + '_fix');
  el('crash-mods').hidden = !lastCrash.mods.length;
  el('crash-mods').replaceChildren(...lastCrash.mods.map(id => Object.assign(document.createElement('li'), { textContent: id })));
  el('crash-detail').textContent = [`Minecraft ${lastCrash.exitCode}`, lastCrash.detail].filter(Boolean).join('\n');
  el('crash-file').hidden = !lastCrash.hasReport;
  el('crash-sent').hidden = !lastCrash.reported;
}
const CRASH_FIXES = {
  memory: () => { openSettings('memory'); el('ram').focus(); }, 'computer-memory': () => { openSettings('memory'); el('ram').focus(); },
  graphics: () => openSettings('game:graphics'), disk: () => action(() => api.openGameDirectory())
};
el('crash-close').onclick = () => el('crash-dialog').close();
el('crash-again').onclick = () => { el('crash-dialog').close(); tab('home'); el('play').click(); };
el('crash-fix').onclick = () => { el('crash-dialog').close(); (CRASH_FIXES[lastCrash.kind] ?? (() => { tab('home'); void action(preparePack); }))(); };
el('crash-copy').onclick = () => action(async () => { el('crash-copy').textContent = t(await api.copyDiagnostics() ? 'logCopied' : 'logEmpty'); });
el('crash-file').onclick = () => action(() => api.showCrashReport());
api.onCrash(crash => {
  endWork(); status('crash', { code: crash.exitCode }, true);
  lastCrash = crash; el('crash-details').open = false; el('crash-copy').textContent = t('copyLog');
  renderCrash();
  if (!el('crash-dialog').open) el('crash-dialog').showModal();
  el('crash-again').focus();
});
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
  el('standby').checked = settings.standby; el('standby-card').hidden = !settings.standbyPossible;
  el('ram').value = settings.ramMb; el('ram').max = settings.maximumMemoryMb; el('ram-range').max = settings.maximumMemoryMb; el('jvm-args').value = settings.customJvmArgs;
  el('microsoft').hidden = !config.auth.microsoft; el('username-field').hidden = !config.auth.offline;
  for (const [id, url] of [['discord', config.branding.discordUrl], ['website', config.branding.websiteUrl]]) if (url && /^https?:\/\//.test(url)) { el(id).href = url; el(id).hidden = false; }
  void refreshProgress(); void refreshPackSettings(); void refreshMaps();
  await refreshCloud();
  el('logs').textContent = await api.getLastLog();
  updateMemory(); updateButtons();
  void refreshPack(true).then(expectPlayer);
  void api.checkProgramUpdate().then(setProgramUpdate).catch(() => setProgramUpdate({ state: 'failed' }));
});

/* Gamepad, for the Steam Deck: stick or cross to move, A to press, B to go back, L1 and R1 to change page. */
const pressed = new Set();
let nextMove = 0;
const reachable = () => [...document.querySelectorAll('button, a[href], input, select, textarea, summary')]
  .filter(node => !node.disabled && node.checkVisibility() && (!el('crash-dialog').open || el('crash-dialog').contains(node)) && !node.closest('.titlebar .language-switch, .window-controls'));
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
    if (node === current || (y && node.closest('nav') !== current.closest('nav'))) continue;
    const to = node.getBoundingClientRect();
    const ahead = x ? (to.x + to.width / 2 - from.x - from.width / 2) * x : (to.y + to.height / 2 - from.y - from.height / 2) * y;
    if (ahead <= 4) continue;
    const along = x ? gap(from.left, from.right, to.left, to.right) : gap(from.top, from.bottom, to.top, to.bottom);
    const aside = x ? gap(from.top, from.bottom, to.top, to.bottom) * 4 : gap(from.left, from.right, to.left, to.right) * .1;
    if (along + aside < score) { score = along + aside; best = node; }
  }
  if (best) { best.focus({ preventScroll: Boolean(best.dataset.step) }); if (!best.dataset.step) best.scrollIntoView({ block: 'center' }); }
}
function press(button) {
  const node = document.activeElement;
  if (button === 0) {
    if (node.matches?.('input:not([type=checkbox], [type=range]), textarea')) void api.openKeyboard();
    else if (node === document.body) moveFocus(0, 0); else node.click();
  } else if (button === 1) { const sheet = document.querySelector('.quest-sheet .sheet-close'); if (el('crash-dialog').open) el('crash-dialog').close(); else if (sheet?.checkVisibility()) sheet.click(); else { tab('home'); node.blur(); } }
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
  if (x && range.type === 'range') { range.valueAsNumber += x * (range.id === 'ram-range' ? 512 : Number(range.step)); range.dispatchEvent(new Event('input')); range.dispatchEvent(new Event('change')); }
  else if (x) moveFocus(x, 0); else moveFocus(0, y);
}
window.addEventListener('gamepadconnected', () => requestAnimationFrame(readGamepads), { once: true });
