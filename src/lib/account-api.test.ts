import assert from "node:assert/strict";
import { test } from "node:test";

import {
  accountErrorMessage,
  changeMyPassword,
  createProfileUpdate,
  getMyProfile,
  passwordValidationError,
  updateMyProfile,
  type UserProfile,
} from "./account-api.ts";
import { ApiError, type ApiClient } from "./api-client.ts";

const profile: UserProfile = {
  id: "user-1",
  name: "Ася",
  email: "person@example.test",
  avatar: "https://images.example.test/avatar.jpg",
};

function clientWith(overrides: Partial<ApiClient> = {}): ApiClient {
  return {
    get: async () => profile as never,
    post: async () => profile as never,
    patch: async () => profile as never,
    ...overrides,
  };
}

test("loads the current profile through an authenticated GET", async () => {
  const calls: unknown[] = [];
  const client = clientWith({
    get: async (path, options) => {
      calls.push({ path, auth: options.auth });
      return profile as never;
    },
  });

  assert.deepEqual(await getMyProfile(client), profile);
  assert.deepEqual(calls, [{ path: "/me", auth: "required" }]);
});

test("updates the profile through an authenticated PATCH and returns server values", async () => {
  const calls: unknown[] = [];
  const updated = { ...profile, name: "Новое имя", avatar: null };
  const client = clientWith({
    patch: async (path, body, options) => {
      calls.push({ path, body, auth: options.auth });
      return updated as never;
    },
  });

  assert.deepEqual(await updateMyProfile({ name: "Новое имя", avatar: null }, client), updated);
  assert.deepEqual(calls, [
    { path: "/me", body: { name: "Новое имя", avatar: null }, auth: "required" },
  ]);
});

test("omits unchanged profile fields and preserves explicit null avatar removal", () => {
  assert.deepEqual(
    createProfileUpdate(profile, { name: profile.name, avatar: profile.avatar ?? "" }),
    { payload: {}, error: null },
  );
  assert.deepEqual(createProfileUpdate(profile, { name: "  Новое имя  ", avatar: "" }), {
    payload: { name: "Новое имя", avatar: null },
    error: null,
  });

  const withoutAvatar = { ...profile, avatar: null };
  assert.deepEqual(createProfileUpdate(withoutAvatar, { name: withoutAvatar.name, avatar: "" }), {
    payload: {},
    error: null,
  });
});

test("validates the backend profile constraints before PATCH", () => {
  assert.match(createProfileUpdate(profile, { name: " ", avatar: "" }).error ?? "", /60/);
  assert.match(
    createProfileUpdate(profile, { name: "Ася", avatar: "http://example.test/avatar.jpg" }).error ??
      "",
    /HTTPS/,
  );
  assert.equal(
    createProfileUpdate(profile, { name: "Ася", avatar: "https://example.test/avatar.jpg" }).error,
    null,
  );
});

test("handles the empty 204 password response", async () => {
  const calls: unknown[] = [];
  const client = clientWith({
    patch: async (path, body, options) => {
      calls.push({ path, body, auth: options.auth });
      return undefined as never;
    },
  });

  const result = await changeMyPassword(
    { currentPassword: "current value", newPassword: "new value" },
    client,
  );
  assert.equal(result, undefined);
  assert.deepEqual(calls, [
    {
      path: "/me/password",
      body: { currentPassword: "current value", newPassword: "new value" },
      auth: "required",
    },
  ]);
});

test("preserves passwords exactly and enforces the UTF-8 byte limit", () => {
  assert.equal(passwordValidationError(" current ", " password ", " password "), null);
  assert.match(
    passwordValidationError("current", "я".repeat(37), "я".repeat(37)) ?? "",
    /72 байта/,
  );
  assert.match(passwordValidationError("current", "password1", "password2") ?? "", /не совпадают/);
});

test("propagates failed requests and maps safe Russian feedback", async () => {
  const failure = new ApiError("Не удалось связаться с сервером", null, "network");
  const client = clientWith({ get: async () => Promise.reject(failure) });
  await assert.rejects(getMyProfile(client), failure);
  assert.match(accountErrorMessage(failure, "load"), /связаться с сервером/);
  assert.match(
    accountErrorMessage(new ApiError("Некорректные данные запроса", 400, "http"), "password"),
    /Текущий пароль/,
  );
});

test("rejects an unexpected successful profile body", async () => {
  const client = clientWith({ get: async () => ({ id: "missing-fields" }) as never });
  await assert.rejects(
    getMyProfile(client),
    (error: unknown) => error instanceof ApiError && error.kind === "response",
  );
});
