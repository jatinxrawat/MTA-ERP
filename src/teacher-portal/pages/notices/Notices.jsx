import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Archive,
  Bell,
  CheckCheck,
  Megaphone,
  Paperclip,
  Plus,
  Settings2,
} from "lucide-react";
import {
  Button,
  EmptyState,
  Field,
  FilterDropdown,
  Modal,
  PageHeader,
  Panel,
  SearchBar,
  StatusBadge,
  Tabs,
} from "../../../shared/components/ui/index.jsx";
import { classInfo } from "../../utils/records.js";
import { displayDate } from "../../../shared/utils/dates.js";
import { noticeTypeMeta } from "../../../shared/utils/noticeCategories.js";
import { useTeacherPortal } from "../../hooks/useTeacherPortal.js";
import { visibleNotifications } from "../../utils/records.js";
import { noticeService } from "../../services/noticeService.js";
import { notificationService } from "../../services/teacherService.js";

const NOTICE_CATEGORIES = [
  "School announcement",
  "Principal notice",
  "Coordinator notice",
  "Staff announcement",
  "Examination notice",
  "Academic notice",
  "Meeting announcement",
  "Holiday notice",
  "Important deadline",
];

const NOTIFICATION_TYPES = [
  "School notice",
  "Attendance",
  "Homework",
  "Timetable",
  "Syllabus",
  "Examination",
  "Calendar",
];

