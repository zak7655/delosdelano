import { apiClient, ApiError, type ApiClient } from "./api-client.ts";

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  avatar: string | null;
}

export interface UpdateProfilePayload {
  name?: string;
  avatar?: string | null;
}

export interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
}

export interface ProfileDraft {
  name: string;
  avatar: string;
}

export type ProfileUpdateResult =
  { payload: UpdateProfilePayload; error: null } | { payload: null; error: string };

function isUserProfile(value: unknown): value is UserProfile {
  if (typeof value !== "object" || value === null) return false;
  const profile = value as Partial<UserProfile>;
  return (
    typeof profile.id === "string" &&
    typeof profile.name === "string" &&
    typeof profile.email === "string" &&
    (typeof profile.avatar === "string" || profile.avatar === null)
  );
}

function requireUserProfile(value: unknown): UserProfile {
  if (!isUserProfile(value)) {
    throw new ApiError("Сервер вернул неожиданный ответ", null, "response");
  }
  return value;
}

export async function getMyProfile(client: ApiClient = apiClient): Promise<UserProfile> {
  return requireUserProfile(await client.get<unknown>("/me", { auth: "required" }));
}

export async function updateMyProfile(
  payload: UpdateProfilePayload,
  client: ApiClient = apiClient,
): Promise<UserProfile> {
  return requireUserProfile(await client.patch<unknown>("/me", payload, { auth: "required" }));
}

export function changeMyPassword(
  payload: ChangePasswordPayload,
  client: ApiClient = apiClient,
): Promise<void> {
  return client.patch<void>("/me/password", payload, { auth: "required" });
}

function isValidAvatarUrl(value: string): boolean {
  if (value.length > 2048) return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      Boolean(url.hostname) &&
      url.username === "" &&
      url.password === ""
    );
  } catch {
    return false;
  }
}

export function createProfileUpdate(
  current: UserProfile,
  draft: ProfileDraft,
): ProfileUpdateResult {
  const name = draft.name.trim();
  if (!name || name.length > 60) {
    return { payload: null, error: "Имя должно содержать от 1 до 60 символов." };
  }

  const avatar = draft.avatar.trim();
  if (avatar && !isValidAvatarUrl(avatar)) {
    return {
      payload: null,
      error: "Укажите полную HTTPS-ссылку на изображение длиной до 2048 символов.",
    };
  }

  const payload: UpdateProfilePayload = {};
  if (name !== current.name) payload.name = name;
  if (avatar !== (current.avatar ?? "")) payload.avatar = avatar || null;
  return { payload, error: null };
}

export function passwordValidationError(
  currentPassword: string,
  newPassword: string,
  confirmation: string,
): string | null {
  if (!currentPassword) return "Введите текущий пароль.";
  if (!newPassword.trim() || [...newPassword].length < 8) {
    return "Новый пароль должен содержать минимум 8 символов.";
  }
  if (new TextEncoder().encode(newPassword).length > 72) {
    return "Новый пароль не должен превышать 72 байта в UTF-8.";
  }
  if (newPassword !== confirmation) return "Пароли не совпадают.";
  return null;
}

export function accountErrorMessage(
  error: unknown,
  action: "load" | "profile" | "password",
): string {
  if (!(error instanceof ApiError)) {
    return "Не удалось выполнить запрос. Попробуйте ещё раз.";
  }
  if (error.kind === "network") {
    return "Не удалось связаться с сервером. Проверьте подключение и попробуйте ещё раз.";
  }
  if (error.status === 400 && action === "profile") {
    return "Проверьте имя и HTTPS-ссылку на аватар.";
  }
  if (error.status === 400 && action === "password") {
    return "Текущий пароль неверен или новый пароль не подходит.";
  }
  if (error.status === 401) {
    return "Сессия завершилась. Войдите снова.";
  }
  return error.message || "Не удалось выполнить запрос. Попробуйте ещё раз.";
}
