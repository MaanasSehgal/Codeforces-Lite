import { spawn, execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  computeCodeHash,
  getCachedBinary,
  getTempBinaryPath,
  saveCachedBinary,
} from './cache.js';
import { getLanguageConfig } from './languages.js';

export interface TestCaseResult {
  stdout: string;
  stderr: string;
  time: string;
  timedOut?: boolean;
  runtimeError?: boolean;
}

export interface ExecuteResponse {
  compile_error: string;
  results: TestCaseResult[];
}

function killProcessTree(pid: number | undefined): void {
  if (!pid) return;
  try {
    if (process.platform === 'win32') {
      execFileSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      // Negative PID kills the entire detached process group on POSIX
      process.kill(-pid, 'SIGKILL');
    }
  } catch {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // Process already exited
    }
  }
}

function runCommand(
  cmd: string,
  args: string[],
  options: { cwd: string; stdin?: string; timeoutMs: number }
): Promise<{ stdout: string; stderr: string; exitCode: number | null; timedOut: boolean; spawnError?: string }> {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;

    const proc = spawn(cmd, args, {
      cwd: options.cwd,
      detached: process.platform !== 'win32',
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });

    const timer = setTimeout(() => {
      timedOut = true;
      killProcessTree(proc.pid);
    }, options.timeoutMs);

    proc.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });

    proc.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });

    proc.on('error', (err: NodeJS.ErrnoException) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const message =
        err.code === 'ENOENT'
          ? `Compiler/runtime '${cmd}' not found. Please install it and ensure it is in your PATH.`
          : err.message;
      resolve({ stdout, stderr, exitCode: 1, timedOut: false, spawnError: message });
    });

    proc.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ stdout, stderr, exitCode: code, timedOut });
    });

    if (options.stdin !== undefined) {
      proc.stdin.write(options.stdin);
    }
    proc.stdin.end();
  });
}

export async function executeCode(
  code: string,
  language: string,
  inputs: string[],
  timeLimitSeconds: number = 2
): Promise<ExecuteResponse> {
  const langConfig = getLanguageConfig(language);
  if (!langConfig) {
    return {
      compile_error: `Language '${language}' is not supported by local runner.`,
      results: [],
    };
  }

  const timeLimit = Math.max(1, Number(timeLimitSeconds) || 2);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-lite-'));

  try {
    const srcPath = path.join(tmpDir, langConfig.sourceFile);
    fs.writeFileSync(srcPath, code, 'utf8');

    const binPath = getTempBinaryPath(tmpDir);
    let executablePath = binPath;

    if (langConfig.compileCmd) {
      const { cmd, args } = langConfig.compileCmd(srcPath, binPath);
      const hash = computeCodeHash(code, [cmd, ...args]);
      const cached = langConfig.cacheBinary ? getCachedBinary(hash) : null;

      if (cached) {
        executablePath = cached;
      } else {
        const compileResult = await runCommand(cmd, args, {
          cwd: tmpDir,
          timeoutMs: 15_000,
        });

        if (compileResult.spawnError) {
          return { compile_error: compileResult.spawnError, results: [] };
        }
        if (compileResult.timedOut) {
          return { compile_error: 'Compilation timed out.', results: [] };
        }
        if (compileResult.exitCode !== 0) {
          return {
            compile_error: compileResult.stderr.trim() || 'Compilation failed.',
            results: [],
          };
        }

        if (process.platform !== 'win32') {
          fs.chmodSync(binPath, 0o755);
        }
        executablePath = langConfig.cacheBinary ? saveCachedBinary(binPath, hash) : binPath;
      }
    }

    const { cmd, args } = langConfig.runCmd(executablePath, srcPath);
    const results: TestCaseResult[] = [];

    for (const rawInput of inputs) {
      // Normalize CRLF -> LF so Windows-copied testcases don't leave trailing '\r'
      const normalizedInput = rawInput.replace(/\r\n/g, '\n');
      const start = performance.now();
      const runResult = await runCommand(cmd, args, {
        cwd: tmpDir,
        stdin: normalizedInput,
        timeoutMs: timeLimit * 1000,
      });
      const elapsed = ((performance.now() - start) / 1000).toFixed(3);

      if (runResult.spawnError) {
        return { compile_error: runResult.spawnError, results: [] };
      }

      if (runResult.timedOut) {
        results.push({
          stdout: '',
          stderr: 'Time Limit Exceeded',
          time: String(timeLimit),
          timedOut: true,
        });
        continue;
      }

      const isRuntimeError = runResult.exitCode !== 0;
      const stderr =
        runResult.stderr ||
        (isRuntimeError ? `Runtime Error (exit code ${runResult.exitCode ?? 'unknown'})` : '');

      results.push({
        stdout: runResult.stdout,
        stderr,
        time: elapsed,
        ...(isRuntimeError ? { runtimeError: true } : {}),
      });
    }

    return { compile_error: '', results };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
