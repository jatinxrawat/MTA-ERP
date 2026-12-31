import { dayOffset, isDate, schoolWorkingDay, today } from "../utils/dates.js";

export const validMonth = (value) =>
  typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

function clampDay(year, month1Based, day) {
  const last = new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
  return Math.min(day, last);
}

function fmtIso(year, month1Based, day) {
  return `${year}-${String(month1Based).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Computes the salary cycle anchored to a teacher's joining date
 * (joining date day → previous day of next month's joining day).
 */
export function joiningDateCycle(joiningDate, asOf = today()) {
  const ref = isDate(asOf) ? asOf : today();
  const [ry, rm, rd] = ref.split("-").map(Number);
  const anchorDay = isDate(joiningDate)
    ? Number(joiningDate.split("-")[2])
    : 1;

  // Determine start month of the current/most recent completed cycle
  let startY = ry;
  let startM = rm;
  const thisMonthAnchor = clampDay(ry, rm, anchorDay);
  if (rd < thisMonthAnchor) {
    startM -= 1;
    if (startM < 1) {
      startM = 12;
      startY -= 1;
    }
  }
  const startDay = clampDay(startY, startM, anchorDay);
  const cycleStart = fmtIso(startY, startM, startDay);

  let endY = startY;
  let endM = startM + 1;
  if (endM > 12) {
    endM = 1;
    endY += 1;
  }
  const nextAnchor = fmtIso(endY, endM, clampDay(endY, endM, anchorDay));
  const cycleEnd = dayOffset(-1, nextAnchor);
  const monthKey = cycleStart.slice(0, 7);

  return { cycleStart, cycleEnd, nextAnchor, anchorDay, monthKey };
}

/**
 * Auto-calculates salary for a teacher over their joining-date cycle
 * (cycleStart → cycleEnd inclusive), reusing recorded attendance & leave rules.
 */
export function calculateCyclePayroll({
  attendance = [],
  leaveApplications = [],
  calendar,
  teacherId,
  cycleStart,
  cycleEnd,
  salary,
  paidLeaveAllowance = 0,
  extraPaidLeave = 0,
  unpaidLeaveRate = 0,
}) {
  const base = amount(salary);
  const capacity = amount(paidLeaveAllowance, true) + amount(extraPaidLeave, true);
  const rate = amount(unpaidLeaveRate);
  const school = { academicSessions: [], academicEvents: [], ...calendar };
  const records = new Map();
  const stamp = (r) => r.updatedAt || r.createdAt || "";

  for (const row of attendance) {
    if (
      row.teacherId !== teacherId ||
      !units.has(row.status) ||
      !isDate(row.date) ||
      row.date < cycleStart ||
      row.date > cycleEnd
    ) {
      continue;
    }
    const prev = records.get(row.date);
    if (
      !prev ||
      stamp(row) > stamp(prev) ||
      (stamp(row) === stamp(prev) &&
        units.get(row.status) < units.get(prev.status))
    ) {
      records.set(row.date, row);
    }
  }

  const approved = leaveApplications.filter(
    (a) =>
      a.teacherId === teacherId &&
      !a.isSpecialLeave &&
      !a.exemptFromDeduction &&
      ["Approved", "Cancellation Requested"].includes(a.status) &&
      isDate(a.startDate) &&
      isDate(a.endDate),
  );

  let leaveDays = 0;
  let workingDays = 0;
  const effectiveEnd = cycleEnd > today() ? today() : cycleEnd;
  for (let d = cycleStart; d <= effectiveEnd; d = dayOffset(1, d)) {
    if (schoolWorkingDay(school, d, school.sessionId)) workingDays += 1;
    const row = records.get(d);
    if (row) {
      if (schoolWorkingDay(school, d, row.sessionId || school.sessionId)) {
        leaveDays += units.get(row.status);
      }
      continue;
    }
    const halves = new Set();
    for (const app of approved) {
      if (
        d < app.startDate ||
        d > app.endDate ||
        !schoolWorkingDay(school, d, app.sessionId || school.sessionId)
      ) {
        continue;
      }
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
  const unpaidLeaveDeduction = money(unpaidLeaveDays * rate);
  const netSalary = Math.max(0, money(base - unpaidLeaveDeduction));

  return {
    workingDays,
    leaveDays: money(leaveDays),
    paidLeaveAllowance: capacity,
    unpaidLeaveDays: money(unpaidLeaveDays),
    unpaidLeaveRate: rate,
    unpaidLeaveDeduction,
    basic: base,
    netSalary,
  };
}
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
      !a.isSpecialLeave &&
      !a.exemptFromDeduction &&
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
    (s) => s.teacherId === teacherId || s.id === teacherId,
  );
  const policy = (key) => {
    const raw = row?.[key];
    const base = Number(settings?.[key] ?? 0);
    if (raw === "" || raw == null) return Number.isFinite(base) ? base : 0;
    const val = Number(raw);
    if (val === 0 && base > 0) return base;
    return Number.isFinite(val) ? val : 0;
  };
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
  if (!summary) {
    const setting = (db.teacherSalarySettings || []).find(
      (s) => s.teacherId === db.teacherId || s.id === db.teacherId,
    );
    const exception = (db.teacherLeaveExceptions || []).find(
      (x) => x.teacherId === db.teacherId && x.monthKey === monthKey,
    );
    const baseAllowance = Number(setting?.paidLeaveAllowance ?? 0);
    const extra = Number(exception?.extraPaidLeave ?? 0);
    if (!setting && !extra) return null;
    const allowance = baseAllowance + extra;
    return {
      monthKey,
      published: false,
      remaining: allowance,
      used: 0,
      allowance,
      unpaid: 0,
    };
  }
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
