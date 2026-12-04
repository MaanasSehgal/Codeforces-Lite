import {
    ExecutionParams,
    ExecutionResult,
    LocalHealthResponse,
    LocalRunnerErrorCode,
} from './types';

export const NATIVE_HOST_NAME = 'com.codeforces_lite.runner';

interface NativeTestCaseResult {
    stdout?: string;
    stderr?: string;
    time?: string;
    timedOut?: boolean;
    runtimeError?: boolean;
}

interface NativeRunResponse {
    compile_error?: string;
    results?: NativeTestCaseResult[];
}

interface ExtensionNativeApi {
    permissions?: {
        contains: (permissions: { permissions: string[] }) => Promise<boolean>;
        request: (permissions: { permissions: string[] }) => Promise<boolean>;
    };
    runtime?: {
        lastError?: { message?: string };
        sendNativeMessage: (
            application: string,
            message: unknown,
            callback?: (response: unknown) => void
        ) => Promise<unknown> | void;
    };
}

function getExtensionApi(): ExtensionNativeApi | undefined {
    const globalObj = globalThis as unknown as {
        browser?: ExtensionNativeApi;
        chrome?: ExtensionNativeApi;
    };
    return globalObj.browser ?? globalObj.chrome;
}

export async function hasNativeMessagingPermission(): Promise<boolean> {
    const api = getExtensionApi();
    if (!api?.permissions?.contains) return false;
    try {
        return await api.permissions.contains({ permissions: ['nativeMessaging'] });
    } catch {
        return false;
    }
}

export async function requestNativeMessagingPermission(): Promise<boolean> {
    const api = getExtensionApi();
    if (!api?.permissions?.request) return false;
    try {
        return await api.permissions.request({ permissions: ['nativeMessaging'] });
    } catch {
        return false;
    }
}

export function classifyNativeError(message: string): {
    errorCode: LocalRunnerErrorCode;
    errorMessage: string;
} {
    const lower = message.toLowerCase();
    if (lower.includes('not found') || lower.includes('no such native application')) {
        return {
            errorCode: 'HOST_NOT_FOUND',
            errorMessage: 'Local runner is not installed or registered for this browser.',
        };
    }
    if (lower.includes('forbidden') || lower.includes('access')) {
        return {
            errorCode: 'HOST_FORBIDDEN',
            errorMessage: 'Extension ID is not authorized in the local runner manifest.',
        };
    }
    return {
        errorCode: 'EXECUTION_ERROR',
        errorMessage: message || 'Failed to communicate with local runner.',
    };
}

function sendNativeMessage<T>(payload: unknown): Promise<T> {
    const api = getExtensionApi();
    const runtime = api?.runtime;
    if (!runtime?.sendNativeMessage) {
        return Promise.reject(new Error('Native Messaging API is unavailable in this context.'));
    }

    return new Promise((resolve, reject) => {
        try {
            const maybePromise = (
                runtime.sendNativeMessage as unknown as (
                    application: string,
                    message: unknown,
                    callback?: (response: T) => void
                ) => Promise<T> | void
            )(NATIVE_HOST_NAME, payload, (response: T) => {
                const lastErr = runtime.lastError;
                if (lastErr) {
                    reject(new Error(lastErr.message || 'Native messaging error'));
                } else {
                    resolve(response);
                }
            });

            if (maybePromise && typeof (maybePromise as Promise<T>).then === 'function') {
                (maybePromise as Promise<T>).then(resolve, reject);
            }
        } catch (err) {
            reject(err);
        }
    });
}

export async function checkLocalRunnerHealth(): Promise<LocalHealthResponse> {
    const permitted = await hasNativeMessagingPermission();
    if (!permitted) {
        return {
            status: 'error',
            errorCode: 'PERMISSION_DENIED',
            errorMessage: 'Native Messaging permission has not been granted.',
        };
    }

    try {
        const res = await sendNativeMessage<LocalHealthResponse>({ action: 'health' });
        if (!res || res.status !== 'ok') {
            return {
                status: 'error',
                errorCode: 'EXECUTION_ERROR',
                errorMessage: 'Local runner returned an invalid health response.',
            };
        }
        return res;
    } catch (err) {
        const classified = classifyNativeError((err as Error)?.message || '');
        return {
            status: 'error',
            ...classified,
        };
    }
}

export async function executeLocal(
    params: ExecutionParams,
    signal?: AbortSignal
): Promise<ExecutionResult> {
    if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
    }

    const permitted = await hasNativeMessagingPermission();
    if (!permitted) {
        return {
            errorCode: 'PERMISSION_DENIED',
            errorMessage: 'Local runner permission is required. Please grant permission in settings.',
            outputs: [],
        };
    }

    try {
        const data = await sendNativeMessage<NativeRunResponse>({
            action: 'run',
            ...params,
        });

        if (signal?.aborted) {
            throw new DOMException('Aborted', 'AbortError');
        }

        if (!data) {
            return {
                errorCode: 'EXECUTION_ERROR',
                errorMessage: 'Local runner returned an empty response.',
                outputs: [],
            };
        }

        if (data.compile_error) {
            return {
                errorCode: 'COMPILE_ERROR',
                errorMessage: data.compile_error.includes('Compilation Error')
                    ? data.compile_error
                    : `Compilation Error:\n${data.compile_error}`,
                outputs: [],
            };
        }

        const results = Array.isArray(data.results) ? data.results : [];
        return {
            outputs: results.map((r) => r.stdout || r.stderr || 'No output, please check your code and print something'),
            time: results.map((r) => r.time || '0'),
            memory: [],
            timedOut: results.map((r) => Boolean(r.timedOut)),
            runtimeErrors: results.map((r) => Boolean(r.runtimeError)),
        };
    } catch (err) {
        if ((err as Error)?.name === 'AbortError') {
            throw err;
        }
        const classified = classifyNativeError((err as Error)?.message || '');
        return {
            ...classified,
            outputs: [],
        };
    }
}
