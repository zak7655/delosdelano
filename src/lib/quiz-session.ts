import { useEffect, useSyncExternalStore } from "react";

import { ApiError, type ApiClient } from "./api-client.ts";
import {
  endAuthSessionForSession,
  getAuthSessionSnapshot,
  isCurrentAuthSession,
  subscribeToAuthSession,
  type AuthSessionSnapshot,
} from "./auth-session.ts";
import {
  getLatestQuizResult,
  QUIZ_QUESTION_IDS,
  QUIZ_VERSION,
  submitQuizResult,
  type QuizAnswer,
  type QuizAnswerId,
  type QuizQuestionId,
  type QuizSubmissionPayload,
  type SavedQuizResult,
} from "./quiz-api.ts";
import { store } from "./storage.ts";

export interface QuizDraft {
  answers: Partial<Record<QuizQuestionId, QuizAnswerId>>;
  step: number;
}

export interface QuizSessionState {
  generation: number;
  userId: string | null;
  draft: QuizDraft | null;
  pendingSubmission: QuizSubmissionPayload | null;
  result: SavedQuizResult | null;
  loadState: "idle" | "loading" | "ready" | "error";
}

const listeners = new Set<() => void>();
let inFlightLoad: { key: string; promise: Promise<SavedQuizResult | null> } | null = null;

function stateForCurrentSession(): QuizSessionState {
  const session = getAuthSessionSnapshot();
  return {
    generation: session?.generation ?? 0,
    userId: session?.userId ?? null,
    draft: null,
    pendingSubmission: null,
    result: null,
    loadState: "idle",
  };
}

let state = stateForCurrentSession();
const serverState: QuizSessionState = {
  generation: 0,
  userId: null,
  draft: null,
  pendingSubmission: null,
  result: null,
  loadState: "idle",
};

function emit(next: QuizSessionState): void {
  state = next;
  listeners.forEach((listener) => listener());
}

function matches(session: AuthSessionSnapshot): boolean {
  return (
    isCurrentAuthSession(session) &&
    state.generation === session.generation &&
    state.userId === session.userId
  );
}

function cloneDraft(draft: QuizDraft): QuizDraft {
  return { step: draft.step, answers: { ...draft.answers } };
}

function clonePayload(payload: QuizSubmissionPayload): QuizSubmissionPayload {
  return { ...payload, answers: payload.answers.map((answer) => ({ ...answer })) };
}

function sameAnswers(left: QuizAnswer[], right: QuizAnswer[]): boolean {
  return (
    left.length === right.length &&
    left.every(
      (answer, index) =>
        answer.questionId === right[index]?.questionId &&
        answer.answerId === right[index]?.answerId,
    )
  );
}

function canonicalAnswers(draft: QuizDraft): QuizAnswer[] | null {
  const answers: QuizAnswer[] = [];
  for (const questionId of QUIZ_QUESTION_IDS) {
    const answerId = draft.answers[questionId];
    if (!answerId) return null;
    answers.push({ questionId, answerId });
  }
  return answers;
}

function cacheLegacyResult(result: SavedQuizResult | null, session: AuthSessionSnapshot): void {
  if (!matches(session)) return;
  if (!result) {
    store.clearQuiz(session);
    return;
  }
  store.setQuiz(
    {
      type: result.resultType,
      trigger: "",
      impact: Math.max(...Object.values(result.scores)),
      answers: [],
      takenAt: Date.parse(result.completedAt),
    },
    session,
  );
}

export function getQuizSessionState(): QuizSessionState {
  return state;
}

export function subscribeToQuizSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useQuizSessionState(): QuizSessionState {
  return useSyncExternalStore(subscribeToQuizSession, getQuizSessionState, () => serverState);
}

export function useEnsureLatestQuizResult(): QuizSessionState {
  const quizState = useQuizSessionState();
  useEffect(() => {
    const session = getAuthSessionSnapshot();
    if (!session || quizState.loadState !== "idle") return;
    void loadLatestQuizForSession(session).catch(() => undefined);
  }, [quizState.generation, quizState.userId, quizState.loadState]);
  return quizState;
}

