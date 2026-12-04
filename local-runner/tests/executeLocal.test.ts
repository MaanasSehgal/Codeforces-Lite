import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  checkLocalRunnerHealth,
  executeLocal,
  NATIVE_HOST_NAME,
} from '../../src/utils/execution/executeLocal.js';

function mockChromeApi(options: {
  hasPermission: boolean;
  sendNativeResponse?: unknown;
  lastErrorMessage?: string;
}) {
  const sendNativeMessage = vi.fn(
    (
      _host: string,
      _msg: unknown,
      cb?: (res: unknown) => void
    ) => {
      if (options.lastErrorMessage) {
        (globalThis as any).chrome.runtime.lastError = { message: options.lastErrorMessage };
        cb?.(undefined);
        (globalThis as any).chrome.runtime.lastError = undefined;
      } else {
        cb?.(options.sendNativeResponse);
      }
    }
  );

  (globalThis as any).chrome = {
    permissions: {
      contains: vi.fn().mockResolvedValue(options.hasPermission),
      request: vi.fn().mockResolvedValue(options.hasPermission),
    },
    runtime: {
      lastError: undefined,
      sendNativeMessage,
    },
  };

  return { sendNativeMessage };
}

afterEach(() => {
  delete (globalThis as any).chrome;
});

describe('executeLocal & checkLocalRunnerHealth', () => {
  it('returns PERMISSION_DENIED when nativeMessaging permission is missing', async () => {
    mockChromeApi({ hasPermission: false });
    const health = await checkLocalRunnerHealth();
    expect(health.status).toBe('error');
    expect(health.errorCode).toBe('PERMISSION_DENIED');

    const runRes = await executeLocal({ code: 'print(1)', language: 'python', inputs: [''], timeLimit: 2 });
    expect(runRes.errorCode).toBe('PERMISSION_DENIED');
    expect(runRes.outputs).toEqual([]);
  });

  it('maps missing native host errors to HOST_NOT_FOUND', async () => {
    mockChromeApi({
      hasPermission: true,
      lastErrorMessage: 'Specified native messaging host not found.',
    });

    const health = await checkLocalRunnerHealth();
    expect(health.status).toBe('error');
    expect(health.errorCode).toBe('HOST_NOT_FOUND');
  });

  it('executes code through Native Messaging when permitted and installed', async () => {
    const { sendNativeMessage } = mockChromeApi({
      hasPermission: true,
      sendNativeResponse: {
        compile_error: '',
        results: [{ stdout: '42\n', stderr: '', time: '0.005' }],
      },
    });

    const res = await executeLocal({
      code: 'print(42)',
      language: 'python',
      inputs: [''],
      timeLimit: 2,
    });

    expect(sendNativeMessage).toHaveBeenCalledWith(
      NATIVE_HOST_NAME,
      expect.objectContaining({ action: 'run', language: 'python' }),
      expect.any(Function)
    );
    expect(res.errorCode).toBeUndefined();
    expect(res.outputs).toEqual(['42\n']);
    expect(res.time).toEqual(['0.005']);
  });
});
