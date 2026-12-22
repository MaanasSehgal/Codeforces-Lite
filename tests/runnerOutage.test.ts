import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { describeRejectedRunnerRequest, isRunnerDownAnswer } from "../src/utils/runnerOutage.ts";

const GATEWAY_PAGE =
  '<!DOCTYPE html>\n<html class="no-js" lang="en-US"><head><title>judge0.com | 502: Bad gateway</title>';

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
