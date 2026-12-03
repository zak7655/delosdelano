import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import type { ApiClient } from "./api-client.ts";
import { endAuthSession, getAuthSessionSnapshot, startAuthSession } from "./auth-session.ts";
import type { QuizAnswerId, QuizQuestionId, SavedQuizResult } from "./quiz-api.ts";
import {
  acceptSubmittedQuizResult,
  beginQuizRetake,
  getQuizSessionState,
  loadLatestQuizForSession,
  prepareQuizSubmission,
  saveQuizDraft,
} from "./quiz-session.ts";

const result: SavedQuizResult = {
  id: "22222222-2222-4222-8222-222222222222",
  submissionId: "11111111-1111-4111-8111-111111111111",
  questionnaireVersion: "v1",
  scoringVersion: "v1",
  answers: Array.from({ length: 8 }, (_, index) => ({
    questionId: `q${index + 1}` as QuizQuestionId,
    answerId: "а" as QuizAnswerId,
  })),
  scores: { perfectionist: 8, avoider: 0, rebel: 0, anxious: 0 },
  resultType: "perfectionist",
  recommendedPlanId: "fear",
  completedAt: "2026-12-03T10:00:00Z",
};

function installWindow(): void {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { localStorage: { removeItem: () => undefined } },
  });
}

function start(userId = "user-a") {
  installWindow();
  startAuthSession({
    token: `token-${userId}`,
    user: { id: userId, email: `${userId}@example.test`, name: userId },
  });
  const session = getAuthSessionSnapshot();
  assert.ok(session);
  return session;
}

function completeAnswers(answerId: QuizAnswerId = "а") {
  return Object.fromEntries(
    Array.from({ length: 8 }, (_, index) => [`q${index + 1}`, answerId]),
  ) as Record<QuizQuestionId, QuizAnswerId>;
}

function clientReturning(value: SavedQuizResult | undefined): ApiClient {
  return {
    get: async () => value as never,
    post: async () => value as never,
    patch: async () => undefined as never,
  };
}

afterEach(() => {
  endAuthSession();
  Reflect.deleteProperty(globalThis, "window");
});

test("an uncertain retry reuses the same UUID and exact payload", () => {
  const session = start();
  saveQuizDraft(session, { answers: completeAnswers(), step: 7 });

  const first = prepareQuizSubmission(session, () => "submission-1");
  const retry = prepareQuizSubmission(session, () => "should-not-be-used");

  assert.deepEqual(retry, first);
  assert.equal(retry?.submissionId, "submission-1");
});

test("changed answers and intentional retakes receive a new UUID", () => {
  const session = start();
  saveQuizDraft(session, { answers: completeAnswers(), step: 7 });
  assert.equal(prepareQuizSubmission(session, () => "submission-1")?.submissionId, "submission-1");

  saveQuizDraft(session, { answers: { ...completeAnswers(), q8: "б" }, step: 7 });
  saveQuizDraft(session, { answers: completeAnswers(), step: 7 });
  assert.equal(prepareQuizSubmission(session, () => "submission-2")?.submissionId, "submission-2");

  acceptSubmittedQuizResult(session, result);
  beginQuizRetake(session);
  saveQuizDraft(session, { answers: completeAnswers("в"), step: 7 });
  assert.equal(prepareQuizSubmission(session, () => "submission-3")?.submissionId, "submission-3");
});

test("loading a saved result does not overwrite an active retake draft", async () => {
  const session = start();
  const draft = { answers: { q1: "б" as const }, step: 1 };
  saveQuizDraft(session, draft);

  await loadLatestQuizForSession(session, { client: clientReturning(result) });

  assert.deepEqual(getQuizSessionState().draft, draft);
  assert.equal(getQuizSessionState().result?.id, result.id);
  assert.equal(getQuizSessionState().loadState, "ready");
});

test("an empty 204 result is cached as a ready empty state", async () => {
  const session = start();
  assert.equal(
    await loadLatestQuizForSession(session, { client: clientReturning(undefined) }),
    null,
  );
  assert.equal(getQuizSessionState().result, null);
  assert.equal(getQuizSessionState().loadState, "ready");
});

test("logout or account switching clears drafts and blocks a stale response", async () => {
  const sessionA = start("user-a");
  saveQuizDraft(sessionA, { answers: { q1: "а" }, step: 1 });
  let resolveLoad!: (value: SavedQuizResult) => void;
  const delayed = new Promise<SavedQuizResult>((resolve) => {
    resolveLoad = resolve;
  });
  const client: ApiClient = {
    get: async () => (await delayed) as never,
    post: async () => result as never,
    patch: async () => undefined as never,
  };
  const oldLoad = loadLatestQuizForSession(sessionA, { client });

  startAuthSession({
    token: "token-user-b",
    user: { id: "user-b", email: "b@example.test", name: "B" },
  });
  resolveLoad(result);
  assert.equal(await oldLoad, null);
  assert.equal(getQuizSessionState().userId, "user-b");
  assert.equal(getQuizSessionState().draft, null);
  assert.equal(getQuizSessionState().result, null);
});
