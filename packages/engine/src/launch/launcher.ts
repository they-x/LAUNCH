import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn, ChildProcess } from 'child_process';
import { EventEmitter } from 'events';
import { createInterface } from 'node:readline';
import { AuthProfile, InstanceManifestV2 } from '@packpanel/protocol';
import { MojangVersionJson } from '../mojang/version.js';
import { evaluateRules } from '../utils/platform.js';
import { closeWindowsGame } from './windows-close.js';
import { diagnoseCrash } from './diagnosis.js';

/** The newest matching file written since `after`, first 60 KB. Nothing if there is none or it cannot be read. */
function latestText(directory: string, name: RegExp, after: number) {
  try {
    const newest = fs.readdirSync(directory, { withFileTypes: true })
      .filter(file => file.isFile() && name.test(file.name))
      .map(file => ({ file: path.join(directory, file.name), time: fs.statSync(path.join(directory, file.name)).mtimeMs }))
      .filter(({ time }) => time >= after)
      .sort((a, b) => b.time - a.time)[0];
    if (!newest) return undefined;
    const input = fs.openSync(newest.file, 'r');
    try {
      const buffer = Buffer.alloc(60_000);
      return { file: newest.file, text: buffer.toString('utf8', 0, fs.readSync(input, buffer, 0, buffer.length, 0)) };
    } finally { fs.closeSync(input); }
  } catch { return undefined; }
}

/** A pack whose game can wait hidden carries this argument. */
export const STANDBY_SUPPORTED = '-Dpackpanel.standby.supported=true';
/** Written by a hidden game once it reads what it is told. Before that, it can only be ended. */
const STANDBY_LISTENING = 'packpanel.standby.listening';
/** Written by a game that waited hidden, once its window is there. */
const STANDBY_SHOWN = 'packpanel.standby.shown';
/** Time given to a hidden game to leave on its own. */
const DISCARD_MS = 10_000;

export interface LaunchOptions {
  javaPath: string;
  gameDir: string;
  baseDir: string;
  versionData: MojangVersionJson;
  classpath: string[];
  clientJarPath: string;
  profile: AuthProfile;
  manifest?: InstanceManifestV2;
  minMemoryMb?: number;
  maxMemoryMb?: number;
  customJvmArgs?: string[];
  windowWidth?: number;
  windowHeight?: number;
  /** Starts hidden, at a low priority, and waits for `show`. */
  standby?: boolean;
}

export class MinecraftLauncher extends EventEmitter {
  private process: ChildProcess | null = null;
  private stopping = false;
  private shown = false;
  private listening = false;

  /**
   * Builds the complete list of JVM and Game arguments for launching Minecraft
   */
  buildArguments(options: LaunchOptions): { jvmArgs: string[]; gameArgs: string[]; mainClass: string } {
    const {
      gameDir,
      baseDir,
      versionData,
      classpath,
      clientJarPath,
      profile,
      manifest,
      minMemoryMb = 1024,
      maxMemoryMb = 4096,
      customJvmArgs = []
    } = options;

    const nativesDir = path.join(baseDir, 'natives', versionData.id);
    const assetsDir = path.join(baseDir, 'assets');
    const pathSeparator = process.platform === 'win32' ? ';' : ':';
    const fullClasspath = [...classpath, clientJarPath].join(pathSeparator);
    const serverAddress = manifest?.server?.address;
    const placeholders: Record<string, string> = {
      natives_directory: nativesDir, launcher_name: 'PackPanel', launcher_version: '2.0',
      classpath: fullClasspath, classpath_separator: pathSeparator, library_directory: path.join(baseDir, 'libraries'),
      auth_player_name: profile.name, version_name: versionData.id, game_directory: gameDir,
      assets_root: assetsDir, game_assets: path.join(assetsDir, 'virtual', 'legacy'), assets_index_name: versionData.assetIndex?.id || versionData.assets || 'legacy',
      auth_uuid: profile.id, auth_access_token: profile.accessToken, user_type: profile.userType === 'microsoft' ? 'msa' : 'legacy',
      version_type: 'PackPanel', user_properties: '{}', auth_xuid: '', clientid: '',
      resolution_width: String(options.windowWidth || 1280), resolution_height: String(options.windowHeight || 720),
      quickPlayMultiplayer: serverAddress ? serverAddress + (manifest?.server?.port ? ':' + manifest.server.port : '') : ''
    };
    const features = { has_custom_resolution: Boolean(options.windowWidth && options.windowHeight), is_quick_play_multiplayer: Boolean(serverAddress) };
    const substitute = (value: string) => value.replace(/\$\{([^}]+)\}/g, (match, key) => {
      if (placeholders[key] === undefined) throw new Error(`Argument Minecraft inconnu: ${match}`);
      return placeholders[key];
    });
    const expand = (args: NonNullable<MojangVersionJson['arguments']>['game'] = []) => args.flatMap(arg => {
      if (typeof arg === 'string') return [substitute(arg)];
      if (!evaluateRules(arg.rules, features)) return [];
      return (Array.isArray(arg.value) ? arg.value : [arg.value]).map(substitute);
    });

