import { isDate, today } from "../utils/dates.js";
import { formatINRAscii } from "../utils/moneyUtils.js";
import { normalizeParentPhone } from "../utils/phoneUtils.js";
import { computeStudentFeeAccount } from "./clerkFeeService.js";

export function reminderDay(dueDate, date = today()) {
  if (!isDate(dueDate) || !isDate(date)) return false;
  const elapsed = (Date.parse(date) - Date.parse(dueDate)) / 86400000;
  return elapsed >= 1 && (elapsed - 1) % 5 === 0;
}

// A date identifies a billing cycle, even if multiple fee categories fall due
// together. Never infer a new obligation from a previous payment date.
export function reminderBalance(
  db,
  studentId,
  sessionId,
  dueDate,
  date = today(),
) {
  if (!studentId || !sessionId || !reminderDay(dueDate, date)) return null;
  const student = db.students.find((s) => s.id === studentId);
  if (student?.status !== "Active") return null;
  const assessments = new Set(
    db.studentFeeAssessments
      .filter(
        (a) =>
          a.studentId === studentId &&
          a.sessionId === sessionId &&
          a.status === "Active",
      )
      .map((a) => a.id),
  );
  const instalments = db.feeInstalments.filter(
    (i) =>
      i.studentId === studentId &&
      i.sessionId === sessionId &&
      assessments.has(i.assessmentId) &&
      !["Cancelled", "Archived", "Waived"].includes(i.status),
  );
  if (
    !instalments.some((i) => i.dueDate === dueDate) ||
    instalments.some((i) => !isDate(i.dueDate))
  )
    return null;
  // Older admissions could assign all terms in one assessment the same date.
  const batch = instalments.filter((i) => i.dueDate === dueDate);
  if (new Set(batch.map((i) => i.assessmentId)).size !== batch.length)
    return {
      review: "Multiple instalments of the same fee plan share a due date.",
    };
  const payments = new Set(
    db.feePayments
      .filter(
        (p) =>
          p.studentId === studentId &&
          p.sessionId === sessionId &&
          p.status === "Completed",
      )
      .map((p) => p.id),
  );
  const allocations = db.paymentAllocations.filter(
    (a) =>
      a.studentId === studentId &&
      payments.has(a.paymentId) &&
      a.status !== "Cancelled",
  );
  const account = computeStudentFeeAccount(
    {
      ...db,
      feeInstalments: instalments,
      paymentAllocations: allocations,
      studentFeeAssessments: db.studentFeeAssessments.filter((a) =>
        assessments.has(a.id),
      ),
    },
    studentId,
    { sessionId, refDate: date },
  );
  const cycle = account.instalments.filter((i) => i.dueDate === dueDate);
  const remaining = cycle.reduce((sum, i) => sum + i.remainingPaise, 0);
  const balancePaise = Math.min(account.balancePaise, remaining);
  if (!Number.isSafeInteger(balancePaise) || balancePaise <= 0) return null;
  return {
    studentId,
    sessionId,
    dueDate,
    balancePaise,
    daysOverdue: (Date.parse(date) - Date.parse(dueDate)) / 86400000,
  };
}

export function reminderCandidates(db, date = today()) {
  const candidates = new Map();
  for (const { studentId, sessionId, dueDate } of db.feeInstalments) {
    if (!reminderDay(dueDate, date)) continue;
    candidates.set(JSON.stringify([studentId, sessionId, dueDate]), {
      studentId,
      sessionId,
      dueDate,
    });
  }
  return [...candidates.values()];
}

export function formatFeeReminderMessage({
  schoolName = "Mother Teresa Academy",
  studentName = "Student",
  admission = "",
  dueDate = "",
  daysOverdue = 0,
  balancePaise = 0,
}) {
  const idPart = admission ? ` (${admission})` : "";
  const amount = formatINRAscii(balancePaise);
  const overdueLabel =
    daysOverdue === 1 ? "1 day overdue" : `${daysOverdue} days overdue`;
  return (
    `Dear Parent, gentle fee reminder from ${schoolName}.\n\n` +
    `Student: ${studentName}${idPart}\n` +
    `Due Date: ${dueDate} (${overdueLabel})\n` +
    `Pending Amount: ${amount}\n\n` +
    `Kindly clear the pending fee at the school office at your earliest convenience. Please ignore this message if already paid.`
  );
}

