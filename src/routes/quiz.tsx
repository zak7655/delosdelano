import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Shell } from "@/components/Shell";
import { AuthGate } from "@/components/AuthGate";
import { DoodleStar } from "@/components/Doodles";
import { Button } from "@/components/ui/button";
import { questions, typeInfo, type OptionKey } from "@/lib/quiz-data";
import {
  getAuthSessionSnapshot,
  isCurrentAuthSession,
  useAuthSessionGeneration,
  useAuthUser,
} from "@/lib/auth-session";
import { ApiError } from "@/lib/api-client";
import { quizErrorMessage, type QuizAnswerId, type QuizQuestionId } from "@/lib/quiz-api";
import {
  discardPendingQuizSubmission,
  getQuizSessionState,
  prepareQuizSubmission,
  saveQuizDraft,
  submitQuizForSession,
} from "@/lib/quiz-session";
import { store } from "@/lib/storage";

export const Route = createFileRoute("/quiz")({
  head: () => ({
    meta: [
      { title: "Опрос — DeloSdelano" },
      { name: "description", content: "8 вопросов, чтобы определить тип прокрастинации." },
    ],
  }),
  component: QuizPage,
});

const HOTKEY_TO_KEY: Record<string, OptionKey> = {
  "1": "а",
  "2": "б",
  "3": "в",
  "4": "г",
  a: "а",
  b: "б",
  v: "в",
  g: "г",
};

function QuizPage() {
  const sessionGeneration = useAuthSessionGeneration();
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  return (
    <Shell>
      <AuthGate title="Войдите, чтобы пройти опрос" notice={sessionNotice}>
        {() => (
          <QuizWorkspace
            key={sessionGeneration}
            onSessionExpired={() =>
              setSessionNotice("Сессия завершилась. Войдите снова, чтобы продолжить.")
            }
          />
        )}
      </AuthGate>
    </Shell>
  );
}

