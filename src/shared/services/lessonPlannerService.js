import { audit, transaction, uid } from "../database/database.js";
import { sessionFor } from "./authService.js";
import { isDate } from "../utils/dates.js";

function requirePlannerActor(db) {
  const actor = sessionFor(db);
  if (!actor) throw Error("Sign in to manage lesson plans.");
  const role = actor.actingRole || actor.role;
  if (role !== "admin" && role !== "clerk") {
    throw Error("Only Admin or Office Clerk can assign lesson plans.");
  }
  return actor;
}

function actorLabel(actor) {
  const role = actor.actingRole || actor.role;
  const name = actor.name || actor.displayName || "";
  if (name) return `${name} (${role === "admin" ? "Admin" : "Clerk"})`;
  return role === "admin" ? "Super Admin" : "Office Clerk";
}

function findAssignment(db, classId, subjectId, teacherId) {
  const list = db.teacherAssignments || [];
  return (
    list.find(
      (a) =>
        a.status !== "Archived" &&
        a.classId === classId &&
        (!subjectId || a.subjectId === subjectId) &&
        (!teacherId || a.teacherId === teacherId),
    ) ||
    list.find(
      (a) =>
        a.status !== "Archived" &&
        a.classId === classId &&
        a.subjectId === subjectId,
    ) ||
    null
  );
}

/**
 * Create or update a single lecture lesson plan (Admin or Clerk).
 */
export function saveLessonPlan(input, id = null) {
  return transaction((db) => {
    const actor = requirePlannerActor(db);
    if (!input.classId) throw Error("Select a class & section.");
    if (!input.subjectId) throw Error("Select a subject.");
    if (!isDate(input.date)) throw Error("Choose a valid lecture date.");
    const title = String(input.title || "").trim();
    if (!title) throw Error("Enter the lesson topic / title.");

    const cls = (db.classes || []).find((c) => c.id === input.classId);
    const matchedAssignment = findAssignment(
      db,
      input.classId,
      input.subjectId,
      input.teacherId,
    );
    const resolvedTeacherId =
      input.teacherId || matchedAssignment?.teacherId || "";
    if (!resolvedTeacherId) {
      throw Error("Select a teacher for this lecture.");
    }

    const now = new Date().toISOString();
    const list = (db.lessonPlans ||= []);
    const existing = id ? list.find((r) => r.id === id) : null;
    const before = existing ? structuredClone(existing) : null;

    const record = {
      ...(existing || {}),
      id: existing?.id || uid(),
      sessionId: cls?.sessionId || existing?.sessionId || db.sessionId,
      date: input.date,
      period: String(input.period || "1").trim(),
      classId: input.classId,
      sectionId: cls?.sectionId || existing?.sectionId || "",
      subjectId: input.subjectId,
      teacherId: resolvedTeacherId,
      assignment: matchedAssignment?.id || existing?.assignment || "",
      chapter: String(input.chapter || "").trim(),
      title,
      content: String(input.content || "").trim() || title,
      homeworkNote: String(input.homeworkNote || "").trim(),
      planMode: existing?.planMode || "day",
      batchMonth: input.date.slice(0, 7),
      assignedByRole: actor.actingRole || actor.role,
      assignedByName: actorLabel(actor),
      status: existing?.status === "Conducted" ? "Conducted" : "Assigned",
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    if (existing) {
      Object.assign(existing, record);
    } else {
      list.unshift(record);
    }

    audit(
      db,
      actor,
      existing ? "Updated lesson plan" : "Assigned lesson plan",
      "lessonPlans",
      record.id,
      before,
      record,
      `${record.date} · Period ${record.period} · ${record.title}`,
    );

    return record;
  });
}

/**
 * Bulk save a full month's lesson plans atomically (Admin or Clerk).
 */
export function saveMonthlyLessonPlans({
  month,
  classId,
  subjectId,
  teacherId,
  defaultPeriod = "1",
  entries = [],
}) {
  return transaction((db) => {
    const actor = requirePlannerActor(db);
    if (!/^\d{4}-\d{2}$/.test(String(month || ""))) {
      throw Error("Select a valid month.");
    }
    if (!classId) throw Error("Select a class & section.");
    if (!subjectId) throw Error("Select a subject.");

    const cls = (db.classes || []).find((c) => c.id === classId);
    const matchedAssignment = findAssignment(db, classId, subjectId, teacherId);
    const resolvedTeacherId = teacherId || matchedAssignment?.teacherId || "";
    if (!resolvedTeacherId) {
      throw Error("Select a teacher for this monthly plan.");
    }

    const validEntries = entries.filter(
      (e) => isDate(e.date) && String(e.title || "").trim().length > 0,
    );
    if (!validEntries.length) {
      throw Error("Add at least one topic row before saving the monthly plan.");
    }

    const now = new Date().toISOString();
    const list = (db.lessonPlans ||= []);
    let createdCount = 0;
    let updatedCount = 0;

    for (const entry of validEntries) {
      const period = String(entry.period || defaultPeriod || "1").trim();
      const title = String(entry.title || "").trim();
      const existing = list.find(
        (r) =>
          r.date === entry.date &&
          String(r.period || "1") === period &&
          r.classId === classId &&
          r.subjectId === subjectId,
      );

      if (existing) {
        const before = structuredClone(existing);
        existing.teacherId = resolvedTeacherId;
        existing.assignment = matchedAssignment?.id || existing.assignment || "";
        existing.chapter = String(entry.chapter || "").trim();
        existing.title = title;
        existing.content = String(entry.content || "").trim() || title;
        existing.homeworkNote = String(entry.homeworkNote || "").trim();
        existing.planMode = "month";
        existing.batchMonth = month;
        existing.assignedByRole = actor.actingRole || actor.role;
        existing.assignedByName = actorLabel(actor);
        existing.updatedAt = now;
        audit(
          db,
          actor,
          "Updated monthly lesson plan entry",
          "lessonPlans",
          existing.id,
          before,
          existing,
          `${month} · ${entry.date} P${period}`,
        );
        updatedCount += 1;
      } else {
        const record = {
          id: uid(),
          sessionId: cls?.sessionId || db.sessionId,
          date: entry.date,
          period,
          classId,
          sectionId: cls?.sectionId || "",
          subjectId,
          teacherId: resolvedTeacherId,
          assignment: matchedAssignment?.id || "",
          chapter: String(entry.chapter || "").trim(),
          title,
          content: String(entry.content || "").trim() || title,
          homeworkNote: String(entry.homeworkNote || "").trim(),
          planMode: "month",
          batchMonth: month,
          assignedByRole: actor.actingRole || actor.role,
          assignedByName: actorLabel(actor),
          status: "Assigned",
          createdAt: now,
          updatedAt: now,
        };
        list.unshift(record);
        audit(
          db,
          actor,
          "Created monthly lesson plan entry",
          "lessonPlans",
          record.id,
          null,
          record,
          `${month} · ${entry.date} P${period}`,
        );
        createdCount += 1;
      }
    }

    return { createdCount, updatedCount, total: createdCount + updatedCount };
  });
}

/**
 * Delete a lesson plan entry (Admin or Clerk).
 */
export function deleteLessonPlan(id) {
  return transaction((db) => {
    const actor = requirePlannerActor(db);
    const list = db.lessonPlans || [];
    const idx = list.findIndex((r) => r.id === id);
    if (idx === -1) throw Error("Lesson plan not found.");
    const [removed] = list.splice(idx, 1);
    audit(
      db,
      actor,
      "Deleted lesson plan",
      "lessonPlans",
      id,
      removed,
      null,
      removed.title,
    );
    return true;
  });
}
