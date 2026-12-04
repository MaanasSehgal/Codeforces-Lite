import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { detectCompilers } from '../src/languages.js';

export const HOST_NAME = 'com.codeforces_lite.runner';
export const DEFAULT_FIREFOX_EXTENSION_ID = 'codeforces-lite@extension.com';
export const DEFAULT_CHROME_EXTENSION_ID = 'hgcgfmgjkfjmhoebifgmbfipinkkjgco';

export interface HostTarget {
  browser: string;
  family: 'chromium' | 'firefox';
  manifestDir: string;
  winRegKey?: string;
}

export function getHostTargets(
  platform: NodeJS.Platform = process.platform,
  homeDir: string = os.homedir(),
  env: NodeJS.ProcessEnv = process.env
): HostTarget[] {
  if (platform === 'win32') {
    const appData = env.LOCALAPPDATA || path.join(homeDir, 'AppData', 'Local');
    const runnerDir = path.join(appData, 'CodeforcesLite', 'NativeMessagingHosts');
    return [
      {
        browser: 'Chrome',
        family: 'chromium',
        manifestDir: runnerDir,
        winRegKey: `HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\${HOST_NAME}`,
      },
      {
        browser: 'Edge',
        family: 'chromium',
        manifestDir: runnerDir,
        winRegKey: `HKCU\\Software\\Microsoft\\Edge\\NativeMessagingHosts\\${HOST_NAME}`,
      },
      {
        browser: 'Brave',
        family: 'chromium',
        manifestDir: runnerDir,
        winRegKey: `HKCU\\Software\\BraveSoftware\\Brave-Browser\\NativeMessagingHosts\\${HOST_NAME}`,
      },
      {
        browser: 'Firefox',
        family: 'firefox',
        manifestDir: runnerDir,
        winRegKey: `HKCU\\Software\\Mozilla\\NativeMessagingHosts\\${HOST_NAME}`,
      },
    ];
  }

  if (platform === 'darwin') {
    const appSupport = path.join(homeDir, 'Library', 'Application Support');
    return [
      {
        browser: 'Chrome',
        family: 'chromium',
        manifestDir: path.join(appSupport, 'Google', 'Chrome', 'NativeMessagingHosts'),
      },
      {
        browser: 'Chromium',
        family: 'chromium',
        manifestDir: path.join(appSupport, 'Chromium', 'NativeMessagingHosts'),
      },
      {
        browser: 'Edge',
        family: 'chromium',
        manifestDir: path.join(appSupport, 'Microsoft Edge', 'NativeMessagingHosts'),
      },
      {
        browser: 'Brave',
        family: 'chromium',
        manifestDir: path.join(appSupport, 'BraveSoftware', 'Brave-Browser', 'NativeMessagingHosts'),
      },
      {
        browser: 'Firefox',
        family: 'firefox',
        manifestDir: path.join(appSupport, 'Mozilla', 'NativeMessagingHosts'),
      },
    ];
  }

  // Linux / POSIX
  return [
    {
      browser: 'Chrome',
      family: 'chromium',
      manifestDir: path.join(homeDir, '.config', 'google-chrome', 'NativeMessagingHosts'),
    },
    {
      browser: 'Chromium',
      family: 'chromium',
      manifestDir: path.join(homeDir, '.config', 'chromium', 'NativeMessagingHosts'),
    },
    {
      browser: 'Edge',
      family: 'chromium',
      manifestDir: path.join(homeDir, '.config', 'microsoft-edge', 'NativeMessagingHosts'),
    },
    {
      browser: 'Brave',
      family: 'chromium',
      manifestDir: path.join(homeDir, '.config', 'BraveSoftware', 'Brave-Browser', 'NativeMessagingHosts'),
    },
    {
      browser: 'Firefox',
      family: 'firefox',
      manifestDir: path.join(homeDir, '.mozilla', 'native-messaging-hosts'),
    },
  ];
}

export function buildHostManifest(
  family: 'chromium' | 'firefox',
  hostPath: string,
  chromeIds: string[],
  firefoxIds: string[]
): Record<string, unknown> {
  const base = {
    name: HOST_NAME,
    description: 'Codeforces-Lite Local Code Execution Runner',
    path: hostPath,
    type: 'stdio',
  };

  if (family === 'firefox') {
    return {
      ...base,
      allowed_extensions: firefoxIds,
    };
  }

  return {
    ...base,
    allowed_origins: chromeIds.map((id) => `chrome-extension://${id}/`),
  };
}

export function getPermanentBinaryPath(
  platform: NodeJS.Platform = process.platform,
  homeDir: string = os.homedir(),
  env: NodeJS.ProcessEnv = process.env
): string {
  if (platform === 'win32') {
    const appData = env.LOCALAPPDATA || path.join(homeDir, 'AppData', 'Local');
    return path.join(appData, 'CodeforcesLite', 'cf-local-runner.exe');
  }
  return path.join(homeDir, '.local', 'share', 'codeforces-lite', 'cf-local-runner');
}

export function isStandaloneBinary(execPath: string = process.execPath): boolean {
  const base = path.basename(execPath).toLowerCase();
  return !base.startsWith('node') && !base.startsWith('bun');
}

