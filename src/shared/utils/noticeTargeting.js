export const ADMIN_NOTICE_AUDIENCES = [
  "All",
  "Teachers & Clerks",
  "Students & Teachers",
  "Teacher",
  "Clerk",
  "Student",
];

export const CLERK_NOTICE_AUDIENCES = [
  ["All", "All (Students, Teachers & Clerks)"],
  ["Students & Teachers", "Class & Teachers"],
  ["Student", "Class Only (Students)"],
  ["Teacher", "Teachers Only"],
];

export function getNoticeClassIds(notice) {
  if (!notice) return [];
  const list = [];
  if (Array.isArray(notice.targetClassIds)) {
    for (const id of notice.targetClassIds) {
      if (id) list.push(id);
    }
  }
  if (Array.isArray(notice.classIds)) {
    for (const id of notice.classIds) {
      if (id) list.push(id);
    }
  }
  if (notice.targetClassId) list.push(notice.targetClassId);
  if (notice.classId) list.push(notice.classId);
  return [...new Set(list)];
}

function audienceText(notice) {
  return String(notice?.targetRole || notice?.audience || "All")
    .trim()
    .toLowerCase();
}

export function isNoticeVisibleToTeacher(
  notice,
  { teacherId = "", classIds = new Set() } = {},
) {
  if (!notice || notice.status === "Archived") return false;
  if (teacherId && notice.senderTeacherId === teacherId) return true;
  if (notice.teacherId && teacherId && notice.teacherId !== teacherId) {
    return false;
  }

  const aud = audienceText(notice);
  const roleOk =
    !aud ||
    aud === "all" ||
    aud.includes("all staff") ||
    aud.includes("teacher") ||
    aud.includes("staff");
  if (!roleOk) return false;

  const targetClasses = getNoticeClassIds(notice);
  if (targetClasses.length > 0 && classIds && classIds.size > 0) {
    return targetClasses.some((cid) => classIds.has(cid));
  }
  return true;
}

export function isNoticeVisibleToClerk(notice) {
  if (!notice || notice.status === "Archived") return false;
  if (notice.sourceRole === "clerk" || notice.senderRole === "clerk") {
    return true;
  }
  const aud = audienceText(notice);
  if (
    !aud ||
    aud === "all" ||
    aud.includes("all staff") ||
    aud.includes("clerk") ||
    aud.includes("staff")
  ) {
    return true;
  }
  return false;
}

export function isNoticeVisibleToStudent(
  notice,
  { refDate = "", studentClassId = "" } = {},
) {
  if (!notice || notice.status === "Archived" || notice.status === "Draft") {
    return false;
  }
  if (refDate && notice.expiryDate && notice.expiryDate < refDate) {
    return false;
  }

  const cat = String(notice.category || "").toLowerCase();
  if (cat === "staff notice" || cat === "attendance") return false;

  const aud = audienceText(notice);
  if (aud.includes("staff only")) return false;
  const includesStudent =
    !aud ||
    aud === "all" ||
    aud.includes("all staff") ||
    aud.includes("student") ||
    aud.includes("parent") ||
    aud.includes("guardian") ||
    aud.includes("class");
  if (!includesStudent) return false;

  const targetClasses = getNoticeClassIds(notice);
  if (targetClasses.length > 0 && studentClassId) {
    return targetClasses.includes(studentClassId);
  }
  return true;
}
