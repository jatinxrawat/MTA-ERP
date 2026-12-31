import test from "node:test";
import assert from "node:assert/strict";
import { studentAccountSummary } from "../functions/studentAccountSummary.js";
import { deriveStudentAccountState } from "../src/shared/services/studentAccountService.js";

const student = { id: "s", studentId: "demo", authUid: "uid", branchId: "west" };

test("Clerk profile fallback does not override an authoritative missing account", () => {
  assert.equal(deriveStudentAccountState(student, null).status, "Account Not Created");
  assert.equal(deriveStudentAccountState(student, null, { profileOnly: true }).status, "Active");
});

test("Manage returns only same-branch student account metadata", async () => {
  const user = { status: "Active", mustChangePassword: true, recoveryEmail: "private", verifier: "private" };
  const query = {
    doc: () => ({ get: () => ({ data: () => undefined }) }),
    where() { return this; },
    limit() { return this; },
    get() { return { docs: [{ data: () => user }] }; },
  };
  const db = { collection: key => key === "students"
    ? { doc: () => ({ get: () => ({ data: () => student }) }) } : query };
  assert.equal(await studentAccountSummary(db, { branchId: "east" }, "s"), null);
  const { account } = await studentAccountSummary(db, { branchId: "west" }, "s");
  assert.equal(deriveStudentAccountState(student, account).status, "Password Setup Pending");
  assert.equal("recoveryEmail" in account, false);
  assert.equal("verifier" in account, false);
});

test("Manage reads the linked student directly and rejects a different account branch", async () => {
  const account = {
    role: "student", profileId: student.id, status: "Active",
    lastLoginAt: { toDate: () => new Date("2026-01-01") },
  };
  const db = { collection: key => ({
    doc(id) {
      assert.equal(id, key === "students" ? student.id : student.authUid);
      return { get: () => ({ data: () => key === "students" ? student : account }) };
    },
  }) };
  const clerk = { branchId: "west" };
  const result = await studentAccountSummary(db, clerk, student.id);
  assert.equal(result.account.lastLoginAt, "2026-01-01T00:00:00.000Z");
  account.branchId = "east";
  assert.equal(await studentAccountSummary(db, clerk, student.id), null);
});

test("Clerk refreshes an expired token once and never retries denied access", async () => {
  const { requestStudentSummary } = await import("../src/shared/services/studentAccountLookup.js");
  const refresh = [];
  const user = { getIdToken: force => { refresh.push(force); return "test"; } };
  const signal = new AbortController().signal;
  const account = await requestStudentSummary(user, "s", signal, async () =>
    refresh.length === 1 ? new Response(null, { status: 401 }) : Response.json({ account: { status: "Active" } }));
  assert.equal(account.status, "Active");
  assert.deepEqual(refresh, [false, true]);
  await assert.rejects(requestStudentSummary(user, "s", signal, async () =>
    new Response(null, { status: 403 })), /permission/);
  assert.deepEqual(refresh, [false, true, false]);
});
