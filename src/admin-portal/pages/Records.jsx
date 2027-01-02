import { StudentManageDialog } from "../components/StudentManageDialog.jsx";
import SalarySettings from "../../shared/components/SalarySettings.jsx";
import StaffGeofencePanel from "../../shared/components/StaffGeofencePanel.jsx";
import StaffAttendanceSummaryPanel from "../../shared/components/StaffAttendanceSummaryPanel.jsx";
import {
  StaffAttendanceForm,
  ClerkLeaveForm,
} from "../components/StaffAttendanceForm.jsx";
import {
  WeekGrid,
  AllocationCoverage,
  AttendanceSummary,
} from "../components/AcademicViews.jsx";
import { useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  Plus,
  SlidersHorizontal,
  ShieldCheck,
  Eye,
  LayoutGrid,
  List,
  Download,
  ChevronLeft,
  ChevronRight,
  Printer,
  Trash2,
} from "lucide-react";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  PageHeader,
  Panel,
  Modal,
  SearchBar,
  Field,
  StatusBadge,
} from "../../shared/components/ui/index.jsx";
import { useToast } from "../../shared/context/ToastContext.jsx";
import {
  downloadPdfDocument,
  exportToCsv,
} from "../../shared/utils/exportUtils.js";
import {
  approvals,
  approvalTypes,
  recordExport,
} from "../../shared/services/adminService.js";
import {
  labels,
  collections,
  createLabels,
  classLabel,
  recordLabel,
  roleFor,
} from "../catalog.js";
import { RecordForm, Credentials, formatValue } from "../components/Forms.jsx";
import {
  RecordDetail,
  ActionDialog,
  AllocationBatch,
} from "../components/RecordActions.jsx";
import { AnalyticsChart } from "./Dashboard.jsx";
import { StudentImport } from "../components/StudentImport.jsx";
import { StudentOverviewModal } from "../components/StudentOverviewModal.jsx";
import { TeacherOverviewModal } from "../components/TeacherOverviewModal.jsx";
import { ClerkOverviewModal } from "../components/ClerkOverviewModal.jsx";
import { AutoPayrollPanel } from "../components/AutoPayrollPanel.jsx";
import { BulkStudentProvisioningModal } from "../../shared/components/BulkStudentProvisioningModal.jsx";
import BulkClassPromoteModal from "../../shared/components/BulkClassPromoteModal.jsx";
import { deriveStudentAccountState } from "../../shared/services/studentAccountService.js";

const reportTypes = {
  students: "Student directory",
  studentEnrollments: "Admission history",
  attendance: "Student attendance",
  teacherAssignments: "Teaching workload",
  staffAttendance: "Staff attendance",
  syllabusTopics: "Syllabus progress",
  lessonPlans: "Lesson planning",
  homework: "Homework activity",
  examinations: "Examinations",
  studentMarks: "Student results",
  marksSubmissions: "Marks submissions",
  tasks: "Teacher tasks",
  leaveApplications: "Leave history",
  payrollRecords: "Payroll summary",
  users: "User accounts",
  approvals: "Pending approvals",
  auditLogs: "Administrative activity",
};
const columns = {
  teachers: ["employeeId", "department", "classTeacherOf", "assignments", "accountStatus"],
  clerks: ["employeeId", "department", "accountStatus"],
  students: ["studentId", "admission", "classId", "accountStatus", "status"],
  users: ["role", "profileName", "status"],
  academicSessions: ["startDate", "endDate", "status"],
  classes: ["room", "strength", "capacity", "classTeacher"],
  sections: ["classCount"],
  subjects: ["code", "category"],
  teacherAssignments: ["teacherId", "assignmentType", "startDate", "status"],
  timetables: ["teacherId", "day", "period", "start", "end"],
  syllabi: ["classId", "teacherId", "plannedCompletionDate"],
  syllabusChapters: ["syllabusId", "plannedCompletionDate", "status"],
  syllabusTopics: ["chapterId", "plannedCompletionDate", "status"],
  tasks: ["teacherId", "priority", "deadline", "status"],
  examinations: ["classId", "subjectId", "examDate", "status"],
  studentMarks: ["studentId", "examId", "scores"],
  attendance: ["date", "register", "status"],
  staffAttendance: ["checkInTime", "checkOutTime", "workingMinutes", "status"],
  payrollRecords: ["monthKey", "netSalary", "paymentStatus", "status"],
  leaveApplications: ["teacherId", "startDate", "endDate", "status"],
  notices: ["priority", "publishedDate", "audience"],
  academicEvents: ["date", "category", "location"],
  auditLogs: ["actorId", "actingTeacherId", "timestamp", "reason"],
  approvals: ["category", "teacherId", "status"],
  lessonPlans: ["teacherId", "classId", "date", "status"],
  homework: ["teacherId", "classId", "due", "state"],
  teacherReviews: ["teacherId", "reviewDate", "reviewedBy"],
  studentEnrollments: ["studentId", "classId", "status"],
  leaveBalances: ["teacherId", "leaveTypeId", "allocated"],
};
const defaultCols = ["teacherId", "status"];
const names = {
  teacherId: "Teacher",
  classId: "Class / section",
  subjectId: "Subject",
  actorId: "Actor",
  actingTeacherId: "Acting teacher",
  netSalary: "Net pay (INR)",
  assignments: "Teaching allocations",
  profileName: "Profile",
  register: "Marked",
  classCount: "Classes",
  classTeacher: "Class teacher",
  classTeacherOf: "Class teacher of",
  classIdLabel: "Class",
  start: "Start",
  end: "End",
};
const title = (k) =>
  names[k] ||
  k.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (v) => v.toUpperCase());
