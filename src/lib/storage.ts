export type ProcType = "perfectionist" | "avoider" | "rebel" | "anxious";

export interface Session {
  id: string;
  task: string;
  steps: string[];
  startedAt: number;
  endedAt: number;
  pauses: { at: number; reason: string }[];
  completed: boolean;
}

export interface QuizResult {
  type: ProcType;
  trigger: string;
  impact: number;
  answers: number[];
  takenAt: number;
}

export interface PlanProgress {
  planId?: string;
  startedAt: number;
  completedChapters: number[];
  finishedAt?: number;
  letter?: string;
}

export interface Checkin {
  date: string;
  done: string;
  postponed: string;
  distractions: string[];
}

export interface Notification {
  id: string;
  text: string;
  at: number;
  read: boolean;
}

export interface PrivateDataScope {
  generation: number;
  userId: string | null;
}

interface PrivateDataState {
  sessions: Session[];
  quiz: QuizResult | null;
  plans: Record<string, PlanProgress>;
  archive: PlanProgress[];
  checkins: Checkin[];
  notifications: Notification[];
  onboarded: boolean;
}

function emptyState(): PrivateDataState {
  return {
    sessions: [],
    quiz: null,
    plans: {},
    archive: [],
    checkins: [],
    notifications: [],
    onboarded: false,
  };
}

let activeScope: PrivateDataScope = { generation: 0, userId: null };
let activeState = emptyState();

/**
 * Start a fresh private-data area for an authentication generation.
 *
 * Existing unowned ap.* browser records are intentionally neither read nor
 * deleted. Until these features have backend APIs, new activity is kept only
 * in memory and disappears on refresh.
 */
export function activatePrivateDataScope(scope: PrivateDataScope): void {
  activeScope = { ...scope };
  activeState = emptyState();
}

export function getPrivateDataScope(): PrivateDataScope {
  return { ...activeScope };
}

export function isCurrentPrivateDataScope(scope: PrivateDataScope): boolean {
  return scope.generation === activeScope.generation && scope.userId === activeScope.userId;
}

function matches(scope?: PrivateDataScope): boolean {
  return scope === undefined || isCurrentPrivateDataScope(scope);
}

function clonePlan(progress: PlanProgress): PlanProgress {
  return { ...progress, completedChapters: [...progress.completedChapters] };
}

export const store = {
  getSessions: (scope?: PrivateDataScope): Session[] =>
    matches(scope) ? activeState.sessions.map((session) => ({ ...session })) : [],
  addSession: (session: Session, scope?: PrivateDataScope): boolean => {
    if (!matches(scope)) return false;
    activeState.sessions = [...activeState.sessions, { ...session }];
    return true;
  },

  getQuiz: (scope?: PrivateDataScope): QuizResult | null =>
    matches(scope) && activeState.quiz ? { ...activeState.quiz } : null,
  setQuiz: (quiz: QuizResult, scope?: PrivateDataScope): boolean => {
    if (!matches(scope)) return false;
    activeState.quiz = { ...quiz, answers: [...quiz.answers] };
    return true;
  },
  clearQuiz: (scope?: PrivateDataScope): boolean => {
    if (!matches(scope)) return false;
    activeState.quiz = null;
    return true;
  },

  getAllPlanProgress: (scope?: PrivateDataScope): Record<string, PlanProgress> => {
    if (!matches(scope)) return {};
    return Object.fromEntries(
      Object.entries(activeState.plans).map(([id, progress]) => [id, clonePlan(progress)]),
    );
  },
  getPlanProgress: (id: string, scope?: PrivateDataScope): PlanProgress | null =>
    matches(scope) && activeState.plans[id] ? clonePlan(activeState.plans[id]) : null,
  setPlanProgress: (id: string, progress: PlanProgress, scope?: PrivateDataScope): boolean => {
    if (!matches(scope)) return false;
    activeState.plans = {
      ...activeState.plans,
      [id]: clonePlan({ ...progress, planId: id }),
    };
    return true;
  },
  archivePlanProgress: (id: string, progress: PlanProgress, scope?: PrivateDataScope): boolean => {
    if (!matches(scope)) return false;
    activeState.archive = [...activeState.archive, clonePlan({ ...progress, planId: id })];
    const { [id]: _removed, ...remaining } = activeState.plans;
    void _removed;
    activeState.plans = remaining;
    return true;
  },

  // Legacy aliases remain for callers that operate on the full plan.
  getPlan: (scope?: PrivateDataScope): PlanProgress | null => store.getPlanProgress("full", scope),
  setPlan: (progress: PlanProgress, scope?: PrivateDataScope): boolean =>
    store.setPlanProgress("full", progress, scope),
  archivePlan: (progress: PlanProgress, scope?: PrivateDataScope): boolean =>
    store.archivePlanProgress(progress.planId ?? "full", progress, scope),
  getArchive: (scope?: PrivateDataScope): PlanProgress[] =>
    matches(scope) ? activeState.archive.map(clonePlan) : [],

  getCheckins: (scope?: PrivateDataScope): Checkin[] =>
    matches(scope) ? activeState.checkins.map((checkin) => ({ ...checkin })) : [],
  addCheckin: (checkin: Checkin, scope?: PrivateDataScope): boolean => {
    if (!matches(scope)) return false;
    const remaining = activeState.checkins.filter((item) => item.date !== checkin.date);
    activeState.checkins = [...remaining, { ...checkin, distractions: [...checkin.distractions] }];
    return true;
  },

  getNotifications: (scope?: PrivateDataScope): Notification[] =>
    matches(scope) ? activeState.notifications.map((notification) => ({ ...notification })) : [],
  addNotification: (text: string, scope?: PrivateDataScope): boolean => {
    if (!matches(scope)) return false;
    activeState.notifications = [
      { id: crypto.randomUUID(), text, at: Date.now(), read: false },
      ...activeState.notifications,
    ];
    return true;
  },
  markNotificationsRead: (scope?: PrivateDataScope): boolean => {
    if (!matches(scope)) return false;
    activeState.notifications = activeState.notifications.map((notification) => ({
      ...notification,
      read: true,
    }));
    return true;
  },

  isOnboarded: (scope?: PrivateDataScope): boolean =>
    matches(scope) ? activeState.onboarded : false,
  setOnboarded: (scope?: PrivateDataScope): boolean => {
    if (!matches(scope)) return false;
    activeState.onboarded = true;
    return true;
  },
};

export function computeStreak(checkins: Checkin[]): number {
  if (!checkins.length) return 0;
  const days = new Set(checkins.map((checkin) => checkin.date));
  let streak = 0;
  const date = new Date();
  const iso = (value: Date) => {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, "0");
    const day = String(value.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };
  if (!days.has(iso(date))) date.setDate(date.getDate() - 1);
  while (days.has(iso(date))) {
    streak += 1;
    date.setDate(date.getDate() - 1);
  }
  return streak;
}
