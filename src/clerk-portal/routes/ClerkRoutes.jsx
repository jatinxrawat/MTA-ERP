import { useState } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import { RecordForm, Credentials } from "../../admin-portal/components/Forms.jsx";
import { StudentOverviewModal } from "../../admin-portal/components/StudentOverviewModal.jsx";
import Records from "../../admin-portal/pages/Records.jsx";
import AdminExaminations from "../../admin-portal/pages/examinations/AdminExaminations.jsx";
import ExamWizard from "../../admin-portal/pages/examinations/ExamWizard.jsx";
import AdminExamDetails from "../../admin-portal/pages/examinations/AdminExamDetails.jsx";
import Login from "../../teacher-portal/pages/Login.jsx";
import { useAuth } from "../../shared/context/AuthContext.jsx";
import StaffFirstLoginPage from "../../shared/components/auth/StaffFirstLoginPage.jsx";
import { homeFor } from "../../shared/services/authService.js";
import { useClerkWorkspace } from "../hooks/useClerkWorkspace.js";
import { ClerkLayout } from "../layouts/ClerkLayout.jsx";
import { AccessDenied } from "../pages/AccessDenied.jsx";
import LessonPlanner from "../../shared/components/LessonPlanner.jsx";
import StudentFeeTracker from "../../shared/components/StudentFeeTracker.jsx";
import ClassTimetableBuilder from "../../shared/components/ClassTimetableBuilder.jsx";
import TeacherLabLogsPanel from "../../shared/components/TeacherLabLogsPanel.jsx";
import ArchivedStudentsPanel from "../../shared/components/ArchivedStudentsPanel.jsx";
import ClerkDashboard from "../pages/Dashboard.jsx";
import ClassesAndSectionsPage from "../pages/ClassesAndSectionsPage.jsx";
import {
  StudentDirectoryPage,
} from "../pages/StudentsPages.jsx";
import AdmissionsPage from "../pages/AdmissionsPages.jsx";
import {
  DocumentsPage,
  ParentDirectoryPage,
} from "../pages/ParentsAndDocumentsPages.jsx";
import {
  CollectFeesPage,
  ConcessionsAndRefundsPage,
  DailyCollectionAndReportsPage,
  FeeAccountsPage,
  FeeDashboardPage,
  FeeInstalmentsPage,
  FeeStructuresPage,
  OutstandingFeesPage,
  PaymentsAndReceiptsPage,
} from "../pages/FeesPages.jsx";
import {
  ClerkExamDetailRedirectPage,
  ClerkExaminationsPage,
  ClerkExamResultsPage,
  ClerkExamSchedulePage,
  ClerkExamWizardWrapper,
  ClerkMarksMonitoringPage,
  RegisterTeacherPage,
  TeacherDirectoryPage,
} from "../pages/AcademicsPages.jsx";
import {
  ClerkLeaveApplicationsPage,
  StaffAttendanceViewPage,
  StudentAttendanceViewPage,
} from "../pages/AttendancePages.jsx";
import {
  CalendarPage,
  CertificatesPage,
  ClerkProfilePage,
  ClerkSettingsPage,
  IdCardsPage,
  MyActivityPage,
  NoticesPage,
  ReportsPage,
} from "../pages/OperationsPages.jsx";

function RequirePermission({ workspace, perm, children }) {
  if (!perm || workspace.can(perm)) return children;
  return <AccessDenied permission={Array.isArray(perm) ? perm.join(" / ") : perm} />;
}

function ClerkRegisterStudentRoute({ workspace }) {
  const { db, sessionId } = workspace;
  const navigate = useNavigate();
  const [credentials, setCredentials] = useState(null);
  return (
    <>
      <StudentDirectoryPage workspace={workspace} />
      {credentials ? (
        <Credentials
          data={credentials}
          onClose={() => {
            setCredentials(null);
            navigate("/clerk/students");
          }}
          onViewProfile={() => {
            const id = credentials.profileId;
            setCredentials(null);
            navigate(id ? `/clerk/students/${id}` : "/clerk/students");
          }}
          onRegisterAnother={() => setCredentials(null)}
        />
      ) : (
        <RecordForm
          page="students"
          db={db}
          sessionId={sessionId}
          onClose={() => navigate("/clerk/students")}
          onSaved={(result) => setCredentials(result)}
        />
      )}
    </>
  );
}

