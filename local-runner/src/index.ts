#!/usr/bin/env node
import * as readline from 'node:readline';
import { isStandaloneBinary, runInstaller } from '../installer/install.js';
import { executeCode } from './executor.js';
import { detectCompilers } from './languages.js';
import { readNativeMessage, writeNativeMessage } from './protocol.js';

export interface NativeRequest {
  action?: 'health' | 'run';
  code?: string;
  language?: string;
  inputs?: string[];
  timeLimit?: number;
}

export async function handleRequest(req: NativeRequest): Promise<unknown> {
  if (req.action === 'health') {
    return {
      status: 'ok',
      version: '1.0.0',
      platform: process.platform,
      compilers: detectCompilers(),
    };
  }

  return executeCode(
    req.code ?? '',
    req.language ?? '',
    Array.isArray(req.inputs) ? req.inputs : [],
    req.timeLimit ?? 2
  );
}

async function runInteractiveSetup(args: string[]): Promise<void> {
  console.log('Codeforces-Lite Local Runner Setup\n');
  runInstaller(args, { selfInstall: isStandaloneBinary() });
  console.log('\nSetup complete! You can now close this window and click Run in Codeforces-Lite.');

  // Keep Windows console open when double-clicked from Explorer
  if (process.platform === 'win32' && process.stdin.isTTY) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    await new Promise<void>((resolve) => {
      rl.question('\nPress Enter to exit...', () => {
        rl.close();
        resolve();
      });
    });
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const wantsSetup =
    args.includes('--install') ||
    args.includes('--uninstall') ||
    (Boolean(process.stdin.isTTY) && isStandaloneBinary());

  if (wantsSetup) {
    await runInteractiveSetup(args);
    return;
  }

  try {
    const req = await readNativeMessage<NativeRequest>(process.stdin);
    if (!req) {
      process.exit(0);
    }
    const res = await handleRequest(req);
    await writeNativeMessage(process.stdout, res);
  } catch (err) {
    console.error('[cf-local-runner] Fatal error:', err);
    try {
      await writeNativeMessage(process.stdout, {
        compile_error: (err as Error).message || 'Internal local runner error',
        results: [],
      });
    } catch {
      // Ignore write errors if stdout is already closed
    }
    process.exit(1);
  }
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  (process.argv[1].endsWith('index.cjs') ||
    process.argv[1].endsWith('index.js') ||
    process.argv[1].endsWith('index.ts') ||
    process.argv[1].includes('cf-local-runner') ||
    isStandaloneBinary());

if (isDirectExecution && !process.env.VITEST) {
  void main();
}
