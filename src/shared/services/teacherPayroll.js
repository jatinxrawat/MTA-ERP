import { dayOffset, isDate, schoolWorkingDay, today } from "../utils/dates.js";

export const validMonth = (value) =>
  typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
export const frozenPayroll = (row) =>
  ["Approved", "Finalized", "Published"].includes(row?.status);
export const money = (value) =>
  Math.round((value + Number.EPSILON) * 100) / 100;

export function amount(value, days = false) {
  if (
    !["string", "number"].includes(typeof value) ||
    !/^\d+(\.\d{1,2})?$/.test(String(value).trim()) ||
    !Number.isSafeInteger(Math.round(Number(value) * 100)) ||
    (days && !Number.isInteger(Number(value) * 2))
  )
    throw Error("Enter non-negative amounts and whole or half leave days.");
  return Number(value);
}

const optional = (value) => (value == null || value === "" ? 0 : value);
export function salarySettings(input) {
  let monthlySalary;
  try {
    monthlySalary = amount(input.monthlySalary);
  } catch {
    monthlySalary = 0;
  }
  if (!monthlySalary) throw Error("Enter a valid positive monthly salary.");
  return {
    monthlySalary,
    paidLeaveAllowance: amount(optional(input.paidLeaveAllowance), true),
    unpaidLeaveRate: amount(optional(input.unpaidLeaveRate)),
  };
}

const units = new Map([
  ["Absent", 1],
  ["On Leave", 1],
  ["Half Day", 0.5],
  ["Present", 0],
  ["Late", 0],
  ["Holiday", 0],
]);
export function calculateTeacherPayroll({
  attendance = [],
  leaveApplications = [],
  calendar,
  asOf = today(),
  teacherId,
  monthKey,
  salary,
  paidLeaveAllowance,
  extraPaidLeave = 0,
  unpaidLeaveRate,
}) {
  if (!teacherId || !validMonth(monthKey) || !isDate(asOf))
    throw Error("Invalid teacher or payroll date.");
  const base = amount(salary),
    capacity = amount(paidLeaveAllowance, true) + amount(extraPaidLeave, true),
    rate = amount(unpaidLeaveRate);
  const school = { academicSessions: [], academicEvents: [], ...calendar };
  const records = new Map();
  const stamp = (r) => r.updatedAt || r.createdAt || "";
  for (const row of attendance) {
    if (
      row.teacherId !== teacherId ||
      !units.has(row.status) ||
      !isDate(row.date) ||
      !row.date.startsWith(monthKey + "-") ||
      row.date > asOf
    )
      continue;
    // Newer corrections win. On an undated tie prefer evidence of attendance.
    const prev = records.get(row.date);
    if (
      !prev ||
      stamp(row) > stamp(prev) ||
      (stamp(row) === stamp(prev) &&
        units.get(row.status) < units.get(prev.status))
    )
      records.set(row.date, row);
  }
  const approved = leaveApplications.filter(
    (a) =>
      a.teacherId === teacherId &&
      ["Approved", "Cancellation Requested"].includes(a.status) &&
      isDate(a.startDate) &&
      isDate(a.endDate),
  );
  let leaveDays = 0;
  for (
    let date = monthKey + "-01";
    date.startsWith(monthKey + "-") && date <= asOf;
    date = dayOffset(1, date)
  ) {
    const row = records.get(date);
    if (row) {
      if (schoolWorkingDay(school, date, row.sessionId || school.sessionId))
        leaveDays += units.get(row.status);
      continue;
    }
    const halves = new Set();
    for (const app of approved) {
      if (
        date < app.startDate ||
        date > app.endDate ||
        !schoolWorkingDay(school, date, app.sessionId || school.sessionId)
      )
        continue;
      if (!app.halfDay) {
        halves.add("am");
        halves.add("pm");
        break;
      }
      halves.add(app.halfDaySlot === "Second half" ? "pm" : "am");
    }
    leaveDays += halves.size / 2;
  }
  const unpaidLeaveDays = Math.max(0, leaveDays - capacity);
  const unpaidLeaveDeduction =
    Math.round(unpaidLeaveDays * Math.round(rate * 100)) / 100;
  return {
    leaveDays,
    remainingPaidLeave: Math.max(0, capacity - leaveDays),
    unpaidLeaveDays,
    unpaidLeaveDeduction,
    salaryAfterUnpaidLeave: money(base - unpaidLeaveDeduction),
  };
}

