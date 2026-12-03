import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError, type ApiClient } from "./api-client.ts";
import {
  getLatestQuizResult,
  submitQuizResult,
  type QuizSubmissionPayload,
  type SavedQuizResult,
} from "./quiz-api.ts";

const payload: QuizSubmissionPayload = {
  submissionId: "11111111-1111-4111-8111-111111111111",
  questionnaireVersion: "v1",
  answers: Array.from({ length: 8 }, (_, index) => ({
    questionId: `q${index + 1}` as QuizSubmissionPayload["answers"][number]["questionId"],
    answerId: "а" as const,
  })),
};

const result: SavedQuizResult = {
  id: "22222222-2222-4222-8222-222222222222",
  submissionId: payload.submissionId,
  questionnaireVersion: "v1",
  scoringVersion: "v1",
  answers: payload.answers,
  scores: { perfectionist: 8, avoider: 0, rebel: 0, anxious: 0 },
  resultType: "perfectionist",
  recommendedPlanId: "fear",
  completedAt: "2026-12-03T10:00:00Z",
};

function clientWith(overrides: Partial<ApiClient>): ApiClient {
  return {
    get: async () => result as never,
    post: async () => result as never,
    patch: async () => undefined as never,
    ...overrides,
  };
}

test("submits the exact questionnaire payload through authenticated POST", async () => {
  const calls: unknown[] = [];
  const client = clientWith({
    post: async (path, body, options) => {
      calls.push({ path, body, auth: options.auth });
      return result as never;
    },
  });

  assert.deepEqual(await submitQuizResult(payload, client), result);
  assert.deepEqual(calls, [{ path: "/quiz", body: payload, auth: "required" }]);
});

test("loads the latest result through authenticated GET and treats 204 as empty", async () => {
  const calls: unknown[] = [];
  const populated = clientWith({
    get: async (path, options) => {
      calls.push({ path, auth: options.auth });
      return result as never;
    },
  });
  assert.deepEqual(await getLatestQuizResult(populated), result);
  assert.deepEqual(calls, [{ path: "/quiz", auth: "required" }]);

  const empty = clientWith({ get: async () => undefined as never });
  assert.equal(await getLatestQuizResult(empty), null);
});

test("rejects an unexpected successful result instead of trusting client-visible values", async () => {
  const client = clientWith({
    post: async () => ({ ...result, scores: { perfectionist: "8" } }) as never,
  });
  await assert.rejects(
    submitQuizResult(payload, client),
    (error: unknown) => error instanceof ApiError && error.kind === "response",
  );
});