function QuizWorkspace({ onSessionExpired }: { onSessionExpired: () => void }) {
  const nav = useNavigate();
  const initialDraft = getQuizSessionState().draft;
  const [answers, setAnswers] = useState<Record<number, OptionKey>>(() =>
    Object.fromEntries(
      Object.entries(initialDraft?.answers ?? {}).map(([questionId, answerId]) => [
        Number(questionId.slice(1)) - 1,
        answerId,
      ]),
    ),
  );
  const [step, setStep] = useState(initialDraft?.step ?? 0);
  const [submitPending, setSubmitPending] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const user = useAuthUser();

  const answered = Object.keys(answers).length;
  const total = questions.length;
  const allAnswered = answered === total;

  const currentIdx = Math.min(step, total - 1);
  const currentQ = questions[currentIdx];
  const currentSelected = answers[currentIdx];

  function persistDraft(nextAnswers: Record<number, OptionKey>, nextStep: number) {
    const session = getAuthSessionSnapshot();
    if (!session) return;
    const draftAnswers = Object.fromEntries(
      Object.entries(nextAnswers).map(([index, answerId]) => [
        `q${Number(index) + 1}` as QuizQuestionId,
        answerId as QuizAnswerId,
      ]),
    );
    saveQuizDraft(session, { answers: draftAnswers, step: nextStep });
  }

  function pick(qIndex: number, key: OptionKey) {
    setSubmitError(null);
    setAnswers((prev) => {
      const next = { ...prev, [qIndex]: key };
      persistDraft(next, step);
      return next;
    });
  }

  function goNext() {
    if (currentIdx < total - 1) {
      const nextStep = currentIdx + 1;
      setStep(nextStep);
      persistDraft(answers, nextStep);
    }
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function goPrev() {
    if (currentIdx > 0) {
      const nextStep = currentIdx - 1;
      setStep(nextStep);
      persistDraft(answers, nextStep);
    }
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Клавиатурные хоткеи 1..4 → варианты а/б/в/г для текущего вопроса.
  const pickForCurrent = useCallback(
    (key: OptionKey) => {
      pick(currentIdx, key);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentIdx, answers],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const mapped = HOTKEY_TO_KEY[e.key.toLowerCase()];
      if (!mapped) return;
      pickForCurrent(mapped);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pickForCurrent]);

  async function finish() {
    if (!allAnswered || submitPending) return;
    const session = getAuthSessionSnapshot();
    if (!session) return;
    persistDraft(answers, step);
    const payload = prepareQuizSubmission(session);
    if (!payload) {
      setSubmitError("Ответьте на все вопросы перед отправкой.");
      return;
    }

    setSubmitPending(true);
    setSubmitError(null);
    try {
      const result = await submitQuizForSession(session, payload);
      if (!result || !isCurrentAuthSession(session)) return;
      if (user) {
        const info = typeInfo[result.resultType];
        // Notification remains session-only until its backend persistence step.
        store.addNotification(`Опрос сохранён! Твой тип — ${info.name}.`, session);
      }
      await nav({ to: "/result" });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        onSessionExpired();
        return;
      }
      if (!isCurrentAuthSession(session)) return;
      if (error instanceof ApiError && error.status === 409) {
        discardPendingQuizSubmission(session);
      }
      setSubmitError(quizErrorMessage(error, "submit"));
    } finally {
      if (isCurrentAuthSession(session)) setSubmitPending(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-6 py-10 md:py-14">
      <div className="grid gap-10 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-14">
        {/* Left rail */}
        <aside className="lg:pt-10">
          <div className="flex items-center gap-3 text-[10px] uppercase tracking-[0.2em] text-purple">
            Опрос · тип прокрастинации
            <DoodleStar className="h-5 w-5 text-purple/50" />
          </div>
          <div className="mt-4 flex items-baseline gap-2">
            <span className="text-[64px] leading-none font-light tracking-[-0.03em] text-ink md:text-[76px]">
              {String(currentIdx + 1).padStart(2, "0")}
            </span>
            <span className="text-[22px] font-light text-ink/55">
              / {String(total).padStart(2, "0")}
            </span>
          </div>
          <p className="mt-5 max-w-[260px] text-[13.5px] leading-[1.7] text-ink-soft">
            8 коротких вопросов. Ответьте честно — получите план, который работает именно для вашего
            типа.
          </p>
          <div className="mt-8 hidden text-[9px] uppercase tracking-[0.16em] text-ink-muted-2 lg:block">
            Сохраняется в вашем аккаунте
          </div>
          <p className="mt-3 hidden max-w-[240px] text-[12px] leading-relaxed text-ink-soft lg:block">
            Это не диагноз. Это инструмент самопознания.
          </p>
        </aside>

        {/* Question column */}
        <div>
          <div className="flex items-center gap-1.5">
            {questions.map((_, i) => (
              <span
                key={i}
                className={[
                  "h-1.5 flex-1 rounded-full transition-all",
                  answers[i] !== undefined
                    ? "bg-purple"
                    : i === currentIdx
                      ? "bg-purple/35"
                      : "bg-lav/25",
                ].join(" ")}
              />
            ))}
          </div>

          <div
            key={currentIdx}
            className="animate-fade-in mt-6 rounded-2xl border border-ink/10 bg-cream p-6 shadow-[var(--shadow-1)] md:p-10"
          >
            <div className="flex items-baseline justify-between">
              <div className="text-[10px] uppercase tracking-[0.18em] text-ink-soft">
                Вопрос {String(currentIdx + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}
              </div>
              <div className="hidden text-[9px] uppercase tracking-[0.16em] text-ink-muted-2 md:block">
                Клавиши 1–4
              </div>
            </div>
            <p className="text-balance mt-4 text-[24px] leading-[1.35] font-light md:text-[30px]">
              {currentQ.question}
            </p>

            <div className="mt-8 grid gap-2">
              {currentQ.options.map((o) => {
                const isSel = currentSelected === o.key;
                return (
                  <button
                    key={o.key}
                    disabled={submitPending}
                    onClick={() => pick(currentIdx, o.key)}
                    className={[
                      "group flex items-start gap-4 rounded-xl border px-4 py-4 text-left transition-all",
                      isSel
                        ? "border-purple bg-mint"
                        : "border-ink/10 bg-paper-soft hover:border-purple/35 hover:bg-mint/25",
                    ].join(" ")}
                  >
                    <span
                      className={[
                        "flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-sm uppercase",
                        isSel
                          ? "border-purple bg-purple text-on-dark"
                          : "border-ink/15 bg-cream text-ink-soft group-hover:border-purple/50",
                      ].join(" ")}
                    >
                      {o.key}
                    </span>
                    <span className="pt-1 text-[14.5px] leading-snug md:text-[15.5px]">
                      {o.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {submitError && (
            <div role="alert" aria-live="polite" className="mt-5 text-sm text-[#a15c6a]">
              {submitError}
            </div>
          )}
          <div className="mt-6 flex items-center justify-between gap-4">
            <button
              onClick={goPrev}
              disabled={currentIdx === 0}
              className="text-[10px] uppercase tracking-[0.16em] text-ink-soft transition-colors hover:text-purple disabled:cursor-not-allowed disabled:opacity-30"
            >
              ← Назад
            </button>
            {currentIdx < total - 1 ? (
              <Button
                variant="hero"
                size="xl"
                disabled={currentSelected === undefined}
                onClick={goNext}
              >
                Дальше →
              </Button>
            ) : (
              <Button
                variant="hero"
                size="xl"
                disabled={!allAnswered || submitPending}
                aria-busy={submitPending}
                onClick={finish}
              >
                {submitPending
                  ? "Сохраняем…"
                  : allAnswered
                    ? "Сохранить результат →"
                    : `Ответьте на все (${answered}/${total})`}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
