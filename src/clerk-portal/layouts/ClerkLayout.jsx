import { useEffect, useMemo, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  Bell,
  CalendarDays,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Command,
  Eye,
  FileSpreadsheet,
  IndianRupee,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Search,
  ShieldCheck,
  UserPlus,
  Users,
} from "lucide-react";
import {
  Brand,
  Button,
  ConfirmDialog,
  Drawer,
  EmptyState,
  IconButton,
  Modal,
  SearchBar,
  StatusBadge,
  ThemeToggle,
} from "../../shared/components/ui/index.jsx";
import { PortalSwitcher } from "../../shared/components/PortalSwitcher.jsx";
import { authService } from "../../shared/services/authService.js";
import { CLERK_NAV_GROUPS } from "../navigation.js";

export function ClerkLayout({ workspace, children }) {
  const { db, session, sessionId, setSessionId, isPreview, can, clerkProfile } =
    workspace;
  const navigate = useNavigate();
  const loc = useLocation();
  const [compact, setCompact] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifFilter, setNotifFilter] = useState("All");
  const [notifQuery, setNotifQuery] = useState("");
  const readStorageKey = `mta_clerk_read_notifs_${session?.userId || "clerk"}`;
  const clearStorageKey = `mta_clerk_cleared_notifs_${session?.userId || "clerk"}`;
  const [readIds, setReadIds] = useState(() => {
    try {
      const raw = localStorage.getItem(readStorageKey);
      return new Set(raw ? JSON.parse(raw) : []);
    } catch {
      return new Set();
    }
  });
  const [clearedIds, setClearedIds] = useState(() => {
    try {
      const raw = localStorage.getItem(clearStorageKey);
      return new Set(raw ? JSON.parse(raw) : []);
    } catch {
      return new Set();
    }
  });
  const [profileOpen, setProfileOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => {
    document.title = "Clerk Portal · Mother Teresa Academy";
  }, [loc.pathname]);

  function clearAllNotifs() {
    const next = new Set(clearedIds);
    for (const n of notifications) next.add(n.id);
    setClearedIds(next);
    try {
      localStorage.setItem(clearStorageKey, JSON.stringify([...next]));
    } catch {
      // ignore storage errors
    }
  }

  function markNotifRead(ids) {
    setReadIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) next.add(id);
      try {
        localStorage.setItem(readStorageKey, JSON.stringify([...next]));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setQuery("");
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const activePageLabel = useMemo(() => {
    const sub = loc.pathname.replace(/^\/clerk\/?/, "").replace(/\/$/, "");
    const allItems = CLERK_NAV_GROUPS.flatMap((g) => g.items);
    const match = allItems
      .slice()
      .sort((a, b) => b.path.length - a.path.length)
      .find((item) => sub === item.path || sub.startsWith(item.path + "/"));
    return match?.label || "Office Workspace";
  }, [loc.pathname]);

  const clerkInitials = useMemo(() => {
    const parts = String(clerkProfile?.name || "Clerk")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    return ((parts[0]?.[0] || "C") + (parts[1]?.[0] || "")).toUpperCase();
  }, [clerkProfile]);

  function requestLogout() {
    setMobileNavOpen(false);
    setProfileOpen(false);
    setLogoutOpen(true);
  }

  function confirmLogout() {
    setLogoutOpen(false);
    authService.logout();
    navigate("/clerk/login");
  }

  const visibleGroups = useMemo(
    () =>
      CLERK_NAV_GROUPS.map((g) => ({
        ...g,
        items: g.items.filter((item) => can(item.perm)),
      })).filter((g) => g.items.length > 0),
    [can],
  );

  // Notifications relevant to Clerk (enquiries + pending teacher leave + Admin review decisions + recent notices)
  const notifications = useMemo(() => {
    const items = [];
    const newEnquiries = [...(db.admissionEnquiries || [])]
      .filter((e) => e.status === "New")
      .sort((a, b) =>
        String(b.createdAt || b.enquiryDate || "").localeCompare(
          String(a.createdAt || a.enquiryDate || ""),
        ),
      );
    for (const enq of newEnquiries.slice(0, 10)) {
      const grade = enq.targetClassLabel || "";
      items.push({
        id: `enq-${enq.id}`,
        category: "Enquiries",
        date: enq.enquiryDate || String(enq.createdAt || "").slice(0, 10) || "",
        title: "New admission enquiry",
        detail: [
          enq.applicantName || enq.guardianName,
          grade,
          enq.guardianPhone,
        ]
          .filter(Boolean)
          .join(" · "),
        to: "/clerk/admissions",
      });
    }
    const pendingLeaves = [...(db.leaveApplications || [])]
      .filter((l) => l.status === "Pending")
      .sort((a, b) =>
        String(b.appliedAt || b.startDate || "").localeCompare(
          String(a.appliedAt || a.startDate || ""),
        ),
      );
    for (const app of pendingLeaves.slice(0, 10)) {
      const teacher = (db.teachers || []).find((t) => t.id === app.teacherId);
      items.push({
        id: `leave-${app.id}`,
        category: "Leave",
        date: app.startDate || "",
        title: `${teacher?.name || "Teacher"} applied for leave`,
        detail: [
          app.isSpecialLeave ? `Special Leave${app.specialLeaveReason ? ` (${app.specialLeaveReason})` : ""}` : "Leave request",
          app.startDate && app.endDate ? `${app.startDate} to ${app.endDate}` : app.startDate,
        ]
          .filter(Boolean)
          .join(" · "),
        to: "/clerk/attendance/leave",
      });
    }
    const reqSources = [
      ["feeConcessionRequests", "Concession request"],
      ["feeReceiptCancellationRequests", "Receipt cancellation"],
      ["feeRefundRequests", "Fee refund request"],
      ["certificateRecords", "Certificate request"],
    ];
    for (const [key, label] of reqSources) {
      for (const r of db[key] || []) {
        if (r.status && r.status !== "Pending") {
          items.push({
            id: `${key}-${r.id}`,
            category: "Approvals",
            date: String(r.reviewedAt || r.updatedAt || r.date || "").slice(0, 10),
            title: `${label}: ${r.status}`,
            detail: r.name || r.receiptNumber || r.type || r.id,
            to: "/clerk/approvals",
          });
        }
      }
    }
    // Notices stay exclusively inside the Notices page — keep the Notifications drawer
    // focused on actionable system alerts (enquiries, leave requests, approval updates).
    return items
      .filter((item) => !clearedIds.has(item.id))
      .map((item) => ({ ...item, read: readIds.has(item.id) }));
  }, [db, readIds, clearedIds]);

  const unreadNotifCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );

  const filteredNotifications = useMemo(() => {
    const q = notifQuery.trim().toLowerCase();
    return notifications.filter((n) => {
      if (notifFilter === "Unread" && n.read) return false;
      if (
        notifFilter !== "All" &&
        notifFilter !== "Unread" &&
        n.category !== notifFilter
      ) {
        return false;
      }
      if (!q) return true;
      return [n.title, n.detail, n.category, n.date]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [notifications, notifFilter, notifQuery]);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const out = [];
    if (can("students.view")) {
      for (const s of db.students || []) {
        if (
          [s.name, s.admission, s.phone, s.guardianName]
            .join(" ")
            .toLowerCase()
            .includes(q)
        ) {
          out.push({
            id: `stu-${s.id}`,
            label: `${s.name} (${s.admission || "—"})`,
            kind: "Student",
            to: `/clerk/students/${s.id}`,
          });
        }
      }
    }
    if (can("guardians.view")) {
      for (const g of db.guardianRelationships || []) {
        if (
          [g.guardianName, g.phone, g.relationship]
            .join(" ")
            .toLowerCase()
            .includes(q)
        ) {
          out.push({
            id: `grd-${g.id}`,
            label: `${g.guardianName} · ${g.phone || "No phone"}`,
            kind: "Guardian",
            to: `/clerk/parents`,
          });
        }
      }
    }
    if (can(["fees.view", "fees.receipt.generate"])) {
      for (const r of db.feeReceipts || []) {
        if (String(r.receiptNumber || "").toLowerCase().includes(q)) {
          out.push({
            id: `rec-${r.id}`,
            label: `${r.receiptNumber} (${r.status})`,
            kind: "Fee Receipt",
            to: `/clerk/fees/receipts`,
          });
        }
      }
    }
    if (can("students.create")) {
      for (const e of db.admissionEnquiries || []) {
        if (
          [e.applicantName, e.guardianName, e.enquiryNo]
            .join(" ")
            .toLowerCase()
            .includes(q)
        ) {
          out.push({
            id: `enq-${e.id}`,
            label: `${e.applicantName} (${e.enquiryNo})`,
            kind: "Enquiry",
            to: `/clerk/admissions`,
          });
        }
      }
    }
    if (can("teachers.view")) {
      for (const t of db.teachers || []) {
        if ([t.name, t.employeeId].join(" ").toLowerCase().includes(q)) {
          out.push({
            id: `tch-${t.id}`,
            label: `${t.name} · ${t.employeeId}`,
            kind: "Teacher",
            to: `/clerk/teachers`,
          });
        }
      }
    }
    for (const n of db.notices || []) {
      if (String(n.title || "").toLowerCase().includes(q)) {
        out.push({
          id: `ntc-${n.id}`,
          label: n.title,
          kind: "Notice",
          to: `/clerk/notices`,
        });
      }
    }
    return out.slice(0, 14);
  }, [query, db, can]);

  const navContent = (onNavigate) => (
    <div className="clerk-nav">
      <Brand />
      <div className="clerk-role-pill">
        <FileSpreadsheet size={15} />
        <span>CLERK OFFICE PORTAL</span>
      </div>
      <nav aria-label="Clerk portal navigation">
        {visibleGroups.map((g) => (
          <section key={g.group}>
            <div className="group-toggle">
              <span>{g.group}</span>
            </div>
            {g.items.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.path}
                  to={`/clerk/${item.path}`}
                  end={
                    item.path === "students" ||
                    item.path === "teachers" ||
                    item.path === "examinations"
                  }
                  className={({ isActive }) => (isActive ? "current" : "")}
                  onClick={onNavigate}
                  title={item.label}
                >
                  <Icon size={17} />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </section>
        ))}
      </nav>
      <footer>
        {session?.actingRole !== "clerk" && (
          <button
            type="button"
            onClick={requestLogout}
            title="Log out"
            aria-label="Log out"
          >
            <LogOut size={17} />
            <span>Log out</span>
          </button>
        )}
        <button
          type="button"
          className="clerk-desktop-only"
          onClick={() => setCompact((v) => !v)}
          aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}
        >
          {compact ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}
          <span>{compact ? "Expand" : "Collapse menu"}</span>
        </button>
      </footer>
    </div>
  );

  return (
    <div className={`clerk-shell ${compact ? "compact" : ""}`}>
      <aside className="clerk-rail">{navContent(undefined)}</aside>

      <div className="clerk-main">
        {session?.actingRole === "clerk" && (
          <div className={`clerk-context-bar ${isPreview ? "preview" : ""}`}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              {isPreview ? <Eye size={16} /> : <ShieldCheck size={16} />}
              <strong>
                {session.mode} Mode · {clerkProfile?.name || session.displayName}
              </strong>
              <span>
                {isPreview
                  ? "(Read-only inspection as Super Admin)"
                  : "(Administrative Mode · Actions logged as Super Admin)"}
              </span>
            </span>
            <Button
              onClick={() => {
                authService.exitContext();
                window.location.replace("/admin/portal-access");
              }}
            >
              Exit portal view
            </Button>
          </div>
        )}

        <header className="clerk-top">
          <div className="clerk-top-left">
            <IconButton
              className="clerk-mobile-only"
              label="Open clerk navigation"
              onClick={() => setMobileNavOpen(true)}
            >
              <Menu size={19} />
            </IconButton>
            <div className="clerk-crumb" aria-label="Breadcrumb">
              <span>Clerk office</span>
              <ChevronRight size={13} aria-hidden="true" />
              <b>{activePageLabel}</b>
            </div>
          </div>

          <div className="clerk-top-right">
            <button
              type="button"
              className="clerk-search-btn"
              onClick={() => {
                setQuery("");
                setSearchOpen(true);
              }}
              aria-label="Search records"
            >
              <Search size={15} aria-hidden="true" />
              <span className="clerk-desktop-only">Search records</span>
              <span className="clerk-mobile-only">Search</span>
              <kbd className="clerk-desktop-only">
                <Command size={10} aria-hidden="true" /> K
              </kbd>
            </button>
            <label className="clerk-session-pick">
              <CalendarDays size={15} aria-hidden="true" />
              <select
                aria-label="Academic session"
                value={sessionId}
                onChange={(e) => setSessionId(e.target.value)}
              >
                {(db.academicSessions || []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.status})
                  </option>
                ))}
              </select>
            </label>
            <PortalSwitcher />
            <ThemeToggle />
            <IconButton
              className="clerk-bell-btn"
              label={`Notifications${unreadNotifCount ? `, ${unreadNotifCount} unread` : ""}`}
              onClick={() => setNotifOpen(true)}
            >
              <Bell size={17} />
              {unreadNotifCount > 0 && <i aria-hidden="true" />}
            </IconButton>
            <button
              type="button"
              className="clerk-account-btn"
              onClick={() => setProfileOpen(true)}
            >
              <span className="clerk-avatar-dot" aria-hidden="true">
                {clerkInitials}
              </span>
              <span>{clerkProfile?.name?.split(" ")[0] || "Clerk"}</span>
            </button>
            {session?.actingRole !== "clerk" && (
              <IconButton
                className="clerk-logout-btn"
                label="Log out"
                onClick={requestLogout}
              >
                <LogOut size={17} />
              </IconButton>
            )}
          </div>
        </header>

        <main className="clerk-content">{children}</main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="clerk-bottom-nav" aria-label="Mobile quick navigation">
        <Link
          to="/clerk/dashboard"
          className={loc.pathname === "/clerk/dashboard" ? "current" : ""}
        >
          <LayoutDashboard size={18} />
          <span>Home</span>
        </Link>
        {can("students.view") ? (
          <Link
            to="/clerk/students"
            className={loc.pathname.startsWith("/clerk/students") ? "current" : ""}
          >
            <Users size={18} />
            <span>Students</span>
          </Link>
        ) : (
          <Link
            to="/clerk/approvals"
            className={loc.pathname === "/clerk/approvals" ? "current" : ""}
          >
            <ListChecks size={18} />
            <span>Approvals</span>
          </Link>
        )}
        {can("fees.collect") ? (
          <Link
            to="/clerk/fees/collect"
            className={loc.pathname.startsWith("/clerk/fees") ? "current" : ""}
          >
            <IndianRupee size={18} />
            <span>Fees</span>
          </Link>
        ) : can("students.create") ? (
          <Link
            to="/clerk/students/register"
            className={loc.pathname === "/clerk/students/register" ? "current" : ""}
          >
            <UserPlus size={18} />
            <span>Register</span>
          </Link>
        ) : (
          <Link
            to="/clerk/notices"
            className={loc.pathname.startsWith("/clerk/notices") ? "current" : ""}
          >
            <Bell size={18} />
            <span>Notices</span>
          </Link>
        )}
        <Link
          to="/clerk/approvals"
          className={loc.pathname === "/clerk/approvals" ? "current" : ""}
        >
          <ListChecks size={18} />
          <span>Approvals</span>
        </Link>
        <button type="button" onClick={() => setMobileNavOpen(true)}>
          <Menu size={18} />
          <span>Menu</span>
        </button>
      </nav>

      {mobileNavOpen && (
        <Modal
          title="Clerk Office Menu"
          variant="clerk-mobile-nav"
          onClose={() => setMobileNavOpen(false)}
        >
          {navContent(() => setMobileNavOpen(false))}
        </Modal>
      )}

      {searchOpen && (
        <Modal
          title="Global search (Authorised modules)"
          onClose={() => setSearchOpen(false)}
        >
          <SearchBar
            autoFocus
            value={query}
            onChange={setQuery}
            placeholder="Search student name, admission no, receipt no, guardian..."
          />
          <div className="search-results" style={{ marginTop: 12 }}>
            {searchResults.map((res) => (
              <button
                key={res.id}
                type="button"
                onClick={() => {
                  setSearchOpen(false);
                  navigate(res.to);
                }}
              >
                <span>{res.label}</span>
                <small>{res.kind}</small>
              </button>
            ))}
            {query.trim() && searchResults.length === 0 && (
              <p className="muted">No matching authorised records found.</p>
            )}
          </div>
        </Modal>
      )}

      {notifOpen && (
        <Drawer
          title="Notifications"
          onClose={() => setNotifOpen(false)}
        >
          <div style={{ display: "grid", gap: 14 }}>
            <div className="actions between" style={{ flexWrap: "wrap", gap: 8 }}>
              <span className="muted" style={{ fontSize: 13 }}>
                {unreadNotifCount} unread alert(s)
              </span>
              <div className="actions" style={{ gap: 8, flexWrap: "wrap" }}>
                <Link
                  className="text-btn"
                  to="/clerk/notices"
                  onClick={() => setNotifOpen(false)}
                >
                  View Notices
                </Link>
                <Button
                  icon={CheckCheck}
                  disabled={unreadNotifCount === 0}
                  onClick={() => markNotifRead(notifications.map((n) => n.id))}
                >
                  Mark all read
                </Button>
                <Button
                  disabled={notifications.length === 0}
                  onClick={clearAllNotifs}
                >
                  Clear all
                </Button>
              </div>
            </div>

            <SearchBar
              value={notifQuery}
              onChange={setNotifQuery}
              placeholder="Search notifications..."
            />

            <div className="actions" style={{ flexWrap: "wrap", gap: 6 }}>
              {["All", "Unread", "Enquiries", "Leave", "Approvals"].map(
                (cat) => (
                  <Button
                    key={cat}
                    kind={notifFilter === cat ? "primary" : undefined}
                    onClick={() => setNotifFilter(cat)}
                  >
                    {cat}
                  </Button>
                ),
              )}
            </div>

            <div style={{ display: "grid", gap: 10 }}>
              {filteredNotifications.map((n) => (
                <article
                  key={n.id}
                  style={{
                    border: "1px solid var(--border)",
                    borderRadius: 10,
                    padding: 12,
                    display: "grid",
                    gap: 6,
                    background: n.read
                      ? "transparent"
                      : "color-mix(in srgb, var(--accent) 5%, var(--surface))",
                    opacity: n.read ? 0.72 : 1,
                  }}
                >
                  <div className="actions between" style={{ gap: 8 }}>
                    <small className="muted">
                      {n.category}
                      {n.date ? ` · ${n.date}` : ""}
                    </small>
                    <StatusBadge status={n.read ? "Read" : "Unread"} />
                  </div>
                  <Link
                    to={n.to}
                    onClick={() => {
                      if (!n.read) markNotifRead([n.id]);
                      setNotifOpen(false);
                    }}
                    style={{ display: "grid", gap: 2 }}
                  >
                    <strong style={{ fontSize: 14 }}>{n.title}</strong>
                    {n.detail && (
                      <small className="muted" style={{ fontSize: 12.5 }}>
                        {n.detail}
                      </small>
                    )}
                  </Link>
                  <div className="actions" style={{ gap: 10 }}>
                    <Link
                      className="text-btn"
                      to={n.to}
                      onClick={() => {
                        if (!n.read) markNotifRead([n.id]);
                        setNotifOpen(false);
                      }}
                    >
                      Open
                    </Link>
                    {!n.read && (
                      <button
                        type="button"
                        className="text-btn"
                        onClick={() => markNotifRead([n.id])}
                      >
                        Mark as read
                      </button>
                    )}
                  </div>
                </article>
              ))}
              {!filteredNotifications.length && (
                <EmptyState
                  title="No notifications here"
                  detail="You are all caught up."
                />
              )}
            </div>
          </div>
        </Drawer>
      )}

      {profileOpen && (
        <Modal title="Clerk Account" onClose={() => setProfileOpen(false)}>
          <div style={{ display: "grid", gap: 12 }}>
            <div>
              <strong>{clerkProfile?.name || "Office Clerk"}</strong>
              <div className="muted" style={{ fontSize: 13 }}>
                Employee ID: {clerkProfile?.employeeId || "—"} ·{" "}
                {clerkProfile?.designation || "Office Clerk"}
              </div>
              <div style={{ marginTop: 6 }}>
                <StatusBadge status={clerkProfile?.status || "Active"} />
              </div>
            </div>
            <div className="actions">
              <Button
                onClick={() => {
                  setProfileOpen(false);
                  navigate("/clerk/profile");
                }}
              >
                Profile & Permissions
              </Button>
              <Button
                onClick={() => {
                  setProfileOpen(false);
                  navigate("/clerk/settings");
                }}
              >
                Preferences
              </Button>
              {session?.actingRole === "clerk" ? (
                <Button
                  kind="primary"
                  onClick={() => {
                    setProfileOpen(false);
                    authService.exitContext();
                    window.location.replace("/admin/portal-access");
                  }}
                >
                  Exit preview
                </Button>
              ) : (
                <Button
                  icon={LogOut}
                  onClick={requestLogout}
                >
                  Log out
                </Button>
              )}
            </div>
          </div>
        </Modal>
      )}

      {logoutOpen && (
        <ConfirmDialog
          title="Log out"
          label="Yes, log out"
          onClose={() => setLogoutOpen(false)}
          onConfirm={confirmLogout}
        >
          <p>Are you sure you want to log out of the Clerk Portal?</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
