import { app, BrowserWindow, clipboard, ipcMain, Menu, powerMonitor, shell } from 'electron';
import { randomUUID } from 'node:crypto';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { z } from 'zod';
import { AuthProfile, InstanceManifestV2, LauncherConfigV2, LauncherConfigV2Schema, LauncherPresentationSchema } from '@packpanel/protocol';
import {
  MinecraftEngine,
  createOfflineProfile,
  parseJvmArguments,
  MicrosoftAuthenticator,
  DeviceCodeResponse,
  InstanceSynchronizer
} from '@packpanel/engine';
import { PlayerCloud } from './player-cloud';
import { GameMaps, TileRequestSchema } from './game-map';
import { Integrations } from './integrations';
import { PackSettingsStore } from './pack-settings';
import { planMemory } from './memory';
import { packSupportsStandby, Standby, standbyPossible } from './standby';
import { packSummarySchema, redactDiagnostics, summarizePack } from './player-state';
import { downloadLauncherUpgrade, installLauncherUpgrade, installedWindowsRoot, type LauncherUpdateState } from './launcher-updater';
import { applyIdentity, maintainShortcuts, nameProgram, refreshIcon, setShortcut, settleAppImage, shortcuts, type DesktopIdentity } from './desktop-integration';
import { inGameMode, openSteamKeyboard } from './steam';
import { confirmNativeUpgrade, downloadNativeUpgrade, installNativeUpgrade } from './native-upgrade';

let mainWindow: BrowserWindow | null = null;
let currentProfile: AuthProfile | null = null;
let msAuthSession: { auth: MicrosoftAuthenticator; deviceCode: DeviceCodeResponse } | null = null;

// Determine game directory in user data
const customUserData = app.commandLine.getSwitchValue('user-data-dir');
if (customUserData) app.setPath('userData', path.resolve(customUserData));
const dataDir = path.join(app.getPath('userData'), 'game');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const newEngine = () => new MinecraftEngine({ baseDir: dataDir });
/** The one the player sees. A game started ahead brings its own. */
let engine = newEngine();
let launchInProgress = false;
let upgrading = false;
let configuringBackup = false;
let quitAfterGame = false;
let preparedUpgrade: Awaited<ReturnType<typeof downloadLauncherUpgrade>>;
let preparedNativeUpgrade: Awaited<ReturnType<typeof downloadNativeUpgrade>>;
let updateCheck: Promise<LauncherUpdateState> | undefined;
const settingsPath = path.join(app.getPath('userData'), 'settings.json');
const settingsSchema = z.object({ ramMb: z.number().int().min(1024).max(65536), automaticMemory: z.boolean().optional(), customJvmArgs: z.string().max(8192).default(''), standby: z.boolean().default(true) });
const totalMemoryMb = Math.floor(os.totalmem() / 1024 / 1024);
const maximumMemoryMb = Math.min(65536, Math.max(1024, totalMemoryMb));
const memoryPlan = (recommendedMb = readInstalledPack()?.recommendedMemoryMb) => planMemory(recommendedMb, totalMemoryMb);
function readSettings() {
  try {
    const settings = settingsSchema.parse(JSON.parse(fs.readFileSync(settingsPath, 'utf8')));
    // Older launchers saved their 4 GB default on every launch, so that amount is not a choice.
    const automaticMemory = settings.automaticMemory ?? settings.ramMb === Math.min(4096, maximumMemoryMb);
    return { ...settings, automaticMemory, ramMb: automaticMemory ? memoryPlan().automaticMb : Math.min(settings.ramMb, maximumMemoryMb) };
  } catch { return { ramMb: memoryPlan().automaticMb, automaticMemory: true, customJvmArgs: '', standby: true }; }
}
function configuredInstance(config = loadLauncherConfig()) {
  const instance = config.instances.find(instance => instance.isDefault) || config.instances[0];
  if (!instance || !/^[a-z0-9_-]+$/.test(instance.slug)) throw new Error('Instance du launcher absente ou invalide.');
  return instance;
}
function instanceDirectory() { return path.join(dataDir, 'instances', configuredInstance().slug); }
function playerDirectory() { return path.join(app.getPath('userData'), 'packs', configuredInstance().id); }
function writePlayerFile(name: string, content: string) {
  const directory = playerDirectory();
  const filename = path.join(directory, name);
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  fs.writeFileSync(filename + '.tmp', content, { mode: 0o600 });
  fs.renameSync(filename + '.tmp', filename);
}
function readPlayerFile(name: string) {
  try { return fs.readFileSync(path.join(playerDirectory(), name), 'utf8'); }
  catch { return ''; }
}
function identity(title?: string): DesktopIdentity {
  let known = title;
  try { known ??= LauncherPresentationSchema.parse(JSON.parse(readPlayerFile('launcher-presentation.json'))).branding.title; }
  catch { /* The title given at installation is used until the first connection. */ }
  return { instanceId: configuredInstance().id, title: known ?? loadLauncherConfig().branding.title, playerDirectory: playerDirectory() };
}
try { nameProgram(identity()); }
catch (error) { console.warn('Could not name the program', error); }
function dressWindow(title?: string) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try { applyIdentity(mainWindow, identity(title)); }
  catch (error) { console.warn('Could not apply the launcher icon', error); }
}