function ClerkStudentOverviewRoute({ workspace }) {
  const { studentId } = useParams();
  const navigate = useNavigate();
  const student = (workspace.db?.students || []).find((s) => s.id === studentId);
  if (!student) {
    return <Navigate to="/clerk/students" replace />;
  }
  return (
    <>
      <StudentDirectoryPage workspace={workspace} />
      <StudentOverviewModal
        db={workspace.db}
        student={student}
        onClose={() => navigate("/clerk/students")}
      />
    </>
  );
}

function ClerkStudentManageRoute({ workspace }) {
  const { studentId } = useParams();
  return (
    <Records
      page="students"
      db={workspace.db}
      sessionId={workspace.sessionId}
      subpath={studentId}
    />
  );
}

function ClerkWorkspaceRoutes() {
  const workspace = useClerkWorkspace();
  const guard = (perm, element) => (
    <RequirePermission workspace={workspace} perm={perm}>
      {element}
    </RequirePermission>
  );

  return (
    <ClerkLayout workspace={workspace}>
      <Routes>
        <Route index element={<Navigate to="/clerk/dashboard" replace />} />
        <Route path="dashboard" element={<ClerkDashboard workspace={workspace} />} />
        <Route path="approvals" element={<Records page="approvals" db={workspace.db} sessionId={workspace.sessionId} />} />

        {/* Students & Guardians */}
        <Route path="students" element={guard("students.view", <StudentDirectoryPage workspace={workspace} />)} />
        <Route path="students/archived" element={guard("students.view", <ArchivedStudentsPanel db={workspace.db} sessionId={workspace.sessionId} />)} />
        <Route path="students/register" element={guard("students.create", <ClerkRegisterStudentRoute workspace={workspace} />)} />
        <Route path="students/create" element={guard("students.create", <ClerkRegisterStudentRoute workspace={workspace} />)} />
        <Route path="students/:studentId" element={guard("students.view", <ClerkStudentOverviewRoute workspace={workspace} />)} />
        <Route path="students/:studentId/manage" element={guard("students.view", <ClerkStudentManageRoute workspace={workspace} />)} />
        <Route path="admissions" element={guard("students.create", <AdmissionsPage workspace={workspace} />)} />
        <Route path="parents" element={guard("guardians.view", <ParentDirectoryPage workspace={workspace} />)} />
        <Route path="documents" element={guard("documents.manage", <DocumentsPage workspace={workspace} />)} />

        {/* Fees & Finance */}
        <Route path="fees/dashboard" element={guard("fees.view", <FeeDashboardPage workspace={workspace} />)} />
        <Route path="fees/tracker" element={<StudentFeeTracker db={workspace.db} canEdit roleLabel="Office Clerk" />} />
        <Route path="fees/collect" element={guard("fees.collect", <CollectFeesPage workspace={workspace} />)} />
        <Route path="fees/accounts" element={guard("fees.view", <FeeAccountsPage workspace={workspace} />)} />
        <Route path="fees/structures" element={<StudentFeeTracker db={workspace.db} canEdit roleLabel="Office Clerk" />} />
        <Route path="fees/instalments" element={<StudentFeeTracker db={workspace.db} canEdit roleLabel="Office Clerk" />} />
        <Route path="fees/outstanding" element={guard("fees.view", <OutstandingFeesPage workspace={workspace} />)} />
        <Route path="fees/payments" element={<StudentFeeTracker db={workspace.db} canEdit roleLabel="Office Clerk" />} />
        <Route path="fees/receipts" element={<StudentFeeTracker db={workspace.db} canEdit roleLabel="Office Clerk" />} />
        <Route path="fees/concessions" element={guard(["fees.concession.request", "fees.view"], <ConcessionsAndRefundsPage workspace={workspace} />)} />
        <Route path="fees/daily-collection" element={guard("fees.view", <FeeDashboardPage workspace={workspace} />)} />
        <Route path="fees/reports" element={guard(["reports.export", "fees.view"], <DailyCollectionAndReportsPage workspace={workspace} isReportHub />)} />

        {/* Academics */}
        <Route path="classes" element={guard(["classes.create", "sections.create"], <Records page="classes" db={workspace.db} sessionId={workspace.sessionId} />)} />
        <Route path="classes/create" element={guard("classes.create", <Records page="classes" db={workspace.db} sessionId={workspace.sessionId} subpath="create" />)} />
        <Route path="sections" element={guard(["classes.create", "sections.create"], <Records page="sections" db={workspace.db} sessionId={workspace.sessionId} />)} />
        <Route path="sections/create" element={guard("sections.create", <Records page="sections" db={workspace.db} sessionId={workspace.sessionId} subpath="create" />)} />
        <Route path="teachers" element={guard(["teachers.view", "teachers.create", "teachers.assign", "payroll.manage"], <Records page="teacher-allocation" db={workspace.db} sessionId={workspace.sessionId} />)} />
        <Route path="teacher-allocation" element={guard(["teachers.view", "teachers.create", "teachers.assign", "payroll.manage"], <Records page="teacher-allocation" db={workspace.db} sessionId={workspace.sessionId} />)} />
        <Route path="teacher-allocation/create" element={guard("teachers.assign", <Records page="teacher-allocation" db={workspace.db} sessionId={workspace.sessionId} subpath="create" />)} />
        <Route path="teachers/directory" element={guard(["teachers.view", "teachers.create"], <Records page="teachers" db={workspace.db} sessionId={workspace.sessionId} />)} />
        <Route path="teachers/create" element={guard("teachers.create", <Records page="teachers" db={workspace.db} sessionId={workspace.sessionId} subpath="create" />)} />
        <Route path="teachers/register" element={guard("teachers.create", <Records page="teachers" db={workspace.db} sessionId={workspace.sessionId} subpath="register" />)} />
        <Route path="lesson-plans" element={<LessonPlanner db={workspace.db} roleLabel="Office Clerk" />} />
        <Route path="timetable" element={<ClassTimetableBuilder db={workspace.db} roleLabel="Office Clerk" />} />
        <Route path="syllabus" element={<Records page="syllabus" db={workspace.db} sessionId={workspace.sessionId} />} />
        <Route path="labs" element={<TeacherLabLogsPanel db={workspace.db} mode="clerk" sessionId={workspace.sessionId} />} />
        <Route path="examinations" element={guard(["examinations.create", "examinations.edit", "examinations.schedule", "examinations.monitor", "marks.view", "results.view"], <AdminExaminations db={workspace.db} sessionId={workspace.sessionId} section="examinations" basePath="/clerk/examinations" />)} />
        <Route path="examinations/monitoring" element={guard(["examinations.monitor", "marks.view"], <AdminExaminations db={workspace.db} sessionId={workspace.sessionId} section="monitoring" basePath="/clerk/examinations" />)} />
        <Route path="examinations/results" element={guard(["results.view", "results.export"], <AdminExaminations db={workspace.db} sessionId={workspace.sessionId} section="results" basePath="/clerk/examinations" />)} />
        <Route path="examinations/settings" element={guard(["examinations.create", "examinations.edit", "examinations.monitor", "results.view"], <AdminExaminations db={workspace.db} sessionId={workspace.sessionId} section="settings" basePath="/clerk/examinations" />)} />
        <Route path="examinations/create" element={guard("examinations.create", <ExamWizard db={workspace.db} sessionId={workspace.sessionId} basePath="/clerk/examinations" />)} />
        <Route path="examinations/:examId/edit" element={guard("examinations.edit", <ExamWizard db={workspace.db} sessionId={workspace.sessionId} basePath="/clerk/examinations" />)} />
        <Route path="examinations/schedules" element={guard(["examinations.schedule", "examinations.monitor"], <AdminExaminations db={workspace.db} sessionId={workspace.sessionId} section="schedules" basePath="/clerk/examinations" />)} />
        <Route path="examinations/marks" element={guard(["examinations.monitor", "marks.view"], <AdminExaminations db={workspace.db} sessionId={workspace.sessionId} section="monitoring" basePath="/clerk/examinations" />)} />
        <Route path="examinations/:examId/marks/:responsibilityId" element={guard(["examinations.monitor", "marks.view"], <AdminExamDetails db={workspace.db} sessionId={workspace.sessionId} basePath="/clerk/examinations" />)} />
        <Route path="examinations/:examId" element={guard(["examinations.create", "examinations.edit", "examinations.monitor", "results.view"], <AdminExamDetails db={workspace.db} sessionId={workspace.sessionId} basePath="/clerk/examinations" />)} />

        {/* Attendance */}
        <Route path="attendance/students" element={guard("attendance.view", <Records page="attendance/students" db={workspace.db} sessionId={workspace.sessionId} />)} />
        <Route path="attendance/staff" element={guard("attendance.view", <StaffAttendanceViewPage workspace={workspace} />)} />
        <Route path="attendance/leave" element={guard("attendance.view", <ClerkLeaveApplicationsPage workspace={workspace} />)} />

        {/* Certificates & ID Cards */}
        <Route path="certificates" element={guard("certificates.generate", <CertificatesPage workspace={workspace} />)} />
        <Route path="id-cards" element={guard(["students.view", "certificates.generate"], <IdCardsPage workspace={workspace} />)} />

        {/* Communication & Reports */}
        <Route path="notices" element={<Records page="notices" db={workspace.db} sessionId={workspace.sessionId} />} />
        <Route path="calendar" element={<Records page="calendar" db={workspace.db} sessionId={workspace.sessionId} />} />
        <Route path="reports" element={guard("reports.export", <ReportsPage workspace={workspace} />)} />
        <Route path="activity" element={<MyActivityPage workspace={workspace} />} />
        <Route path="profile" element={<ClerkProfilePage workspace={workspace} />} />
        <Route path="settings" element={<ClerkSettingsPage workspace={workspace} />} />

        <Route path="*" element={<Navigate to="/clerk/dashboard" replace />} />
      </Routes>
    </ClerkLayout>
  );
}