function resolveExecutablePath(platform: NodeJS.Platform, selfInstall: boolean): string {
  if (selfInstall) {
    const targetBin = getPermanentBinaryPath(platform);
    fs.mkdirSync(path.dirname(targetBin), { recursive: true });
    if (path.resolve(process.execPath) !== path.resolve(targetBin)) {
      fs.copyFileSync(process.execPath, targetBin);
    }
    if (platform !== 'win32') {
      fs.chmodSync(targetBin, 0o755);
    }
    return targetBin;
  }

  const distDir =
    path.basename(__dirname) === 'dist'
      ? __dirname
      : path.resolve(__dirname, '..', 'dist');
  const compiledBin = path.join(distDir, platform === 'win32' ? 'cf-local-runner.exe' : 'cf-local-runner');
  if (fs.existsSync(compiledBin)) {
    return compiledBin;
  }

  const jsEntry = path.join(distDir, 'index.cjs');
  if (!fs.existsSync(jsEntry)) {
    throw new Error(`Built runner not found at ${jsEntry}. Run "npm run build" first.`);
  }

  if (platform === 'win32') {
    // Windows Native Messaging requires a .exe or .bat launcher
    const batPath = path.join(distDir, 'cf-local-runner.bat');
    fs.writeFileSync(batPath, `@echo off\r\n"${process.execPath}" "${jsEntry}" %*\r\n`, 'utf8');
    return batPath;
  }

  // POSIX wrapper pins the exact node binary (fixes nvm/fnm/homebrew PATH issues in GUI browsers)
  const shPath = path.join(distDir, 'cf-local-runner.sh');
  fs.writeFileSync(
    shPath,
    `#!/bin/sh\nexport PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"\nexec "${process.execPath}" "${jsEntry}" "$@"\n`,
    'utf8'
  );
  fs.chmodSync(shPath, 0o755);
  return shPath;
}

function parseArgs(argv: string[]): { uninstall: boolean; chromeIds: string[]; firefoxIds: string[] } {
  let uninstall = false;
  const chromeIds: string[] = [];
  const firefoxIds: string[] = [DEFAULT_FIREFOX_EXTENSION_ID];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--uninstall') {
      uninstall = true;
    } else if (arg === '--extension-id' && argv[i + 1]) {
      const ids = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
      chromeIds.push(...ids);
    } else if (arg === '--firefox-id' && argv[i + 1]) {
      const ids = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
      firefoxIds.push(...ids);
    }
  }

  if (!chromeIds.includes(DEFAULT_CHROME_EXTENSION_ID)) {
    chromeIds.push(DEFAULT_CHROME_EXTENSION_ID);
  }

  return { uninstall, chromeIds, firefoxIds: [...new Set(firefoxIds)] };
}

export function runInstaller(
  argv: string[] = process.argv.slice(2),
  options: { selfInstall?: boolean } = {}
): void {
  const { uninstall, chromeIds, firefoxIds } = parseArgs(argv);
  const targets = getHostTargets();
  const selfInstall = options.selfInstall ?? isStandaloneBinary();

  if (uninstall) {
    for (const target of targets) {
      const manifestFile = path.join(
        target.manifestDir,
        target.family === 'firefox' && process.platform === 'win32'
          ? `${HOST_NAME}.firefox.json`
          : `${HOST_NAME}.json`
      );
      if (fs.existsSync(manifestFile)) {
        fs.rmSync(manifestFile, { force: true });
      }
      if (process.platform === 'win32' && target.winRegKey) {
        try {
          execFileSync('reg', ['delete', target.winRegKey, '/f'], { stdio: 'ignore' });
        } catch {
          // Key may not exist
        }
      }
    }
    const permanentBin = getPermanentBinaryPath();
    if (fs.existsSync(permanentBin)) {
      fs.rmSync(permanentBin, { force: true });
    }
    console.log('Codeforces-Lite Local Runner uninstalled.');
    return;
  }

  if (chromeIds.length === 0) {
    console.warn(
      'Warning: No Chrome extension ID provided. Pass --extension-id <your-unpacked-id> for local testing.'
    );
  }

  const hostPath = resolveExecutablePath(process.platform, selfInstall);

  for (const target of targets) {
    fs.mkdirSync(target.manifestDir, { recursive: true });
    const fileName =
      target.family === 'firefox' && process.platform === 'win32'
        ? `${HOST_NAME}.firefox.json`
        : `${HOST_NAME}.json`;
    const manifestPath = path.join(target.manifestDir, fileName);

    const manifest = buildHostManifest(target.family, hostPath, chromeIds, firefoxIds);
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');

    if (process.platform === 'win32' && target.winRegKey) {
      execFileSync('reg', ['add', target.winRegKey, '/ve', '/t', 'REG_SZ', '/d', manifestPath, '/f'], {
        stdio: 'ignore',
      });
    }
    console.log(`[${target.browser}] Registered: ${manifestPath}`);
  }

  const compilers = detectCompilers();
  console.log('\nDetected compilers/runtimes:');
  console.log(`  C++ (g++):    ${compilers.cpp ? 'Available' : 'Not found'}`);
  console.log(`  C   (gcc):    ${compilers.c ? 'Available' : 'Not found'}`);
  console.log(`  Python:       ${compilers.python ? `Available (${compilers.pythonCmd})` : 'Not found'}`);
}

const isDirect =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  (process.argv[1].endsWith('install.cjs') || process.argv[1].endsWith('install.ts'));

if (isDirect && !process.env.VITEST) {
  runInstaller();
}