/**
 * Resolve ONLY the student's linked guardian mobile number for WhatsApp reminders.
 * Priority:
 * 1. Primary guardian record in db.guardianRelationships (isPrimary !== false)
 * 2. Any other linked guardian record with a phone number
 * 3. Explicit student.guardianPhone field (if present)
 */
export function resolveGuardianPhone(db, student) {
  if (!student) {
    return normalizeParentPhone("");
  }
  const rels = Array.isArray(db?.guardianRelationships)
    ? db.guardianRelationships.filter(
        (g) => g.studentId === student.id && String(g.phone || "").trim(),
      )
    : [];
  const primary = rels.find((g) => g.isPrimary !== false) || rels[0];
  const rawPhone = primary?.phone || student.guardianPhone || "";
  return {
    ...normalizeParentPhone(rawPhone),
    guardianName: primary?.guardianName || student.guardianName || "",
    source: primary ? "guardianRelationships" : rawPhone ? "student.guardianPhone" : "missing",
  };
}

/**
 * Resolve all students who are due for an automated WhatsApp reminder on `date`.
 * Uses the existing 5-day rule (elapsed >= 1 && (elapsed - 1) % 5 === 0) and
 * deduplicates against already-sent log entries for the same cycle and date.
 */
export function buildDueFeeReminderQueue(
  db,
  { sessionId = "", date = today(), sentLog = [] } = {},
) {
  const schoolName = db?.settings?.schoolName || "Mother Teresa Academy";
  const sentKeys = new Set(
    (sentLog || [])
      .filter((entry) => entry?.status === "sent" && entry?.dedupeKey)
      .map((entry) => entry.dedupeKey),
  );

  const candidates = reminderCandidates(db, date).filter(
    (c) => !sessionId || c.sessionId === sessionId,
  );

  const ready = [];
  const skipped = [];

  for (const candidate of candidates) {
    const info = reminderBalance(
      db,
      candidate.studentId,
      candidate.sessionId,
      candidate.dueDate,
      date,
    );
    if (!info) continue;
    if (info.review) {
      const student = (db.students || []).find(
        (s) => s.id === candidate.studentId,
      );
      skipped.push({
        studentId: candidate.studentId,
        studentName: student?.name || candidate.studentId,
        dueDate: candidate.dueDate,
        reason: info.review,
      });
      continue;
    }

    const student = (db.students || []).find(
      (s) => s.id === candidate.studentId,
    );
    if (!student) continue;

    // Send strictly to the linked guardian's mobile number
    const phone = resolveGuardianPhone(db, student);
    const dedupeKey = `${candidate.studentId}|${candidate.sessionId}|${candidate.dueDate}|${date}`;

    if (phone.status !== "valid" || !phone.whatsappNumber) {
      skipped.push({
        studentId: student.id,
        studentName: student.name,
        admission: student.admission || "",
        dueDate: candidate.dueDate,
        amountPaise: info.balancePaise,
        reason:
          phone.status === "missing"
            ? "Guardian mobile number missing — add it in Parent Directory / Guardian details."
            : phone.warning || "Invalid guardian WhatsApp number.",
      });
      continue;
    }

    if (sentKeys.has(dedupeKey)) {
      skipped.push({
        studentId: student.id,
        studentName: student.name,
        admission: student.admission || "",
        dueDate: candidate.dueDate,
        amountPaise: info.balancePaise,
        reason: `Already sent on ${date}`,
      });
      continue;
    }

    ready.push({
      studentId: student.id,
      studentName: student.name,
      admission: student.admission || "",
      phone: phone.whatsappNumber,
      displayPhone: phone.display,
      sessionId: candidate.sessionId,
      dueDate: candidate.dueDate,
      daysOverdue: info.daysOverdue,
      amountPaise: info.balancePaise,
      dedupeKey,
      message: formatFeeReminderMessage({
        schoolName,
        studentName: student.name,
        admission: student.admission || "",
        dueDate: candidate.dueDate,
        daysOverdue: info.daysOverdue,
        balancePaise: info.balancePaise,
      }),
    });
  }

  return { date, ready, skipped };
}