function readInstalledPack() {
  try { return packSummarySchema.parse(JSON.parse(readPlayerFile('installed.json'))); }
  catch { return null; /* The first preparation will record the installed version. */ }
}
const optionalChoicesSchema = z.record(z.boolean());
function readOptionalChoices(): Record<string, boolean> {
  try { return optionalChoicesSchema.parse(JSON.parse(readPlayerFile('optional-files.json'))); }
  catch { return {}; }
}

function playerCloud() {
  return new PlayerCloud(configuredInstance(),
    () => readPlayerFile('player-cloud.json'),
    content => writePlayerFile('player-cloud.json', content));
}

function integrations() {
  return new Integrations(configuredInstance(), { read: readPlayerFile, write: writePlayerFile });
}
/** Following the progress is a comfort: a failure here must not stop the game. */
function integrationArguments() {
  try { return integrations().javaArguments(); }
  catch (error) { recordLog(`Integrations: ${String(error)}`); return []; }
}

let gameSession: { id: string; player: string; token: string; played?: boolean; saveOptions?: () => Promise<void> } | undefined;

function reportCloudIssue() {
  recordLog('PackPanel: Minecraft options could not be synchronized.');
  mainWindow?.webContents.send('launcher:cloudIssue');
}

/** True once the panel has the log of this game. */
async function finishGame(exitCode: number) {
  let reported = false;
  const session = gameSession;
  gameSession = undefined;
  if (session?.played) {
    const cloud = playerCloud();
    const log = liveLog.split('\n').filter(line => !/\[(?:CHAT|WHISPER)\]/i.test(line)).join('\n').slice(-30_000);
    await Promise.all([
      session.saveOptions?.().catch(reportCloudIssue),
      cloud.sendLog({ id: session.id, player: session.player, exitCode, log }).then(sent => { reported = sent; })
        .catch(() => recordLog('PackPanel: Minecraft diagnostics could not be sent.'))
    ]);
  }
  launchInProgress = false;
  flushLog();
  if (quitAfterGame && !mainWindow) app.quit();
  return reported;
}

