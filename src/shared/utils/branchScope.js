export const MAIN_BRANCH_ID = "main";

export const BRANCH_SCOPED_COLLECTIONS = [
  "users",
  "teachers",
  "students",
  "clerks",
  "classes",
  "sections",
  "subjects",
  "teacherAssignments",
  "studentEnrollments",
  "attendance",
  "attendanceCorrectionRequests",
  "staffAttendance",
  "staffAttendanceCorrectionRequests",
  "homework",
  "assignmentSubmissions",
  "assignmentEvaluations",
  "assignmentSubmissionVersions",
  "learningResources",
  "syllabi",
  "syllabusChapters",
  "syllabusTopics",
  "timetables",
  "lessonPlans",
  "labLogs",
  "examinations",
  "examinationClasses",
  "examinationSubjects",
  "examinationResponsibilities",
  "examinationResults",
  "examSchedules",
  "notices",
  "academicEvents",
  "tasks",
  "taskSubmissions",
  "taskReviews",
  "taskActivity",
  "leaveApplications",
  "leaveBalances",
  "feePayments",
  "feeStructures",
  "studentFeePlans",
  "feeConcessionRequests",
  "feeReceiptCancellationRequests",
  "feeRefundRequests",
  "admissionEnquiries",
  "admissionApplications",
  "guardianRelationships",
  "certificateRecords",
  "studentDocumentRequests",
  "studentProfileCorrectionRequests",
  "auditLogs",
];

export function normalizeBranchId(value) {
  const cleaned = String(value || "").trim();
  return cleaned || MAIN_BRANCH_ID;
}

export function isSameBranch(record, actorBranchId) {
  return normalizeBranchId(record?.branchId) === normalizeBranchId(actorBranchId);
}

export function stampBranch(record, actor) {
  if (!record || typeof record !== "object") return record;
  const branchId = normalizeBranchId(actor?.branchId);
  if (branchId !== MAIN_BRANCH_ID) {
    record.branchId = branchId;
  } else if (!record.branchId) {
    record.branchId = MAIN_BRANCH_ID;
  }
  return record;
}

/**
 * Returns a copy of `db` where every branch-scoped collection contains only
 * records belonging to `actorBranchId` (legacy records without `branchId`
 * belong to `"main"`). Branch Admins cannot view `schoolBranches`.
 */
export function scopeWorkspaceByBranch(db, actorBranchId) {
  const targetBranch = normalizeBranchId(actorBranchId);
  const isMain = targetBranch === MAIN_BRANCH_ID;
  const scoped = { ...db };

  for (const key of BRANCH_SCOPED_COLLECTIONS) {
    if (!Array.isArray(db[key])) continue;
    scoped[key] = db[key].filter((rec) =>
      isSameBranch(rec, targetBranch),
    );
  }

  if (!isMain) {
    scoped.schoolBranches = [];
  }
  return scoped;
}
