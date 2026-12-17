import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { chapters } from "./plan-data.ts";
import {
  activatePrivateDataScope,
  getPrivateDataScope,
  store,
  type PrivateDataScope,
} from "./storage.ts";

const anonymousScope: PrivateDataScope = { generation: 0, userId: null };

function session(generation: number, userId: string): PrivateDataScope {
  return { generation, userId };
}

afterEach(() => {
  activatePrivateDataScope(anonymousScope);
  Reflect.deleteProperty(globalThis, "window");
  Reflect.deleteProperty(globalThis, "localStorage");
  Reflect.deleteProperty(globalThis, "sessionStorage");
});

test("private records are isolated between authenticated accounts", () => {
  const accountA = session(1, "user-a");
  activatePrivateDataScope(accountA);
  store.setQuiz(
    {
      type: "avoider",
      trigger: "A",
      impact: 4,
      answers: [1],
      takenAt: 10,
    },
    accountA,
  );
  store.addSession(
    {
      id: "session-a",
      task: "Private A",
      steps: [],
      startedAt: 1,
      endedAt: 2,
      pauses: [],
      completed: true,
    },
    accountA,
  );
  store.addCheckin({ date: "2026-11-27", done: "A", postponed: "", distractions: [] }, accountA);
  store.setPlanProgress("full", { planId: "full", startedAt: 1, completedChapters: [0] }, accountA);
  store.addNotification("Only A", accountA);

  const accountB = session(2, "user-b");
  activatePrivateDataScope(accountB);

  assert.equal(store.getQuiz(accountB), null);
  assert.deepEqual(store.getSessions(accountB), []);
  assert.deepEqual(store.getCheckins(accountB), []);
  assert.deepEqual(store.getAllPlanProgress(accountB), {});
  assert.deepEqual(store.getNotifications(accountB), []);
  assert.deepEqual(store.getSessions(accountA), []);
});

test("a stale account scope cannot read or write the current account", () => {
  const accountA = session(3, "user-a");
  activatePrivateDataScope(accountA);
  const accountB = session(4, "user-b");
  activatePrivateDataScope(accountB);

  assert.equal(
    store.addCheckin(
      { date: "2026-11-27", done: "late A", postponed: "", distractions: [] },
      accountA,
    ),
    false,
  );
  assert.equal(store.addNotification("late A", accountA), false);
  assert.deepEqual(store.getCheckins(accountB), []);
  assert.deepEqual(store.getNotifications(accountB), []);

  assert.equal(
    store.addCheckin({ date: "2026-11-27", done: "B", postponed: "", distractions: [] }, accountB),
    true,
  );
  assert.equal(store.getCheckins(accountB)[0]?.done, "B");
});

test("logout replaces private memory with an empty anonymous scope", () => {
  const accountA = session(5, "user-a");
  activatePrivateDataScope(accountA);
  store.addNotification("Private", accountA);

  const loggedOut = { generation: 6, userId: null };
  activatePrivateDataScope(loggedOut);

  assert.deepEqual(getPrivateDataScope(), loggedOut);
  assert.deepEqual(store.getNotifications(loggedOut), []);
  assert.deepEqual(store.getNotifications(accountA), []);
});

test("legacy unowned browser records and global preferences are preserved but ignored", () => {
  const values = new Map<string, string>([
    ["ap.sessions", JSON.stringify([{ id: "legacy-private" }])],
    ["ap.quiz", JSON.stringify({ type: "rebel" })],
    ["ap.notifications", JSON.stringify([{ text: "legacy-private" }])],
    ["theme", "dark"],
    ["sfx:on", "1"],
  ]);
  const sessionValues = new Map<string, string>([["ap.firstAnswer", "avoider"]]);
  const localStorage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { localStorage },
  });
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: localStorage,
  });

  const account = session(7, "user-a");
  activatePrivateDataScope(account);

  assert.deepEqual(store.getSessions(account), []);
  assert.equal(store.getQuiz(account), null);
  assert.deepEqual(store.getNotifications(account), []);
  assert.ok(values.has("ap.sessions"));
  assert.ok(values.has("ap.quiz"));
  assert.ok(values.has("ap.notifications"));
  assert.equal(values.get("theme"), "dark");
  assert.equal(values.get("sfx:on"), "1");
  assert.equal(sessionValues.get("ap.firstAnswer"), "avoider");
  assert.ok(chapters.length > 0);
});