let liveLog = '';
let logTimer: ReturnType<typeof setTimeout> | undefined;
function flushLog() {
  clearTimeout(logTimer);
  logTimer = undefined;
  if (!liveLog) return;
  try { writePlayerFile('last-launch.log', liveLog); }
  catch (error) { console.warn('Could not save launcher diagnostics', error); }
}
function recordLog(line: string) {
  const token = gameSession?.token;
  const cleaned = redactDiagnostics(token && token.length > 12 ? line.split(token).join('[redacted]') : line, os.homedir());
  liveLog = `${liveLog}${cleaned}\n`.slice(-60_000);
  mainWindow?.webContents.send('launcher:log', cleaned);
  logTimer ??= setTimeout(flushLog, 1000);
  logTimer.unref();
}
function beginPreparation() {
  if (launchInProgress || upgrading || configuringBackup) throw new Error('Une instance est déjà en cours de lancement ou d’exécution.');
  launchInProgress = true;
  liveLog = '';
  recordLog(new Date().toISOString());
}
let crashFile: string | null = null;
/** A game still hidden keeps its messages for itself. */
function listen(from: MinecraftEngine) {
  from.on('log', line => { if (from === engine) recordLog(line); });
  from.on('packReady', (manifest: InstanceManifestV2) => {
    if (from !== engine) return;
    const pack = summarizePack(manifest);
    try { writePlayerFile('installed.json', JSON.stringify(pack)); }
    catch (error) { recordLog(String(error)); }
    mainWindow?.webContents.send('launcher:packReady', pack, memoryPlan(pack.recommendedMemoryMb));
  });
  from.on('progress', event => {
    if (from !== engine) return;
    if (event.step === 'launching' && gameSession) gameSession.played = true;
    mainWindow?.webContents.send('launcher:progress', event);
  });
  from.on('exit', async () => {
    if (from !== engine) return;
    await finishGame(0);
    mainWindow?.webContents.send('launcher:progress', { step: 'stopped', progress: 0, message: 'Minecraft est arrêté.' });
  });
  from.on('crash', async ({ exitCode, crashReport, reportFile, diagnosis }) => {
    if (from !== engine) return;
    crashFile = reportFile;
    // The verdict comes last: the panel keeps the end of the log.
    recordLog(`${crashReport ? `${crashReport}\n` : ''}Minecraft (${exitCode}) ${diagnosis.kind}${diagnosis.mods.length ? ` · ${diagnosis.mods.join(', ')}` : ''} · ${diagnosis.detail}`);
    const reported = await finishGame(exitCode);
    if (!mainWindow) return;
    mainWindow.webContents.send('launcher:crash', { exitCode, ...diagnosis, detail: redactDiagnostics(diagnosis.detail, os.homedir()), hasReport: Boolean(crashFile), reported });
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
  });
  from.on('error', error => { if (from === engine) recordLog(error.message); });
  return from;
}
listen(engine);

// Embedded or cached launcher configuration
function loadLauncherConfig(): LauncherConfigV2 {
  const resourcesPath = (process as any).resourcesPath || app.getAppPath();
  const embeddedConfigPath = path.join(resourcesPath, 'launcher-config.json');
  const appConfigPath = path.join(app.getAppPath(), 'launcher-config.json');
  for (const configPath of [embeddedConfigPath, appConfigPath]) {
    if (fs.existsSync(configPath)) {
      return LauncherConfigV2Schema.parse(JSON.parse(fs.readFileSync(configPath, 'utf8')));
    }
  }

  throw new Error('Configuration du launcher absente du package téléchargé.');
}

function createWindow() {
  const preloadPath = path.join(__dirname, '../preload/index.js');

  mainWindow = new BrowserWindow({
    width: 1120,
    height: 720,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#0a0a0b',
    // macOS keeps its own window buttons. Elsewhere the page draws them.
    ...(process.platform === 'darwin' ? { titleBarStyle: 'hidden' as const, trafficLightPosition: { x: 18, y: 16 } } : { frame: false }),
    show: false,
    fullscreen: inGameMode,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: preloadPath,
      // A Steam Deck shows the same page on a screen of 7 inches.
      zoomFactor: inGameMode ? 1.15 : 1,
      additionalArguments: inGameMode ? ['--packpanel-game-mode'] : []
    }
  });
  dressWindow();
  mainWindow.once('ready-to-show', () => {
    const nativeToken = app.commandLine.getSwitchValue('packpanel-native-health');
    if (nativeToken) {
      try { confirmNativeUpgrade(playerDirectory(), nativeToken); }
      catch (error) { console.error(error); app.exit(1); return; }
    }
    const token = app.commandLine.getSwitchValue('packpanel-update-health');
    if (token) {
      try {
        const root = installedWindowsRoot(configuredInstance().id, process.execPath);
        if (!root || !/^[a-f0-9-]{36}$/i.test(token) || fs.readFileSync(path.join(root, 'upgrade.pending'), 'utf8') !== token) {
          throw new Error('Invalid launcher upgrade handoff');
        }
        fs.writeFileSync(path.join(root, `upgrade-ready-${token}`), 'ready', { flag: 'wx' });
      } catch (error) {
        console.error(error);
        app.exit(1);
        return;
      }
    }
    mainWindow?.show();
  });
  const notifyWindowState = () => mainWindow?.webContents.send('launcher:windowState', { maximized: mainWindow.isMaximized() });
  mainWindow.on('maximize', notifyWindowState);
  mainWindow.on('unmaximize', notifyWindowState);
  mainWindow.on('focus', () => standby.woken());
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', event => event.preventDefault());

  // Load renderer
  const isDev = process.env.NODE_ENV === 'development';
  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    const htmlPath = path.join(__dirname, '../renderer/index.html');
    if (fs.existsSync(htmlPath)) {
      mainWindow.loadFile(htmlPath);
    } else {
      throw new Error('Launcher page missing');
    }
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// ---------------- IPC Handlers ----------------

