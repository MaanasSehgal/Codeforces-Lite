import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  describeRejectedRunnerRequest,
  isRunnerDownAnswer,
  readRunnerOutageRecord,
  recordRunnerFailure,
  resolveRunnerDownUntilMs,
  RUNNER_OUTAGE_COOLDOWN_MS,
} from "../src/utils/runnerOutage.ts";

const GATEWAY_PAGE =
  '<!DOCTYPE html>\n<html class="no-js" lang="en-US"><head><title>judge0.com | 502: Bad gateway</title>';
const START_MS = 1_800_000_000_000;
const MINUTE_MS = 60 * 1000;

describe("isRunnerDownAnswer", () => {
  test("a server error means Judge0 is down", () => {
    for (const httpStatus of [500, 502, 503, 504, 520, 522]) {
      assert.equal(isRunnerDownAnswer(httpStatus, ""), true, String(httpStatus));
    }
  });

  test("an HTML gateway page means Judge0 is down, whatever the status", () => {
    assert.equal(isRunnerDownAnswer(502, GATEWAY_PAGE), true);
    assert.equal(isRunnerDownAnswer(200, GATEWAY_PAGE), true);
    assert.equal(isRunnerDownAnswer(403, "  <html>blocked</html>"), true);
  });

  test("a JSON rejection is not an outage", () => {
    assert.equal(
      isRunnerDownAnswer(422, '{"language_id":["language with id 999 doesn\'t exist"]}'),
      false
    );
    assert.equal(isRunnerDownAnswer(400, '{"error":"bad request"}'), false);
  });
});

describe("describeRejectedRunnerRequest", () => {
  test("shows the status and the JSON error of Judge0", () => {
    assert.equal(
      describeRejectedRunnerRequest(400, '{"error":"wrong source"}'),
      "The code runner rejected the request (HTTP 400). wrong source"
    );
    assert.equal(
      describeRejectedRunnerRequest(401, '{"message":"Authentication required"}'),
      "The code runner rejected the request (HTTP 401). Authentication required"
    );
  });

  test("never shows HTML or other text that is not JSON", () => {
    const outputLine = describeRejectedRunnerRequest(418, GATEWAY_PAGE);
    assert.equal(outputLine, "The code runner rejected the request (HTTP 418).");
    assert.doesNotMatch(outputLine, /</);
  });

  test("cuts a long JSON error", () => {
    const { length: outputLength } = describeRejectedRunnerRequest(
      400,
      JSON.stringify({ error: "x".repeat(1000) })
    );
    assert.ok(outputLength < 260, String(outputLength));
  });
});

describe("readRunnerOutageRecord", () => {
  test("reads a stored record", () => {
    assert.deepEqual(readRunnerOutageRecord('{"failureCount":2,"lastFailureAt":5}'), {
      failureCount: 2,
      lastFailureAt: 5,
    });
  });

  test("a missing or broken value reads as no failures", () => {
    const emptyRecord = { failureCount: 0, lastFailureAt: 0 };
    for (const storedValue of [null, "", "not json", "null", "[]", '{"failureCount":"two"}']) {
      assert.deepEqual(readRunnerOutageRecord(storedValue), emptyRecord, String(storedValue));
    }
  });
});

describe("outage cooldown", () => {
  const emptyRecord = readRunnerOutageRecord(null);

  test("one down answer does not pause Run", () => {
    const record = recordRunnerFailure(emptyRecord, START_MS);
    assert.equal(record.failureCount, 1);
    assert.equal(resolveRunnerDownUntilMs(record, START_MS), null);
  });

  test("a second down answer inside 10 minutes pauses Run for 10 minutes after it", () => {
    const firstRecord = recordRunnerFailure(emptyRecord, START_MS);
    const secondFailureMs = START_MS + 3 * MINUTE_MS;
    const secondRecord = recordRunnerFailure(firstRecord, secondFailureMs);
    assert.equal(secondRecord.failureCount, 2);
    assert.equal(
      resolveRunnerDownUntilMs(secondRecord, secondFailureMs),
      secondFailureMs + RUNNER_OUTAGE_COOLDOWN_MS
    );
  });

  test("Run is still paused 1 ms before the cooldown ends, and available at its end", () => {
    const record = { failureCount: 2, lastFailureAt: START_MS };
    const downUntilMs = START_MS + RUNNER_OUTAGE_COOLDOWN_MS;
    assert.equal(resolveRunnerDownUntilMs(record, downUntilMs - 1), downUntilMs);
    assert.equal(resolveRunnerDownUntilMs(record, downUntilMs), null);
  });

  test("a down answer after the cooldown starts a new count and does not pause Run", () => {
    const pausedRecord = { failureCount: 2, lastFailureAt: START_MS };
    const laterMs = START_MS + RUNNER_OUTAGE_COOLDOWN_MS + MINUTE_MS;
    const laterRecord = recordRunnerFailure(pausedRecord, laterMs);
    assert.equal(laterRecord.failureCount, 1);
    assert.equal(resolveRunnerDownUntilMs(laterRecord, laterMs), null);
  });

  test("a down answer while paused extends the pause", () => {
    const pausedRecord = { failureCount: 2, lastFailureAt: START_MS };
    const laterMs = START_MS + 5 * MINUTE_MS;
    const laterRecord = recordRunnerFailure(pausedRecord, laterMs);
    assert.equal(laterRecord.failureCount, 3);
    assert.equal(
      resolveRunnerDownUntilMs(laterRecord, laterMs),
      laterMs + RUNNER_OUTAGE_COOLDOWN_MS
    );
  });
});
