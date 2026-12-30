import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDueFeeReminderQueue,
  reminderBalance,
  reminderCandidates,
  reminderDay,
  resolveGuardianPhone,
} from "../src/shared/services/feeReminderService.js";

const due = "2027-02-01";
const scope = { studentId: "s", sessionId: "session" };
function ledger() {
  return {
    students: [{ id: "s", status: "Active" }],
    studentFeeAssessments: [
      { ...scope, id: "plan", status: "Active", amountPaise: 300000 },
    ],
    feeInstalments: ["2027-01-01", due, "2027-03-01"].map((dueDate, i) => ({
      ...scope,
      id: "term" + i,
      assessmentId: "plan",
      dueDate,
      amountPaise: 100000,
    })),
    feePayments: [
      {
        ...scope,
        id: "jan",
        paymentDate: "2027-01-01",
        status: "Completed",
        amountPaise: 100000,
      },
    ],
    paymentAllocations: [
      {
        studentId: "s",
        paymentId: "jan",
        instalmentId: "term0",
        amountPaise: 100000,
        status: "Active",
      },
    ],
    feeConcessions: [],
    feeAdjustments: [],
  };
}
const check = (db, date = "2027-02-02") =>
  reminderBalance(db, "s", "session", due, date);
test("one day overdue and then every five days, including across months", () => {
  for (const d of ["02", "07", "12", "17", "22", "27"])
    assert.ok(reminderDay(due, "2027-02-" + d));
  for (const d of ["01", "03", "06", "08", "28"])
    assert.ok(!reminderDay(due, "2027-02-" + d));
  assert.ok(reminderDay(due, "2027-03-04"));
  assert.ok(!reminderDay("", due));
  assert.ok(!reminderDay("2027-02-30", due));
});
test("recheck before each reminder excludes settled fees and future instalments", () => {
  const db = ledger();
  assert.deepEqual(reminderCandidates(db, "2027-02-02"), [
    { ...scope, dueDate: due },
  ]);
  assert.equal(check(db).balancePaise, 100000);
  db.feePayments.push({
    ...scope,
    id: "part",
    status: "Completed",
    amountPaise: 40000,
  });
  assert.equal(check(db, "2027-02-07").balancePaise, 60000);
  db.feePayments.push({
    ...scope,
    id: "rest",
    status: "Completed",
    amountPaise: 60000,
  });
  assert.equal(check(db, "2027-02-07"), null);
  assert.equal(check(db, "2027-02-12"), null);
});
test("exclude withdrawn students and cancelled plans, apply concessions and flag ambiguous schedules", () => {
  const db = ledger();
  db.students[0].status = "Withdrawn";
  assert.equal(check(db), null);
  db.students[0].status = "Active";
  db.studentFeeAssessments[0].status = "Cancelled";
  assert.equal(check(db), null);
  db.studentFeeAssessments[0].status = "Active";
  db.feeInstalments[2].dueDate = due;
  assert.ok(check(db).review);
  db.feeInstalments[2].dueDate = "2027-03-01";
  db.feeConcessions.push({ ...scope, status: "Approved", amountPaise: 100000 });
  assert.equal(check(db), null);
});
test("resolveGuardianPhone prefers father's mobile on student record before guardian fallback", () => {
  const fromPhone = resolveGuardianPhone(
    { guardianRelationships: [{ studentId: "s", phone: "9811111111" }] },
    { id: "s", phone: "9876543210", fatherName: "Rajesh" },
  );
  assert.equal(fromPhone.status, "valid");
  assert.equal(fromPhone.whatsappNumber, "919876543210");
  assert.equal(fromPhone.source, "student.phone");
  assert.equal(fromPhone.guardianName, "Rajesh");

  const fromStudentId = resolveGuardianPhone(
    { guardianRelationships: [] },
    { id: "s", studentId: "9812345678" },
  );
  assert.equal(fromStudentId.status, "valid");
  assert.equal(fromStudentId.whatsappNumber, "919812345678");
  assert.equal(fromStudentId.source, "student.studentId");

  const fallbackGuardian = resolveGuardianPhone(
    {
      guardianRelationships: [
        { studentId: "s", phone: "9822222222", isPrimary: true },
      ],
    },
    { id: "s", studentId: "STU-001" },
  );
  assert.equal(fallbackGuardian.status, "valid");
  assert.equal(fallbackGuardian.whatsappNumber, "919822222222");
  assert.equal(fallbackGuardian.source, "guardianRelationships");

  const db = ledger();
  db.students[0].name = "Aarav";
  db.students[0].phone = "9876543210";
  const queue = buildDueFeeReminderQueue(db, {
    sessionId: "session",
    date: "2027-02-02",
  });
  assert.equal(queue.ready.length, 1);
  assert.equal(queue.ready[0].phone, "919876543210");
});