ipcMain.handle('launcher:getWindowState', () => ({ maximized: mainWindow?.isMaximized() || false }));
ipcMain.handle('launcher:windowControl', (event, action: unknown) => {
  if (!mainWindow || event.sender !== mainWindow.webContents) return;
  if (action === 'minimize') mainWindow.minimize();
  else if (action === 'maximize') {
    if (mainWindow.isMaximized()) mainWindow.unmaximize(); else mainWindow.maximize();
  } else if (action === 'close') mainWindow.close();
});

ipcMain.handle('launcher:getConfig', async () => {
  const config = loadLauncherConfig();
  const instance = configuredInstance(config);
  function parsePresentation(data: unknown) {
    const presentation = LauncherPresentationSchema.safeParse(data);
    return presentation.success && presentation.data.launcherId === config.launcherId &&
      presentation.data.instanceId === instance.id ? presentation.data : null;
  }

  let presentation = null;
  try {
    const url = new URL(`/play-api/${encodeURIComponent(instance.slug)}/launcher`, instance.manifestUrl);
    if (url.protocol === 'https:' || url.protocol === 'http:') {
      const response = await fetch(url, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(3500) });
      if (response.ok) presentation = parsePresentation(await response.json());
    }
  } catch { /* The embedded or last fetched presentation is usable offline. */ }
  if (presentation) {
    try { writePlayerFile('launcher-presentation.json', JSON.stringify(presentation)); }
    catch { /* A cache write failure does not affect the current window. */ }
  } else {
    try { presentation = parsePresentation(JSON.parse(readPlayerFile('launcher-presentation.json'))); }
    catch { /* There may be no cached presentation yet. */ }
  }
  if (!presentation) return config;
  const title = presentation.branding.title;
  dressWindow(title);
  void refreshIcon(identity(title), new URL(`/play-api/${encodeURIComponent(instance.slug)}/icon`, instance.manifestUrl).href)
    .then(changed => { if (changed) dressWindow(title); })
    .catch(() => { /* The current icon stays. */ });

  return {
    ...config,
    branding: presentation.branding,
    instances: config.instances.map(item => item.id === instance.id
      ? { ...item, name: presentation.instanceName }
      : item)
  };
});
ipcMain.handle('launcher:getSettings', async () => ({ ...readSettings(), gameDirectory: instanceDirectory(), maximumMemoryMb, memory: memoryPlan(), standbyPossible: standbyPossible(computer()) }));
ipcMain.handle('launcher:saveSettings', async (_event: any, settings: unknown) => {
  const parsed = settingsSchema.parse(settings), before = JSON.stringify(readSettings());
  if (parsed.ramMb > maximumMemoryMb) throw new Error('Allocation mémoire invalide.');
  parseJvmArguments(parsed.customJvmArgs);
  fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
  const temporary = settingsPath + '.tmp';
  fs.writeFileSync(temporary, JSON.stringify(parsed), { mode: 0o600 });
  fs.renameSync(temporary, settingsPath);
  if (JSON.stringify(readSettings()) !== before && !launchInProgress) { void standby.drop(); standby.schedule(AFTER_CHANGE_MS); }
  return parsed;
});
ipcMain.handle('launcher:getShortcuts', () => shortcuts(identity()));
ipcMain.handle('launcher:setShortcut', async (_event, kind: unknown, enabled: unknown) => {
  await setShortcut(identity(), z.enum(['desktop', 'menu', 'steam']).parse(kind), z.boolean().parse(enabled));
  return shortcuts(identity());
});
ipcMain.handle('launcher:openKeyboard', () => openSteamKeyboard());
ipcMain.handle('launcher:openGameDirectory', async () => {
  const directory = instanceDirectory();
  fs.mkdirSync(directory, { recursive: true });
  const error = await shell.openPath(directory);
  if (error) throw new Error(error);
});