    // 1. JVM Arguments
    const jvmArgs: string[] = [
      `-Xms${Math.min(minMemoryMb, maxMemoryMb)}M`,
      `-Xmx${maxMemoryMb}M`,
      `-Djava.library.path=${nativesDir}`,
      `-Dminecraft.launcher.brand=PackPanel`,
      `-Dminecraft.launcher.version=2.0`
    ];

    // Add versionData JVM args if present
    jvmArgs.push(...expand(versionData.arguments?.jvm));

    // Add custom user / instance JVM args
    for (const customArg of customJvmArgs) {
      if (customArg && !/^-Xm[sx]/.test(customArg) && !jvmArgs.includes(customArg)) {
        jvmArgs.push(customArg);
      }
    }

    if (options.standby) jvmArgs.push('-Dpackpanel.standby=true');

    // Full Classpath
    if (!jvmArgs.includes('-cp') && !jvmArgs.includes('-classpath')) jvmArgs.push('-cp', fullClasspath);

    // 2. Main Class
    const mainClass = versionData.mainClass || 'net.minecraft.client.main.Main';

    // 3. Game Arguments
    const gameArgs: string[] = [];

    if (versionData.minecraftArguments) {
      // Legacy argument template (1.12 and earlier)
      const legacyArgs = versionData.minecraftArguments.split(' ').map(substitute);
      gameArgs.push(...legacyArgs);
    } else if (versionData.arguments?.game?.length) {
      gameArgs.push(...expand(versionData.arguments.game));
    } else {
      // Modern arguments
      gameArgs.push(
        '--username', profile.name,
        '--version', versionData.id,
        '--gameDir', gameDir,
        '--assetsDir', assetsDir,
        '--assetIndex', versionData.assetIndex?.id || versionData.assets || 'legacy',
        '--uuid', profile.id,
        '--accessToken', profile.accessToken,
        '--userType', profile.userType === 'microsoft' ? 'msa' : 'mojang',
        '--versionType', 'PackPanel'
      );
    }

    // Optional window dimensions
    if (options.windowWidth && options.windowHeight && !gameArgs.includes('--width')) {
      gameArgs.push('--width', String(options.windowWidth), '--height', String(options.windowHeight));
    }

    // Server quick-connect if specified in manifest
    if (serverAddress && !gameArgs.includes('--quickPlayMultiplayer')) {
      const modern = !versionData.minecraftArguments && !/^1\.(?:[0-9]|1[0-9])(?:\.|$)/.test(versionData.id);
      if (modern) gameArgs.push('--quickPlayMultiplayer', placeholders.quickPlayMultiplayer);
      else {
        const match = serverAddress.match(/^(.+):(\d+)$/);
        gameArgs.push('--server', match ? match[1] : serverAddress);
        const port = manifest?.server?.port || (match ? Number(match[2]) : undefined);
        if (port) gameArgs.push('--port', String(port));
      }
    }

