import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Trash2, Eye, EyeOff, X, User as UserIcon, Mail, Lock, LogOut } from "lucide-react";
import { Shell } from "@/components/Shell";
import { AuthGate } from "@/components/AuthGate";
import { DoodleStar } from "@/components/Doodles";
import {
  accountErrorMessage,
  changeMyPassword,
  createProfileUpdate,
  getMyProfile,
  passwordValidationError,
  updateMyProfile,
  type UserProfile,
} from "@/lib/account-api";
import { ApiError } from "@/lib/api-client";
import {
  endAuthSession,
  endAuthSessionForSession,
  getAuthSessionSnapshot,
  isCurrentAuthSession,
  replaceAuthUserForSession,
  useAuthUser,
  type AuthSessionSnapshot,
} from "@/lib/auth-session";

export const Route = createFileRoute("/account")({
  head: () => ({
    meta: [
      { title: "Аккаунт — DeloSdelano" },
      { name: "description", content: "Ваше имя, почта и пароль." },
    ],
  }),
  component: AccountPage,
});

type Message = { tone: "ok" | "err"; text: string };
type ProfileLoadState = "idle" | "loading" | "ready" | "error";

function AccountPage() {
  const nav = useNavigate();
  const user = useAuthUser();
  const userId = user?.id ?? null;
  const mountedRef = useRef(true);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loadState, setLoadState] = useState<ProfileLoadState>("idle");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [profilePending, setProfilePending] = useState(false);
  const [profileMsg, setProfileMsg] = useState<Message | null>(null);

  const [tab, setTab] = useState<"profile" | "email" | "password">("profile");
  const [currentPass, setCurrentPass] = useState("");
  const [newPass, setNewPass] = useState("");
  const [confirmPass, setConfirmPass] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [passwordPending, setPasswordPending] = useState(false);
  const [passMsg, setPassMsg] = useState<Message | null>(null);
  const [forgotOpen, setForgotOpen] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!userId) {
      setProfile(null);
      setLoadState("idle");
      setLoadError(null);
      setName("");
      setAvatarUrl("");
      setProfilePending(false);
      setCurrentPass("");
      setNewPass("");
      setConfirmPass("");
      setPasswordPending(false);
      return;
    }

    const session = getAuthSessionSnapshot();
    if (!session || session.userId !== userId) return;

    let active = true;
    setSessionNotice(null);
    setLoadState("loading");
    setLoadError(null);
    setProfileMsg(null);
    setPassMsg(null);
    setProfilePending(false);
    setPasswordPending(false);

    void getMyProfile()
      .then((nextProfile) => {
        if (!active || !mountedRef.current) return;
        if (nextProfile.id !== session.userId) {
          throw new ApiError("Сервер вернул неожиданный ответ", null, "response");
        }
        if (!replaceAuthUserForSession(session, nextProfile)) return;
        setProfile(nextProfile);
        setName(nextProfile.name);
        setAvatarUrl(nextProfile.avatar ?? "");
        setLoadState("ready");
      })
      .catch((error: unknown) => {
        if (!active || !mountedRef.current) return;
        if (handleUnauthorized(error, session)) return;
        if (!isCurrentAuthSession(session)) return;
        setLoadError(accountErrorMessage(error, "load"));
        setLoadState("error");
      });

    return () => {
      active = false;
    };
  }, [userId, reloadKey]);

  function handleUnauthorized(error: unknown, session: AuthSessionSnapshot): boolean {
    if (!(error instanceof ApiError) || error.status !== 401) return false;
    if (endAuthSessionForSession(session)) {
      setSessionNotice("Сессия завершилась. Войдите снова, чтобы продолжить.");
    }
    return true;
  }

  function logout() {
    endAuthSession();
    setProfile(null);
    setName("");
    setAvatarUrl("");
    setCurrentPass("");
    setNewPass("");
    setConfirmPass("");
    setSessionNotice(null);
    nav({ to: "/" });
  }

  async function saveProfile(event: React.FormEvent) {
    event.preventDefault();
    if (!profile || profilePending) return;

    const update = createProfileUpdate(profile, { name, avatar: avatarUrl });
    if (update.payload === null) {
      setProfileMsg({ tone: "err", text: update.error });
      return;
    }
    if (Object.keys(update.payload).length === 0) {
      setProfileMsg({ tone: "err", text: "Нет изменений для сохранения." });
      return;
    }

    const session = getAuthSessionSnapshot();
    if (!session) return;
    setProfilePending(true);
    setProfileMsg(null);
    try {
      const nextProfile = await updateMyProfile(update.payload);
      if (nextProfile.id !== session.userId) {
        throw new ApiError("Сервер вернул неожиданный ответ", null, "response");
      }
      if (!mountedRef.current || !replaceAuthUserForSession(session, nextProfile)) return;
      setProfile(nextProfile);
      setName(nextProfile.name);
      setAvatarUrl(nextProfile.avatar ?? "");
      setProfileMsg({ tone: "ok", text: "Профиль сохранён." });
    } catch (error) {
      if (!mountedRef.current || handleUnauthorized(error, session)) return;
      if (!isCurrentAuthSession(session)) return;
      setProfileMsg({ tone: "err", text: accountErrorMessage(error, "profile") });
    } finally {
      if (mountedRef.current && isCurrentAuthSession(session)) setProfilePending(false);
    }
  }

  async function savePassword(event: React.FormEvent) {
    event.preventDefault();
    if (passwordPending) return;

    const validationError = passwordValidationError(currentPass, newPass, confirmPass);
    if (validationError) {
      setPassMsg({ tone: "err", text: validationError });
      return;
    }

    const session = getAuthSessionSnapshot();
    if (!session) return;
    setPasswordPending(true);
    setPassMsg(null);
    try {
      await changeMyPassword({ currentPassword: currentPass, newPassword: newPass });
      if (!mountedRef.current || !isCurrentAuthSession(session)) return;
      setCurrentPass("");
      setNewPass("");
      setConfirmPass("");
      setPassMsg({
        tone: "ok",
        text: "Пароль изменён.",
      });
    } catch (error) {
      if (!mountedRef.current || handleUnauthorized(error, session)) return;
      if (!isCurrentAuthSession(session)) return;
      setPassMsg({ tone: "err", text: accountErrorMessage(error, "password") });
    } finally {
      if (mountedRef.current && isCurrentAuthSession(session)) setPasswordPending(false);
    }
  }

  if (!user) {
    return (
      <Shell>
        <div className="mx-auto max-w-2xl px-6 py-12">
          <AuthGate title="Войдите или создайте аккаунт" notice={sessionNotice}>
            {() => null}
          </AuthGate>
        </div>
      </Shell>
    );
  }

  if (loadState === "error") {
    return (
      <Shell>
        <AccountLoadCard title="Не удалось загрузить профиль" message={loadError ?? undefined}>
          <button
            type="button"
            onClick={() => setReloadKey((value) => value + 1)}
            className="btn-primary"
          >
            Попробовать снова
          </button>
          <button
            type="button"
            onClick={logout}
            className="text-[10px] uppercase tracking-[0.14em] text-ink-soft underline underline-offset-4"
          >
            Выйти
          </button>
        </AccountLoadCard>
      </Shell>
    );
  }

  if (loadState !== "ready" || !profile) {
    return (
      <Shell>
        <AccountLoadCard
          title="Загружаем профиль"
          message="Получаем актуальные данные из PostgreSQL…"
        />
      </Shell>
    );
  }

  const initial = user.name.trim().charAt(0).toUpperCase() || "?";

  return (
    <Shell>
      <div className="mx-auto max-w-5xl px-6 py-12">
        <div className="text-[10px] uppercase tracking-[0.2em] text-purple">Аккаунт</div>
        <div className="relative mt-4 flex flex-col gap-5 overflow-hidden rounded-2xl bg-deep p-6 text-on-dark shadow-[var(--shadow-2)] sm:flex-row sm:items-center md:gap-6 md:p-8">
          <DoodleStar className="pointer-events-none absolute -right-2 -top-2 h-16 w-16 text-on-dark/20" />
          <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full bg-mint md:h-24 md:w-24">
            {user.avatar ? (
              <img src={user.avatar} alt="Аватар" className="h-full w-full object-cover" />
            ) : (
              <span className="text-4xl font-light text-deep/70">{initial}</span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[30px] leading-tight font-light md:text-[38px]">
              Привет, {user.name}
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-on-dark/85">
              <span className="inline-flex items-center gap-1.5">
                <Mail size={12} /> {user.email}
              </span>
              <span className="text-on-dark/25">·</span>
              <span className="inline-flex items-center gap-1.5">
                <Lock size={12} /> пароль установлен
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={logout}
            className="inline-flex shrink-0 items-center gap-2 self-start rounded-lg border border-on-dark/40 px-4 py-2.5 text-[10px] uppercase tracking-[0.14em] text-on-dark transition-colors hover:bg-on-dark hover:text-deep sm:self-center"
          >
            <LogOut size={12} /> Выйти <span aria-hidden>↗</span>
          </button>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-10">
          <div role="tablist" className="flex flex-wrap items-start gap-1 lg:flex-col">
            <TabBtn
              active={tab === "profile"}
              onClick={() => setTab("profile")}
              icon={<UserIcon size={14} />}
            >
              Профиль
            </TabBtn>
            <TabBtn
              active={tab === "email"}
              onClick={() => setTab("email")}
              icon={<Mail size={14} />}
            >
              Почта
            </TabBtn>
            <TabBtn
              active={tab === "password"}
              onClick={() => setTab("password")}
              icon={<Lock size={14} />}
            >
              Пароль
            </TabBtn>
          </div>

          <div>
            {tab === "profile" && (
              <PanelCard className="animate-fade-in space-y-6">
                <FormHeader
                  title="Имя и аватар"
                  sub={`Имя используется в текстах приложения: «Молодец, ${name || "имя"}, ты справился!».`}
                />
                <form onSubmit={saveProfile} className="space-y-6">
                  <FieldLabel label="Имя">
                    <input
                      value={name}
                      maxLength={60}
                      disabled={profilePending}
                      onChange={(event) => {
                        setName(event.target.value);
                        setProfileMsg(null);
                      }}
                      className="account-input mt-2 w-full px-4 py-3 text-[16px] disabled:opacity-60"
                      placeholder="Например: Ася"
                      autoComplete="name"
                    />
                  </FieldLabel>
                  <FieldLabel label="HTTPS-ссылка на аватар">
                    <input
                      type="url"
                      value={avatarUrl}
                      maxLength={2048}
                      disabled={profilePending}
                      onChange={(event) => {
                        setAvatarUrl(event.target.value);
                        setProfileMsg(null);
                      }}
                      className="account-input mt-2 w-full px-4 py-3 text-[16px] disabled:opacity-60"
                      placeholder="https://example.com/avatar.jpg"
                      inputMode="url"
                    />
                    <span className="mt-2 block text-[11px] leading-relaxed text-ink-soft">
                      Сервер хранит ссылку на изображение. Загрузка файлов пока не поддерживается.
                    </span>
                  </FieldLabel>
                  <div className="flex flex-wrap items-center gap-4 pt-1">
                    <PrimaryBtn disabled={profilePending}>
                      {profilePending ? "Сохраняем…" : "Сохранить"}
                    </PrimaryBtn>
                    {avatarUrl && (
                      <button
                        type="button"
                        disabled={profilePending}
                        onClick={() => {
                          setAvatarUrl("");
                          setProfileMsg(null);
                        }}
                        className="inline-flex items-center gap-1 text-[10px] uppercase tracking-[0.14em] text-ink-soft transition-colors hover:text-purple disabled:opacity-60"
                      >
                        <Trash2 size={12} /> Убрать аватар
                      </button>
                    )}
                    {profileMsg && <Msg tone={profileMsg.tone}>{profileMsg.text}</Msg>}
                  </div>
                </form>
              </PanelCard>
            )}

            {tab === "email" && (
              <PanelCard className="animate-fade-in space-y-6">
                <FormHeader
                  title="Почта"
                  sub="Используется для входа. Изменение почты через API пока не поддерживается."
                />
                <FieldLabel label="Почта">
                  <input
                    type="email"
                    value={profile.email}
                    readOnly
                    className="account-input mt-2 w-full px-4 py-3 text-[16px] opacity-75"
                    autoComplete="email"
                    aria-readonly="true"
                  />
                </FieldLabel>
                <button
                  type="button"
                  onClick={() => setForgotOpen(true)}
                  className="text-[10px] uppercase tracking-[0.14em] text-ink-soft underline underline-offset-4 transition-colors hover:text-purple"
                >
                  Забыли пароль?
                </button>
              </PanelCard>
            )}

            {tab === "password" && (
              <PanelCard className="animate-fade-in space-y-6">
                <FormHeader title="Изменить пароль" sub="Минимум 8 символов." />
                <form onSubmit={savePassword} className="space-y-5">
                  <FieldLabel label="Текущий пароль">
                    <input
                      type={showPass ? "text" : "password"}
                      value={currentPass}
                      disabled={passwordPending}
                      onChange={(event) => {
                        setCurrentPass(event.target.value);
                        setPassMsg(null);
                      }}
                      className="account-input mt-2 w-full px-4 py-3 text-[16px] disabled:opacity-60"
                      autoComplete="current-password"
                    />
                  </FieldLabel>
                  <FieldLabel label="Новый пароль">
                    <input
                      type={showPass ? "text" : "password"}
                      value={newPass}
                      disabled={passwordPending}
                      onChange={(event) => {
                        setNewPass(event.target.value);
                        setPassMsg(null);
                      }}
                      className="account-input mt-2 w-full px-4 py-3 text-[16px] disabled:opacity-60"
                      autoComplete="new-password"
                    />
                  </FieldLabel>
                  <FieldLabel label="Повторите пароль">
                    <input
                      type={showPass ? "text" : "password"}
                      value={confirmPass}
                      disabled={passwordPending}
                      onChange={(event) => {
                        setConfirmPass(event.target.value);
                        setPassMsg(null);
                      }}
                      className="account-input mt-2 w-full px-4 py-3 text-[16px] disabled:opacity-60"
                      autoComplete="new-password"
                    />
                  </FieldLabel>
                  <div className="flex flex-wrap items-center gap-4 pt-1">
                    <PrimaryBtn disabled={passwordPending}>
                      {passwordPending ? "Сохраняем…" : "Сохранить изменения"}
                    </PrimaryBtn>
                    <button
                      type="button"
                      disabled={passwordPending}
                      onClick={() => setShowPass((value) => !value)}
                      className="inline-flex items-center gap-1 text-[10px] uppercase tracking-[0.14em] text-ink-soft transition-colors hover:text-purple disabled:opacity-60"
                    >
                      {showPass ? <EyeOff size={12} /> : <Eye size={12} />}
                      {showPass ? "Скрыть" : "Показать"}
                    </button>
                    <button
                      type="button"
                      disabled={passwordPending}
                      onClick={() => setForgotOpen(true)}
                      className="text-[10px] uppercase tracking-[0.14em] text-ink-soft underline underline-offset-4 transition-colors hover:text-purple disabled:opacity-60"
                    >
                      Забыли пароль?
                    </button>
                    {passMsg && <Msg tone={passMsg.tone}>{passMsg.text}</Msg>}
                  </div>
                </form>
              </PanelCard>
            )}
          </div>
        </div>
      </div>

      {forgotOpen && (
        <ForgotPasswordModal defaultEmail={profile.email} onClose={() => setForgotOpen(false)} />
      )}
    </Shell>
  );
}

function AccountLoadCard({
  title,
  message,
  children,
}: {
  title: string;
  message?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-2xl px-6 py-16">
      <div className="rounded-2xl border border-ink/10 bg-cream p-8 shadow-[var(--shadow-2)]">
        <div className="text-[10px] uppercase tracking-[0.18em] text-purple">Аккаунт</div>
        <h1 className="mt-3 text-[30px] leading-tight font-light">{title}</h1>
        {message && (
          <p
            role={title.startsWith("Не удалось") ? "alert" : undefined}
            className="mt-3 text-[13px] leading-relaxed text-ink-soft"
          >
            {message}
          </p>
        )}
        {children && <div className="mt-6 flex flex-wrap items-center gap-4">{children}</div>}
      </div>
    </div>
  );
}
function TabBtn({
  active,
  onClick,
  icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <button
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={[
        "relative inline-flex w-auto items-center gap-2.5 rounded-lg px-4 py-2.5 text-left text-[11px] transition-colors lg:w-full lg:gap-3 lg:px-4 lg:py-3 lg:text-[12px]",
        active ? "bg-mint text-ink" : "text-ink-soft hover:bg-cream hover:text-ink",
      ].join(" ")}
    >
      {icon}
      {children}
    </button>
  );
}

function FormHeader({ title, sub }: { title: string; sub: string }) {
  return (
    <header>
      <h2 className="text-[26px] leading-tight font-light md:text-[30px]">{title}</h2>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{sub}</p>
    </header>
  );
}

function PanelCard({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <section
      className={[
        "relative rounded-xl border border-ink/10 bg-cream p-6 shadow-[var(--shadow-1)] md:p-8",
        className ?? "",
      ].join(" ")}
    >
      {children}
    </section>
  );
}

function FieldLabel({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-[10px] uppercase tracking-[0.16em] text-ink-soft">{label}</span>
      {children}
    </label>
  );
}

function PrimaryBtn({ children, disabled }: { children: React.ReactNode; disabled?: boolean }) {
  return (
    <button
      type="submit"
      disabled={disabled}
      aria-busy={disabled}
      className="btn-primary group disabled:cursor-wait disabled:opacity-60"
    >
      {children}
      <span aria-hidden className="transition-transform duration-300 group-hover:translate-x-1">
        →
      </span>
    </button>
  );
}

function SavedMark() {
  return <span className="text-[11px] uppercase tracking-[0.14em] text-ink-soft">— сохранено</span>;
}

function Msg({ tone, children }: { tone: "ok" | "err"; children: React.ReactNode }) {
  return (
    <span
      className="text-[11px] uppercase tracking-[0.14em]"
      style={{ color: tone === "ok" ? "var(--purple)" : "#a15c6a" }}
    >
      — {children}
    </span>
  );
}

function ForgotPasswordModal({
  defaultEmail,
  onClose,
}: {
  defaultEmail: string;
  onClose: () => void;
}) {
  const [email, setEmail] = useState(defaultEmail);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  function send(e: React.FormEvent) {
    e.preventDefault();
    const v = email.trim();
    if (!v || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) {
      setErr("Введите почту, на которую отправить ссылку.");
      return;
    }
    setErr(null);
    setSent(true);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="relative w-full max-w-md rounded-2xl border border-ink/10 bg-cream p-8 shadow-[var(--shadow-4)]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть"
          className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full text-ink-soft transition-colors hover:bg-mint hover:text-ink"
        >
          <X size={18} />
        </button>

        <div className="flex items-center gap-3 text-[10px] uppercase tracking-[0.18em] text-purple">
          <span className="inline-block h-px w-8 bg-purple/50" />
          Восстановление
        </div>
        <h3 className="mt-3 text-[28px] leading-tight font-light">
          {sent ? "Проверьте почту" : "Забыли пароль?"}
        </h3>

        {sent ? (
          <>
            <p className="mt-3 text-[13px] leading-relaxed text-ink-soft">
              Мы отправили ссылку на восстановление на <span className="text-ink">{email}</span>.
              Перейдите по ней, чтобы задать новый пароль.
            </p>
            <button type="button" onClick={onClose} className="btn-primary mt-6">
              Понятно
            </button>
          </>
        ) : (
          <form onSubmit={send} className="mt-5 space-y-4">
            <p className="text-[13px] leading-relaxed text-ink-soft">
              Введите почту от аккаунта — пришлём ссылку для сброса пароля.
            </p>
            <label className="block">
              <span className="text-[10px] uppercase tracking-[0.16em] text-ink-soft">Почта</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoFocus
                placeholder="you@example.com"
                className="account-input mt-2 w-full px-4 py-3 text-[16px]"
              />
              {err && <span className="mt-2 block text-xs text-[#a15c6a]">{err}</span>}
            </label>
            <div className="flex items-baseline gap-4 pt-2">
              <button type="submit" className="btn-primary">
                Отправить ссылку
              </button>
              <button
                type="button"
                onClick={onClose}
                className="text-[10px] uppercase tracking-[0.14em] text-ink-soft underline underline-offset-4 transition-colors hover:text-purple"
              >
                Отмена
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