ipcMain.handle('launcher:getPackStatus', async () => {
  const instance = configuredInstance();
  const installed = readInstalledPack();
  const latest = await InstanceSynchronizer.fetchManifest(instance.manifestUrl, AbortSignal.timeout(8000))
    .catch(() => null);
  let optionalFiles: Array<{ path: string; enabled: boolean }> = [];
  if (latest) {
    try { optionalFiles = new InstanceSynchronizer(instanceDirectory()).listOptionalFiles(latest, readOptionalChoices()); }
    catch { /* An invalid path will be reported during preparation. */ }
  }
  const memory = memoryPlan(latest ? latest.java?.recommendedMemoryMb : installed?.recommendedMemoryMb);
  return { installed, latest: latest ? summarizePack(latest) : null, optionalFiles, memory };
});
ipcMain.handle('launcher:setOptionalFile', async (_event, value: unknown) => {
  if (launchInProgress) throw new Error('Une instance est déjà en cours de lancement ou d’exécution.');
  const choice = z.object({ path: z.string().min(1).max(512), enabled: z.boolean() }).parse(value);
  const choices = { ...readOptionalChoices(), [choice.path]: choice.enabled };
  await withoutStandby(() => writePlayerFile('optional-files.json', JSON.stringify(choices)));
});
ipcMain.handle('launcher:prepareInstance', async () => {
  const target = configuredInstance();
  beginPreparation();
  try {
    await standby.drop();
    await engine.prepareInstance({ manifestUrl: target.manifestUrl, gameDir: instanceDirectory(), optionalFiles: readOptionalChoices() });
  } catch (error) {
    recordLog(String(error));
    throw error;
  } finally {
    launchInProgress = false;
    standby.schedule(3000);
    flushLog();
    if (quitAfterGame && !mainWindow) app.quit();
  }
});
ipcMain.handle('launcher:getIntegrations', () => integrations().load());
ipcMain.handle('launcher:getIntegrationPage', (_event, key: unknown, part: unknown) => integrations().page(key, part));
const packSettings = () => new PackSettingsStore(instanceDirectory());
/** The card's name only serves to pick an advice, and stays on this computer. */
let cardName: Promise<string> | undefined;
function card() {
  return cardName ??= app.getGPUInfo('complete').then(info => {
    const { auxAttributes, gpuDevice } = info as { auxAttributes?: { glRenderer?: string }; gpuDevice?: Array<{ active?: boolean; deviceString?: string }> };
    return auxAttributes?.glRenderer || gpuDevice?.find(device => device.active)?.deviceString || '';
  }).catch(() => '');
}
const gameMaps = new GameMaps(instanceDirectory);
ipcMain.handle('launcher:getMaps', () => gameMaps.list());
ipcMain.handle('launcher:getMapTile', (_event, value: unknown) => gameMaps.tile(TileRequestSchema.parse(value)));
ipcMain.handle('launcher:getPackSettings', async () => {
  const machine = { memoryMb: totalMemoryMb, threads: os.cpus().length, card: await card() };
  return { ...packSettings().view(machine), running: launchInProgress, installed: !!readInstalledPack() };
});
ipcMain.handle('launcher:setPackSetting', (_event, id: unknown, value: unknown) => {
  // The game writes the same files when it closes, and would undo the change.
  if (launchInProgress) throw new Error('Une instance est déjà en cours de lancement ou d’exécution.');
  return withoutStandby(() => packSettings().set(z.string().max(64).parse(id), z.string().max(400).parse(value)));
});
ipcMain.handle('launcher:repairPackSettings', () => {
  if (launchInProgress) throw new Error('Une instance est déjà en cours de lancement ou d’exécution.');
  return withoutStandby(() => packSettings().repair());
});
ipcMain.handle('launcher:getCloudSettings', () => playerCloud().settings());
ipcMain.handle('launcher:configureBackup', async (_event, value: unknown) => {
  if (launchInProgress || configuringBackup) throw new Error('Fermez Minecraft avant de modifier la sauvegarde.');
  configuringBackup = true;
  try { await withoutStandby(() => playerCloud().configureBackup(z.string().max(100).optional().parse(value))); }
  finally { configuringBackup = false; }
});
ipcMain.handle('launcher:copyBackupKey', () => {
  const key = playerCloud().copyKey();
  if (!key) return false;
  clipboard.writeText(key);
  return true;
});
ipcMain.handle('launcher:setShareLogs', (_event, value: unknown) => {
  playerCloud().setShareLogs(z.boolean().parse(value));
});
ipcMain.handle('launcher:getLastLog', async () => liveLog || readPlayerFile('last-launch.log'));
ipcMain.handle('launcher:showCrashReport', () => { if (crashFile && fs.existsSync(crashFile)) shell.showItemInFolder(crashFile); });
ipcMain.handle('launcher:copyDiagnostics', async () => {
  const log = liveLog || readPlayerFile('last-launch.log');
  if (!log) return false;
  clipboard.writeText(redactDiagnostics(log, os.homedir()));
  return true;
});
ipcMain.handle('launcher:copyServerAddress', async (_event, value: unknown) => {
  const address = z.string().min(1).max(255).regex(/^[a-zA-Z0-9_.:\-\[\]]+$/).parse(value);
  clipboard.writeText(address);
});

