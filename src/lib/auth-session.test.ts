import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { ApiError, createApiClient, getAccessToken } from "./api-client.ts";
import {
  endAuthSession,
  endAuthSessionForSession,
  getAuthSessionSnapshot,
  getAuthUser,
  removeLegacyAuthStorage,
  replaceAuthUserForSession,
  startAuthSession,
} from "./auth-session.ts";
import { getPrivateDataScope, store } from "./storage.ts";

function installBrowserWindow() {
  const removedKeys: string[] = [];
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { localStorage: { removeItem: (key: string) => removedKeys.push(key) } },
  });
  return removedKeys;
}

afterEach(() => {
  endAuthSession();
  Reflect.deleteProperty(globalThis, "window");
});

test("starts and ends an in-memory session without persisting user data", () => {
  const removedKeys = installBrowserWindow();

  startAuthSession({
    token: "test-token",
    user: { id: "user-id", email: "person@example.test", name: "Ася" },
  });

  assert.deepEqual(getAuthUser(), {
    id: "user-id",
    email: "person@example.test",
    name: "Ася",
  });
  assert.equal(getAccessToken(), "test-token");
  assert.deepEqual(removedKeys, ["ap.user"]);

  endAuthSession();
  assert.equal(getAuthUser(), null);
  assert.equal(getAccessToken(), null);
});

test("legacy cleanup removes only the obsolete auth key", () => {
  const removedKeys: string[] = [];
  removeLegacyAuthStorage({ removeItem: (key) => removedKeys.push(key) });
  assert.deepEqual(removedKeys, ["ap.user"]);
});

test("a response from before logout cannot restore the cleared session", () => {
  installBrowserWindow();
  startAuthSession({
    token: "first-token",
    user: { id: "user-a", email: "a@example.test", name: "А" },
  });
  const oldSession = getAuthSessionSnapshot();
  assert.ok(oldSession);

  endAuthSession();
  assert.equal(
    replaceAuthUserForSession(oldSession, {
      id: "user-a",
      email: "a@example.test",
      name: "Старый ответ",
      avatar: null,
    }),
    false,
  );
  assert.equal(getAuthUser(), null);
});

test("a response or 401 from an older account cannot overwrite or clear a newer account", () => {
  installBrowserWindow();
  startAuthSession({
    token: "first-token",
    user: { id: "user-a", email: "a@example.test", name: "А" },
  });
  const oldSession = getAuthSessionSnapshot();
  assert.ok(oldSession);

  startAuthSession({
    token: "second-token",
    user: { id: "user-b", email: "b@example.test", name: "Б" },
  });
  assert.equal(
    replaceAuthUserForSession(oldSession, {
      id: "user-a",
      email: "a@example.test",
      name: "Старый ответ",
      avatar: null,
    }),
    false,
  );
  assert.equal(endAuthSessionForSession(oldSession), false);
  assert.deepEqual(getAuthUser(), {
    id: "user-b",
    email: "b@example.test",
    name: "Б",
  });
  assert.equal(getAccessToken(), "second-token");
});

test("the current session accepts a database profile response", () => {
  installBrowserWindow();
  startAuthSession({
    token: "test-token",
    user: { id: "user-a", email: "a@example.test", name: "До загрузки" },
  });
  const session = getAuthSessionSnapshot();
  assert.ok(session);

  assert.equal(
    replaceAuthUserForSession(session, {
      id: "user-a",
      email: "a@example.test",
      name: "Из PostgreSQL",
      avatar: "https://images.example.test/avatar.jpg",
    }),
    true,
  );
  assert.equal(getAuthUser()?.name, "Из PostgreSQL");
});
test("logout clears private session data and protected requests cannot reuse the token", async () => {
  installBrowserWindow();
  startAuthSession({
    token: "private-token",
    user: { id: "user-a", email: "a@example.test", name: "А" },
  });
  const scope = getPrivateDataScope();
  store.addNotification("Private A", scope);
  let fetchCalls = 0;
  const client = createApiClient({
    baseUrl: "http://localhost:8081",
    fetch: async () => {
      fetchCalls += 1;
      return new Response(null, { status: 204 });
    },
  });

  endAuthSession();

  assert.equal(getAccessToken(), null);
  assert.equal(getAuthUser(), null);
  assert.deepEqual(store.getNotifications(), []);
  await assert.rejects(
    client.get("/me", { auth: "required" }),
    (error: unknown) => error instanceof ApiError && error.status === 401,
  );
  assert.equal(fetchCalls, 0);
});

test("session expiry uses the same private cleanup and cannot clear a newer account", () => {
  installBrowserWindow();
  startAuthSession({
    token: "first-token",
    user: { id: "user-a", email: "a@example.test", name: "А" },
  });
  const oldSession = getAuthSessionSnapshot();
  assert.ok(oldSession);
  const oldPrivateScope = getPrivateDataScope();
  store.addNotification("Private A", oldPrivateScope);

  startAuthSession({
    token: "second-token",
    user: { id: "user-b", email: "b@example.test", name: "Б" },
  });
  const newPrivateScope = getPrivateDataScope();
  store.addNotification("Private B", newPrivateScope);

  assert.equal(endAuthSessionForSession(oldSession), false);
  assert.equal(getAccessToken(), "second-token");
  assert.equal(getAuthUser()?.id, "user-b");
  assert.deepEqual(
    store.getNotifications(newPrivateScope).map((item) => item.text),
    ["Private B"],
  );
  assert.equal(store.addNotification("Late A", oldPrivateScope), false);
});
