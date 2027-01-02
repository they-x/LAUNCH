import type { MinecraftEngine } from '@packpanel/engine';
import type { InstanceManifestV2 } from '@packpanel/protocol';
import { STANDBY_SUPPORTED } from '@packpanel/engine';

/** Below this, the computer needs the memory for something else than a game nobody asked for yet. */
const SMALLEST_COMPUTER_MB = 15_000;
/** What the game uses beside its Java memory, and what the rest of the computer keeps. */
const BESIDE_HEAP_MB = 4096;
const SCARCE_MB = 1536;
const IDLE_MS = 15 * 60_000;

export interface Computer { platform: string; totalMb: number; freeMb: number; onBattery: boolean }

/** Whether this computer could ever keep a game ready. */
export const standbyPossible = ({ platform, totalMb }: Pick<Computer, 'platform' | 'totalMb'>) => platform === 'win32' && totalMb >= SMALLEST_COMPUTER_MB;
const standbyFits = (computer: Computer, heapMb: number) => standbyPossible(computer) && !computer.onBattery && computer.freeMb >= heapMb + BESIDE_HEAP_MB;
export const packSupportsStandby = (manifest: InstanceManifestV2) => Boolean(manifest.java?.jvmArgs?.includes(STANDBY_SUPPORTED));

export interface StandbyPlan {
  /** Everything that changes how the game starts. A different key at the click means another game. */
  key: string;
  manifest: InstanceManifestV2;
  heapMb: number;
  start: (engine: MinecraftEngine, game: ReadyGame) => Promise<void>;
}
/** A game started before the click, still hidden. */
export interface ReadyGame {
  engine: MinecraftEngine;
  key: string;
  release: string;
  log: string[];
  progress?: unknown;
  launched: boolean;
  saveOptions?: () => Promise<void>;
  /** Settles once the game runs, or could not be started. */
  starting: Promise<void>;
}
interface StandbyHost {
  engine: () => MinecraftEngine;
  computer: () => Computer;
  /** Nothing if the launcher is busy, the player unknown or the option off. */
  plan: () => Promise<StandbyPlan | undefined>;
  failed: (log: string[]) => void;
}
export const releaseOf = (manifest: InstanceManifestV2) => `${manifest.releaseId ?? ''} ${manifest.updatedAt}`;

/**
 * Starts the game hidden while the player reads the launcher, so that the click only has to show it.
 * It never gets in the way: any doubt drops the hidden game, and the launcher starts one as it always did.
 */
export class Standby {
  private game: ReadyGame | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private watch: ReturnType<typeof setInterval> | undefined;
  private dropping: Promise<void> = Promise.resolve();
  private arming = false;
  private broken = false;
  private rested = false;
  private since = 0;
  /** Changes with every request, an older one that is still waiting then gives up. */
  private turn = 0;

  constructor(private readonly host: StandbyHost) {}

  get waiting() { return Boolean(this.game); }

  /** Starts a game in a while, unless something else happens first. */
  schedule(delayMs: number) {
    clearTimeout(this.timer);
    if (this.broken) return;
    this.timer = setTimeout(() => { void this.arm(); }, delayMs);
    this.timer.unref?.();
  }

  /** The player is back in front of the launcher after the game was dropped for lack of use. */
  woken() {
    this.since = Date.now();
    if (!this.rested) return;
    this.rested = false;
    this.schedule(3000);
  }

  private async arm() {
    if (this.game || this.arming || this.broken) return;
    this.arming = true;
    const turn = ++this.turn;
    try {
      await this.dropping;
      const plan = await this.host.plan();
      if (!plan || turn !== this.turn || !packSupportsStandby(plan.manifest) || !standbyFits(this.host.computer(), plan.heapMb)) return;
      const engine = this.host.engine();
      const game: ReadyGame = { engine, key: plan.key, release: releaseOf(plan.manifest), log: [], launched: false, starting: Promise.resolve() };
      const mine = () => this.game === game;
      engine.on('log', line => { if (mine() && game.log.push(line) > 600) game.log.shift(); });
      engine.on('progress', event => { if (mine()) { game.progress = event; game.launched ||= event.step === 'launching'; } });
      // Whatever the reason, a game that left on its own is not tried again before the next opening.
      const gone = () => { if (!mine()) return; this.forget(); this.broken = true; this.host.failed(game.log); };
      engine.on('exit', gone); engine.on('crash', gone);
      engine.on('error', error => { if (mine()) { game.log.push(String(error)); gone(); } });
      this.game = game;
      this.since = Date.now();
      this.watch = setInterval(() => this.look(), 30_000);
      this.watch.unref?.();
      game.starting = plan.start(engine, game);
      game.starting.catch(error => { if (mine()) { game.log.push(String(error)); gone(); } });
    } catch { /* No network, no file: the click will say so. */ }
    finally { this.arming = false; }
  }

  private look() {
    const { freeMb, onBattery } = this.host.computer();
    if (Date.now() - this.since < IDLE_MS && freeMb >= SCARCE_MB && !onBattery) return;
    this.rested = true;
    void this.drop();
  }

  private forget() {
    clearInterval(this.watch);
    this.game = undefined;
  }

  /** Gives the hidden game to the caller if it is the one the player asks for. Any other is stopped first. */
  async take(key: string, latest: () => Promise<InstanceManifestV2 | null>): Promise<ReadyGame | undefined> {
    clearTimeout(this.timer);
    this.turn++;
    const game = this.game;
    if (game?.key === key) {
      // Without an answer from the panel, the files checked a moment ago are still the right ones.
      const manifest = await latest().catch(() => null);
      if (this.game === game && (!manifest || releaseOf(manifest) === game.release)) {
        this.forget();
        return game;
      }
    }
    await this.drop();
    return undefined;
  }

  /** Stops the hidden game and waits until its files are free. */
  drop(): Promise<void> {
    clearTimeout(this.timer);
    this.turn++;
    const game = this.game;
    if (!game) return this.dropping;
    this.forget();
    return this.dropping = game.engine.discard().catch(() => { /* Already gone. */ });
  }
}