ipcMain.handle('launcher:loginOffline', async (_event: any, username: string) => {
  if (!loadLauncherConfig().auth.offline) throw new Error('Connexion hors ligne désactivée.');
  const profile = createOfflineProfile(username);
  currentProfile = profile;
  return profile;
});

ipcMain.handle('launcher:startMicrosoftLogin', async () => {
  if (!loadLauncherConfig().auth.microsoft) throw new Error('Connexion Microsoft désactivée.');
  const auth = new MicrosoftAuthenticator();
  const deviceCode = await auth.startDeviceCodeFlow();
  msAuthSession = { auth, deviceCode };

  return {
    userCode: deviceCode.user_code,
    verificationUri: deviceCode.verification_uri,
    expiresIn: deviceCode.expires_in
  };
});

ipcMain.handle('launcher:completeMicrosoftLogin', async () => {
  if (!msAuthSession) {
    throw new Error('Aucune session d\'authentification Microsoft en cours.');
  }

  const { auth, deviceCode } = msAuthSession;
  const msToken = await auth.pollForToken(deviceCode.device_code, deviceCode.interval || 5);
  const profile = await auth.loginWithMicrosoftToken(msToken);
  currentProfile = profile;
  msAuthSession = null;

  return profile;
});

/** How the game starts with the current settings, now or ahead of the click. */
function launchOptions(profile: AuthProfile) {
  const settings = readSettings();
  return {
    manifestUrl: configuredInstance().manifestUrl,
    gameDir: instanceDirectory(),
    profile,
    optionalFiles: readOptionalChoices(),
    // The release about to start may recommend another amount than the one shown.
    maxMemoryMb: settings.automaticMemory ? (recommendedMb?: number) => planMemory(recommendedMb, totalMemoryMb).automaticMb : settings.ramMb,
    customJvmArgs: [...parseJvmArguments(settings.customJvmArgs), ...integrationArguments()]
  };
}
const launchKey = (profile: AuthProfile) => JSON.stringify([launchOptions(profile), readSettings().ramMb]);
const prepareOptions = () => playerCloud().prepareOptions(instanceDirectory()).catch(() => { reportCloudIssue(); return undefined; });

