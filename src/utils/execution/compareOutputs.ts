export type OutputMatchKind =
    | 'exact'
    | 'whitespace'
    | 'float_tolerance'
    | 'mismatch';

export interface OutputComparison {
    passed: boolean;
    kind: OutputMatchKind;
    reason?: string;
}

/**
 * Compares actual program output against expected output using Codeforces-style
 * token comparison and returns both pass/fail and the match reason:
 * - 'exact': identical after trimming outer whitespace.
 * - 'whitespace': identical tokens after normalizing spaces/newlines/CRLF.
 * - 'float_tolerance': floating-point tokens match within 1e-5 abs/rel tolerance.
 * - 'mismatch': outputs differ (with diagnostic reason for token count / case mismatch).
 */
export function compareOutputsDetailed(
    actual: string | undefined | null,
    expected: string | undefined | null,
    epsilon: number = 1e-5
): OutputComparison {
    if (actual == null || expected == null) {
        return { passed: false, kind: 'mismatch' };
    }

    const actualTrimmed = actual.trim();
    const expectedTrimmed = expected.trim();

    if (actualTrimmed === expectedTrimmed) {
        return { passed: true, kind: 'exact' };
    }

    if (actualTrimmed === '' || expectedTrimmed === '') {
        return { passed: false, kind: 'mismatch', reason: 'Empty output' };
    }

    const actualTokens = actualTrimmed.split(/\s+/);
    const expectedTokens = expectedTrimmed.split(/\s+/);

    if (actualTokens.length !== expectedTokens.length) {
        return {
            passed: false,
            kind: 'mismatch',
            reason: `Expected ${expectedTokens.length} token(s), got ${actualTokens.length}`,
        };
    }

    const floatPattern = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
    let usedFloatTolerance = false;
    let onlyCaseDiffers = true;

    for (let i = 0; i < actualTokens.length; i++) {
        const a = actualTokens[i];
        const e = expectedTokens[i];

        if (a === e) continue;

        if (a.toLowerCase() !== e.toLowerCase()) {
            onlyCaseDiffers = false;
        }

        const isFloatLike =
            (a.includes('.') || a.includes('e') || a.includes('E') ||
                e.includes('.') || e.includes('e') || e.includes('E')) &&
            floatPattern.test(a) &&
            floatPattern.test(e);

        if (!isFloatLike) {
            return {
                passed: false,
                kind: 'mismatch',
                reason: onlyCaseDiffers &&
                    actualTokens.every((tok, idx) => tok.toLowerCase() === expectedTokens[idx].toLowerCase())
                    ? 'Differs only in letter case'
                    : undefined,
            };
        }

        const numA = Number(a);
        const numE = Number(e);
        if (!Number.isFinite(numA) || !Number.isFinite(numE)) {
            return { passed: false, kind: 'mismatch' };
        }

        const tolerance = epsilon * Math.max(1, Math.abs(numE));
        if (Math.abs(numA - numE) > tolerance) {
            return { passed: false, kind: 'mismatch' };
        }

        usedFloatTolerance = true;
    }

    if (usedFloatTolerance) {
        return {
            passed: true,
            kind: 'float_tolerance',
            reason: `within float tolerance (${epsilon})`,
        };
    }

    return {
        passed: true,
        kind: 'whitespace',
        reason: 'whitespace normalized',
    };
}

export function compareOutputs(
    actual: string | undefined | null,
    expected: string | undefined | null,
    epsilon: number = 1e-5
): boolean {
    return compareOutputsDetailed(actual, expected, epsilon).passed;
}
