import { buildWorkspaceDiffOperations } from "../src/teacher-portal/services/firestoreSync.js";
import test from "node:test";
import assert from "node:assert/strict";
import { calculateTeacherPayroll } from "../src/shared/services/teacherPayroll.js";

const settings = {
  asOf: "2026-12-29",
  teacherId: "t1",
  monthKey: "2026-12",
  salary: 30000,
  paidLeaveAllowance: 2,
  unpaidLeaveRate: 1000,
};
const row = (date, status, teacherId = "t1") => ({ date, status, teacherId });

test("counts recorded days once and deducts beyond allowance", () => {
  const attendance = [
    row("2026-12-01", "On Leave"),
    row("2026-12-02", "Absent"),
    row("2026-12-03", "Half Day"),
    row("2026-12-03", "Half Day"),
    row("2026-11-30", "Absent"),
    row("2026-12-04", "Absent", "t2"),
  ];
  const result = calculateTeacherPayroll({ ...settings, attendance });
  assert.deepEqual(result, {
    leaveDays: 2.5,
    remainingPaidLeave: 0,
    unpaidLeaveDays: 0.5,
    unpaidLeaveDeduction: 500,
    salaryAfterUnpaidLeave: 29500,
  });
  const withExtra = calculateTeacherPayroll({
    ...settings,
    attendance,
    extraPaidLeave: 1,
  });
  assert.equal(withExtra.remainingPaidLeave, 0.5);
  assert.equal(withExtra.unpaidLeaveDeduction, 0);
  assert.throws(() =>
    calculateTeacherPayroll({ ...settings, unpaidLeaveRate: -1 }),
  );
});

