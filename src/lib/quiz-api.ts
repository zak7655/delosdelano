import { apiClient, ApiError, type ApiClient } from "./api-client.ts";

export const QUIZ_VERSION = "v1" as const;
export const QUIZ_QUESTION_IDS = ["q1", "q2", "q3", "q4", "q5", "q6", "q7", "q8"] as const;

export type QuizQuestionId = (typeof QUIZ_QUESTION_IDS)[number];
export type QuizAnswerId = "а" | "б" | "в" | "г";
export type QuizResultType = "perfectionist" | "avoider" | "rebel" | "anxious";
export type QuizPlanId = "fear" | "full";

export interface QuizAnswer {
  questionId: QuizQuestionId;
  answerId: QuizAnswerId;
}

export interface QuizSubmissionPayload {
  submissionId: string;
  questionnaireVersion: typeof QUIZ_VERSION;
  answers: QuizAnswer[];
}

export interface SavedQuizResult {
  id: string;
  submissionId: string;
  questionnaireVersion: string;
  scoringVersion: string;
  answers: QuizAnswer[];
  scores: Record<QuizResultType, number>;
  resultType: QuizResultType;
  recommendedPlanId: QuizPlanId;
  completedAt: string;
}

const ANSWER_IDS = new Set<QuizAnswerId>(["а", "б", "в", "г"]);
const RESULT_TYPES = new Set<QuizResultType>(["perfectionist", "avoider", "rebel", "anxious"]);

function isQuizAnswer(value: unknown): value is QuizAnswer {
  if (typeof value !== "object" || value === null) return false;
  const answer = value as Partial<QuizAnswer>;
  return (
    QUIZ_QUESTION_IDS.includes(answer.questionId as QuizQuestionId) &&
    ANSWER_IDS.has(answer.answerId as QuizAnswerId)
  );
}

function isSavedQuizResult(value: unknown): value is SavedQuizResult {
  if (typeof value !== "object" || value === null) return false;
  const result = value as Partial<SavedQuizResult>;
  if (
    typeof result.id !== "string" ||
    typeof result.submissionId !== "string" ||
    typeof result.questionnaireVersion !== "string" ||
    typeof result.scoringVersion !== "string" ||
    !Array.isArray(result.answers) ||
    result.answers.length !== QUIZ_QUESTION_IDS.length ||
    !result.answers.every(isQuizAnswer) ||
    typeof result.scores !== "object" ||
    result.scores === null ||
    !RESULT_TYPES.has(result.resultType as QuizResultType) ||
    (result.recommendedPlanId !== "fear" && result.recommendedPlanId !== "full") ||
    typeof result.completedAt !== "string" ||
    Number.isNaN(Date.parse(result.completedAt))
  ) {
    return false;
  }

  const scores = result.scores as Partial<Record<QuizResultType, unknown>>;
  return [...RESULT_TYPES].every(
    (type) =>
      typeof scores[type] === "number" && Number.isInteger(scores[type]) && scores[type] >= 0,
  );
}

function requireSavedQuizResult(value: unknown): SavedQuizResult {
  if (!isSavedQuizResult(value)) {
    throw new ApiError("Сервер вернул неожиданный результат опроса", null, "response");
  }
  return value;
}

export async function getLatestQuizResult(
  client: ApiClient = apiClient,
): Promise<SavedQuizResult | null> {
  const response = await client.get<unknown>("/quiz", { auth: "required" });
  return response === undefined ? null : requireSavedQuizResult(response);
}

export async function submitQuizResult(
  payload: QuizSubmissionPayload,
  client: ApiClient = apiClient,
): Promise<SavedQuizResult> {
  return requireSavedQuizResult(await client.post<unknown>("/quiz", payload, { auth: "required" }));
}

export function quizErrorMessage(error: unknown, action: "load" | "submit"): string {
  if (!(error instanceof ApiError)) {
    return "Не удалось выполнить запрос. Попробуйте ещё раз.";
  }
  if (error.status === 401) return "Сессия завершилась. Войдите снова, чтобы продолжить.";
  if (error.kind === "network") {
    return action === "submit"
      ? "Не удалось сохранить результат. Ответы сохранены в этой сессии — попробуйте ещё раз."
      : "Не удалось загрузить результат. Проверьте подключение и попробуйте ещё раз.";
  }
  if (error.status === 400) return "Проверьте, что вы ответили на все вопросы.";
  if (error.status === 409) {
    return "Не удалось повторить отправку: ответы изменились. Отправьте результат ещё раз.";
  }
  return error.message || "Не удалось выполнить запрос. Попробуйте ещё раз.";
}
