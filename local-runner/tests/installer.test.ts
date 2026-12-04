import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildHostManifest,
  getHostTargets,
  getPermanentBinaryPath,
  HOST_NAME,
  isStandaloneBinary,
} from '../installer/install.js';

describe('Cross-OS Native Messaging installer', () => {
  it('resolves Windows, macOS, and Linux browser targets', () => {
    const winTargets = getHostTargets('win32', 'C:\\Users\\test', {
      LOCALAPPDATA: 'C:\\Users\\test\\AppData\\Local',
    });
    expect(winTargets.some((t) => t.browser === 'Chrome' && t.winRegKey?.includes(HOST_NAME))).toBe(true);
    expect(winTargets.some((t) => t.browser === 'Firefox' && t.family === 'firefox')).toBe(true);

    const macTargets = getHostTargets('darwin', '/Users/test', {});
    expect(macTargets.find((t) => t.browser === 'Chrome')?.manifestDir).toContain(
      'Library/Application Support/Google/Chrome/NativeMessagingHosts'
    );

    const linuxTargets = getHostTargets('linux', '/home/test', {});
    expect(linuxTargets.find((t) => t.browser === 'Chrome')?.manifestDir).toBe(
      path.join('/home/test', '.config', 'google-chrome', 'NativeMessagingHosts')
    );
    expect(linuxTargets.find((t) => t.browser === 'Firefox')?.manifestDir).toBe(
      path.join('/home/test', '.mozilla', 'native-messaging-hosts')
    );
  });

  it('builds valid Chromium and Firefox host manifests', () => {
    const chromeManifest = buildHostManifest('chromium', '/usr/local/bin/runner', ['abcdef'], ['fx@id']);
    expect(chromeManifest).toMatchObject({
      name: HOST_NAME,
      path: '/usr/local/bin/runner',
      type: 'stdio',
      allowed_origins: ['chrome-extension://abcdef/'],
    });

    const firefoxManifest = buildHostManifest('firefox', '/usr/local/bin/runner', ['abcdef'], ['fx@id']);
    expect(firefoxManifest).toMatchObject({
      name: HOST_NAME,
      path: '/usr/local/bin/runner',
      type: 'stdio',
      allowed_extensions: ['fx@id'],
    });
  });

  it('resolves permanent binary paths and detects standalone executables', () => {
    const winBin = getPermanentBinaryPath('win32', 'C:\\Users\\test', {
      LOCALAPPDATA: 'C:\\Users\\test\\AppData\\Local',
    });
    expect(winBin).toContain('CodeforcesLite');
    expect(winBin.endsWith('cf-local-runner.exe')).toBe(true);
    expect(getPermanentBinaryPath('linux', '/home/test', {})).toBe(
      path.join('/home/test', '.local', 'share', 'codeforces-lite', 'cf-local-runner')
    );

    expect(isStandaloneBinary('/usr/bin/node')).toBe(false);
    expect(isStandaloneBinary('/usr/local/bin/bun')).toBe(false);
    expect(isStandaloneBinary('C:\\Downloads\\cf-local-runner-win-x64.exe')).toBe(true);
  });
});