export function manualDeduction(row) {
  if (row.deduction != null && row.deduction !== "")
    return amount(row.deduction);
  const items = row.deductions || [];
  const total =
    row.totalDeductions ??
    items.reduce((sum, item) => sum + Number(item.amount), 0);
  const leave =
    row.leaveSummary?.unpaidLeaveDeduction ??
    items.find((item) => /^unpaid leave$/i.test(item.label))?.amount ??
    0;
  return amount(money(total - leave));
}

export function payrollInputs(db, teacherId, monthKey, row = {}) {
  const settings = db.teacherSalarySettings?.find(
    (s) => s.teacherId === teacherId,
  );
  const policy = (key) =>
    row[key] === "" || row[key] == null ? (settings?.[key] ?? 0) : row[key];
  const exception = db.teacherLeaveExceptions?.find(
    (e) => e.teacherId === teacherId && e.monthKey === monthKey,
  );
  return {
    teacherId,
    monthKey,
    basic: row.basic ?? row.earnings?.[0]?.amount ?? settings?.monthlySalary,
    allowances: optional(row.allowances ?? row.totalAllowances),
    deduction: manualDeduction(row),
    paidLeaveAllowance: policy("paidLeaveAllowance"),
    unpaidLeaveRate: policy("unpaidLeaveRate"),
    extraPaidLeave: optional(exception?.extraPaidLeave ?? row.extraPaidLeave),
  };
}

export function estimateSalary(db, inputs, asOf = today()) {
  const basic = amount(inputs.basic),
    grossSalary = money(basic + amount(inputs.allowances)),
    manual = amount(inputs.deduction);
  const summary = calculateTeacherPayroll({
    ...inputs,
    salary: grossSalary,
    asOf,
    attendance: db.staffAttendance,
    leaveApplications: db.leaveApplications,
    calendar: db,
  });
  const totalDeductions = money(manual + summary.unpaidLeaveDeduction);
  return {
    basic,
    grossSalary,
    summary,
    totalDeductions,
    netSalary: money(grossSalary - totalDeductions),
  };
}

export function currentEstimate(db, asOf = today()) {
  const { teacherId } = db,
    monthKey = asOf.slice(0, 7);
  const own = (r) => r.teacherId === teacherId && r.monthKey === monthKey;
  if (
    !teacherId ||
    db.payrollRecords?.some((r) => own(r) && r.status === "Published")
  )
    return null;
  const draft =
    db.payrollEstimates?.find(own) ??
    db.payrollRecords?.find((r) => own(r) && r.status === "Draft");
  const inputs = payrollInputs(db, teacherId, monthKey, draft);
  if (!inputs.basic) return null;
  return estimateSalary(db, inputs, asOf);
}

// Leave screens need only days, never salary amounts. Use the same snapshot
// as Salary & payslips once a statement has been published.
export function monthlyPaidLeave(db, asOf = today()) {
  if (!db.teacherId) return null;
  const monthKey = asOf.slice(0, 7);
  const published = db.payrollRecords?.find(
    (r) => r.teacherId === db.teacherId && r.monthKey === monthKey && r.status === "Published",
  );
  const summary = published
    ? published.leaveSummary
    : currentEstimate(db, asOf)?.summary;
  if (!summary) return null;
  const used = summary.leaveDays - summary.unpaidLeaveDays;
  return {
    monthKey,
    published: Boolean(published),
    remaining: summary.remainingPaidLeave,
    used,
    allowance: summary.remainingPaidLeave + used,
    unpaid: summary.unpaidLeaveDays,
  };
}
