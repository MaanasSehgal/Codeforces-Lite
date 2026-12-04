import { describe, expect, it } from 'vitest';
import { executeCode } from '../src/executor.js';
import { detectCompilers } from '../src/languages.js';
import { computeCodeHash, getCachedBinary } from '../src/cache.js';

const compilers = detectCompilers();

describe('Codeforces-Lite local executor', () => {
  it('rejects unsupported languages cleanly', async () => {
    const res = await executeCode('puts 1', 'ruby', [''], 2);
    expect(res.compile_error).toContain('not supported');
    expect(res.results).toEqual([]);
  });

  it.skipIf(!compilers.python)('executes Python code against multiple test cases', async () => {
    const code = `
a, b = map(int, input().split())
print(a + b)
`;
    const res = await executeCode(code, 'python', ['2 3\n', '10 20\n'], 2);
    expect(res.compile_error).toBe('');
    expect(res.results).toHaveLength(2);
    expect(res.results[0].stdout.trim()).toBe('5');
    expect(res.results[1].stdout.trim()).toBe('30');
  });

  it.skipIf(!compilers.python)('enforces timeout on Python infinite loop', async () => {
    const res = await executeCode('while True:\n  pass\n', 'python', [''], 1);
    expect(res.compile_error).toBe('');
    expect(res.results[0].timedOut).toBe(true);
    expect(res.results[0].stderr).toContain('Time Limit Exceeded');
  });

  it.skipIf(!compilers.cpp)('compiles, caches, and executes C++ code', async () => {
    const code = `
#include <iostream>
using namespace std;
int main() {
    int a, b;
    cin >> a >> b;
    cout << a * b << "\\n";
    return 0;
}
`;
    const res1 = await executeCode(code, 'cpp', ['4 5\n', '7 8\n'], 2);
    expect(res1.compile_error).toBe('');
    expect(res1.results.map((r) => r.stdout.trim())).toEqual(['20', '56']);

    // Second run should hit the binary cache
    const res2 = await executeCode(code, 'cpp', ['3 9\n'], 2);
    expect(res2.compile_error).toBe('');
    expect(res2.results[0].stdout.trim()).toBe('27');
    expect(
      getCachedBinary(
        computeCodeHash(code, ['g++', '-O2', '-std=c++17', '-DONLINE_JUDGE'])
      )
    ).toBeDefined();
  });

  it.skipIf(!compilers.cpp)('reports C++ compilation errors', async () => {
    const res = await executeCode('int main() { return x; }', 'cpp', [''], 2);
    expect(res.compile_error).not.toBe('');
    expect(res.results).toEqual([]);
  });

  it.skipIf(!compilers.cpp)('enforces timeout on C++ infinite loop', async () => {
    const res = await executeCode('int main() { while (true) {} return 0; }', 'cpp', [''], 1);
    expect(res.compile_error).toBe('');
    expect(res.results[0].timedOut).toBe(true);
    expect(res.results[0].stderr).toContain('Time Limit Exceeded');
  });
});
