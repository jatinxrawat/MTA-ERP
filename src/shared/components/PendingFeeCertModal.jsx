import { AlertTriangle, Clock, Download, ReceiptIndianRupee } from "lucide-react";
import { Button, Modal, StatusBadge } from "./ui/index.jsx";
import { displayDate, today } from "../utils/dates.js";
import { formatINR } from "../utils/moneyUtils.js";

function humanDuration(fromDateStr, refDateStr = today()) {
  if (!fromDateStr) return "";
  const from = new Date(`${String(fromDateStr).slice(0, 10)}T00:00:00Z`);
  const ref = new Date(`${String(refDateStr).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(from.getTime()) || Number.isNaN(ref.getTime()) || from >= ref) {
    return "";
  }
  const diffDays = Math.floor((ref - from) / (1000 * 60 * 60 * 24));
  if (diffDays < 30) {
    return `${diffDays} day${diffDays === 1 ? "" : "s"}`;
  }
  const months = Math.floor(diffDays / 30.4375);
  if (months < 12) {
    return `${months} month${months === 1 ? "" : "s"}`;
  }
  const years = Math.floor(months / 12);
  const remMonths = months % 12;
  if (remMonths === 0) {
    return `${years} year${years === 1 ? "" : "s"}`;
  }
  return `${years} year${years === 1 ? "" : "s"} ${remMonths} month${remMonths === 1 ? "" : "s"}`;
}

export function getPendingFeeDetails(feeAccount, refDate = today()) {
  const balancePaise = Math.max(0, Number(feeAccount?.balancePaise || 0));
  const unpaidInstalments = (feeAccount?.instalments || [])
    .filter((inst) => Number(inst.remainingPaise || 0) > 0)
    .sort((a, b) => String(a.dueDate || "9999").localeCompare(String(b.dueDate || "9999")));
  const oldestDueDate = unpaidInstalments.find((i) => i.dueDate)?.dueDate || "";
  const duration = oldestDueDate ? humanDuration(oldestDueDate, refDate) : "";
  return {
    balancePaise,
    unpaidInstalments,
    oldestDueDate,
    duration,
    hasPending: balancePaise > 0,
  };
}

export function PendingFeeCertModal({
  open,
  studentName,
  documentLabel,
  shortLabel = "Document",
  feeAccount,
  onCancel,
  onConfirm,
}) {
  if (!open) return null;
  const info = getPendingFeeDetails(feeAccount);

  return (
    <Modal title="Unpaid Fees Warning" onClose={onCancel}>
      <div style={{ display: "grid", gap: 14 }}>
        <div
          style={{
            padding: "12px 14px",
            borderRadius: 12,
            background: "rgba(220, 38, 38, 0.08)",
            border: "1px solid rgba(220, 38, 38, 0.35)",
            color: "#991b1b",
            display: "flex",
            gap: 10,
            alignItems: "flex-start",
          }}
        >
          <AlertTriangle size={20} style={{ flexShrink: 0, marginTop: 2 }} />
          <div style={{ display: "grid", gap: 4 }}>
            <strong style={{ fontSize: 14 }}>
              Fees unpaid for {studentName || "this student"}!
            </strong>
            <span style={{ fontSize: 13, lineHeight: 1.45 }}>
              Total pending balance is{" "}
              <strong>{formatINR(info.balancePaise)}</strong>
              {info.oldestDueDate ? (
                <>
                  {" "}
                  (unpaid since <strong>{displayDate(info.oldestDueDate)}</strong>
                  {info.duration ? ` · ${info.duration}` : ""})
                </>
              ) : null}
              .
            </span>
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
            gap: 10,
          }}
        >
          <div
            style={{
              padding: "10px 12px",
              borderRadius: 10,
              border: "1px solid var(--border)",
              background: "var(--soft)",
              display: "grid",
              gap: 3,
            }}
          >
            <small className="muted" style={{ display: "flex", alignItems: "center", gap: 5 }}>
              <ReceiptIndianRupee size={13} /> Pending Amount
            </small>
            <strong style={{ fontSize: 16, color: "#dc2626" }}>
              {formatINR(info.balancePaise)}
            </strong>
          </div>

          <div
            style={{
              padding: "10px 12px",
              borderRadius: 10,
              border: "1px solid var(--border)",
              background: "var(--soft)",
              display: "grid",
              gap: 3,
            }}
          >
            <small className="muted" style={{ display: "flex", alignItems: "center", gap: 5 }}>
              <Clock size={13} /> Pending Duration
            </small>
            <strong style={{ fontSize: 14 }}>
              {info.duration || (info.unpaidInstalments.length ? `${info.unpaidInstalments.length} instalment(s)` : "Dues pending")}
            </strong>
          </div>
        </div>

        {info.unpaidInstalments.length > 0 && (
          <div
            style={{
              border: "1px solid var(--border)",
              borderRadius: 10,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                padding: "8px 12px",
                background: "var(--soft)",
                borderBottom: "1px solid var(--border)",
                fontSize: 12,
                fontWeight: 700,
                color: "var(--muted)",
                textTransform: "uppercase",
                letterSpacing: "0.04em",
              }}
            >
              Unpaid Periods ({info.unpaidInstalments.length})
            </div>
            <div style={{ maxHeight: 180, overflowY: "auto" }}>
              {info.unpaidInstalments.map((inst, idx) => (
                <div
                  key={inst.id || idx}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                    padding: "9px 12px",
                    borderBottom:
                      idx < info.unpaidInstalments.length - 1
                        ? "1px solid var(--border)"
                        : "none",
                    fontSize: 13,
                  }}
                >
                  <div style={{ display: "grid", gap: 2 }}>
                    <strong style={{ fontSize: 13 }}>
                      {inst.label || inst.title || inst.month || `Instalment ${idx + 1}`}
                    </strong>
                    <small className="muted">
                      Due: {inst.dueDate ? displayDate(inst.dueDate) : "—"}
                    </small>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <StatusBadge tone={inst.isOverdue ? "red" : "amber"}>
                      {inst.status || "Pending"}
                    </StatusBadge>
                    <strong style={{ color: "#dc2626" }}>
                      {formatINR(inst.remainingPaise)}
                    </strong>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <p style={{ margin: 0, fontSize: 13, color: "var(--muted)", lineHeight: 1.5 }}>
          Do you still want to download the <strong>{documentLabel}</strong> before clearing
          these unpaid fees?
        </p>

        <div className="actions between">
          <Button onClick={onCancel}>Cancel</Button>
          <Button
            icon={Download}
            onClick={onConfirm}
            style={{
              background: "#dc2626",
              color: "#ffffff",
              borderColor: "#dc2626",
            }}
          >
            Download {shortLabel} Anyway
          </Button>
        </div>
      </div>
    </Modal>
  );
}