test("approved leave fills missing elapsed working days, while attendance wins", () => {
  const calendar = {
    academicSessions: [],
    academicEvents: [{ category: "Holidays", date: "2026-12-03" }],
    settings: { workingDays: "Monday-Friday" },
  };
  const leaveApplications = [
    {
      teacherId: "t1",
      status: "Approved",
      startDate: "2026-12-01",
      endDate: "2026-12-07",
    },
    {
      teacherId: "t1",
      status: "Approved",
      startDate: "2026-12-04",
      endDate: "2026-12-04",
    },
    {
      teacherId: "t2",
      status: "Approved",
      startDate: "2026-12-08",
      endDate: "2026-12-08",
    },
  ];
  const input = {
    ...settings,
    paidLeaveAllowance: 1,
    calendar,
    leaveApplications,
    attendance: [row("2026-12-01", "Present"), row("2026-12-02", "Half Day")],
  };
  const first = calculateTeacherPayroll({ ...input, asOf: "2026-12-04" });
  assert.equal(first.leaveDays, 1.5);
  assert.equal(first.unpaidLeaveDeduction, 500);
  assert.equal(
    calculateTeacherPayroll({ ...input, asOf: "2026-12-07" }).leaveDays,
    2.5,
  );
});
import {
  currentEstimate,
  monthlyPaidLeave,
  manualDeduction,
  salarySettings,
} from "../src/shared/services/teacherPayroll.js";
test("attendance wins over applications and excludes invalid, future and non-working days", () => {
  const calendar = {
    sessionId: "s",
    academicSessions: [
      {
        id: "s",
        workingDays: "Monday-Friday",
        vacationStart: "2026-12-09",
        vacationEnd: "2026-12-10",
      },
    ],
    academicEvents: [{ date: "2026-12-04", category: "Holidays" }],
  };
  const application = (day, status, extra = {}) => ({
    teacherId: "t1",
    startDate: "2026-12-" + day,
    endDate: "2026-12-" + day,
    status,
    ...extra,
  });
  const leaveApplications = [
    application("01", "Rejected"),
    application("02", "Rejected"),
    application("03", "Approved"),
    application("07", "Approved", { halfDay: true }),
    application("07", "Approved", { halfDay: true }),
    application("08", "Cancelled"),
    application("11", "Cancellation Requested"),
    application("14", "Approved"),
  ];
  const attendance = [
    row("2026-12-02", "Absent"),
    row("2026-12-03", "On Leave"),
    row("2026-12-03", "Present"),
    row("2026-12-04", "Absent"),
    row("2026-12-05", "Absent"),
    row("2026-12-09", "Absent"),
    row("2026-12-14", "Absent"),
    row("2026-12-32", "Absent"),
    row("2026-12-11", "Half Day"),
  ];
  const result = calculateTeacherPayroll({
    ...settings,
    calendar,
    attendance,
    leaveApplications,
    asOf: "2026-12-11",
    paidLeaveAllowance: 0,
    extraPaidLeave: 0.5,
  });
  assert.equal(result.leaveDays, 2);
  assert.equal(result.unpaidLeaveDeduction, 1500);
  assert.deepEqual(
    calculateTeacherPayroll({
      ...settings,
      calendar,
      attendance: attendance.reverse(),
      leaveApplications,
      asOf: "2026-12-11",
      paidLeaveAllowance: 0,
      extraPaidLeave: 0.5,
    }),
    result,
  );
});
test("settings, month isolation and manual deductions survive editing", () => {
  for (const monthlySalary of [
    null,
    " ",
    0,
    -1,
    true,
    [],
    Infinity,
    "1e5",
    "10.123",
  ])
    assert.throws(() => salarySettings({ monthlySalary }));
  assert.throws(() =>
    salarySettings({ monthlySalary: 1, paidLeaveAllowance: 0.3 }),
  );
  assert.equal(
    manualDeduction({
      totalDeductions: 240,
      leaveSummary: { unpaidLeaveDeduction: 200 },
    }),
    40,
  );
  assert.equal(manualDeduction({ totalDeductions: 240 }), 240);
  assert.equal(
    manualDeduction({
      deductions: [
        { label: "PF", amount: 25 },
        { label: "Unpaid leave", amount: 50 },
      ],
    }),
    25,
  );
  const db = {
    teacherId: "t1",
    teacherSalarySettings: [
      { teacherId: "t2", monthlySalary: 90 },
      {
        teacherId: "t1",
        monthlySalary: 1000,
        paidLeaveAllowance: 0,
        unpaidLeaveRate: 99.99,
      },
    ],
    teacherLeaveExceptions: [
      { teacherId: "t1", monthKey: "2026-11", extraPaidLeave: 5 },
    ],
    staffAttendance: [row("2026-12-01", "Half Day")],
    payrollEstimates: [{ teacherId: "t2", monthKey: "2026-12", basic: 3000 }],
  };
  assert.equal(currentEstimate(db, "2026-12-02").netSalary, 950);
  assert.equal(
    currentEstimate({ ...db, teacherId: "unknown" }, "2026-12-02"),
    null,
  );
});
test("leave management shares the payroll allowance even without leave categories", () => {
  const date = "2026-12-15";
  const db = {
    teacherId: "t1",
    teacherSalarySettings: [
      { teacherId: "t1", monthlySalary: 28000, paidLeaveAllowance: 4, unpaidLeaveRate: 500 },
    ],
    teacherLeaveExceptions: [
      { teacherId: "t1", monthKey: "2026-12", extraPaidLeave: 1 },
    ],
    leaveTypes: [],
    leaveBalances: [],
  };
  assert.equal(monthlyPaidLeave(db, date).remaining, 5);
  db.leaveBalances.push({ teacherId: "t1", allocated: 12 });
  db.staffAttendance = [row("2026-12-01", "Half Day")];
  const estimate = currentEstimate(db, date);
  assert.equal(monthlyPaidLeave(db, date).remaining, estimate.summary.remainingPaidLeave);
  assert.equal(monthlyPaidLeave(db, date).used, 0.5);
  db.payrollRecords = [{
    teacherId: "t1", monthKey: "2026-12", status: "Published", leaveSummary: estimate.summary,
  }];
  db.staffAttendance.push(row("2026-12-02", "Absent"));
  assert.equal(monthlyPaidLeave(db, date).remaining, 4.5);
  assert.equal(monthlyPaidLeave(db, date).published, true);
  assert.equal(monthlyPaidLeave({ ...db, teacherId: "t2" }, date), null);
  delete db.payrollRecords[0].leaveSummary;
  assert.equal(monthlyPaidLeave(db, date), null);
});

test("workspace diff keeps payroll out of shared metadata", () => {
  const keys = [
    "teacherSalarySettings",
    "teacherLeaveExceptions",
    "payrollEstimates",
    "payrollRecords",
  ];
  const ops = buildWorkspaceDiffOperations(
    {},
    Object.fromEntries(keys.map((k) => [k, [{ id: "x", teacherId: "x" }]])),
  );
  assert.deepEqual(ops.map((o) => o.collection).sort(), keys.sort());
});
