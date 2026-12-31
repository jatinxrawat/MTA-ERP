import { useMemo, useState } from "react";
import { Globe, Mail, Phone, Search, MessageSquare } from "lucide-react";
import {
  EmptyState,
  PageHeader,
  Panel,
  StatusBadge,
} from "../../shared/components/ui/index.jsx";
import { audit, transaction } from "../../shared/database/database.js";
import { requireAdmin } from "../../shared/services/authService.js";
import { useToast } from "../../shared/context/ToastContext.jsx";
import { displayDate } from "../../shared/utils/dates.js";
import { classLabel } from "../catalog.js";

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

export default function AdmissionEnquiries({ db }) {
  const { notify } = useToast();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [sourceFilter, setSourceFilter] = useState("All");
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

  const filtered = useMemo(() => {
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
        const actor = requireAdmin(draft);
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

  return (
    <>
      <PageHeader
        title="Admission Enquiries"
        subtitle="Track website and walk-in admission enquiries in real time alongside the office clerk."
      />

      <div
        className="indicator-grid"
        style={{ marginBottom: 16, gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))" }}
      >
        <div>
          <small>Total enquiries</small>
          <strong>{counts.total}</strong>
        </div>
        <div>
          <small>New / unread</small>
          <strong>{counts.newCount}</strong>
        </div>
        <div>
          <small>Open follow-ups</small>
          <strong>{counts.openCount}</strong>
        </div>
        <div>
          <small>From website</small>
          <strong>{counts.websiteCount}</strong>
        </div>
      </div>

      <Panel
        title={`Enquiries (${filtered.length})`}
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
                style={{ border: 0, outline: "none", background: "transparent", width: 170 }}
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
        <div className="padded" style={{ display: "grid", gap: 10 }}>
          {filtered.map((enq) => {
            const gradeText =
              enq.targetClassLabel || classLabel(db, enq.targetClassId);
            const fromWeb = isWebsiteEnquiry(enq);
            const phoneHref = enq.guardianPhone
              ? `tel:${String(enq.guardianPhone).replace(/\s+/g, "")}`
              : "";
            const whatsappDigits = waNumber(enq.guardianPhone);
            return (
              <div
                key={enq.id}
                style={{
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                  padding: 14,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  flexWrap: "wrap",
                  gap: 12,
                }}
              >
                <div style={{ display: "grid", gap: 4, minWidth: 240, flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <strong>{enq.applicantName || enq.guardianName}</strong>
                    <small className="muted">{enq.enquiryNo}</small>
                    {fromWeb && (
                      <StatusBadge tone="blue">
                        <Globe size={11} style={{ marginRight: 3, verticalAlign: "-1px" }} />
                        Website
                      </StatusBadge>
                    )}
                    <StatusBadge tone={toneForStatus(enq.status)}>
                      {enq.status}
                    </StatusBadge>
                  </div>
                  <div className="muted" style={{ fontSize: 13 }}>
                    Parent / Guardian: <b>{enq.guardianName || "—"}</b>
                    {gradeText && gradeText !== "—" ? ` · Grade: ${gradeText}` : ""}
                    {enq.enquiryDate ? ` · ${displayDate(enq.enquiryDate)}` : ""}
                  </div>
                  <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 13 }}>
                    {phoneHref && (
                      <a href={phoneHref} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                        <Phone size={13} /> {enq.guardianPhone}
                      </a>
                    )}
                    {whatsappDigits.length >= 10 && (
                      <a
                        href={`https://wa.me/${whatsappDigits}?text=${encodeURIComponent(
                          `Hello ${enq.guardianName || ""}, thank you for your admission enquiry at Mother Teresa Academy, Baraut.`,
                        )}`}
                        target="_blank"
                        rel="noreferrer"
                        style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
                      >
                        <MessageSquare size={13} /> WhatsApp
                      </a>
                    )}
                    {enq.guardianEmail && (
                      <a
                        href={`mailto:${enq.guardianEmail}`}
                        style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
                      >
                        <Mail size={13} /> {enq.guardianEmail}
                      </a>
                    )}
                  </div>
                  <div className="muted" style={{ fontSize: 12 }}>
                    Source: {enq.source || "Walk-in"}
                  </div>
                  {enq.notes && (
                    <div
                      style={{
                        marginTop: 4,
                        fontSize: 13,
                        background: "var(--surface, rgba(0,0,0,0.03))",
                        borderRadius: 6,
                        padding: "6px 10px",
                      }}
                    >
                      {enq.notes}
                    </div>
                  )}
                </div>

                <div className="actions" style={{ alignItems: "center" }}>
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
                </div>
              </div>
            );
          })}
          {!filtered.length && (
            <EmptyState
              title="No matching enquiries"
              detail="New admission enquiries submitted on motherteresaacademybaraut.in will appear here automatically."
            />
          )}
        </div>
      </Panel>
    </>
  );
}
