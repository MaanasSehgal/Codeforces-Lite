import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { getBinaryName } from './languages.js';

export const CACHE_DIR = path.join(os.tmpdir(), 'codeforces-lite-runner-cache');

export function ensureCacheDir(): void {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
}

export function computeCodeHash(code: string, compileArgs: string[]): string {
  const hash = crypto.createHash('sha256');
  hash.update(code);
  hash.update('\0');
  hash.update(compileArgs.join(' '));
  return hash.digest('hex');
}

export function getCachedBinary(hash: string): string | null {
  ensureCacheDir();
  const ext = process.platform === 'win32' ? '.exe' : '';
  const target = path.join(CACHE_DIR, `${hash}${ext}`);
  return fs.existsSync(target) ? target : null;
}

export function saveCachedBinary(srcBinaryPath: string, hash: string): string {
  ensureCacheDir();
  const ext = process.platform === 'win32' ? '.exe' : '';
  const target = path.join(CACHE_DIR, `${hash}${ext}`);
  fs.copyFileSync(srcBinaryPath, target);
  if (process.platform !== 'win32') {
    fs.chmodSync(target, 0o755);
  }
  return target;
}

export function clearCacheDir(): void {
  if (fs.existsSync(CACHE_DIR)) {
    fs.rmSync(CACHE_DIR, { recursive: true, force: true });
  }
  ensureCacheDir();
}

export function getTempBinaryPath(tmpDir: string): string {
  return path.join(tmpDir, getBinaryName());
}
