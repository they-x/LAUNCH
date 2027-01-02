import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { redactDiagnostics } from '../src/main/player-state';
const state = vi.hoisted(() => ({ handlers: new Map<string, (...args: any[]) => any>(), launch: vi.fn(), engine: null as any, offline: true, saved: '', presentation: '', installed: '', openPath: vi.fn().mockResolvedValue('') }));
vi.mock('os', async () => ({ default: { ...await vi.importActual<typeof import('os')>('os'), totalmem: () => 8089 * 1024 * 1024 } }));
vi.mock('electron', () => ({
  app: { commandLine: { getSwitchValue: () => '' }, getPath: () => '/temporary-launcher-test', getAppPath: () => '/app', whenReady: () => new Promise(() => {}), on: vi.fn(), requestSingleInstanceLock: () => true },
  powerMonitor: { isOnBatteryPower: () => false },
  BrowserWindow: vi.fn(), ipcMain: { handle: (name: string, fn: (...args: any[]) => any) => state.handlers.set(name, fn) }, shell: { openExternal: vi.fn(), openPath: state.openPath }
}));
vi.mock('fs', () => ({ default: {
  existsSync: (p: string) => p.endsWith('launcher-config.json'), mkdirSync: vi.fn(),
  writeFileSync: (p: string, contents: string) => {
    if (p.endsWith('launcher-presentation.json.tmp')) state.presentation = contents;
    else if (p.endsWith('settings.json.tmp')) state.saved = contents;
  }, renameSync: vi.fn(),
  readFileSync: (p: string) => {
    if (p.endsWith('settings.json')) return state.saved;
    if (p.endsWith('installed.json')) return state.installed;
    if (p.endsWith('launcher-presentation.json')) return state.presentation;
    return JSON.stringify({ formatVersion: 2, launcherId: '11111111-1111-4111-8111-111111111111', name: 'Test', slug: 'test', template: 'minimal', branding: { title: 'Test', accentColor: '#123456' }, auth: { microsoft: false, offline: state.offline }, instances: [{ id: '22222222-2222-4222-8222-222222222222', slug: 'test-instance', name: 'Test instance', manifestUrl: 'https://example.com/packpanel.json', isDefault: true }] });
  }
} }));
vi.mock('@packpanel/engine', async () => {
  const { EventEmitter } = await import('node:events');
  const { parseJvmArguments } = await import('../../engine/src/utils/arguments');
  return {
    parseJvmArguments,
    MinecraftEngine: class extends EventEmitter { constructor() { super(); state.engine = this; } launchInstance = state.launch; stopInstance = vi.fn(); },
    createOfflineProfile: (name: string) => ({ name, id: '123', userType: 'offline', accessToken: '0' }),
    MicrosoftAuthenticator: vi.fn()
  };
});
const invoke = (name: string, value?: unknown) => state.handlers.get('launcher:' + name)!(null, value);
beforeEach(async () => {
  vi.resetModules(); state.handlers.clear(); state.launch.mockReset().mockResolvedValue(undefined); state.offline = true; state.saved = ''; state.presentation = ''; state.installed = ''; state.openPath.mockClear();
  await import('../src/main/index');
});
afterEach(() => vi.unstubAllGlobals());
describe('Desktop launch lifecycle', () => {
  it('loads current presentation for the installed launcher and keeps it if offline or given the wrong instance', async () => {
    const presentation = {
      launcherId: '11111111-1111-4111-8111-111111111111',
      instanceId: '22222222-2222-4222-8222-222222222222',
      instanceName: 'New instance',
      branding: { title: 'New launcher', accentColor: '#345678' }
    };
    const fetchPresentation = vi.fn()
      .mockResolvedValueOnce(Response.json(presentation))
      .mockResolvedValueOnce(Response.json({ ...presentation, instanceId: '33333333-3333-4333-8333-333333333333', branding: { ...presentation.branding, title: 'Wrong launcher' } }))
      .mockRejectedValueOnce(new Error('offline'));
    vi.stubGlobal('fetch', fetchPresentation);
    const config = await invoke('getConfig');
    expect(config.branding.title).toBe('New launcher');
    expect(config.instances[0]).toMatchObject({ name: 'New instance', manifestUrl: 'https://example.com/packpanel.json' });
    expect(config.auth).toEqual({ offline: true, microsoft: false });
    expect(fetchPresentation.mock.calls[0][0].href).toBe('https://example.com/play-api/test-instance/launcher');
    await expect(invoke('getConfig')).resolves.toEqual(config);
    await expect(invoke('getConfig')).resolves.toEqual(config);
  });
  it('redacts credential-shaped values and the user directory from copied diagnostics', () => {
    const log = 'C:\\Users\\Player\\game --accessToken "private-key"\nAuthorization: Bearer not-for-sharing\n{"refresh_token":"private-refresh"}';
    const result = redactDiagnostics(log, 'C:\\Users\\Player');
    for (const secret of ['private-key', 'not-for-sharing', 'private-refresh', 'Users\\Player']) expect(result).not.toContain(secret);
    expect(result).toContain('~\\game');
  });
  it('requires a login and respects the configured auth provider', async () => {
    await expect(invoke('launchInstance', { instanceId: '22222222-2222-4222-8222-222222222222' })).rejects.toThrow('connecter');
    state.offline = false;
    await expect(invoke('loginOffline', 'Player')).rejects.toThrow('désactivée');
    await expect(invoke('startMicrosoftLogin')).rejects.toThrow('désactivée');
  });
  it('rejects unknown instances and invalid memory allocations', async () => {
    await invoke('loginOffline', 'Player');
    await expect(invoke('launchInstance', { instanceId: 'other' })).rejects.toThrow('configurée');
    await expect(invoke('launchInstance', { instanceId: '22222222-2222-4222-8222-222222222222', ramMb: -1 })).rejects.toThrow('mémoire');
    expect(state.launch).not.toHaveBeenCalled();
  });
  it('blocks a second game until the running process exits', async () => {
    await invoke('loginOffline', 'Player');
    const options = { instanceId: '22222222-2222-4222-8222-222222222222' };
    await invoke('launchInstance', options);
    await expect(invoke('launchInstance', options)).rejects.toThrow('déjà');
    state.engine.emit('exit');
    await invoke('launchInstance', options);
    expect(state.launch).toHaveBeenCalledTimes(2);
  });
  it('allows retry after preparation fails', async () => {
    await invoke('loginOffline', 'Player');
    state.launch.mockRejectedValueOnce(new Error('network unavailable'));
    const options = { instanceId: '22222222-2222-4222-8222-222222222222' };
    await expect(invoke('launchInstance', options)).rejects.toThrow('network unavailable');
    await invoke('launchInstance', options);
    expect(state.launch).toHaveBeenCalledTimes(2);
  });
  it('persists player settings and adds custom JVM arguments to the selected instance', async () => {
    await invoke('saveSettings', { ramMb: 2048, customJvmArgs: '-Drelease.test=true -Dlabel="two words"' });
    await invoke('loginOffline', 'Player');
    await invoke('launchInstance', {});
    expect(state.launch).toHaveBeenCalledWith(expect.objectContaining({ maxMemoryMb: 2048, customJvmArgs: ['-Drelease.test=true', '-Dlabel=two words', expect.stringMatching(/^-Dlaunch\.reader=[a-f0-9]{64}$/)] }));
    await expect(invoke('saveSettings', { ramMb: 2048, customJvmArgs: '-Dbroken="quote' })).rejects.toThrow('guillemet');
  });
  it('follows the recommended memory until the player chooses, within what the computer can give', async () => {
    const pack = { updatedAt: '2026-12-28', minecraftVersion: '1.21.1', loader: 'neoforge', recommendedMemoryMb: 6144 };
    state.installed = JSON.stringify(pack);
    // 4096 is the default that older launchers saved on every launch.
    for (const saved of ['', JSON.stringify({ ramMb: 4096, customJvmArgs: '' })]) {
      state.saved = saved;
      await expect(invoke('getSettings')).resolves.toMatchObject({ ramMb: 3456, automaticMemory: true, memory: { recommendedMb: 6144, insufficient: true } });
    }
    await invoke('loginOffline', 'Player');
    await invoke('launchInstance', {});
    const amount = state.launch.mock.calls[0][0].maxMemoryMb;
    expect([amount(2048), amount(6144), amount(undefined)]).toEqual([2048, 3456, 3456]);
    state.engine.emit('exit');
    await invoke('saveSettings', { ramMb: 4096, automaticMemory: false, customJvmArgs: '' });
    await expect(invoke('getSettings')).resolves.toMatchObject({ ramMb: 4096, automaticMemory: false });
    await invoke('launchInstance', {});
    expect(state.launch.mock.calls[1][0].maxMemoryMb).toBe(4096);
  });
  it('opens only the game directory associated with the embedded instance', async () => {
    await invoke('openGameDirectory', 'C:/arbitrary-path');
    expect(state.openPath).toHaveBeenCalledWith(expect.stringMatching(/instances[/\\]test-instance$/));
  });
});
