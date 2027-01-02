import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MinecraftLauncher, type LaunchOptions } from '../src/launch/launcher.js';

const { spawn, closeWindowsGame } = vi.hoisted(() => ({ spawn: vi.fn(), closeWindowsGame: vi.fn() }));
vi.mock('child_process', () => ({ spawn }));
vi.mock('../src/launch/windows-close.js', () => ({ closeWindowsGame }));

const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
const options: LaunchOptions = {
  javaPath: 'java',
  gameDir: '/game',
  baseDir: '/shared',
  versionData: { id: '1.21.1' } as LaunchOptions['versionData'],
  classpath: [],
  clientJarPath: '/shared/client.jar',
  profile: { id: '069a79f444e93726a5befca90e38aaf5', name: 'Player', userType: 'offline', accessToken: '0' }
};

function launch(more: Partial<LaunchOptions> = {}, before: (launcher: MinecraftLauncher) => void = () => {}) {
  const game = Object.assign(new EventEmitter(), {
    pid: 42,
    exitCode: null as number | null,
    signalCode: null,
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    kill: vi.fn()
  });
  spawn.mockReturnValue(game);
  const launcher = new MinecraftLauncher();
  before(launcher);
  launcher.launch({ ...options, ...more });
  return { game, launcher };
}

describe('Minecraft shutdown', () => {
  beforeEach(() => {
    Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
    closeWindowsGame.mockReset().mockResolvedValue(undefined);
  });
  afterEach(() => Object.defineProperty(process, 'platform', platform));

  it('requests a window close and reports a normal Windows exit', async () => {
    const { launcher, game } = launch();
    const exit = vi.fn();
    launcher.on('exit', exit);
    await launcher.kill();
    expect(closeWindowsGame).toHaveBeenCalledWith(game.pid);
    expect(game.kill).not.toHaveBeenCalled();
    game.emit('close', 0, null);
    expect(exit).toHaveBeenCalledOnce();
  });

  it('lets the user retry when Minecraft does not accept a window close', async () => {
    const { launcher, game } = launch();
    closeWindowsGame.mockRejectedValueOnce(new Error('No game window yet'));
    await expect(launcher.kill()).rejects.toThrow('PACKPANEL_STOP_UNAVAILABLE');
    await expect(launcher.kill()).resolves.toBeUndefined();
    expect(game.kill).not.toHaveBeenCalled();
  });

  it('still reports a nonzero exit during a Windows stop', async () => {
    const { launcher, game } = launch();
    const crash = vi.fn();
    launcher.on('crash', crash);
    closeWindowsGame.mockImplementationOnce(async () => {
      game.exitCode = 1;
      game.emit('close', 1, null);
      throw new Error('Game exited before the window request');
    });
    await expect(launcher.kill()).resolves.toBeUndefined();
    expect(crash).toHaveBeenCalledWith(expect.objectContaining({ exitCode: 1 }));
  });

  it('starts a game hidden, shows it at the click and never closes its input', () => {
    const { game, launcher } = launch({ standby: true });
    expect(spawn.mock.lastCall![1]).toContain('-Dpackpanel.standby=true');
    expect(spawn.mock.lastCall![2]).toMatchObject({ windowsHide: true });
    expect(game.stdin.read()).toBeNull();
    const shown = vi.fn(); launcher.on('shown', shown);
    launcher.show();
    expect(String(game.stdin.read())).toBe('show\n');
    expect(shown).not.toHaveBeenCalled();
    game.stdout.write('[10:00:00] [Render thread/INFO]: packpanel.standby.shown\n');
    expect(shown).toHaveBeenCalledOnce();
    expect(game.stdin.writableEnded).toBe(false);
  });
  it('shows a game asked for before its process exists', () => {
    const { game } = launch({ standby: true }, launcher => launcher.show());
    expect(String(game.stdin.read())).toBe('show\n');
  });
  it('starts a usual game without the hidden argument', () => {
    launch();
    expect(spawn.mock.lastCall![1]).not.toContain('-Dpackpanel.standby=true');
    expect(spawn.mock.lastCall![2]).not.toHaveProperty('windowsHide');
  });
  it('asks a hidden game to leave, then ends it if it does not answer', async () => {
    vi.useFakeTimers();
    try {
      const { game, launcher } = launch({ standby: true });
      const exit = vi.fn(), crash = vi.fn();
      launcher.on('exit', exit); launcher.on('crash', crash);
      game.stdout.write('packpanel.standby.listening\n');
      const gone = launcher.discard();
      expect(String(game.stdin.read())).toBe('stop\n');
      expect(game.kill).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(game.kill).toHaveBeenCalledWith('SIGKILL');
      game.emit('close', null, 'SIGKILL');
      await gone;
      expect(exit).toHaveBeenCalledOnce();
      expect(crash).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });
  it('ends at once a hidden game too young to listen', async () => {
    const { game, launcher } = launch({ standby: true });
    const gone = launcher.discard();
    await new Promise(done => setTimeout(done, 20));
    expect(game.kill).toHaveBeenCalledWith('SIGKILL');
    game.emit('close', null, 'SIGKILL'); await gone;
  });
});
