import { useSyncExternalStore } from "react";

import { clearAccessToken, setAccessToken } from "./api-client.ts";
import type { AuthResponse, AuthUser } from "./auth-api.ts";
import { activatePrivateDataScope } from "./storage.ts";

const LEGACY_AUTH_STORAGE_KEY = "ap.user";

let authenticatedUser: AuthUser | null = null;
let sessionGeneration = 0;
const listeners = new Set<() => void>();

export interface AuthSessionSnapshot {
  generation: number;
  userId: string;
}

function emitChange(): void {
  listeners.forEach((listener) => listener());
}

export function removeLegacyAuthStorage(storage?: Pick<Storage, "removeItem"> | null): void {
  try {
    const target =
      storage === undefined
        ? typeof window === "undefined"
          ? null
          : window.localStorage
        : storage;
    target?.removeItem(LEGACY_AUTH_STORAGE_KEY);
  } catch {
    // Storage can be unavailable in privacy-restricted browser contexts.
  }
}

export function startAuthSession(response: AuthResponse): void {
  setAccessToken(response.token);
  sessionGeneration += 1;
  authenticatedUser = { ...response.user };
  activatePrivateDataScope({ generation: sessionGeneration, userId: authenticatedUser.id });
  removeLegacyAuthStorage();
  emitChange();
}

export function updateAuthUser(changes: Partial<Omit<AuthUser, "id">>): void {
  if (!authenticatedUser) return;
  authenticatedUser = { ...authenticatedUser, ...changes };
  emitChange();
}

export function getAuthSessionSnapshot(): AuthSessionSnapshot | null {
  if (!authenticatedUser) return null;
  return { generation: sessionGeneration, userId: authenticatedUser.id };
}

export function isCurrentAuthSession(snapshot: AuthSessionSnapshot): boolean {
  return authenticatedUser?.id === snapshot.userId && sessionGeneration === snapshot.generation;
}

export function replaceAuthUserForSession(snapshot: AuthSessionSnapshot, user: AuthUser): boolean {
  if (!isCurrentAuthSession(snapshot) || user.id !== snapshot.userId) return false;
  authenticatedUser = { ...user };
  emitChange();
  return true;
}

export function endAuthSessionForSession(snapshot: AuthSessionSnapshot): boolean {
  if (!isCurrentAuthSession(snapshot)) return false;
  endAuthSession();
  return true;
}
export function endAuthSession(): void {
  clearAccessToken();
  sessionGeneration += 1;
  authenticatedUser = null;
  activatePrivateDataScope({ generation: sessionGeneration, userId: null });
  removeLegacyAuthStorage();
  emitChange();
}

export function getAuthSessionGeneration(): number {
  return sessionGeneration;
}

export function getAuthUser(): AuthUser | null {
  return authenticatedUser;
}

export function subscribeToAuthSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAuthUser(): AuthUser | null {
  return useSyncExternalStore(subscribeToAuthSession, getAuthUser, () => null);
}

export function useAuthSessionGeneration(): number {
  return useSyncExternalStore(subscribeToAuthSession, getAuthSessionGeneration, () => 0);
}

removeLegacyAuthStorage();