export default function Notices() {
  const { db, run } = useTeacherPortal();
  const loc = useLocation();
  const navigate = useNavigate();
  const activeTab = loc.pathname.endsWith("/notifications")
    ? "notifications"
    : "notices";

  const [noticeQuery, setNoticeQuery] = useState("");
  const [noticeCategory, setNoticeCategory] = useState("");
  const [noticePriority, setNoticePriority] = useState("");
  const [noticeReadFilter, setNoticeReadFilter] = useState("");

  const [notifQuery, setNotifQuery] = useState("");
  const [notifType, setNotifType] = useState("");
  const [notifState, setNotifState] = useState("active");
  const [sendOpen, setSendOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [noticeForm, setNoticeForm] = useState({
    title: "",
    category: "Academic notice",
    priority: "Normal",
    body: "",
    targetClassIds: [],
  });

  const myClasses = db.classes || [];
  const allSelected =
    myClasses.length > 0 &&
    myClasses.every((c) => noticeForm.targetClassIds.includes(c.id));

  function toggleClass(classId) {
    setNoticeForm((prev) => ({
      ...prev,
      targetClassIds: prev.targetClassIds.includes(classId)
        ? prev.targetClassIds.filter((id) => id !== classId)
        : [...prev.targetClassIds, classId],
    }));
  }

  function toggleAllClasses() {
    setNoticeForm((prev) => ({
      ...prev,
      targetClassIds: allSelected ? [] : myClasses.map((c) => c.id),
    }));
  }

  async function submitNotice(e) {
    e.preventDefault();
    if (sending) return;
    setSending(true);
    try {
      const ok = await run(
        noticeService.publish(noticeForm),
        "Notice sent to selected classes",
      );
      if (ok) {
        setNoticeForm({
          title: "",
          category: "Academic notice",
          priority: "Normal",
          body: "",
          targetClassIds: [],
        });
        setSendOpen(false);
      }
    } finally {
      setSending(false);
    }
  }

  const notices = (db.notices || [])
    .filter((n) => {
      const matchesCat = !noticeCategory || n.category === noticeCategory;
      const matchesPriority = !noticePriority || n.priority === noticePriority;
      const matchesRead =
        !noticeReadFilter ||
        (noticeReadFilter === "unread" ? !n.read : n.read);
      const matchesQ =
        !noticeQuery ||
        [n.title, n.shortDescription, n.publishedBy, n.category]
          .join(" ")
          .toLowerCase()
          .includes(noticeQuery.toLowerCase());
      return matchesCat && matchesPriority && matchesRead && matchesQ;
    })
    .sort((a, b) => b.publishedDate.localeCompare(a.publishedDate));

  const ackIds = new Set(
    (db.noticeAcknowledgements || [])
      .filter((a) => a.teacherId === db.teachers[0]?.id)
      .map((a) => a.noticeId),
  );

  const allNotifications = visibleNotifications(db, true);
  const unreadNotifs = visibleNotifications(db, false).filter((n) => !n.read);

  const filteredNotifs = allNotifications.filter((n) => {
    if (notifState === "active" && n.archived) return false;
    if (notifState === "unread" && (n.read || n.archived)) return false;
    if (notifState === "archived" && !n.archived) return false;
    if (notifType && n.type !== notifType) return false;
    if (
      notifQuery &&
      ![n.title, n.body, n.type]
        .join(" ")
        .toLowerCase()
        .includes(notifQuery.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  return (
    <>
      <PageHeader
        title="Notices & notifications"
        subtitle="School circulars, acknowledgement requests and module reminders."
      >
        {myClasses.length > 0 && (
          <Button
            kind="primary"
            icon={Plus}
            onClick={() => {
              setNoticeForm((prev) => ({
                ...prev,
                targetClassIds: prev.targetClassIds.length
                  ? prev.targetClassIds
                  : myClasses.map((c) => c.id),
              }));
              setSendOpen(true);
            }}
          >
            Send notice
          </Button>
        )}
        <Link className="btn" to="/teacher/settings">
          <Settings2 size={16} />
          Preferences
        </Link>
      </PageHeader>

      <Tabs
        items={[
          ["notices", `School notices (${(db.notices || []).length})`],
          [
            "notifications",
            `Notification centre (${unreadNotifs.length} unread)`,
          ],
        ]}
        value={activeTab}
        onChange={(tab) =>
          navigate(
            tab === "notifications"
              ? "/teacher/notifications"
              : "/teacher/notices",
          )
        }
      />

      {activeTab === "notices" ? (
        <>
          <div className="filters">
            <SearchBar
              placeholder="Search notices or publisher"
              value={noticeQuery}
              onChange={setNoticeQuery}
            />
            <FilterDropdown
              label="Notice category"
              value={noticeCategory}
              onChange={setNoticeCategory}
              options={[["", "All categories"], ...NOTICE_CATEGORIES]}
            />
            <FilterDropdown
              label="Notice priority"
              value={noticePriority}
              onChange={setNoticePriority}
              options={[["", "All priorities"], "Urgent", "High", "Normal"]}
            />
            <FilterDropdown
              label="Read status"
              value={noticeReadFilter}
              onChange={setNoticeReadFilter}
              options={[
                ["", "All notices"],
                ["unread", "Unread only"],
                ["read", "Read only"],
              ]}
            />
          </div>

          {notices.length ? (
            <div className="cards">
              {notices.map((notice) => {
                const acknowledged = ackIds.has(notice.id);
                const meta = noticeTypeMeta(notice.category);
                const MetaIcon = meta.icon;
                return (
                  <article
                    className="class-card"
                    key={notice.id}
                    style={{ borderLeft: `4px solid ${meta.color}` }}
                  >
                    <div className="actions between" style={{ flexWrap: "wrap", gap: 6 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                            padding: "3px 9px",
                            borderRadius: 99,
                            fontSize: 11.5,
                            fontWeight: 700,
                            background: meta.bg,
                            color: meta.color,
                            border: `1px solid ${meta.border}`,
                          }}
                        >
                          <MetaIcon size={13} />
                          {notice.category || meta.label}
                        </span>
                        <StatusBadge>{notice.priority}</StatusBadge>
                      </div>
                      <div className="actions">
                        {!notice.read && (
                          <StatusBadge tone="blue">Unread</StatusBadge>
                        )}
                        {notice.acknowledgementRequired && (
                          <StatusBadge tone={acknowledged ? "teal" : "amber"}>
                            {acknowledged ? "Acknowledged" : "Ack required"}
                          </StatusBadge>
                        )}
                      </div>
                    </div>
                    <h2>
                      <Link to={`/teacher/notices/${notice.id}`}>
                        {notice.title}
                      </Link>
                    </h2>
                    <p>{notice.shortDescription}</p>
                    <div className="class-meta">
                      <span>{notice.category}</span>
                      <span>{displayDate(notice.publishedDate)}</span>
                      {notice.attachments?.length > 0 && (
                        <span>
                          <Paperclip size={13} />
                          {notice.attachments.length} attachment
                        </span>
                      )}
                    </div>
                    <small className="muted">By {notice.publishedBy}</small>
                    <div className="actions between">
                      <Link
                        className="btn"
                        to={`/teacher/notices/${notice.id}`}
                      >
                        Read notice
                      </Link>
                      {!notice.read && (
                        <button
                          className="text-btn"
                          onClick={() =>
                            run(
                              noticeService.markRead(notice.id, true),
                              "Notice marked as read",
                            )
                          }
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <Panel>
              <EmptyState
                title="No matching notices"
                detail="Adjust filters to view school announcements."
              />
            </Panel>
          )}
        </>
      ) : (
        <>
          <div className="filters">
            <SearchBar
              placeholder="Search notifications"
              value={notifQuery}
              onChange={setNotifQuery}
            />
            <FilterDropdown
              label="Filter category"
              value={notifType}
              onChange={setNotifType}
              options={[["", "All categories"], ...NOTIFICATION_TYPES]}
            />
            <FilterDropdown
              label="Notification status"
              value={notifState}
              onChange={setNotifState}
              options={[
                ["active", "Active inbox"],
                ["unread", "Unread only"],
                ["archived", "Archived"],
                ["all", "All history"],
              ]}
            />
            <Button
              icon={CheckCheck}
              disabled={!unreadNotifs.length}
              onClick={() =>
                run(notificationService.read(), "All notifications marked read")
              }
            >
              Mark all read
            </Button>
          </div>

          <Panel
            title="Notification centre"
            icon={Bell}
            action={<StatusBadge tone="blue">{unreadNotifs.length} unread</StatusBadge>}
          >
            {filteredNotifs.length ? (
              filteredNotifs.map((n) => (
                <article className="notice padded-notice" key={n.id}>
                  <div className="actions between">
                    <small>
                      {n.type} · {displayDate(n.date)}
                    </small>
                    <div className="actions">
                      {!n.read && <StatusBadge tone="blue">Unread</StatusBadge>}
                      {n.archived && <StatusBadge>Archived</StatusBadge>}
                    </div>
                  </div>
                  <h3>{n.title}</h3>
                  <p>{n.body}</p>
                  <div className="actions">
                    {n.link && (
                      <Link className="text-btn" to={n.link}>
                        Open module
                      </Link>
                    )}
                    {!n.read && (
                      <button
                        className="text-btn"
                        onClick={() =>
                          run(
                            notificationService.read(n.id),
                            "Notification marked as read",
                          )
                        }
                      >
                        Mark as read
                      </button>
                    )}
                    <button
                      className="text-btn"
                      onClick={() =>
                        run(
                          notificationService.archive(n.id, !n.archived),
                          n.archived
                            ? "Notification restored"
                            : "Notification archived",
                        )
                      }
                    >
                      <Archive size={13} />
                      {n.archived ? "Unarchive" : "Archive"}
                    </button>
                  </div>
                </article>
              ))
            ) : (
              <EmptyState
                title="No notifications in this view"
                detail="Check Notification preferences in Settings or switch filters."
              />
            )}
          </Panel>
        </>
      )}

      {sendOpen && (
        <Modal
          title="Send notice to your classes"
          onClose={() => {
            if (!sending) setSendOpen(false);
          }}
        >
          <form style={{ display: "grid", gap: 14 }} onSubmit={submitNotice}>
            <Field label="Title" required>
              <input
                required
                placeholder="e.g. Tomorrow's Maths test syllabus"
                value={noticeForm.title}
                onChange={(e) =>
                  setNoticeForm((p) => ({ ...p, title: e.target.value }))
                }
              />
            </Field>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <Field label="Category">
                <select
                  value={noticeForm.category}
                  onChange={(e) =>
                    setNoticeForm((p) => ({ ...p, category: e.target.value }))
                  }
                >
                  {NOTICE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Priority">
                <select
                  value={noticeForm.priority}
                  onChange={(e) =>
                    setNoticeForm((p) => ({ ...p, priority: e.target.value }))
                  }
                >
                  <option value="Normal">Normal</option>
                  <option value="High">High</option>
                  <option value="Urgent">Urgent</option>
                </select>
              </Field>
            </div>
            <fieldset className="field">
              <legend>
                Select classes <span style={{ color: "#dc2626" }}>*</span>
              </legend>
              <div style={{ display: "grid", gap: 6, marginTop: 6 }}>
                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleAllClasses}
                  />
                  <strong>All my assigned classes ({myClasses.length})</strong>
                </label>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                    gap: 6,
                    paddingTop: 4,
                  }}
                >
                  {myClasses.map((c) => (
                    <label className="check-label" key={c.id}>
                      <input
                        type="checkbox"
                        checked={noticeForm.targetClassIds.includes(c.id)}
                        onChange={() => toggleClass(c.id)}
                      />
                      <span>{classInfo(db, c.id)?.label || c.name}</span>
                    </label>
                  ))}
                </div>
              </div>
            </fieldset>
            <Field label="Message" required>
              <textarea
                required
                rows={4}
                placeholder="Write the notice details for students..."
                value={noticeForm.body}
                onChange={(e) =>
                  setNoticeForm((p) => ({ ...p, body: e.target.value }))
                }
              />
            </Field>
            <div className="actions between">
              <Button
                type="button"
                disabled={sending}
                onClick={() => setSendOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                kind="primary"
                disabled={sending || !noticeForm.targetClassIds.length}
              >
                {sending ? "Sending..." : "Send notice"}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

export { Megaphone };
