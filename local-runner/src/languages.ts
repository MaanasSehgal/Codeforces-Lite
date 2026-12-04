import { execFileSync } from 'node:child_process';
import * as path from 'node:path';

export interface LanguageConfig {
  sourceFile: string;
  compileCmd?: (srcPath: string, binPath: string) => { cmd: string; args: string[] };
  runCmd: (binPath: string, srcPath: string) => { cmd: string; args: string[] };
  cacheBinary: boolean;
}

export interface CompilerStatus {
  cpp: boolean;
  c: boolean;
  python: boolean;
  pythonCmd: string | null;
}

function commandExists(cmd: string, args: string[] = ['--version']): boolean {
  try {
    execFileSync(cmd, args, { stdio: 'ignore', timeout: 3000 });
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolves the available Python command across Windows, macOS, and Linux.
 */
export function resolvePythonCommand(): string | null {
  const candidates = process.platform === 'win32'
    ? ['python', 'python3', 'py']
    : ['python3', 'python'];

  for (const cmd of candidates) {
    if (commandExists(cmd)) {
      return cmd;
    }
  }
  return null;
}

export function detectCompilers(): CompilerStatus {
  return {
    cpp: commandExists('g++'),
    c: commandExists('gcc'),
    pythonCmd: resolvePythonCommand(),
    python: resolvePythonCommand() !== null,
  };
}

export function getBinaryName(): string {
  return process.platform === 'win32' ? 'main.exe' : 'main';
}

export function getLanguageConfig(language: string): LanguageConfig | null {
  const normalized = language.toLowerCase();

  if (normalized === 'cpp' || normalized === 'c++') {
    return {
      sourceFile: 'main.cpp',
      compileCmd: (srcPath, binPath) => ({
        cmd: 'g++',
        args: ['-O2', '-std=c++17', '-DONLINE_JUDGE', srcPath, '-o', binPath],
      }),
      runCmd: (binPath) => ({ cmd: binPath, args: [] }),
      cacheBinary: true,
    };
  }

  if (normalized === 'c') {
    return {
      sourceFile: 'main.c',
      compileCmd: (srcPath, binPath) => ({
        cmd: 'gcc',
        args: ['-O2', '-DONLINE_JUDGE', srcPath, '-o', binPath],
      }),
      runCmd: (binPath) => ({ cmd: binPath, args: [] }),
      cacheBinary: true,
    };
  }

  if (normalized === 'python' || normalized === 'pypy') {
    const pyCmd = resolvePythonCommand() || 'python3';
    return {
      sourceFile: 'main.py',
      runCmd: (_binPath, srcPath) => ({ cmd: pyCmd, args: [path.resolve(srcPath)] }),
      cacheBinary: false,
    };
  }

  return null;
}

export function isSupportedLanguage(language: string): boolean {
  return getLanguageConfig(language) !== null;
}
