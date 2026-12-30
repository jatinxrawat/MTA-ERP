// Explicit field projections keep login, contact, private message and document data out of the query database.
const fields = {
  academicSessions: "name startDate endDate",
  classes: "name sectionId sectionName",
  sections: "name",
  subjects: "name code",
  students: "name classId gender admission admissionDate",
  studentEnrollments: "studentId classId",
  teachers: "name designation department joiningDate",
  clerks: "name designation",
  teacherAssignments:
    "classId teacherId subjectId assignmentType startDate endDate",
  attendance: "classId teacherId date",
  studentAttendance: "classId studentId date mark present",
  staffAttendance: "teacherId clerkId date workingMinutes submitted",
  attendanceCorrectionRequests: "classId teacherId date recordId",
  staffAttendanceCorrectionRequests: "teacherId clerkId date",
  timetables: "teacherId classId subjectId day period start end room kind",
  homework:
    "title classId subjectId teacherId dueDate assignedDate state maxMarks",
  homeworkSubmissions: "studentId homeworkId submitted submittedAt",
  assignmentSubmissions: "studentId assignmentId submittedAt",
  assignmentEvaluations:
    "studentId assignmentId teacherId marks marksObtained evaluatedAt",
  learningResources: "title classId subjectId teacherId type",
  syllabi: "title teacherId classId subjectId plannedCompletionDate",
  syllabusChapters: "title syllabusId plannedCompletionDate",
  syllabusTopics: "title chapterId syllabusId plannedCompletionDate taughtDate",
  syllabusProgress: "teacherId topicId syllabusId date",
  lessonPlans: "title teacherId classId subjectId date",
  examinations: "name examType startDate endDate classId subjectId",
  examinationClasses: "examId classId",
  examinationSubjects: "examId classId subjectId maxMarks passMarks examDate",
  examinationStudentRoster: "examId classId studentId",
  examinationResponsibilities: "examId classId subjectId responsibleTeacherId",
  examSchedules: "examId classId subjectId date examDate startTime endTime",
  marksSubmissions: "examId classId subjectId teacherId submittedAt",
  marksCorrectionRequests: "examId studentId classId teacherId subjectId",
  studentMarks: "studentId examId subjectId classId examStatus totalMarks",
  examinationResults:
    "studentId examId classId totalObtained totalMaxMarks percentage grade resultStatus rank published",
  subjectResults:
    "studentId examId classId subjectId obtainedMarks maxMarks passed examStatus",
  gradingSchemes: "name passPercentage",
  assessmentComponents: "name maxMarks",
  academicEvents: "title category date",
  notices: "title category date publishedAt",
  noticeAcknowledgements: "noticeId studentId teacherId acknowledgedAt",
  tasks: "title teacherId dueDate priority category",
  taskSubmissions: "taskId teacherId submittedAt",
  taskReviews: "taskId teacherId reviewedAt rating",
  leaveTypes: "name",
  leaveBalances: "teacherId leaveTypeId balance used",
  leaveApplications: "teacherId clerkId leaveTypeId startDate endDate days",
  leaveApprovals: "leaveId teacherId date",
  parentTeacherMeetings: "studentId teacherId classId date startTime",
  teacherReviews: "teacherId date rating",
  teacherRemarks: "studentId teacherId date",
  teacherSalarySettings:
    "teacherId monthlySalary paidLeaveAllowance unpaidLeaveRate",
  teacherLeaveExceptions: "teacherId monthKey extraPaidLeave",
  payrollRecords:
    "teacherId monthKey basic grossSalary netSalary deductions paidDate",
  payrollEstimates: "teacherId monthKey basic grossSalary netSalary",
  admissionEnquiries:
    "applicantName targetClassId enquiryDate followUpDate source",
  admissionApplications: "applicantName targetClassId applicationDate",
  feeAccounts:
    "studentId classId balancePaise overduePaise netCollectedPaise totalAssessedPaise approvedConcessionPaise",
  feePayments: "studentId paymentDate mode amountPaise",
  feeInstalments: "studentId dueDate amountPaise lateFeePaise remainingPaise",
  studentFeeAssessments: "studentId amountPaise feeCategoryId classId",
  feeCategories: "name",
  feeStructures: "name classId amountPaise",
  paymentAllocations: "studentId paymentId instalmentId amountPaise",
  feeReceipts: "studentId paymentId amountPaise issuedAt",
  feeConcessionRequests: "studentId amountPaise",
  feeConcessions: "studentId amountPaise",
  feeRefundRequests: "studentId amountPaise",
  feeAdjustments: "studentId amountPaise",
  feeReceiptCancellationRequests: "studentId receiptId",
  certificateRecords: "studentId type issuedAt",
  certificateTemplates: "name type",
  studentDocuments: "studentId type uploadedAt",
  studentDocumentRequests: "studentId type",
  approvalRequests: "type category date",
  studentProfileCorrectionRequests: "studentId date",
};
// The ERP stores fees in paise and payroll in rupees. Expose a single unit
// in the temporary chat database without changing the underlying ledgers.
const rawFields = Object.fromEntries(
  Object.entries(fields).map(([name, list]) => [
    name,
    ("id status " + list).split(" "),
  ]),
);
const payrollMoney = new Set([
  "monthlySalary",
  "unpaidLeaveRate",
  "basic",
  "grossSalary",
  "netSalary",
  "deductions",
]);
export const schema = Object.fromEntries(
  Object.entries(rawFields).map(([table, cols]) => [
    table,
    cols.map((key) =>
      payrollMoney.has(key) ? key + "INR" : key.replace(/Paise$/, "INR"),
    ),
  ]),
);
const access = {
  "students.view": "students studentEnrollments",
  "students.create": "admissionApplications admissionEnquiries",
  "teachers.view": "teachers teacherAssignments",
  "attendance.view": "attendance studentAttendance staffAttendance",
  "timetable.view": "timetables",
  "fees.view":
    "students feeAccounts feePayments feeInstalments studentFeeAssessments feeCategories feeStructures paymentAllocations feeReceipts",
  "examinations.monitor":
    "examinations examinationSubjects examinationResponsibilities examinationClasses",
  "marks.view": "studentMarks",
  "results.view": "examinationResults subjectResults",
  "documents.manage": "studentDocuments",
  "certificates.generate": "certificateRecords certificateTemplates",
  "payroll.manage": "teacherSalarySettings teacherLeaveExceptions teachers",
};
export function permittedTables(admin, can = () => false) {
  if (admin) return Object.keys(schema);
  const names = new Set([
    "academicSessions",
    "subjects",
    "classes",
    "sections",
    "gradingSchemes",
  ]);
  for (const [permission, list] of Object.entries(access))
    if (can(permission)) for (const table of list.split(" ")) names.add(table);
  return [...names];
}