    return { jvmArgs, gameArgs, mainClass };
  }

  /**
   * Launches Minecraft as a child process and attaches event listeners.
   */
  launch(options: LaunchOptions): ChildProcess {
    if (this.process) throw new Error('Une instance Minecraft est déjà en cours d’exécution.');
    const { jvmArgs, gameArgs, mainClass } = this.buildArguments(options);
    const fullArgs = [...jvmArgs, mainClass, ...gameArgs];

    this.emit('launching', { command: options.javaPath, args: fullArgs });

    const startedAt = Date.now();
    const proc = spawn(options.javaPath, fullArgs, {
      cwd: options.gameDir,
      stdio: ['pipe', 'pipe', 'pipe'],
      ...(options.standby ? { windowsHide: true } : {})
    });
    // A game that has just left can no longer read.
    proc.stdin?.on('error', () => {});

    this.process = proc;
    this.stopping = false;
    this.listening = false;
    if (options.standby) { if (this.shown) this.tell('show'); else this.pace(os.constants.priority.PRIORITY_BELOW_NORMAL); }
    const lastLines: string[] = [];

    for (const input of [proc.stdout, proc.stderr]) {
      createInterface({ input, crlfDelay: Infinity }).on('line', line => {
        // Chat is left out: a player could write the words of an error.
        if (!/\[(?:CHAT|WHISPER)\]/i.test(line) && lastLines.push(line) > 400) lastLines.shift();
        this.emit('log', line);
        if (options.standby && line.includes(STANDBY_LISTENING)) this.listening = true;
        if (options.standby && line.includes(STANDBY_SHOWN)) this.emit('shown');
      });
    }

    proc.on('error', (err) => {
      this.emit('error', err);
    });

    proc.on('close', (code, signal) => {
      this.process = null;
      if (!this.stopping && (code !== 0 || signal)) {
        const crashReport = latestText(path.join(options.gameDir, 'crash-reports'), /\.txt$/, startedAt);
        // The Java machine writes its own report when it falls itself, next to the game.
        const jvmReport = latestText(options.gameDir, /^hs_err_pid\d+\.log$/, startedAt);

        this.emit('crash', {
          exitCode: code ?? -1,
          signal,
          crashReport: crashReport?.text ?? null,
          reportFile: crashReport?.file ?? jvmReport?.file ?? null,
          diagnosis: diagnoseCrash({ crashReport: crashReport?.text, jvmReport: jvmReport?.text, log: lastLines.join('\n') })
        });
      } else {
        this.emit('exit', { exitCode: 0, signal });
      }
    });

    return proc;
  }

  private tell(word: 'show' | 'stop') { this.process?.stdin?.write(`${word}\n`); }
  private pace(priority: number) {
    try { if (this.process?.pid) os.setPriority(this.process.pid, priority); }
    catch { /* A comfort only. */ }
  }

  /** Shows a game started hidden, now or as soon as it starts. */
  show() {
    this.shown = true;
    this.pace(os.constants.priority.PRIORITY_NORMAL);
    this.tell('show');
  }

  /** Stops a game that nobody has seen. Nothing is open in it, so it may be ended if it does not answer. */
  async discard(): Promise<void> {
    const game = this.process;
    if (!game?.pid || game.exitCode !== null || game.signalCode !== null) return;
    this.stopping = true;
    const closed = new Promise<void>(resolve => game.once('close', () => resolve()));
    if (this.listening) this.tell('stop');
    const timer = setTimeout(() => game.kill('SIGKILL'), this.listening ? DISCARD_MS : 0);
    await closed;
    clearTimeout(timer);
  }

  async kill(): Promise<void> {
    const game = this.process;
    if (!game?.pid || game.exitCode !== null || game.signalCode !== null) return;

    if (process.platform === 'win32') {
      // Node terminates processes abruptly on Windows, even with SIGTERM.
      try {
        await closeWindowsGame(game.pid);
      } catch (error) {
        if (game.exitCode === null && game.signalCode === null) {
          throw new Error('PACKPANEL_STOP_UNAVAILABLE: Minecraft n’a pas répondu à la demande de fermeture.', { cause: error });
        }
      }
      return;
    }

    this.stopping = true;
    game.kill();
  }
}