export default function ClerkRoutes() {
  const { session } = useAuth();
  const loc = useLocation();
  const skipKey = `mta_skip_email_verify_${session?.userId || "clk"}`;
  const [skippedEmail, setSkippedEmail] = useState(() => {
    try {
      return sessionStorage.getItem(skipKey) === "1";
    } catch {
      return false;
    }
  });

  if (!session) {
    return loc.pathname === "/clerk/login" ? (
      <Login role="clerk" />
    ) : (
      <Navigate replace to="/clerk/login" state={{ from: loc.pathname }} />
    );
  }

  const isClerk = session.role === "clerk";
  const isAdminActingAsClerk =
    session.role === "admin" && session.actingRole === "clerk";

  if (!isClerk && !isAdminActingAsClerk) {
    return <Navigate to={homeFor(session)} replace />;
  }

  if (loc.pathname === "/clerk/login") {
    return <Navigate to="/clerk/dashboard" replace />;
  }

  if (
    isClerk &&
    !isAdminActingAsClerk &&
    !session.googleLinked &&
    !session.recoveryEmailVerified &&
    !skippedEmail
  ) {
    return (
      <StaffFirstLoginPage
        role="clerk"
        emailOnly
        onSkip={() => {
          try {
            sessionStorage.setItem(skipKey, "1");
          } catch {
            // ignore
          }
          setSkippedEmail(true);
        }}
      />
    );
  }

  return <ClerkWorkspaceRoutes />;
}