/** The player the launcher will start the game for, as far as it knows before the click. */
let expectedPlayer = '';
function expectedProfile() {
  if (!loadLauncherConfig().auth.offline) return currentProfile;
  return /^[a-zA-Z0-9_]{3,16}$/.test(expectedPlayer) ? createOfflineProfile(expectedPlayer) : null;
}
const computer = () => ({ platform: process.platform, totalMb: totalMemoryMb, freeMb: Math.floor(os.freemem() / 1024 / 1024), onBattery: powerMonitor.isOnBatteryPower() });
const standby = new Standby({
  engine: () => listen(newEngine()),
  computer,
  failed: log => { try { writePlayerFile('standby.log', redactDiagnostics(log.join('\n'), os.homedir())); } catch { /* Only a trace. */ } },
  plan: async () => {
    const profile = expectedProfile(), idle = () => !launchInProgress && !upgrading && !configuringBackup;
    if (!profile || !idle() || !readSettings().standby || !standbyPossible(computer())) return undefined;
    // Two launchers share the same game folder: only the first one may hold a game.
    if (!app.requestSingleInstanceLock()) return undefined;
    const manifest = await InstanceSynchronizer.fetchManifest(configuredInstance().manifestUrl, AbortSignal.timeout(8000));
    // A new release is downloaded when the player asks for it, in plain sight.
    if (!idle() || !packSupportsStandby(manifest) || readInstalledPack()?.updatedAt !== manifest.updatedAt) return undefined;
    const options = launchOptions(profile);
    return {
      key: launchKey(profile), manifest,
      heapMb: typeof options.maxMemoryMb === 'function' ? options.maxMemoryMb(manifest.java?.recommendedMemoryMb) : options.maxMemoryMb,
      start: (from, game) => from.launchInstance({ ...options, standby: true, beforeLaunch: async () => { game.saveOptions = await prepareOptions(); } })
    };
  }
});
app.on('second-instance', () => void standby.drop());
/** Long enough for a player going through the settings, who would otherwise start a game at each change. */
const AFTER_CHANGE_MS = 20_000;
/** The hidden game holds the files of the pack: it leaves before anything touches them. */
async function withoutStandby<T>(change: () => T | Promise<T>): Promise<T> {
  await standby.drop();
  try { return await change(); }
  finally { standby.schedule(AFTER_CHANGE_MS); }
}
ipcMain.handle('launcher:expectPlayer', (_event, name: unknown) => {
  const player = z.string().max(64).parse(name);
  const known = player === expectedPlayer && standby.waiting;
  expectedPlayer = player;
  if (!known && !launchInProgress) { void standby.drop(); standby.schedule(2000); }
});

ipcMain.handle('launcher:launchInstance', async (_event: any, options: {
  instanceId?: string;
  ramMb?: number;
  customJavaPath?: string;
}) => {
  if (launchInProgress) throw new Error('Une instance est déjà en cours de lancement ou d’exécution.');
  if (!currentProfile) {
    throw new Error('Veuillez vous connecter avant de lancer le jeu.');
  }

  const targetInstance = configuredInstance();
  if (options.instanceId && options.instanceId !== targetInstance.id) {
    throw new Error('Aucune instance Minecraft configurée dans ce launcher.');
  }
  if (!/^[a-z0-9_-]+$/.test(targetInstance.slug)) throw new Error('Identifiant d’instance invalide.');
  if (options.ramMb !== undefined && (!Number.isInteger(options.ramMb) || options.ramMb < 1024 || options.ramMb > maximumMemoryMb)) throw new Error('Allocation mémoire invalide.');

  fs.mkdirSync(instanceDirectory(), { recursive: true });

  beginPreparation();
  const session: NonNullable<typeof gameSession> = {
    id: randomUUID(), player: currentProfile.name, token: currentProfile.accessToken
  };
  gameSession = session;
  try {
    const ready = options.ramMb || options.customJavaPath ? (await standby.drop(), undefined)
      : await standby.take(launchKey(currentProfile), () => InstanceSynchronizer.fetchManifest(targetInstance.manifestUrl, AbortSignal.timeout(4000)));
    if (ready) {
      engine = ready.engine;
      for (const line of ready.log) recordLog(line);
      session.played = ready.launched;
      session.saveOptions = async () => ready.saveOptions?.();
      engine.show();
      if (ready.progress) mainWindow?.webContents.send('launcher:progress', ready.progress);
      await ready.starting;
      return;
    }
    await engine.launchInstance({
      ...launchOptions(currentProfile),
      ...(options.customJavaPath ? { customJavaPath: options.customJavaPath } : {}),
      ...(options.ramMb ? { maxMemoryMb: options.ramMb } : {}),
      beforeLaunch: async () => { session.saveOptions = await prepareOptions(); }
    });
  } catch (error) {
    recordLog(String(error));
    await finishGame(-1);
    throw error;
  }
});

