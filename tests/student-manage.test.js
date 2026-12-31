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
