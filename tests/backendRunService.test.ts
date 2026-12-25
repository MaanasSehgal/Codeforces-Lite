import { afterEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import "./support/srcAlias.ts";

const { default: backendRunService, BACKEND_RUN_FAILURES } =
  await import("src/utils/services/backend-run-service");

const MAIN_HOST_URL = "https://cflite.maanassehgal.com/api/runs";
const STANDBY_HOST_URL = "https://codeforces-lite-backend.vercel.app/api/runs";

const ACCEPTED_STATUS_ID = 3;
const INTERNAL_ERROR_STATUS_ID = 13;

const realFetch = globalThis.fetch;
const realTimeout = AbortSignal.timeout.bind(AbortSignal);

const RUN_REQUEST = {
  eventId: "6a9f1c0b0123456789abcdef",
  userData: { handle: "tourist", browser: "Chrome", version: "1.6.2" },
  codeInfo: { codeLanguage: "cpp", problemUrl: "", problemName: "A. Sum", codeBytes: 12 },
  source: btoa("int main(){}"),
  timeLimit: 2,
  cases: [
    { stdin: btoa("1"), expected: btoa("1") },
    { stdin: btoa("2"), expected: btoa("2") },
  ],
};

type HostAnswer = Error | { httpStatus?: number; body: unknown };

/**
 * Answers the requests in order with `hostAnswers`; the last answer repeats. An Error is an
 * unreachable host. Returns the list of requests.
 */
const answerRequestsWith = (...hostAnswers: HostAnswer[]) => {
  const requests: { url: string; options: RequestInit }[] = [];
  globalThis.fetch = async (url, options = {}) => {
    const hostAnswer = hostAnswers[Math.min(requests.length, hostAnswers.length - 1)];
    requests.push({ url: String(url), options });
    if (hostAnswer instanceof Error) {
      throw hostAnswer;
    }
    const { httpStatus = 200, body } = hostAnswer;
    return new Response(typeof body === "string" ? body : JSON.stringify(body), {
      status: httpStatus,
    });
  };
  return requests;
};

const buildRunAnswer = ({
  recorded = true,
  statusIds = [ACCEPTED_STATUS_ID, ACCEPTED_STATUS_ID],
}) => ({
  body: {
    recorded,
    verdict: "Accepted",
    results: statusIds.map((statusId) => ({ status_id: statusId })),
  },
});

afterEach(() => {
  globalThis.fetch = realFetch;
  mock.restoreAll();
});

const { RATE_LIMITED, TIMED_OUT, HOST_DOWN, UNREACHABLE, TOO_LARGE, FAILED } = BACKEND_RUN_FAILURES;

const runOnce = () => backendRunService.runSampleTests(RUN_REQUEST);

describe("runSampleTests", () => {
  test("the main host gets one post that carries the event id and no keepalive", async () => {
    const requests = answerRequestsWith(buildRunAnswer({}));

    const backendRun = await runOnce();

    assert.ok(backendRun.isRun);
    const { isRecorded, results } = backendRun;
    assert.equal(isRecorded, true);
    assert.equal(results.length, 2);
    assert.equal(requests.length, 1);
    const [{ url, options }] = requests;
    assert.equal(url, MAIN_HOST_URL);
    assert.equal(options.keepalive, undefined);
    assert.deepEqual(JSON.parse(String(options.body)), RUN_REQUEST);
  });

  test("should give the note of the backend, or an empty one from a backend without notes", async () => {
    const { body } = buildRunAnswer({});
    const noteCases: [object, string][] = [
      [{ ...body, note: "May be valid." }, "May be valid."],
      [{ ...body, note: null }, ""],
      [body, ""],
    ];
    for (const [answerBody, expectedNote] of noteCases) {
      answerRequestsWith({ body: answerBody });

      const backendRun = await runOnce();

      assert.ok(backendRun.isRun);
      assert.equal(backendRun.note, expectedNote);
    }
  });

  test("a run that the backend did not count keeps the verdict of the server", async () => {
    answerRequestsWith(buildRunAnswer({ recorded: false }));

    const backendRun = await runOnce();

    assert.ok(backendRun.isRun);
    const { isRecorded, verdict } = backendRun;
    assert.equal(isRecorded, false);
    assert.equal(verdict, "Accepted");
  });

  test("the standby gets the same post when the main host is clearly not able to run", async () => {
    const gatewayPage = (httpStatus: number) => ({ httpStatus, body: "<html></html>" });
    const routeAnswer = (httpStatus: number) => ({ httpStatus, body: { message: "no" } });
    const mainHostAnswers: HostAnswer[] = [
      // A refused connection, or a gateway page without CORS headers.
      new TypeError("Failed to fetch"),
      // The route says that it cannot take the run.
      routeAnswer(404),
      routeAnswer(502),
      routeAnswer(503),
      // A gateway answers in place of the route, whatever its status.
      gatewayPage(403),
      gatewayPage(429),
      gatewayPage(500),
      gatewayPage(504),
      gatewayPage(520),
      gatewayPage(524),
      { httpStatus: 530, body: "error code: 1033" },
      { httpStatus: 403, body: { success: false, errors: [] } },
    ];

    for (const mainHostAnswer of mainHostAnswers) {
      const requests = answerRequestsWith(mainHostAnswer, buildRunAnswer({}));
      const answerName = String(JSON.stringify(mainHostAnswer));

      const backendRun = await runOnce();

      assert.equal(backendRun.isRun, true, answerName);
      assert.deepEqual(
        requests.map(({ url }) => url),
        [MAIN_HOST_URL, STANDBY_HOST_URL],
        answerName
      );
      assert.equal(requests[0].options.body, requests[1].options.body, answerName);
    }
  });

  test("any other answer of the route ends the run with the message of the route", async () => {
    const routeAnswers = [
      { httpStatus: 400, verdict: FAILED.verdict },
      { httpStatus: 403, verdict: FAILED.verdict },
      { httpStatus: 413, verdict: FAILED.verdict },
      { httpStatus: 422, verdict: FAILED.verdict },
      { httpStatus: 429, verdict: RATE_LIMITED.verdict },
      { httpStatus: 500, verdict: FAILED.verdict },
    ];

    for (const { httpStatus, verdict } of routeAnswers) {
      const message = `Route message ${httpStatus}`;
      const requests = answerRequestsWith({ httpStatus, body: { message } }, buildRunAnswer({}));

      assert.deepEqual(await runOnce(), { isRun: false, verdict, message });
      assert.equal(requests.length, 1, message);
    }
  });

  test("a success answer without every result fails the run and skips the standby", async () => {
    const mainHostAnswers = [
      { httpStatus: 200, body: "<html></html>" },
      { httpStatus: 200, body: { recorded: true } },
      { httpStatus: 200, body: { recorded: true, results: null } },
      buildRunAnswer({ statusIds: [ACCEPTED_STATUS_ID] }),
      buildRunAnswer({ statusIds: [ACCEPTED_STATUS_ID, INTERNAL_ERROR_STATUS_ID] }),
    ];

    for (const mainHostAnswer of mainHostAnswers) {
      const requests = answerRequestsWith(mainHostAnswer, buildRunAnswer({}));
      const answerName = JSON.stringify(mainHostAnswer);

      assert.deepEqual(await runOnce(), FAILED, answerName);
      assert.equal(requests.length, 1, answerName);
    }
  });

  test("two failing hosts end the run with what a host answered, else unreachable", async () => {
    const unreachable = new TypeError("Failed to fetch");
    const busy = { httpStatus: 503, body: { message: "Busy" } };
    const busyFailure = { isRun: false, verdict: FAILED.verdict, message: "Busy" };
    const page = (httpStatus: number) => ({ httpStatus, body: "<html></html>" });
    const limited = { httpStatus: 429, body: { message: "Slow down" } };
    const limitedFailure = { isRun: false, verdict: RATE_LIMITED.verdict, message: "Slow down" };
    const hostPairs = [
      { hostAnswers: [busy, busy], runFailure: busyFailure },
      { hostAnswers: [busy, unreachable], runFailure: busyFailure },
      { hostAnswers: [unreachable, busy], runFailure: busyFailure },
      { hostAnswers: [busy, page(404)], runFailure: busyFailure },
      { hostAnswers: [page(404), busy], runFailure: busyFailure },
      { hostAnswers: [page(521), limited], runFailure: limitedFailure },
      { hostAnswers: [unreachable, unreachable], runFailure: UNREACHABLE },
      { hostAnswers: [page(404), unreachable], runFailure: HOST_DOWN },
      { hostAnswers: [unreachable, page(530)], runFailure: HOST_DOWN },
      { hostAnswers: [page(403), page(403)], runFailure: HOST_DOWN },
      { hostAnswers: [page(429), unreachable], runFailure: RATE_LIMITED },
      { hostAnswers: [unreachable, page(413)], runFailure: TOO_LARGE },
      { hostAnswers: [page(504), page(504)], runFailure: TIMED_OUT },
    ];

    for (const [pairIndex, { hostAnswers, runFailure }] of hostPairs.entries()) {
      const requests = answerRequestsWith(...hostAnswers);

      assert.deepEqual(await runOnce(), runFailure, `pair ${pairIndex}`);
      assert.equal(requests.length, 2, `pair ${pairIndex}`);
    }
  });

  test("a run that uses the whole wait of 55 s never reaches the standby", async () => {
    // A host that takes the post and never answers, with the wait cut to 100 ms.
    let receivedPostCount = 0;
    const silentHost = createServer(() => {
      receivedPostCount++;
    });
    await new Promise<void>((resolve) => silentHost.listen(0, "127.0.0.1", resolve));
    const { port } = silentHost.address() as { port: number };
    const timeoutMock = mock.method(AbortSignal, "timeout", () => realTimeout(100));
    globalThis.fetch = (_url, options) => realFetch(`http://127.0.0.1:${port}/`, options);

    try {
      assert.deepEqual(await runOnce(), TIMED_OUT);

      assert.equal(receivedPostCount, 1);
      assert.deepEqual(
        timeoutMock.mock.calls.map(({ arguments: [waitMs] }) => waitMs),
        [55 * 1000]
      );
    } finally {
      silentHost.closeAllConnections();
      silentHost.close();
    }
  });
});