export function saveQuizDraft(session: AuthSessionSnapshot, draft: QuizDraft): boolean {
  if (!matches(session)) return false;
  const answers = canonicalAnswers(draft);
  const pendingSubmission =
    state.pendingSubmission && answers && sameAnswers(state.pendingSubmission.answers, answers)
      ? state.pendingSubmission
      : null;
  emit({ ...state, draft: cloneDraft(draft), pendingSubmission });
  return true;
}

export function beginQuizRetake(session: AuthSessionSnapshot): boolean {
  if (!matches(session)) return false;
  emit({ ...state, draft: { answers: {}, step: 0 }, pendingSubmission: null });
  return true;
}

export function prepareQuizSubmission(
  session: AuthSessionSnapshot,
  createId: () => string = () => crypto.randomUUID(),
): QuizSubmissionPayload | null {
  if (!matches(session) || !state.draft) return null;
  const answers = canonicalAnswers(state.draft);
  if (!answers) return null;

  if (
    state.pendingSubmission &&
    state.pendingSubmission.questionnaireVersion === QUIZ_VERSION &&
    sameAnswers(state.pendingSubmission.answers, answers)
  ) {
    return clonePayload(state.pendingSubmission);
  }

  const payload: QuizSubmissionPayload = {
    submissionId: createId(),
    questionnaireVersion: QUIZ_VERSION,
    answers,
  };
  emit({ ...state, pendingSubmission: clonePayload(payload) });
  return payload;
}

export function discardPendingQuizSubmission(session: AuthSessionSnapshot): boolean {
  if (!matches(session)) return false;
  emit({ ...state, pendingSubmission: null });
  return true;
}

export function acceptSubmittedQuizResult(
  session: AuthSessionSnapshot,
  result: SavedQuizResult,
): boolean {
  if (!matches(session)) return false;
  cacheLegacyResult(result, session);
  emit({
    ...state,
    result,
    draft: null,
    pendingSubmission: null,
    loadState: "ready",
  });
  return true;
}

export async function submitQuizForSession(
  session: AuthSessionSnapshot,
  payload: QuizSubmissionPayload,
  client?: ApiClient,
): Promise<SavedQuizResult | null> {
  try {
    const result = await submitQuizResult(payload, client);
    return acceptSubmittedQuizResult(session, result) ? result : null;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) endAuthSessionForSession(session);
    throw error;
  }
}

export function cacheLatestQuizResult(
  session: AuthSessionSnapshot,
  result: SavedQuizResult | null,
): boolean {
  if (!matches(session)) return false;
  cacheLegacyResult(result, session);
  emit({ ...state, result, loadState: "ready" });
  return true;
}

export function loadLatestQuizForSession(
  session: AuthSessionSnapshot,
  options: { client?: ApiClient; force?: boolean } = {},
): Promise<SavedQuizResult | null> {
  if (!matches(session)) return Promise.resolve(null);
  if (!options.force && state.loadState === "ready") return Promise.resolve(state.result);

  const key = `${session.generation}:${session.userId}`;
  if (!options.force && inFlightLoad?.key === key) return inFlightLoad.promise;

  emit({ ...state, loadState: "loading" });
  const promise = getLatestQuizResult(options.client)
    .then((result) => {
      cacheLatestQuizResult(session, result);
      return matches(session) ? result : null;
    })
    .catch((error: unknown) => {
      if (error instanceof ApiError && error.status === 401) endAuthSessionForSession(session);
      if (matches(session)) emit({ ...state, loadState: "error" });
      throw error;
    })
    .finally(() => {
      if (inFlightLoad?.key === key) inFlightLoad = null;
    });
  inFlightLoad = { key, promise };
  return promise;
}

subscribeToAuthSession(() => {
  inFlightLoad = null;
  emit(stateForCurrentSession());
});
