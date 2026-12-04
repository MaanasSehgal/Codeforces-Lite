import { describe, expect, it } from 'vitest';
import { compareOutputs, compareOutputsDetailed } from '../../src/utils/execution/compareOutputs.js';

describe('Codeforces-style compareOutputs', () => {
  it('returns exact for identical trimmed outputs', () => {
    expect(compareOutputsDetailed('66.666667\n', '66.666667')).toEqual({
      passed: true,
      kind: 'exact',
    });
  });

  it('accepts floating-point outputs within 1e-5 relative/absolute tolerance and tags kind', () => {
    const res = compareOutputsDetailed('66.666664\n', '66.666666666667');
    expect(res.passed).toBe(true);
    expect(res.kind).toBe('float_tolerance');

    expect(compareOutputs('0.333333', '0.333333333333')).toBe(true);
    expect(compareOutputs('1e-6', '0.000001')).toBe(true);
    expect(compareOutputs('66.5', '66.666666666667')).toBe(false);
  });

  it('compares integers strictly without float tolerance', () => {
    expect(compareOutputs('1000000000000', '1000000000000')).toBe(true);
    expect(compareOutputs('1000000000000', '1000000000001')).toBe(false);
  });

  it('ignores extra whitespace, trailing spaces, and CRLF differences and tags kind', () => {
    const res = compareOutputsDetailed('1 2  3\r\n4   5 \r\n', '1 2 3\n4 5');
    expect(res.passed).toBe(true);
    expect(res.kind).toBe('whitespace');

    expect(compareOutputs('YES\nNO\n', 'YES NO')).toBe(true);
  });

  it('diagnoses case-only mismatches and token-count mismatches', () => {
    const caseDiff = compareOutputsDetailed('Yes', 'YES');
    expect(caseDiff.passed).toBe(false);
    expect(caseDiff.reason).toBe('Differs only in letter case');

    const countDiff = compareOutputsDetailed('1 2', '1 2 3');
    expect(countDiff.passed).toBe(false);
    expect(countDiff.reason).toBe('Expected 3 token(s), got 2');
  });

  it('handles empty or nullish outputs safely', () => {
    expect(compareOutputs('', '')).toBe(true);
    expect(compareOutputs('', '1')).toBe(false);
    expect(compareOutputs(null, '1')).toBe(false);
  });
});
