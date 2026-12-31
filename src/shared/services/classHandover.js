import { today } from "../utils/dates.js";

/**
 * Transfers class-scoped historical records from the previous Class Teacher
 * to the newly assigned Class Teacher inside an active database transaction.
 * Preserves `previousTeacherId` on transferred records for auditability.
 */
export function transferClassTeacherData(
  db,
  classId,
  fromTeacherId,
  toTeacherId,
  { handoverDate = today() } = {},
) {
  if (!classId || !toTeacherId || fromTeacherId === toTeacherId) {
    return {
      previousTeacherId: fromTeacherId || null,
      attendanceCount: 0,
      homeworkCount: 0,
      resourceCount: 0,
      syllabusCount: 0,
    };
  }

  const cls = (db.classes || []).find((c) => c.id === classId);
  if (cls) {
    cls.classTeacherId = toTeacherId;
  }

  let attendanceCount = 0;
  for (const reg of db.attendance || []) {
    if (reg.classId !== classId) continue;
    if (fromTeacherId && reg.teacherId && reg.teacherId !== fromTeacherId) {
      continue;
    }
    if (reg.teacherId !== toTeacherId) {
      reg.previousTeacherId = reg.teacherId || fromTeacherId || "";
      reg.teacherId = toTeacherId;
      reg.handedOverAt = handoverDate;
      attendanceCount += 1;
    }
  }

  let homeworkCount = 0;
  for (const hw of db.homework || []) {
    if (hw.classId !== classId) continue;
    if (fromTeacherId && hw.teacherId && hw.teacherId !== fromTeacherId) {
      continue;
    }
    if (hw.teacherId !== toTeacherId) {
      hw.previousTeacherId = hw.teacherId || fromTeacherId || "";
      hw.teacherId = toTeacherId;
      hw.handedOverAt = handoverDate;
      homeworkCount += 1;
    }
  }

  let resourceCount = 0;
  for (const res of db.learningResources || []) {
    if (res.classId !== classId) continue;
    if (fromTeacherId && res.teacherId && res.teacherId !== fromTeacherId) {
      continue;
    }
    if (res.teacherId !== toTeacherId) {
      res.previousTeacherId = res.teacherId || fromTeacherId || "";
      res.teacherId = toTeacherId;
      res.handedOverAt = handoverDate;
      resourceCount += 1;
    }
  }

  let syllabusCount = 0;
  for (const syl of db.syllabi || []) {
    if (syl.classId !== classId) continue;
    if (fromTeacherId && syl.teacherId && syl.teacherId !== fromTeacherId) {
      continue;
    }
    if (syl.teacherId !== toTeacherId) {
      syl.previousTeacherId = syl.teacherId || fromTeacherId || "";
      syl.teacherId = toTeacherId;
      syl.handedOverAt = handoverDate;
      syllabusCount += 1;
    }
  }

  return {
    previousTeacherId: fromTeacherId || null,
    attendanceCount,
    homeworkCount,
    resourceCount,
    syllabusCount,
  };
}
