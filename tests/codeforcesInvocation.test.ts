import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  buildCodeforcesTestCaseVerdict,
  CODEFORCES_RUN_VERDICTS,
  parseInvocationStat,
  readInvocationId,
  readInvocationReport,
} from "../src/utils/codeforcesInvocation.ts";

describe("readInvocationId", () => {
  test("reads the id of a started invocation", () => {
    assert.equal(readInvocationId({ customTestSubmitId: 123456 }), 123456);
    assert.equal(readInvocationId({ customTestSubmitId: "98765" }), 98765);
  });

  test("returns null for a refused or broken answer", () => {
    assert.equal(readInvocationId({ error__source: "You are not logged in" }), null);
    assert.equal(readInvocationId({ customTestSubmitId: 0 }), null);
    assert.equal(readInvocationId({ customTestSubmitId: "abc" }), null);
    assert.equal(readInvocationId(null), null);
    assert.equal(readInvocationId("<html>Just a moment...</html>"), null);
  });
});

describe("readInvocationReport", () => {
  test("returns null while the invocation still runs", () => {
    assert.equal(readInvocationReport({ verdict: null, output: null, stat: null }), null);
    assert.equal(readInvocationReport({ verdict: "OK", output: null }), null);
    assert.equal(readInvocationReport({}), null);
    assert.equal(readInvocationReport(null), null);
  });

  test("reads a finished invocation", () => {
    assert.deepEqual(
      readInvocationReport({ verdict: "OK", output: "42\n", stat: "Used: 15 ms, 3400 KB" }),
      { verdict: "OK", output: "42\n", stat: "Used: 15 ms, 3400 KB" }
    );
  });

  test("keeps an empty output and a missing stat", () => {
    assert.deepEqual(readInvocationReport({ verdict: "OK", output: "" }), {
      verdict: "OK",
      output: "",
      stat: "",
    });
  });
});

describe("parseInvocationStat", () => {
  test("reads time, memory in KB and the exit code", () => {
    assert.deepEqual(parseInvocationStat("=====\nUsed: 46 ms, 3400 KB\nexit code is 3"), {
      timeMs: 46,
      memoryKb: 3400,
      exitCode: 3,
    });
  });

  test("converts memory in MB to KB", () => {
    assert.equal(parseInvocationStat("Used: 10 ms, 2.5 MB").memoryKb, 2560);
  });

  test("returns zeros and no exit code for an empty stat", () => {
    assert.deepEqual(parseInvocationStat(""), { timeMs: 0, memoryKb: 0, exitCode: null });
  });
});

describe("buildCodeforcesTestCaseVerdict", () => {
  test("an accepted program shows its output with no error", () => {
    const testCaseVerdict = buildCodeforcesTestCaseVerdict(
      { verdict: "OK", output: "2\n2 1\n", stat: "Used: 15 ms, 3400 KB" },
      2
    );
    assert.deepEqual(testCaseVerdict, {
      output: "2\n2 1\n",
      errorMessage: null,
      TimeAndMemory: { Time: "15", Memory: "3400" },
    });
  });

  test("an accepted program that prints nothing gets the empty output message", () => {
    const { output, errorMessage } = buildCodeforcesTestCaseVerdict(
      { verdict: "OK", output: "", stat: "Used: 0 ms, 0 KB" },
      1
    );
    assert.match(output, /No output/);
    assert.equal(errorMessage, null);
  });

  test("a compile error shows the compiler message", () => {
    const { output, errorMessage } = buildCodeforcesTestCaseVerdict(
      {
        verdict: "COMPILATION_ERROR",
        output: "Can't compile file:\nprogram.cpp:1:1: error: expected unqualified-id",
        stat: "",
      },
      1
    );
    assert.equal(errorMessage, CODEFORCES_RUN_VERDICTS.COMPILATION_ERROR);
    assert.match(output, /^Compilation Error: Can't compile file/);
  });

  test("a program that prints the words compilation error is still accepted", () => {
    const { errorMessage } = buildCodeforcesTestCaseVerdict(
      { verdict: "OK", output: "compilation error", stat: "Used: 1 ms, 1 KB" },
      1
    );
    assert.equal(errorMessage, null);
  });

  test("a run over the problem time limit gets Time Limit Exceeded", () => {
    const { errorMessage } = buildCodeforcesTestCaseVerdict(
      { verdict: "OK", output: "1", stat: "Used: 2500 ms, 100 KB" },
      2
    );
    assert.equal(errorMessage, CODEFORCES_RUN_VERDICTS.TIME_LIMIT_EXCEEDED);
  });

  test("a run under the time limit, or with no time limit on the page, is accepted", () => {
    const report = { verdict: "OK", output: "1", stat: "Used: 2500 ms, 100 KB" };
    assert.equal(buildCodeforcesTestCaseVerdict(report, 3).errorMessage, null);
    assert.equal(buildCodeforcesTestCaseVerdict(report, 0).errorMessage, null);
  });

  test("a time limit or idleness verdict gets Time Limit Exceeded", () => {
    for (const verdict of ["TIME_LIMIT_EXCEEDED", "IDLENESS_LIMIT_EXCEEDED"]) {
      const { errorMessage } = buildCodeforcesTestCaseVerdict(
        { verdict, output: "", stat: "" },
        2
      );
      assert.equal(errorMessage, CODEFORCES_RUN_VERDICTS.TIME_LIMIT_EXCEEDED, verdict);
    }
  });

  test("a memory limit verdict gets Memory Limit Exceeded", () => {
    const { errorMessage } = buildCodeforcesTestCaseVerdict(
      { verdict: "MEMORY_LIMIT_EXCEEDED", output: "", stat: "" },
      2
    );
    assert.equal(errorMessage, CODEFORCES_RUN_VERDICTS.MEMORY_LIMIT_EXCEEDED);
  });

  test("a nonzero exit code gets Runtime Error with the code and the output", () => {
    const { output, errorMessage } = buildCodeforcesTestCaseVerdict(
      { verdict: "OK", output: "partial", stat: "Used: 5 ms, 10 KB\nexit code is 139" },
      2
    );
    assert.equal(errorMessage, CODEFORCES_RUN_VERDICTS.RUNTIME_ERROR);
    assert.equal(output, "Runtime Error (exit code 139): partial");
  });

  test("a zero exit code stays accepted", () => {
    const { errorMessage } = buildCodeforcesTestCaseVerdict(
      { verdict: "OK", output: "1", stat: "Used: 5 ms, 10 KB\nexit code is 0" },
      2
    );
    assert.equal(errorMessage, null);
  });

  test("a runtime error verdict gets Runtime Error", () => {
    const { output, errorMessage } = buildCodeforcesTestCaseVerdict(
      { verdict: "RUNTIME_ERROR", output: "", stat: "" },
      2
    );
    assert.equal(errorMessage, CODEFORCES_RUN_VERDICTS.RUNTIME_ERROR);
    assert.equal(output, "Runtime Error");
  });
});
