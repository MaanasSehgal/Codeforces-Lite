export type ExecutionBackend = 'judge0' | 'local';

export type LocalRunnerErrorCode =
    | 'PERMISSION_DENIED'
    | 'HOST_NOT_FOUND'
    | 'HOST_FORBIDDEN'
    | 'COMPILE_ERROR'
    | 'EXECUTION_ERROR';

export type CompilerStatus = {
    cpp: boolean;
    c: boolean;
    python: boolean;
    pythonCmd?: string | null;
};

export type LocalHealthResponse = {
    status: 'ok' | 'error';
    version?: string;
    platform?: string;
    compilers?: CompilerStatus;
    errorCode?: LocalRunnerErrorCode;
    errorMessage?: string;
};

export type ExecutionParams = {
    code: string;
    language: string;
    inputs: string[];
    timeLimit: number;
};

export type ExecutionResult = {
    outputs: string[];
    time?: string[];
    memory?: string[];
    timedOut?: boolean[];
    runtimeErrors?: boolean[];
    errorCode?: LocalRunnerErrorCode;
    errorMessage?: string;
};