export function schoolTables({ db, sessionId, fees, admin, can, sql }) {
  const current = (r) =>
    !sessionId ||
    (r.sessionId || r.academicSessionId || sessionId) === sessionId;
  const permitted = permittedTables(admin, can);
  const tables = {};
  const sectionNames = new Map((db.sections || []).map((s) => [s.id, s.name]));
  const chapters = new Map(
    (db.syllabusChapters || []).map((c) => [c.id, c.syllabusId]),
  );
  for (const table of permitted) {
    if (sql && !new RegExp("\\b" + table + "\\b", "i").test(sql)) continue;
    let rows = (db[table] || []).filter(current);
    if (table === "classes")
      rows = rows.map((c) => ({
        ...c,
        sectionName: sectionNames.get(c.sectionId),
      }));
    if (table === "syllabusTopics")
      rows = rows.map((t) => ({
        ...t,
        syllabusId: t.syllabusId || chapters.get(t.chapterId),
      }));
    if (table === "studentAttendance")
      rows = (db.attendance || [])
        .filter((r) => current(r) && r.status === "Submitted")
        .flatMap((r) =>
          Object.entries(r.marks || {})
            .filter(([, m]) => ["Present", "Late", "Absent"].includes(m))
            .map(([studentId, mark]) => ({
              classId: r.classId,
              date: r.date,
              studentId,
              mark,
              present: Number(mark !== "Absent"),
            })),
        );
    if (table === "feeAccounts")
      rows = (fees?.rows || []).map((a) => ({
        ...a,
        status: a.accountStatus,
        studentId: a.student.id,
        classId: a.student.classId,
      }));
    if (table === "feeInstalments" && fees)
      rows = fees.rows.flatMap((a) => a.instalments);
    if (table === "subjectResults")
      rows = (db.examinationResults || []).filter(current).flatMap((r) =>
        (Array.isArray(r.subjects) ? r.subjects : []).map((s) => ({
          ...s,
          studentId: r.studentId,
          examId: r.examId,
          classId: r.classId,
        })),
      );
    tables[table] = rows.map((row, index) =>
      rawFields[table].map((key) => {
        const v = key === "id" ? (row.id ?? table + "-" + index) : row[key];
        if (key.endsWith("Paise") || payrollMoney.has(key)) {
          if (v == null || v === "" || !Number.isFinite(Number(v))) return null;
          return Number(v) / (key.endsWith("Paise") ? 100 : 1);
        }
        return typeof v === "boolean"
          ? Number(v)
          : typeof v === "number" || typeof v === "string"
            ? v
            : null;
      }),
    );
  }
  return tables;
}