ipcMain.handle('launcher:stopInstance', async () => {
  await engine.stopInstance();
});

ipcMain.handle('launcher:checkProgramUpdate', async (): Promise<LauncherUpdateState> => {
  if (preparedUpgrade || preparedNativeUpgrade) return { state: 'ready' };
  if (updateCheck) return updateCheck;
  const instance = configuredInstance();
  const report = (state: LauncherUpdateState) => mainWindow?.webContents.send('launcher:programUpdate', state);
  updateCheck = (async () => {
    if (process.platform === 'win32') {
      const root = installedWindowsRoot(instance.id, process.execPath);
      if (root && fs.existsSync(path.join(root, 'app', 'resources', 'app', 'launcher-runtime.json'))) {
        preparedUpgrade = await downloadLauncherUpgrade(root, report);
      }
    } else {
      preparedNativeUpgrade = await downloadNativeUpgrade(app.getAppPath(), playerDirectory(), instance, report);
    }
    return { state: preparedUpgrade || preparedNativeUpgrade ? 'ready' : 'idle' } as const;
  })()
    .catch(error => { recordLog(`Launcher update: ${error.message}`); return { state: 'failed' } as const; })
    .finally(() => { updateCheck = undefined; });
  return updateCheck;
});

ipcMain.handle('launcher:applyProgramUpdate', async () => {
  if (launchInProgress || upgrading || (!preparedUpgrade && !preparedNativeUpgrade)) throw new Error('Fermez Minecraft avant de mettre à jour le launcher.');
  upgrading = true;
  try {
    await standby.drop();
    const userData = customUserData ? app.getPath('userData') : '';
    if (preparedNativeUpgrade) {
      await installNativeUpgrade(preparedNativeUpgrade, playerDirectory(), userData);
    } else {
      const instanceId = configuredInstance().id;
      const root = installedWindowsRoot(instanceId, process.execPath);
      if (!root || !preparedUpgrade) throw new Error('Installation Windows introuvable.');
      await installLauncherUpgrade(root, instanceId, userData, preparedUpgrade);
    }
    app.quit();
  } catch (error) {
    upgrading = false;
    recordLog(`Launcher update: ${String(error)}`);
    throw error;
  }
});

// App lifecycle
app.whenReady().then(() => {
  // Without this menu, copy and paste do nothing on macOS.
  Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]) : null);
  try {
    if (process.platform === 'win32') app.setAppUserModelId(`com.packpanel.launcher.${configuredInstance().id}`);
    let sequence = 0;
    try { sequence = Number(JSON.parse(fs.readFileSync(path.join(app.getAppPath(), 'launcher-runtime.json'), 'utf8')).sequence) || 0; }
    catch { /* A sample launcher has no update channel. */ }
    if (settleAppImage(identity(), sequence)) { app.exit(0); return; }
    void maintainShortcuts(identity()).catch(error => recordLog(`Shortcuts: ${error.message}`));
  } catch (error) { console.warn('Could not set up the shortcuts', error); }
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform === 'darwin') return;
  if (launchInProgress) quitAfterGame = true;
  else app.quit();
});
app.on('before-quit', event => {
  if (launchInProgress) event.preventDefault();
  // A hidden game also leaves by itself once the launcher is gone.
  else void standby.drop();
  flushLog();
});