function cell(db, type, r, k) {
  if (k === "assignments")
    return (
      db.teacherAssignments
        .filter((a) => a.teacherId === r.id && a.status !== "Archived")
        .map(
          (a) =>
            classLabel(db, a.classId) +
            " · " +
            formatValue(db, "subjectId", a.subjectId),
        )
        .join(", ") || "Unassigned"
    );
  if (k === "accountStatus") {
    if (type === "students") {
      const user = db.users.find((u) => u.profileId === r.id && u.role === "student");
      return deriveStudentAccountState(r, user, { profileOnly: !!db.clerkPermissions }).status;
    }
    return db.users.find((u) => u.profileId === r.id)?.status || "No account";
  }
  if (k === "profileName")
    return (
      [...db.teachers, ...db.students, ...db.clerks].find(
        (p) => p.id === r.profileId,
      )?.name ||
      r.name ||
      "—"
    );
  if (k === "strength")
    return db.studentEnrollments.filter(
      (e) => e.classId === r.id && e.status === "Active",
    ).length;
  if (k === "classCount")
    return db.classes.filter(
      (c) => c.sectionId === r.id && c.status !== "Archived",
    ).length;
  if (k === "classTeacherOf") {
    const ct = (db.teacherAssignments || []).filter(
      (a) => a.teacherId === r.id && a.classTeacher && a.status !== "Archived",
    );
    if (!ct.length) return "—";
    return [...new Set(ct.map((a) => classLabel(db, a.classId)))].join(", ");
  }
  if (k === "classTeacher") {
    const a = db.teacherAssignments.find(
      (a) => a.classId === r.id && a.classTeacher && a.status !== "Archived",
    );
    return a ? formatValue(db, "teacherId", a.teacherId) : "Unassigned";
  }
  if (k === "register") return Object.keys(r.marks || {}).length;
  if (k === "assignmentType")
    return (
      r.assignmentType || (r.classTeacher ? "Class Teacher" : "Subject Teacher")
    );
  if (k === "day")
    return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][r.day] || "—";
  if (
    k === "status" &&
    !r.status &&
    ["teacherAssignments", "teachers", "classes"].includes(type)
  )
    return "Active";
  if (k === "timestamp") return new Date(r.timestamp).toLocaleString("en-IN");
  return formatValue(db, k, r[k]);
}
export default function Records({ db, page, sessionId, subpath = "" }) {
  const [params, setParams] = useSearchParams(),
    loc = useLocation(),
    go = useNavigate(),
    { notify } = useToast(),
    [q, setQ] = useState(""),
    [state, setState] = useState(""),
    [teacher, setTeacher] = useState(""),
    [cls, setCls] = useState(""),
    [classNameFilter, setClassNameFilter] = useState(""),
    [sectionFilter, setSectionFilter] = useState(""),
    [classTeacherFilter, setClassTeacherFilter] = useState(""),
    [subject, setSubject] = useState(""),
    [role, setRole] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [sort, setSort] = useState(() => (page === "classes" ? "A–Z" : "Recent")),
    [filters, setFilters] = useState(false),
    [grid, setGrid] = useState(false),
    [index, setIndex] = useState(0),
    [dialog, setDialog] = useState(""),
    [picked, setPicked] = useState(null),
    [credentials, setCredentials] = useState(null),
    [report, setReport] = useState("students");
  const basePrefix = loc.pathname.startsWith("/clerk") ? "/clerk/" : "/admin/",
    clearNoticesKey = `mta_cleared_notices_${basePrefix}`,
    [clearedNoticeIds, setClearedNoticeIds] = useState(() => {
      try {
        const raw = localStorage.getItem(clearNoticesKey);
        return new Set(raw ? JSON.parse(raw) : []);
      } catch {
        return new Set();
      }
    }),
    path = basePrefix + page,
    type = page === "reports" ? report : collections[page] || "approvals",
    cols = columns[type] || defaultCols,
    isQueue =
      ["approvals", "attendance/corrections", "notifications"].includes(page) ||
      type === "approvals";
  const records = useMemo(() => {
    let rows = isQueue ? approvals(db) : db[type] || [];
    if (page === "notifications")
      rows = [
        ...(db.admissionEnquiries || [])
          .filter((e) => e.status === "New")
          .sort((a, b) =>
            String(b.createdAt || b.enquiryDate || "").localeCompare(
              String(a.createdAt || a.enquiryDate || ""),
            ),
          )
          .map((e) => ({
            ...e,
            name: `You have a new enquiry: ${e.applicantName || e.guardianName}`,
            source: "admissionEnquiries",
            category: "Admission enquiry",
            date: e.enquiryDate,
          })),
        ...rows,
        ...db.notices
          .filter((n) => n.status !== "Archived")
          .map((n) => ({
            ...n,
            source: "notices",
            category: "Published notice",
          })),
      ];
    if (page === "attendance/corrections")
      rows = Object.keys(approvalTypes)
        .filter((k) => k.endsWith("Requests"))
        .flatMap((k) =>
          db[k].map((r) => ({ ...r, source: k, category: approvalTypes[k] })),
        );
    return rows.filter(
      (r) =>
        isQueue ||
        [
          "academicSessions",
          "users",
          "teachers",
          "clerks",
          "auditLogs",
          "classes",
          "sections",
          "subjects",
          "notices",
          "gradingSchemes",
        ].includes(type) ||
        (basePrefix === "/clerk/" && type === "students") ||
        !(r.sessionId || r.academicSessionId) ||
        (r.sessionId || r.academicSessionId) === sessionId,
    ).filter((r) => !(page === "notices" && clearedNoticeIds.has(r.id)));
  }, [db, type, isQueue, page, sessionId, clearedNoticeIds, basePrefix]);
  const statuses = [
      ...new Set(
        records
          .map(
            (r) =>
              r.status || r.state || (type === "classes" ? "Active" : ""),
          )
          .filter(Boolean),
      ),
    ],
    category = params.get("category") || "";
  const classNames = useMemo(
    () =>
      page === "classes"
        ? [...new Set(records.map((r) => r.name).filter(Boolean))].sort(
            (a, b) =>
              String(a).localeCompare(String(b), undefined, {
                numeric: true,
                sensitivity: "base",
              }),
          )
        : [],
    [page, records],
  );
  const classSections = useMemo(() => {
    if (page !== "classes") return [];
    const usedIds = new Set(records.map((r) => r.sectionId).filter(Boolean));
    return (db.sections || [])
      .filter((s) => usedIds.has(s.id) || s.status !== "Archived")
      .sort((a, b) =>
        String(a.name || "").localeCompare(String(b.name || ""), undefined, {
          numeric: true,
          sensitivity: "base",
        }),
      );
  }, [page, records, db.sections]);
  const filtered = useMemo(() => {
    const rows = records.filter((r) => {
      const day = (
        r.timestamp ||
        r.date ||
        r.examDate ||
        r.assignedDate ||
        r.startDate ||
        r.admissionDate ||
        r.createdAt ||
        ""
      ).slice(0, 10);
      const rowStatus =
        r.status || r.state || (type === "classes" ? "Active" : "");
      const classTeacherMatch =
        !classTeacherFilter ||
        page !== "classes" ||
        (classTeacherFilter === "__unassigned__"
          ? !(db.teacherAssignments || []).some(
              (a) =>
                a.classId === r.id &&
                a.classTeacher &&
                a.status !== "Archived",
            )
          : (db.teacherAssignments || []).some(
              (a) =>
                a.classId === r.id &&
                a.classTeacher &&
                a.status !== "Archived" &&
                a.teacherId === classTeacherFilter,
            ));
      return (
        (!category || r.category === category) &&
        (!teacher || r.teacherId === teacher || r.id === teacher) &&
        (!cls || r.classId === cls || r.id === cls) &&
        (!classNameFilter || page !== "classes" || r.name === classNameFilter) &&
        (!sectionFilter || page !== "classes" || r.sectionId === sectionFilter) &&
        classTeacherMatch &&
        (!subject || r.subjectId === subject) &&
        (!role || r.role === role) &&
        (!state || rowStatus === state) &&
        (!from || day >= from) &&
        (!to || (day && day <= to)) &&
        (!q ||
          [
            recordLabel(db, r.source || type, r),
            ...cols.map((k) => cell(db, type, r, k)),
            r.reason,
            r.employeeId,
            r.studentId,
            r.admission,
            r.guardianName,
            r.phone,
            r.entityType,
            r.action,
            r.entityId,
          ]
            .join(" ")
            .toLowerCase()
            .includes(q.toLowerCase()))
      );
    });
    if (sort === "Recent") {
      rows.sort((a, b) => {
        const ta = Date.parse(
          a.timestamp || a.updatedAt || a.submittedAt || a.createdAt || a.date || "",
        );
        const tb = Date.parse(
          b.timestamp || b.updatedAt || b.submittedAt || b.createdAt || b.date || "",
        );
        return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
      });
    } else {
      rows.sort(
        (a, b) =>
          recordLabel(db, a.source || type, a).localeCompare(
            recordLabel(db, b.source || type, b),
            undefined,
            { numeric: true, sensitivity: "base" },
          ) * (sort === "A–Z" ? 1 : -1),
      );
    }
    return rows;
  }, [
    records,
    db,
    category,
    teacher,
    cls,
    classNameFilter,
    sectionFilter,
    classTeacherFilter,
    subject,
    role,
    state,
    from,
    to,
    q,
    sort,
    type,
    page,
    cols,
  ]);
  const current = Math.min(
      index,
      Math.max(0, Math.ceil(filtered.length / 12) - 1),
    ),
    shown = filtered.slice(current * 12, current * 12 + 12);
  const creating = ["create", "register"].includes(subpath),
    routeId = subpath.split("/")[0],
    detail =
      (picked && page === "students" ? db.students.find((s) => s.id === picked.id) : picked) ||
      (!creating &&
        routeId &&
        (records.find((x) => x.id === routeId) ||
          (db[type] || []).find((x) => x.id === routeId))),
    editing = subpath.endsWith("/edit");
  const close = () => {
    setDialog("");
    setPicked(null);
    if (subpath) {
      go(
        basePrefix === "/clerk/" && page === "teachers"
          ? "/clerk/teachers/directory"
          : path,
        { replace: true },
      );
    }
  };
  const saved = (data) => {
    if (data?.temporaryPassword && subpath && page === "students") {
      setDialog("");
      setCredentials(data);
      return;
    }
    close();
    if (data?.temporaryPassword) setCredentials(data);
  };
  async function output(kind) {
    try {
      await recordExport(type, filtered.length, kind);
      const headers = ["Record", ...cols.map(title)],
        rows = filtered.map((r) => [
          recordLabel(db, r.source || type, r),
          ...cols.map((k) => cell(db, type, r, k)),
        ]);
      if (kind === "Print") {
        const printWindow = window.open("", "_blank");
        if (!printWindow) throw Error("Allow the print window to open.");
        const doc = printWindow.document;
        doc.title = "School report · " + labels[page];
        const style = doc.createElement("style");
        style.textContent =
          "body{font:12px system-ui;margin:24px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #ccc;padding:5px;text-align:left}thead{display:table-header-group}tr{break-inside:avoid}";
        doc.head.append(style);
        const heading = doc.createElement("h1");
        heading.textContent =
          "School report · " + (reportTypes[type] || labels[page]);
        doc.body.append(heading);
        const table = doc.createElement("table");
        const header = table.createTHead().insertRow();
        headers.forEach((h) => {
          const el = doc.createElement("th");
          el.textContent = h;
          header.append(el);
        });
        const body = table.createTBody();
        rows.forEach((r) => {
          const tr = body.insertRow();
          r.forEach((v) => (tr.insertCell().textContent = v));
        });
        doc.body.append(table);
        printWindow.focus();
        printWindow.print();
        return;
      }
      if (kind === "CSV") exportToCsv("report-" + type + ".csv", headers, rows);
      else if (kind === "PDF")
        downloadPdfDocument("report-" + type + ".pdf", {
          title: reportTypes[type] || labels[page],
          subtitle: "Mother Teresa Academy · School report",
          watermark: "MOTHER TERESA ACADEMY",
          lines: rows.flatMap((r) => [
            r[0],
            ...cols.map((k, i) => title(k) + " · " + r[i + 1]),
            " ",
          ]),
        });
    } catch (e) {
      notify(e.message, true);
    }
  }
  const filterSelect = (label, value, set, options) => (
    <Field label={label}>
      <select
        value={value}
        onChange={(e) => {
          set(e.target.value);
          setIndex(0);
        }}
      >
        <option value="">All</option>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </Field>
  );
  const isRoles = page === "roles";
  const person = roleFor[page],
    canAdd = createLabels[page],
    related = {
      syllabus: ["chapters", "topics"],
      chapters: ["syllabus", "topics"],
      topics: ["syllabus", "chapters"],
      leave: ["leave-types", "leave-balances"],
      examinations: ["grading-schemes"],
    };
  return (
    <>
      <PageHeader
        title={labels[page]}
        subtitle={
          page === "reports"
            ? "Reports generated from the shared school records."
            : page === "approvals"
              ? "Review staff submissions and send decisions back to their workspace."
              : undefined
        }
      >
        {canAdd && (
          <Link className="btn primary" to={path + "/create"}>
            <Plus size={16} />
            {canAdd}
          </Link>
        )}
        {page === "leave" && (
          <Button onClick={() => setDialog("clerkLeave")}>
            Record clerk leave
          </Button>
        )}
        {page === "attendance/staff" && (
          <Button kind="primary" onClick={() => setDialog("staffEntry")}>
            Record staff attendance
          </Button>
        )}
        {page === "users" && (
          <Button kind="primary" onClick={() => setDialog("chooseRole")}>
            Create account
          </Button>
        )}
      </PageHeader>
      {page === "attendance/staff" && (
        <div style={{ display: "grid", gap: 16, marginBottom: 16 }}>
          <StaffGeofencePanel db={db} roleLabel="Super Admin" />
          <StaffAttendanceSummaryPanel db={db} />
        </div>
      )}
      {page === "payroll" && (
        <div style={{ display: "grid", gap: 16, marginBottom: 16 }}>
          <SalarySettings db={db} />
          <AutoPayrollPanel db={db} />
        </div>
      )}
      {page === "timetable" && (
        <WeekGrid db={db} rows={filtered} onPick={setPicked} />
      )}
      {page === "teacher-allocation" && (
        <AllocationCoverage {...{ db, sessionId }} />
      )}
      {page === "attendance/students" && (
        <AttendanceSummary {...{ db, sessionId }} />
      )}
      {related[page] && (
        <div className="actions related-links">
          {related[page]
            .filter((k) => labels[k])
            .map((k) => (
              <Link className="btn" key={k} to={basePrefix + k}>
                {labels[k]}
              </Link>
            ))}
        </div>
      )}
      {page === "reports" && (
        <>
          <AnalyticsChart {...{ db, sessionId }} />
          <Field label="Report category">
            <select
              value={report}
              onChange={(e) => {
                setReport(e.target.value);
                setIndex(0);
                setQ("");
                setState("");
              }}
            >
              {Object.entries(reportTypes).map(([k, n]) => (
                <option key={k} value={k}>
                  {n}
                </option>
              ))}
            </select>
          </Field>
        </>
      )}
      {page !== "payroll" && page !== "attendance/staff" && (
        <Panel className={isRoles ? "roles-directory" : ""}>
          <div className="record-toolbar">
          <SearchBar
            placeholder={"Search " + labels[page].toLowerCase()}
            value={q}
            onChange={(v) => {
              setQ(v);
              setIndex(0);
            }}
          />
          <Button icon={SlidersHorizontal} onClick={() => setFilters(true)}>
            Filters
          </Button>
          {person && (
            <Button
              icon={grid ? List : LayoutGrid}
              onClick={() => setGrid(!grid)}
            >
              {grid ? "List" : "Cards"}
            </Button>
          )}
          <Button icon={Download} onClick={() => setDialog("export")}>
            Export
          </Button>
          {page === "students" && (
            <>
              <Button onClick={() => setDialog("bulkPromote")}>
                Promote / Move Class
              </Button>
              <Button onClick={() => setDialog("import")}>Import CSV</Button>
              <Button onClick={() => setDialog("bulkProvision")}>
                Provision Accounts
              </Button>
            </>
          )}
          {page === "teacher-allocation" && (
            <Button onClick={() => setDialog("batch")}>Bulk assign</Button>
          )}
          {page === "notices" && records.length > 0 && (
              <Button
                icon={Trash2}
                onClick={() => setDialog("clearNotices")}
              >
                Clear all
              </Button>
            )}
        </div>
        <div className="table-caption">
          <span>
            {filtered.length} {filtered.length === 1 ? "record" : "records"}
            {category ? " · " + category : ""}
          </span>
          <select
            aria-label="Sort order"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            <option>Recent</option>
            <option>A–Z</option>
            <option>Z–A</option>
          </select>
        </div>
        {shown.length ? (
          <div className={"admin-records " + (grid ? "as-grid" : "")}>
            <table>
              <thead>
                <tr>
                  <th>{isRoles ? "Account" : "Record"}</th>
                  {cols.map((k) => (
                    <th key={k}>{title(k)}</th>
                  ))}
                  <th>
                    <span className="sr-only">Details</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const label = recordLabel(db, r.source || type, r);
                  return (
                    <tr key={(r.source || type) + r.id}>
                      <td>
                        <button
                          className="record-name"
                          onClick={() => setPicked(r)}
                        >
                          {isRoles && <ShieldCheck size={19} aria-hidden="true" />}
                          {person && (
                            <i>
                              {r.name
                                ?.split(" ")
                                .map((w) => w[0])
                                .slice(0, 2)
                                .join("")}
                            </i>
                          )}
                          <b>{label}</b>
                        </button>
                      </td>
                      {cols.map((k) => (
                        <td data-label={title(k)} key={k}>
                          {[
                            "status",
                            "state",
                            "accountStatus",
                            "priority",
                          ].includes(k) ? (
                            <StatusBadge>{cell(db, type, r, k)}</StatusBadge>
                          ) : (
                            cell(db, type, r, k)
                          )}
                        </td>
                      ))}
                      <td>
                        <div className="actions" style={{ gap: 6, flexWrap: "nowrap" }}>
                          {(page === "students" || page === "teachers" || page === "clerks") && (
                            <Button
                              aria-label={"Profile " + label}
                              style={{ padding: "5px 10px", fontSize: 12.5, minHeight: 32 }}
                              onClick={() => {
                                setPicked(r);
                                setDialog(
                                  page === "students"
                                    ? "studentProfile"
                                    : page === "teachers"
                                      ? "teacherProfile"
                                      : "clerkProfile",
                                );
                              }}
                            >
                              Profile
                            </Button>
                          )}
                          <Button
                            aria-label={
                              (page === "students" ? "Manage " : "View ") + label
                            }
                            style={{ padding: "5px 10px", fontSize: 12.5, minHeight: 32 }}
                            onClick={() => setPicked(r)}
                          >
                            {isRoles && <Eye size={15} aria-hidden="true" />}
                            {page === "students" ? "Manage" : "View"}
                          </Button>
                          {page === "classes" && (
                            <Button
                              aria-label={"Delete " + label}
                              icon={Trash2}
                              style={{
                                padding: "5px 10px",
                                fontSize: 12.5,
                                minHeight: 32,
                                borderColor: "#dc2626",
                                color: "#dc2626",
                              }}
                              onClick={() => {
                                setPicked(r);
                                setDialog("deleteClass");
                              }}
                            >
                              Delete
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title="No matching records"
            detail={
              canAdd
                ? "Create a record or adjust the search and filters."
                : "Records that match this view will appear here."
            }
          />
        )}
        {(!isRoles || filtered.length > 12) && (
          <div className="pagination">
            <span>
              Page {current + 1} of {Math.max(1, Math.ceil(filtered.length / 12))}
            </span>
            <Button
              icon={ChevronLeft}
              aria-label="Previous page"
              disabled={!current}
              onClick={() => setIndex(current - 1)}
            />
            <Button
              icon={ChevronRight}
              aria-label="Next page"
              disabled={(current + 1) * 12 >= filtered.length}
              onClick={() => setIndex(current + 1)}
            />
          </div>
        )}
        </Panel>
      )}
      {filters && (
        <Modal
          title={page === "classes" ? "Filter classes" : "Filter records"}
          onClose={() => setFilters(false)}
        >
          <div className="form-grid" style={{ paddingBottom: 16 }}>
            {page === "classes" ? (
              <>
                {filterSelect(
                  "Class",
                  classNameFilter,
                  setClassNameFilter,
                  classNames.map((n) => [n, n]),
                )}
                {filterSelect(
                  "Section",
                  sectionFilter,
                  setSectionFilter,
                  classSections.map((s) => [s.id, s.name]),
                )}
                {filterSelect("Class teacher", classTeacherFilter, setClassTeacherFilter, [
                  ["__unassigned__", "Unassigned"],
                  ...[...(db.teachers || [])]
                    .filter((t) => t.status !== "Archived")
                    .sort((a, b) =>
                      String(a.name || "").localeCompare(String(b.name || "")),
                    )
                    .map((t) => [t.id, t.name]),
                ])}
                {filterSelect(
                  "Status",
                  state,
                  setState,
                  statuses.map((s) => [s, s]),
                )}
              </>
            ) : (
              <>
                {filterSelect(
                  "Status",
                  state,
                  setState,
                  statuses.map((s) => [s, s]),
                )}
                {filterSelect(
                  "Teacher",
                  teacher,
                  setTeacher,
                  db.teachers.map((t) => [t.id, t.name]),
                )}
                {filterSelect(
                  "Class and section",
                  cls,
                  setCls,
                  db.classes.map((c) => [c.id, classLabel(db, c.id)]),
                )}
                {filterSelect(
                  "Subject",
                  subject,
                  setSubject,
                  db.subjects.map((s) => [s.id, s.name]),
                )}
                {type === "users" &&
                  filterSelect(
                    "Role",
                    role,
                    setRole,
                    ["admin", "teacher", "clerk", "student"].map((s) => [s, s]),
                  )}
                {isQueue &&
                  filterSelect(
                    "Category",
                    category,
                    (v) => setParams(v ? { category: v } : {}),
                    [...new Set(records.map((r) => r.category))].map((c) => [c, c]),
                  )}
                <Field label="From date">
                  <input
                    type="date"
                    value={from}
                    onChange={(e) => setFrom(e.target.value)}
                  />
                </Field>
                <Field label="To date">
                  <input
                    type="date"
                    value={to}
                    onChange={(e) => setTo(e.target.value)}
                  />
                </Field>
              </>
            )}
          </div>
          <footer className="form-actions">
            <Button
              onClick={() => {
                setTeacher("");
                setCls("");
                setClassNameFilter("");
                setSectionFilter("");
                setClassTeacherFilter("");
                setSubject("");
                setState("");
                setRole("");
                setFrom("");
                setTo("");
                setParams({});
              }}
            >
              Clear filters
            </Button>
            <Button kind="primary" onClick={() => setFilters(false)}>
              Show {filtered.length} records
            </Button>
          </footer>
        </Modal>
      )}
      {dialog === "chooseRole" && (
        <Modal title="Create a user account" onClose={close}>
          <div className="actions">
            {Object.keys(roleFor).map((p) => (
              <Link key={p} className="btn" to={"/admin/" + p + "/create"}>
                {createLabels[p]}
              </Link>
            ))}
          </div>
        </Modal>
      )}
      {dialog === "export" && (
        <Modal title="Export report" onClose={close}>
          <p>
            {filtered.length} matching records · {labels[page]}
          </p>
          <div className="actions">
            {["CSV", "PDF", "Print"].map((k) => (
              <Button
                key={k}
                icon={k === "Print" ? Printer : Download}
                onClick={() => {
                  setDialog("");
                  output(k);
                }}
              >
                {k}
              </Button>
            ))}
          </div>
        </Modal>
      )}
      {(creating || editing || dialog === "edit") && canAdd && (
        <RecordForm
          {...{ db, page, sessionId }}
          row={creating ? null : detail}
          onClose={close}
          onSaved={saved}
        />
      )}
      {detail && !creating && !editing && !dialog && !credentials && (page === "students" ? (
        <StudentManageDialog key={detail.id} db={db} sessionId={sessionId} studentId={detail.id} onClose={close} />
      ) : (
        <RecordDetail
          {...{ db, page }}
          row={{ ...detail, source: detail.source || type }}
          onClose={close}
          onEdit={() => setDialog("edit")}
          onAction={setDialog}
        />
      ))}
      {[
        "correct",
        "reset",
        "account",
        "archive",
        "delete",
        "deleteClerk",
        "deleteStudent",
        "deleteClass",
        "review",
        "provision",
        "publish",
        "marks",
      ].includes(dialog) &&
        detail && (
          <ActionDialog
            {...{ db, page }}
            row={{ ...detail, source: detail.source || type }}
            action={dialog}
            onClose={() => setDialog("")}
            onSaved={saved}
          />
        )}
      {dialog === "studentProfile" && detail && page === "students" && (
        <StudentOverviewModal
          db={db}
          student={detail}
          onClose={close}
        />
      )}
      {dialog === "teacherProfile" && detail && page === "teachers" && (
        <TeacherOverviewModal
          db={db}
          teacher={detail}
          isClerk={basePrefix === "/clerk/"}
          onClose={close}
        />
      )}
      {dialog === "clerkProfile" && detail && page === "clerks" && (
        <ClerkOverviewModal
          db={db}
          clerk={detail}
          onClose={close}
        />
      )}
      {dialog === "batch" && <AllocationBatch db={db} onClose={close} />}
      {dialog === "clerkLeave" && <ClerkLeaveForm db={db} onClose={close} />}
      {dialog === "staffEntry" && (
        <StaffAttendanceForm db={db} onClose={close} />
      )}
      {dialog === "import" && <StudentImport db={db} onClose={close} />}
      {dialog === "bulkProvision" && (
        <BulkStudentProvisioningModal db={db} onClose={close} />
      )}
      {dialog === "bulkPromote" && (
        <BulkClassPromoteModal db={db} onClose={close} />
      )}
      {credentials && (
        <Credentials
          data={credentials}
          onClose={() => {
            setCredentials(null);
            if (creating) close();
          }}
          onViewProfile={
            credentials.role === "student" && credentials.profileId
              ? () => {
                  const target = db.students.find(
                    (s) => s.id === credentials.profileId,
                  );
                  setCredentials(null);
                  if (target) {
                    setPicked(target);
                    setDialog("studentProfile");
                  }
                }
              : undefined
          }
          onRegisterAnother={
            credentials.role === "student"
              ? () => {
                  setCredentials(null);
                  go(path + "/create");
                }
              : undefined
          }
        />
      )}
      {dialog === "clearNotices" && (
        <ConfirmDialog
          title="Clear notices"
          label="Yes, clear"
          onClose={() => setDialog("")}
          onConfirm={() => {
            const next = new Set(clearedNoticeIds);
            for (const r of records) next.add(r.id);
            setClearedNoticeIds(next);
            try {
              localStorage.setItem(clearNoticesKey, JSON.stringify([...next]));
            } catch {
              // ignore storage errors
            }
            notify(`Cleared ${records.length} notice(s) from this portal`);
            setDialog("");
          }}
        >
          <p>
            Clear all <strong>{records.length}</strong> notice(s) from{" "}
            <strong>
              {basePrefix === "/clerk/" ? "Clerk Portal" : "Admin Portal"}
            </strong>{" "}
            only? Other portals will not be affected.
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}
