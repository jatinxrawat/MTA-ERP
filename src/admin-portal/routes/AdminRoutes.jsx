import { useEffect, useRef, useState } from "react";
import {
  Link,
  NavLink,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import {
  Bell,
  ChevronDown,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings as SettingsIcon,
  ShieldCheck,
  UserRound,
  CalendarDays,
} from "lucide-react";
import Login from "../../teacher-portal/pages/Login.jsx";
import LessonPlanner from "../../shared/components/LessonPlanner.jsx";
import StudentFeeTracker from "../../shared/components/StudentFeeTracker.jsx";
import ClassTimetableBuilder from "../../shared/components/ClassTimetableBuilder.jsx";
import { useAuth } from "../../shared/context/AuthContext.jsx";
import { homeFor } from "../../shared/services/authService.js";
import {
  readAdminWorkspace,
  approvals,
} from "../../shared/services/adminService.js";
import {
  CHANGE_EVENT,
  STORE_KEY,
  hydrateDatabaseFromFirestore,
} from "../../shared/database/database.js";
import { isFirebaseConfigured } from "../../config/firebase/index.js";
import {
  Brand,
  ConfirmDialog,
  IconButton,
  Modal,
  SearchBar,
  ThemeToggle,
  ErrorState,
  Skeleton,
} from "../../shared/components/ui/index.jsx";
import { PortalSwitcher } from "../../shared/components/PortalSwitcher.jsx";
import StaffFirstLoginPage from "../../shared/components/auth/StaffFirstLoginPage.jsx";
import TeacherLabLogsPanel from "../../shared/components/TeacherLabLogsPanel.jsx";
import ArchivedStudentsPanel from "../../shared/components/ArchivedStudentsPanel.jsx";
import {
  ConcessionsAndRefundsPage,
  DailyCollectionAndReportsPage,
  FeeDashboardPage,
  OutstandingFeesPage,
} from "../../clerk-portal/pages/FeesPages.jsx";
import { ClerkLeaveApplicationsPage } from "../../clerk-portal/pages/AttendancePages.jsx";
import { groups, navigation, labels, recordLabel } from "../catalog.js";
import Dashboard from "../pages/Dashboard.jsx";
import Records from "../pages/Records.jsx";
import { PortalAccess, Settings } from "../pages/Settings.jsx";
import AdminExaminations from "../pages/examinations/AdminExaminations.jsx";
import ExamWizard from "../pages/examinations/ExamWizard.jsx";
import AdminExamDetails from "../pages/examinations/AdminExamDetails.jsx";
import AdmissionEnquiries from "../pages/AdmissionEnquiries.jsx";
import "../admin.css";

function AdminNav({ compact, setCompact, onGo, logout, page, session }) {
  const [fold, setFold] = useState({});
  const isBranchAdmin = Boolean(session?.branchId || session?.isSuperAdmin === false);
  return (
    <div className="admin-nav">
      <header className="admin-brand-panel" aria-label="Mother Teresa Academy">
        <Brand />
        <div className="admin-role">
          <ShieldCheck size={14} aria-hidden="true" />{" "}
          {isBranchAdmin ? `${session?.branchName || "Branch"} Admin` : "Super Admin portal"}
        </div>
      </header>
      <nav aria-label="Admin navigation">
        {groups.map(([name, items]) => (
          <section key={name}>
            <button
              className="group-toggle"
              aria-expanded={!fold[name]}
              onClick={() => setFold({ ...fold, [name]: !fold[name] })}
            >
              {name}
              <ChevronDown size={12} />
            </button>
            {(!fold[name] || compact) &&
              items.map(([path, label, Icon]) => (
                <NavLink
                  onClick={onGo}
                  to={"/admin/" + path}
                  key={path}
                  title={label}
                  className={page === path ? "current" : ""}
                >
                  <Icon size={17} />
                  <span>{label}</span>
                </NavLink>
              ))}
          </section>
        ))}
      </nav>
      <footer>
        <button onClick={logout} title="Log out">
          <LogOut size={17} />
          <span>Log out</span>
        </button>
        <button
          className="desktop-collapse"
          onClick={() => setCompact(!compact)}
          title={compact ? "Expand sidebar" : "Collapse sidebar"}
        >
          {compact ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          <span>Collapse sidebar</span>
        </button>
      </footer>
    </div>
  );
}
function AdminWorkspace() {
  const loc = useLocation(),
    go = useNavigate(),
    { session, logout } = useAuth();
  const [db, setDb] = useState(null),
    [err, setErr] = useState(""),
    [compact, setCompact] = useState(false),
    [overlay, setOverlay] = useState(""),
    [accountOpen, setAccountOpen] = useState(false),
    [logoutOpen, setLogoutOpen] = useState(false),
    [q, setQ] = useState(""),
    [selected, setSelected] = useState("");
  const profileRef = useRef(null);
  useEffect(() => {
    if (!accountOpen) return;
    const onPointerDown = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setAccountOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") setAccountOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [accountOpen]);
  const refresh = () => {
    try {
      setDb(readAdminWorkspace());
      setErr("");
    } catch (e) {
      setErr(e.message);
    }
  };
  useEffect(() => {
    if (isFirebaseConfigured()) {
      hydrateDatabaseFromFirestore()
        .then(refresh)
        .catch((e) => setErr(e.message));
    } else {
      refresh();
    }
    const sync = (e) => {
      if (!e.key || e.key === STORE_KEY) refresh();
    };
    window.addEventListener("storage", sync);
    window.addEventListener(CHANGE_EVENT, sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener(CHANGE_EVENT, sync);
    };
  }, []);
  useEffect(() => {
    const key = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOverlay("search");
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const path = loc.pathname.replace(/^\/admin\/?/, "").replace(/\/$/, ""),
    page = Object.keys(labels)
      .sort((a, b) => b.length - a.length)
      .find((p) => path === p || path.startsWith(p + "/")),
    subpath = path.slice((page?.length || 0) + 1);
  useEffect(() => {
    document.title =
      (labels[page] || "Administration") + " · Mother Teresa Academy";
    window.scrollTo(0, 0);
  }, [page]);
  if (err) return <ErrorState message={err} onRetry={refresh} />;
  if (!db) return <Skeleton />;
  if (!path || path === "login")
    return <Navigate to="/admin/dashboard" replace />;
  if (path === "sections")
    return <Navigate to="/admin/classes" replace />;
  const sessionId = selected || db.sessionId,
    close = () => setOverlay(""),
    navProps = { compact, setCompact, logout: () => { close(); setLogoutOpen(true); }, page, session, onGo: close },
    adminFeeWorkspace = {
      db,
      session,
      sessionId,
      setSessionId: setSelected,
      isPreview: false,
      can: () => true,
      clerkProfile: { name: session?.name || "Super Admin" },
      permissions: [],
    };
  const results = [
    ...navigation.map(([p, n]) => [p, n, "Module"]),
    ...[
      "teachers",
      "students",
      "clerks",
      "classes",
      "subjects",
      "tasks",
      "examinations",
      "notices",
    ].flatMap((k) =>
      db[k].map((r) => [k + "/" + r.id, recordLabel(db, k, r), labels[k]]),
    ),
  ]
    .filter(([, n]) => n.toLowerCase().includes(q.toLowerCase()))
    .slice(0, 14);
  return (
    <div className={"admin-shell " + (compact ? "compact" : "")}>
      <aside className="admin-rail">
        <AdminNav {...navProps} />
      </aside>
      <div className="admin-workspace">
        <div className="admin-top-wrap">
          <header className="admin-top">
          <button
            className="admin-open-nav iconbtn"
            aria-label="Open navigation"
            onClick={() => setOverlay("nav")}
          >
            <Menu size={21} />
          </button>
          <div className="admin-crumb">
            <span>Administration</span>
            <b>{labels[page] || "Workspace"}</b>
          </div>
          <div className="admin-tools">
            <IconButton
              className="iconbtn admin-search"
              label="Search school workspace"
              onClick={() => setOverlay("search")}
            >
              <Search size={18} /><span>Search</span>
            </IconButton>
            {db.academicSessions.length > 0 && (
              <label className="session-pick">
                <CalendarDays size={15} />
                <select
                  aria-label="Academic session"
                  value={sessionId}
                  onChange={(e) => setSelected(e.target.value)}
                >
                  {db.academicSessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <PortalSwitcher />
            <ThemeToggle />
            <Link
              className="iconbtn admin-bell"
              aria-label="Notification centre"
              to="/admin/notifications"
            >
              <Bell size={18} />
              {(approvals(db).length > 0 ||
                (db.admissionEnquiries || []).some((e) => e.status === "New")) && (
                <i />
              )}
            </Link>
            <div className="admin-profile-wrap" ref={profileRef}>
              <IconButton
                className="iconbtn admin-profile"
                label="Admin profile menu"
                aria-expanded={accountOpen}
                aria-haspopup="menu"
                onClick={() => setAccountOpen((open) => !open)}
                style={session?.photo ? { padding: 0, overflow: "hidden" } : undefined}
              >
                {session?.photo ? (
                  <img
                    src={session.photo}
                    alt=""
                    style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "50%" }}
                  />
                ) : (
                  <UserRound size={18} />
                )}
              </IconButton>
              {accountOpen && (
                <div
                  className="admin-account-menu"
                  role="menu"
                  aria-label="Super Admin account"
                >
                  <div className="admin-account-head">
                    <span
                      className="admin-account-avatar"
                      aria-hidden="true"
                      style={session?.photo ? { padding: 0, overflow: "hidden" } : undefined}
                    >
                      {session?.photo ? (
                        <img
                          src={session.photo}
                          alt=""
                          style={{ width: "100%", height: "100%", objectFit: "cover" }}
                        />
                      ) : (
                        <ShieldCheck size={17} />
                      )}
                    </span>
                    <div className="admin-account-info">
                      <strong>
                        {session?.name ||
                          (session?.branchId ? "Branch Admin" : "Super Admin")}
                      </strong>
                      <span>
                        {session?.email ||
                          session?.username ||
                          (session?.branchId
                            ? `${session?.branchName || "Branch"} · Admin`
                            : "Super Admin portal")}
                      </span>
                    </div>
                  </div>
                  <div className="admin-account-divider" role="separator" />
                  <button
                    type="button"
                    role="menuitem"
                    className="admin-account-item"
                    onClick={() => {
                      setAccountOpen(false);
                      go("/admin/account");
                    }}
                  >
                    <SettingsIcon size={15} aria-hidden="true" />
                    <span>Profile &amp; account settings</span>
                  </button>
                  <div className="admin-account-divider" role="separator" />
                  <button
                    type="button"
                    role="menuitem"
                    className="admin-account-item is-danger"
                    onClick={() => {
                      setAccountOpen(false);
                      setLogoutOpen(true);
                    }}
                  >
                    <LogOut size={15} aria-hidden="true" />
                    <span>Log out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        </div>
        <main id="admin-main" className="admin-main">
          {page === "dashboard" ? (
            <Dashboard {...{ db, sessionId }} />
          ) : page === "labs" ? (
            <TeacherLabLogsPanel db={db} mode="admin" sessionId={sessionId} />
          ) : page === "archived-students" ? (
            <ArchivedStudentsPanel db={db} sessionId={sessionId} />
          ) : page === "leave" ? (
            <ClerkLeaveApplicationsPage workspace={adminFeeWorkspace} />
          ) : page === "examinations" ? (
            <Routes>
              <Route
                path="examinations"
                element={
                  <AdminExaminations
                    db={db}
                    sessionId={sessionId}
                    section="examinations"
                  />
                }
              />
              <Route
                path="examinations/schedules"
                element={
                  <AdminExaminations
                    db={db}
                    sessionId={sessionId}
                    section="schedules"
                  />
                }
              />
              <Route
                path="examinations/monitoring"
                element={
                  <AdminExaminations
                    db={db}
                    sessionId={sessionId}
                    section="monitoring"
                  />
                }
              />
              <Route
                path="examinations/results"
                element={
                  <AdminExaminations
                    db={db}
                    sessionId={sessionId}
                    section="results"
                  />
                }
              />
              <Route
                path="examinations/settings"
                element={
                  <AdminExaminations
                    db={db}
                    sessionId={sessionId}
                    section="settings"
                  />
                }
              />
              <Route
                path="examinations/create"
                element={<ExamWizard db={db} sessionId={sessionId} />}
              />
              <Route
                path="examinations/:examId/edit"
                element={<ExamWizard db={db} sessionId={sessionId} />}
              />
              <Route
                path="examinations/:examId/marks/:responsibilityId"
                element={<AdminExamDetails db={db} sessionId={sessionId} />}
              />
              <Route
                path="examinations/:examId"
                element={<AdminExamDetails db={db} sessionId={sessionId} />}
              />
            </Routes>
          ) : page === "admission-enquiries" ? (
            <AdmissionEnquiries db={db} />
          ) : page === "lesson-plans" ? (
            <LessonPlanner db={db} roleLabel="Super Admin" />
          ) : page === "fee-dashboard" ? (
            <FeeDashboardPage workspace={adminFeeWorkspace} />
          ) : page === "student-fees" ? (
            <StudentFeeTracker db={db} canEdit roleLabel="Super Admin" />
          ) : page === "outstanding-fees" ? (
            <OutstandingFeesPage workspace={adminFeeWorkspace} />
          ) : page === "fee-concessions" ? (
            <ConcessionsAndRefundsPage workspace={adminFeeWorkspace} />
          ) : page === "fee-reports" ? (
            <DailyCollectionAndReportsPage workspace={adminFeeWorkspace} isReportHub />
          ) : page === "timetable" ? (
            <ClassTimetableBuilder db={db} roleLabel="Super Admin" />
          ) : page === "portal-access" ? (
            <PortalAccess db={db} />
          ) : ["settings", "account"].includes(page) ? (
            <Settings key={page} db={db} account={page === "account"} />
          ) : page ? (
            <Records
              key={page + sessionId}
              {...{ db, page, sessionId, subpath }}
            />
          ) : (
            <section>
              <h1>Page not found</h1>
              <Link to="/admin/dashboard">Return to dashboard</Link>
            </section>
          )}
        </main>
      </div>
      {overlay === "nav" && (
        <Modal
          title="Administration"
          variant="admin-mobile-nav"
          onClose={close}
        >
          <AdminNav {...navProps} compact={false} />
        </Modal>
      )}
      {overlay === "search" && (
        <Modal title="Search school workspace" onClose={close}>
          <SearchBar
            autoFocus
            value={q}
            onChange={setQ}
            placeholder="Search modules, people or academic records"
          />
          <div className="search-results">
            {results.map(([p, n, k]) => (
              <button
                key={p}
                onClick={() => {
                  close();
                  go("/admin/" + p);
                }}
              >
                <span>{n}</span>
                <small>{k}</small>
              </button>
            ))}
            {!results.length && <p>No matching records.</p>}
          </div>
        </Modal>
      )}
      {logoutOpen && (
        <ConfirmDialog
          title="Log out"
          label="Yes, log out"
          onClose={() => setLogoutOpen(false)}
          onConfirm={() => {
            setLogoutOpen(false);
            logout();
          }}
        >
          <p>Are you sure you want to log out of the Admin Portal?</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
export default function AdminRoutes() {
  const { session } = useAuth(),
    loc = useLocation();

  if (!session)
    return loc.pathname === "/admin/login" ? (
      <Login role="admin" />
    ) : (
      <Navigate replace to="/admin/login" state={{ from: loc.pathname }} />
    );
  if (session.role !== "admin")
    return <Navigate to={homeFor(session)} replace />;
  if (session.actingRole)
    return (
      <Navigate
        to={
          session.actingRole === "clerk"
            ? "/clerk/dashboard"
            : "/" + session.actingRole
        }
        replace
      />
    );
  if (session.actingTeacherId)
    return <Navigate to="/teacher/dashboard" replace />;
  if (session.branchId && session.mustChangePassword)
    return <StaffFirstLoginPage role="admin" />;
  return <AdminWorkspace />;
}
