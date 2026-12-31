import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Globe,
  Mail,
  MessageSquare,
  Phone,
  Search,
  UserCheck,
} from "lucide-react";
import {
  Button,
  EmptyState,
  PageHeader,
  Panel,
  StatusBadge,
  Tabs,
} from "../../shared/components/ui/index.jsx";
import { convertApplicationToStudent } from "../../shared/services/clerkAdmissionsService.js";
import { audit, transaction } from "../../shared/database/database.js";
import { requireClerk } from "../../shared/services/authService.js";
import { displayDate } from "../../shared/utils/dates.js";
import { useToast } from "../../shared/context/ToastContext.jsx";
import { classLabel } from "../hooks/useClerkWorkspace.js";
import { StudentCredentialsSuccessModal } from "../../shared/components/StudentCredentialsSuccessModal.jsx";

const STATUS_OPTIONS = ["New", "Contacted", "Follow-up", "Converted", "Closed"];

const toneForStatus = (status) => {
  if (status === "New") return "amber";
  if (status === "Contacted" || status === "Follow-up") return "blue";
  if (status === "Converted") return "green";
  return "gray";
};

function isWebsiteEnquiry(enq) {
  return String(enq?.source || "").toLowerCase().includes("website");
}

function waNumber(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export default function AdmissionsPage({ workspace }) {
  const { db, isPreview } = workspace;
  const navigate = useNavigate();
  const { notify } = useToast();
  const [tab, setTab] = useState("Enquiries");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [sourceFilter, setSourceFilter] = useState("All");
  const [convertedCredentials, setConvertedCredentials] = useState(null);
  const [busyId, setBusyId] = useState("");

  const allEnquiries = useMemo(
    () =>
      [...(db.admissionEnquiries || [])].sort((a, b) =>
        String(b.createdAt || b.enquiryDate || "").localeCompare(
          String(a.createdAt || a.enquiryDate || ""),
        ),
      ),
    [db.admissionEnquiries],
  );

  const counts = useMemo(() => {
    const newCount = allEnquiries.filter((e) => e.status === "New").length;
    const websiteCount = allEnquiries.filter(isWebsiteEnquiry).length;
    const openCount = allEnquiries.filter((e) =>
      ["New", "Contacted", "Follow-up"].includes(e.status),
    ).length;
    return { total: allEnquiries.length, newCount, websiteCount, openCount };
  }, [allEnquiries]);

  const filteredEnquiries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allEnquiries.filter((e) => {
      if (statusFilter !== "All" && e.status !== statusFilter) return false;
      if (sourceFilter === "Website" && !isWebsiteEnquiry(e)) return false;
      if (sourceFilter === "Office" && isWebsiteEnquiry(e)) return false;
      if (!q) return true;
      return [
        e.applicantName,
        e.guardianName,
        e.guardianPhone,
        e.guardianEmail,
        e.enquiryNo,
        e.targetClassLabel,
        classLabel(db, e.targetClassId),
        e.source,
        e.notes,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [allEnquiries, db, query, statusFilter, sourceFilter]);

  async function updateStatus(enqId, nextStatus) {
    setBusyId(enqId);
    try {
      await transaction((draft) => {
        const actor = requireClerk(draft, "students.create");
        const item = (draft.admissionEnquiries || []).find(
          (e) => e.id === enqId,
        );
        if (!item) throw Error("Enquiry not found.");
        const before = structuredClone(item);
        item.status = nextStatus;
        item.updatedAt = new Date().toISOString();
        audit(
          draft,
          actor,
          `Updated enquiry status to ${nextStatus}`,
          "admissionEnquiries",
          item.id,
          before,
          item,
        );
      });
      notify(`Marked enquiry as ${nextStatus}`);
    } catch (err) {
      notify(err.message || "Could not update enquiry status.", true);
    } finally {
      setBusyId("");
    }
  }

  async function convert(app) {
    try {
      const stu = await convertApplicationToStudent(app.id);
      notify(`Enrolled ${stu.name} (${stu.studentId || stu.admission})`);
      if (stu._credentials) {
        setConvertedCredentials(stu._credentials);
      } else {
        navigate(`/clerk/students/${stu.id}`);
      }
    } catch (err) {
      notify(err.message, true);
    }
  }

  const applications = db.admissionApplications || [];

  return (
    <>
      <PageHeader
        title="Admissions & Enquiries"
        subtitle="View live website admission enquiries, contact parents via Call or WhatsApp, and track approved applications."
      />

      <section className="clerk-stats-grid" aria-label="Enquiry summary">
        <div className="clerk-stat-card">
          <span className="muted" style={{ fontSize: 12 }}>
            Total Enquiries
          </span>
          <strong>{counts.total}</strong>
          <small>All recorded enquiries</small>
        </div>
        <div className="clerk-stat-card">
          <span className="muted" style={{ fontSize: 12 }}>
            New / Unread
          </span>
          <strong>{counts.newCount}</strong>
          <small>Waiting for first response</small>
        </div>
        <div className="clerk-stat-card">
          <span className="muted" style={{ fontSize: 12 }}>
            Open Follow-ups
          </span>
          <strong>{counts.openCount}</strong>
          <small>New, contacted &amp; follow-up</small>
        </div>
        <div className="clerk-stat-card">
          <span className="muted" style={{ fontSize: 12 }}>
            From Website
          </span>
          <strong>{counts.websiteCount}</strong>
          <small>motherteresaacademybaraut.in</small>
        </div>
      </section>

      <Tabs
        items={["Enquiries", "Applications"]}
        value={tab}
        onChange={setTab}
      />

      {tab === "Enquiries" && (
        <Panel
          title={`Admission Enquiries (${filteredEnquiries.length})`}
          action={
            <div className="actions" style={{ flexWrap: "wrap" }}>
              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  padding: "4px 8px",
                  background: "var(--card)",
                }}
              >
                <Search size={14} />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search name, phone, class..."
                  style={{
                    border: 0,
                    outline: "none",
                    background: "transparent",
                    width: 170,
                  }}
                />
              </label>
              <select
                aria-label="Filter by source"
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value)}
              >
                <option value="All">All sources</option>
                <option value="Website">Website only</option>
                <option value="Office">Office / Walk-in</option>
              </select>
              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="All">All statuses</option>
                {STATUS_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          }
        >
          <div className="padded" style={{ display: "grid", gap: 12 }}>
            {filteredEnquiries.map((enq) => {
              const gradeText =
                enq.targetClassLabel || classLabel(db, enq.targetClassId);
              const fromWeb = isWebsiteEnquiry(enq);
              const phoneHref = enq.guardianPhone
                ? `tel:${String(enq.guardianPhone).replace(/\s+/g, "")}`
                : "";
              const whatsappDigits = waNumber(enq.guardianPhone);
              const whatsappHref =
                whatsappDigits.length >= 10
                  ? `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(
                      `Hello ${enq.guardianName || ""}, thank you for your admission enquiry at Mother Teresa Academy, Baraut.`,
                    )}`
                  : "";

              return (
                <div
                  key={enq.id}
                  style={{
                    border: "1px solid var(--border)",
                    borderRadius: 12,
                    padding: 16,
                    background: "var(--card)",
                    display: "grid",
                    gap: 10,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      flexWrap: "wrap",
                      gap: 10,
                    }}
                  >
                    <div style={{ display: "grid", gap: 4 }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          flexWrap: "wrap",
                        }}
                      >
                        <strong style={{ fontSize: 15 }}>
                          {enq.applicantName || enq.guardianName}
                        </strong>
                        <small className="muted">{enq.enquiryNo}</small>
                        {fromWeb && (
                          <StatusBadge tone="blue">
                            <Globe
                              size={11}
                              style={{ marginRight: 3, verticalAlign: "-1px" }}
                            />
                            Website
                          </StatusBadge>
                        )}
                      </div>
                      <div className="muted" style={{ fontSize: 13 }}>
                        Parent / Guardian: <b>{enq.guardianName || "—"}</b>
                        {gradeText && gradeText !== "—"
                          ? ` · Grade: ${gradeText}`
                          : ""}
                        {enq.enquiryDate
                          ? ` · ${displayDate(enq.enquiryDate)}`
                          : ""}
                      </div>
                      <div className="muted" style={{ fontSize: 12 }}>
                        Source: {enq.source || "Walk-in"}
                      </div>
                    </div>

                    <div className="actions" style={{ alignItems: "center" }}>
                      <StatusBadge tone={toneForStatus(enq.status)}>
                        {enq.status || "New"}
                      </StatusBadge>
                      {!isPreview && (
                        <select
                          aria-label={`Update status for ${enq.enquiryNo}`}
                          disabled={busyId === enq.id}
                          value={enq.status || "New"}
                          onChange={(e) => updateStatus(enq.id, e.target.value)}
                        >
                          {STATUS_OPTIONS.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>

                  {(phoneHref || whatsappHref || enq.guardianEmail) && (
                    <div
                      style={{
                        display: "flex",
                        gap: 8,
                        flexWrap: "wrap",
                        alignItems: "center",
                      }}
                    >
                      {phoneHref && (
                        <a
                          href={phoneHref}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                            padding: "6px 12px",
                            borderRadius: 8,
                            border: "1px solid var(--border)",
                            background: "var(--surface, rgba(0,0,0,0.03))",
                            color: "inherit",
                            fontSize: 13,
                            fontWeight: 500,
                            textDecoration: "none",
                          }}
                        >
                          <Phone size={14} /> Call {enq.guardianPhone}
                        </a>
                      )}
                      {whatsappHref && (
                        <a
                          href={whatsappHref}
                          target="_blank"
                          rel="noreferrer"
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                            padding: "6px 12px",
                            borderRadius: 8,
                            border: "1px solid rgba(22, 163, 74, 0.35)",
                            background: "rgba(22, 163, 74, 0.1)",
                            color: "#15803d",
                            fontSize: 13,
                            fontWeight: 500,
                            textDecoration: "none",
                          }}
                        >
                          <MessageSquare size={14} /> WhatsApp
                        </a>
                      )}
                      {enq.guardianEmail && (
                        <a
                          href={`mailto:${enq.guardianEmail}`}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                            padding: "6px 12px",
                            borderRadius: 8,
                            border: "1px solid var(--border)",
                            background: "var(--surface, rgba(0,0,0,0.03))",
                            color: "inherit",
                            fontSize: 13,
                            fontWeight: 500,
                            textDecoration: "none",
                          }}
                        >
                          <Mail size={14} /> {enq.guardianEmail}
                        </a>
                      )}
                    </div>
                  )}

                  {enq.notes && (
                    <div
                      style={{
                        fontSize: 13,
                        lineHeight: 1.5,
                        background: "var(--surface, rgba(0,0,0,0.03))",
                        border: "1px solid var(--border)",
                        borderRadius: 8,
                        padding: "10px 12px",
                      }}
                    >
                      <small
                        className="muted"
                        style={{ display: "block", marginBottom: 2, fontSize: 11 }}
                      >
                        Enquiry Message
                      </small>
                      {enq.notes}
                    </div>
                  )}
                </div>
              );
            })}

            {!filteredEnquiries.length && (
              <EmptyState
                title="No matching enquiries"
                detail="New admission enquiries submitted on motherteresaacademybaraut.in will appear here automatically."
              />
            )}
          </div>
        </Panel>
      )}

      {tab === "Applications" && (
        <Panel title={`Admission Applications (${applications.length})`}>
          <div className="padded" style={{ display: "grid", gap: 10 }}>
            {applications.map((app) => (
              <div
                key={app.id}
                style={{
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                  padding: 14,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 10,
                }}
              >
                <div>
                  <strong>
                    {app.applicantName} ({app.applicationNo})
                  </strong>
                  <div className="muted" style={{ fontSize: 13 }}>
                    Target: {classLabel(db, app.targetClassId)} · Guardian:{" "}
                    {app.guardianName} ({app.phone || "No phone"}) · Submitted{" "}
                    {displayDate(app.submittedDate)}
                  </div>
                  {app.remarks && (
                    <small className="muted">{app.remarks}</small>
                  )}
                </div>
                <div className="actions">
                  <StatusBadge status={app.status} />
                  {!isPreview &&
                    app.status === "Approved" &&
                    !app.convertedStudentId && (
                      <Button
                        kind="primary"
                        icon={UserCheck}
                        onClick={() => convert(app)}
                      >
                        Convert to Student
                      </Button>
                    )}
                </div>
              </div>
            ))}
            {!applications.length && (
              <EmptyState
                title="No applications yet"
                detail="Approved admission applications will appear here."
              />
            )}
          </div>
        </Panel>
      )}

      {convertedCredentials && (
        <StudentCredentialsSuccessModal
          data={convertedCredentials}
          title="Applicant Enrolled & Student Account Created"
          onClose={() => {
            const targetId = convertedCredentials.profileId;
            setConvertedCredentials(null);
            navigate(`/clerk/students/${targetId}`);
          }}
          onViewProfile={() => {
            const targetId = convertedCredentials.profileId;
            setConvertedCredentials(null);
            navigate(`/clerk/students/${targetId}`);
          }}
        />
      )}
    </>
  );
}
