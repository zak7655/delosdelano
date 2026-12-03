import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { AuthGate } from "@/components/AuthGate";
import { DoodleSquiggle, DoodleStar } from "@/components/Doodles";
import { Shell } from "@/components/Shell";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api-client";
import {
  getAuthSessionSnapshot,
  isCurrentAuthSession,
  useAuthSessionGeneration,
} from "@/lib/auth-session";
import { quizErrorMessage } from "@/lib/quiz-api";
import { typeInfo } from "@/lib/quiz-data";
import { beginQuizRetake, loadLatestQuizForSession, useQuizSessionState } from "@/lib/quiz-session";

export function QuizResultScreen() {
  const generation = useAuthSessionGeneration();
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  return (
    <Shell>
      <AuthGate title="Войдите, чтобы увидеть сохранённый результат" notice={sessionNotice}>
        {(name) => (
          <ResultWorkspace
            key={generation}
            name={name}
            onSessionExpired={() =>
              setSessionNotice("Сессия завершилась. Войдите снова, чтобы продолжить.")
            }
          />
        )}
      </AuthGate>
    </Shell>
  );
}

function ResultWorkspace({
  name,
  onSessionExpired,
}: {
  name: string;
  onSessionExpired: () => void;
}) {
  const quizState = useQuizSessionState();
  const [loadError, setLoadError] = useState<string | null>(null);

  function load(force = false) {
    const session = getAuthSessionSnapshot();
    if (!session) return;
    setLoadError(null);
    void loadLatestQuizForSession(session, { force }).catch((error: unknown) => {
      if (error instanceof ApiError && error.status === 401) {
        onSessionExpired();
        return;
      }
      if (isCurrentAuthSession(session)) setLoadError(quizErrorMessage(error, "load"));
    });
  }

  useEffect(() => {
    load(false);
    // This workspace remounts for each authentication generation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if ((quizState.loadState === "idle" || quizState.loadState === "loading") && !quizState.result) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-20" aria-live="polite">
        <div className="eyebrow text-purple">Результат</div>
        <h1 className="mt-3 text-[36px] leading-tight font-light md:text-[44px]">
          Загружаем сохранённый результат…
        </h1>
      </div>
    );
  }

  if ((quizState.loadState === "error" || loadError) && !quizState.result) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-20">
        <div className="eyebrow text-purple">Результат</div>
        <h1 className="mt-3 text-[36px] leading-tight font-light md:text-[44px]">
          Не удалось загрузить результат
        </h1>
        <p role="alert" className="mt-3 text-[14px] leading-relaxed text-[#a15c6a]">
          {loadError ?? "Попробуйте ещё раз."}
        </p>
        <Button variant="hero" size="xl" className="mt-7" onClick={() => load(true)}>
          Повторить
        </Button>
      </div>
    );
  }

  const result = quizState.result;
  if (!result) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-20">
        <div className="eyebrow text-purple">Результат</div>
        <h1 className="mt-3 text-[36px] leading-tight font-light md:text-[44px]">
          Опрос не пройден
        </h1>
        <p className="mt-3 max-w-md text-[14px] leading-relaxed text-ink-soft">
          Ответьте на 8 вопросов, чтобы сервер рассчитал и сохранил ваш результат.
        </p>
        <Button asChild variant="hero" size="xl" className="mt-7">
          <Link to="/quiz">Начать опрос →</Link>
        </Button>
      </div>
    );
  }

  const info = typeInfo[result.resultType];
  const scoreLabels = {
    perfectionist: "Перфекционист",
    avoider: "Избегающий",
    rebel: "Бунтарь",
    anxious: "Тревожный",
  } as const;

  function startRetake() {
    const session = getAuthSessionSnapshot();
    if (session) beginQuizRetake(session);
  }

  return (
    <div className="mx-auto max-w-5xl px-6 py-12 md:py-16">
      <div className="flex items-center gap-3 text-[10px] uppercase tracking-[0.18em] text-purple">
        Диагностика · {new Date(result.completedAt).toLocaleDateString("ru-RU")}
        <DoodleStar className="h-5 w-5 text-purple/50" />
      </div>
      <h1 className="text-balance mt-4 text-[38px] leading-[1.1] font-light tracking-[-0.015em] md:text-[54px]">
        {name}, твой тип — <span className="text-purple">{info.name}</span>
      </h1>
      <DoodleSquiggle className="mt-4 h-5 w-32 text-purple/35" />

      <div className="mt-10 grid gap-4 md:grid-cols-[1.15fr_0.85fr]">
        <div className="rounded-2xl border border-ink/10 bg-cream p-7 shadow-[var(--shadow-1)] md:p-9">
          <div className="text-[10px] uppercase tracking-[0.18em] text-ink-soft">
            Ключевой триггер
          </div>
          <p className="mt-3 text-[24px] leading-snug font-light">{info.trigger}</p>
          <p className="mt-6 text-[14px] leading-[1.75] text-ink-soft">{info.description}</p>
        </div>

        <aside className="flex flex-col justify-between rounded-2xl bg-mint p-7 md:p-9">
          <div>
            <div className="text-[10px] uppercase tracking-[0.18em] text-ink/70">Баллы сервера</div>
            <ul className="mt-4 space-y-2 text-[13px] text-ink/80">
              {Object.entries(result.scores).map(([type, score]) => (
                <li key={type} className="flex justify-between gap-4">
                  <span>{scoreLabels[type as keyof typeof scoreLabels]}</span>
                  <strong>{score}</strong>
                </li>
              ))}
            </ul>
          </div>
          <Link
            to="/plans/$planId"
            params={{ planId: result.recommendedPlanId }}
            className="mt-8 inline-flex items-center gap-2 text-[10px] uppercase tracking-[0.16em] text-purple transition-colors hover:text-ink"
          >
            К рекомендованному плану <span aria-hidden>→</span>
          </Link>
        </aside>
      </div>

      <div className="mt-10 flex flex-wrap items-center gap-4">
        <Button asChild variant="hero" size="xl">
          <Link to="/plans/$planId" params={{ planId: result.recommendedPlanId }}>
            Открыть персональный план →
          </Link>
        </Button>
        <Button asChild variant="outline" size="xl">
          <Link to="/quiz" onClick={startRetake}>
            Пройти заново
          </Link>
        </Button>
      </div>

      <p className="mt-16 border-t border-ink/10 pt-6 text-[13px] text-ink-soft">
        Это не диагноз. Это инструмент самопознания.
      </p>
    </div>
  );
}
