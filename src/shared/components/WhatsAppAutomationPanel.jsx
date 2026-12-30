import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  RefreshCw,
  Send,
  Smartphone,
  Unlink,
  AlertCircle,
  Clock,
} from "lucide-react";
import { Button, Field, Panel } from "./ui/index.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { formatINR } from "../utils/moneyUtils.js";
import { today } from "../utils/dates.js";
import { buildDueFeeReminderQueue } from "../services/feeReminderService.js";
import {
  connectWhatsAppDevice,
  disconnectWhatsAppDevice,
  fetchWhatsAppReminderLog,
  getWhatsAppServiceUrl,
  getWhatsAppStatus,
  isAutoReminderEnabled,
  sendWhatsAppReminderBatch,
  sendWhatsAppTestMessage,
  setAutoReminderEnabled,
} from "../services/whatsappAutomationService.js";

const SESSION_KEY = "school-main";

export function WhatsAppAutomationPanel({
  db,
  sessionId = "",
  readOnly = false,
}) {
  const { notify } = useToast();
  const [status, setStatus] = useState("DISCONNECTED");
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [sendingBatch, setSendingBatch] = useState(false);
  const [serviceOffline, setServiceOffline] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [testPhone, setTestPhone] = useState("");
  const [testSending, setTestSending] = useState(false);

  const [reminderLog, setReminderLog] = useState([]);
  const [autoEnabled, setAutoEnabled] = useState(() => isAutoReminderEnabled());
  const autoRunKeyRef = useRef("");

  const pollStatus = useCallback(async () => {
    try {
      const data = await getWhatsAppStatus(SESSION_KEY);
      setServiceOffline(false);
      setError("");
      setStatus(data?.status || "DISCONNECTED");
      setPhoneNumber(data?.phoneNumber || "");
      setQrCodeDataUrl(data?.qrCodeDataUrl || "");
      setSendingBatch(Boolean(data?.sendingBatch));
    } catch (err) {
      setServiceOffline(true);
      setStatus("DISCONNECTED");
      setError(err.message);
    }
  }, []);

  const loadLog = useCallback(async () => {
    try {
      const entries = await fetchWhatsAppReminderLog();
      setReminderLog(entries);
    } catch {
      // Service offline — keep existing log empty
    }
  }, []);

  useEffect(() => {
    pollStatus();
    loadLog();
    const timer = setInterval(pollStatus, 2500);
    return () => clearInterval(timer);
  }, [pollStatus, loadLog]);

  const queue = useMemo(
    () =>
      db
        ? buildDueFeeReminderQueue(db, {
            sessionId: sessionId || db.sessionId || "",
            date: today(),
            sentLog: reminderLog,
          })
        : { date: today(), ready: [], skipped: [] },
    [db, sessionId, reminderLog],
  );

  const runDueReminders = useCallback(
    async ({ silent = false } = {}) => {
      if (readOnly) return;
      if (status !== "CONNECTED") {
        if (!silent) setError("Connect a WhatsApp device first by scanning the QR code.");
        return;
      }
      if (!queue.ready.length) {
        if (!silent) notify("No pending fee reminders are due today.");
        return;
      }
      setBusy(true);
      setError("");
      try {
        const res = await sendWhatsAppReminderBatch(queue.ready, SESSION_KEY);
        await loadLog();
        notify(
          `WhatsApp reminders processed: ${res.sent} sent, ${res.failed} failed, ${res.skipped} skipped.`,
        );
      } catch (err) {
        setError(err.message);
      } finally {
        setBusy(false);
      }
    },
    [readOnly, status, queue.ready, notify, loadLog],
  );

  // Automatic daily dispatch while Admin/Clerk portal is open & WhatsApp is linked
  useEffect(() => {
    if (readOnly || !autoEnabled || status !== "CONNECTED" || sendingBatch) {
      return;
    }
    if (!queue.ready.length) return;
    const runKey = `${queue.date}:${queue.ready.map((r) => r.dedupeKey).join(",")}`;
    if (autoRunKeyRef.current === runKey) return;
    autoRunKeyRef.current = runKey;
    runDueReminders({ silent: true });
  }, [readOnly, autoEnabled, status, sendingBatch, queue, runDueReminders]);

  async function handleConnect() {
    setBusy(true);
    setError("");
    try {
      const data = await connectWhatsAppDevice(SESSION_KEY);
      setServiceOffline(false);
      setStatus(data?.status || "INITIALIZING");
      if (data?.qrCodeDataUrl) setQrCodeDataUrl(data.qrCodeDataUrl);
      notify("Pairing started. Scan the QR code with WhatsApp.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDisconnect() {
    if (
      !window.confirm(
        "Disconnect this WhatsApp device? Automated fee reminders will pause until you scan the QR code again.",
      )
    ) {
      return;
    }
    setBusy(true);
    setError("");
    try {
      await disconnectWhatsAppDevice(SESSION_KEY);
      setStatus("DISCONNECTED");
      setPhoneNumber("");
      setQrCodeDataUrl("");
      notify("WhatsApp device disconnected.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleTestSend(e) {
    e.preventDefault();
    if (!testPhone.trim()) return;
    setTestSending(true);
    setError("");
    try {
      const res = await sendWhatsAppTestMessage(testPhone.trim(), SESSION_KEY);
      notify(res.message || "Test message sent.");
      setTestPhone("");
    } catch (err) {
      setError(err.message);
    } finally {
      setTestSending(false);
    }
  }

  function toggleAuto(nextVal) {
    setAutoEnabled(nextVal);
    setAutoReminderEnabled(nextVal);
    notify(
      nextVal
        ? "Auto-send enabled: due fee reminders will be sent automatically while connected."
        : "Auto-send paused. You can still send reminders manually.",
    );
  }

  const badgeStyle = {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    fontSize: 12,
    fontWeight: 600,
    padding: "4px 10px",
    borderRadius: 99,
    border: "1px solid var(--border)",
    background:
      status === "CONNECTED"
        ? "rgba(16, 185, 129, 0.14)"
        : status === "QR_READY" || status === "INITIALIZING"
          ? "rgba(245, 158, 11, 0.14)"
          : "var(--surface-2, rgba(148,163,184,0.12))",
    color:
      status === "CONNECTED"
        ? "#059669"
        : status === "QR_READY" || status === "INITIALIZING"
          ? "#d97706"
          : "var(--muted)",
  };

  return (
    <Panel title="WhatsApp Fee Reminder Automation (QR Link)" icon={Smartphone}>
      <div className="padded" style={{ display: "grid", gap: 16 }}>
        <div
          className="actions between"
          style={{ flexWrap: "wrap", gap: 10, alignItems: "center" }}
        >
          <div>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              Connect your personal WhatsApp by scanning a QR code (same setup
              as SwaadSevak, zero API charges). Due reminders are sent 1 day
              after the fee due date and repeat every 5 days until paid.
            </p>
            <small className="muted">
              Service URL: <code>{getWhatsAppServiceUrl()}</code>
            </small>
          </div>
          <span style={badgeStyle}>
            {status === "CONNECTED" ? (
              <>
                <CheckCircle2 size={14} /> Connected
                {phoneNumber ? ` (${phoneNumber})` : ""}
              </>
            ) : status === "QR_READY" ? (
              <>
                <RefreshCw size={14} /> Waiting for QR Scan
              </>
            ) : status === "INITIALIZING" ? (
              <>
                <RefreshCw size={14} /> Initializing...
              </>
            ) : (
              <>
                <AlertCircle size={14} />{" "}
                {serviceOffline ? "Service Offline" : "Not Connected"}
              </>
            )}
          </span>
        </div>

        {error && (
          <div
            style={{
              border: "1px solid rgba(239,68,68,0.4)",
              background: "rgba(239,68,68,0.08)",
              padding: "10px 12px",
              borderRadius: 10,
              fontSize: 13,
              color: "#dc2626",
            }}
          >
            {error}
          </div>
        )}

        {status === "CONNECTED" ? (
          <div style={{ display: "grid", gap: 14 }}>
            <form
              onSubmit={handleTestSend}
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 8,
                alignItems: "flex-end",
              }}
            >
              <div style={{ flex: "1 1 240px" }}>
                <Field label="Send a test WhatsApp message">
                  <input
                    type="tel"
                    placeholder="e.g. 9876543210"
                    value={testPhone}
                    disabled={readOnly || testSending}
                    onChange={(e) => setTestPhone(e.target.value)}
                  />
                </Field>
              </div>
              {!readOnly && (
                <Button
                  type="submit"
                  icon={Send}
                  disabled={testSending || !testPhone.trim()}
                >
                  {testSending ? "Sending..." : "Send Test"}
                </Button>
              )}
              {!readOnly && (
                <Button
                  type="button"
                  icon={Unlink}
                  disabled={busy}
                  onClick={handleDisconnect}
                >
                  Disconnect
                </Button>
              )}
            </form>
          </div>
        ) : (
          <div
            style={{
              display: "grid",
              gap: 12,
              justifyItems: "center",
              padding: 16,
              borderRadius: 12,
              border: "1px solid var(--border)",
            }}
          >
            {status === "QR_READY" && qrCodeDataUrl ? (
              <>
                <div
                  style={{
                    background: "#fff",
                    padding: 10,
                    borderRadius: 12,
                    boxShadow: "0 4px 14px rgba(0,0,0,0.08)",
                  }}
                >
                  <img
                    src={qrCodeDataUrl}
                    alt="WhatsApp Pairing QR Code"
                    style={{ width: 220, height: 220, display: "block" }}
                  />
                </div>
                <div style={{ textAlign: "center", fontSize: 13 }}>
                  <strong>Scan with WhatsApp on your phone</strong>
                  <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                    WhatsApp → Linked Devices → Link a Device
                  </div>
                </div>
                {!readOnly && (
                  <Button
                    type="button"
                    icon={RefreshCw}
                    disabled={busy}
                    onClick={handleConnect}
                  >
                    Refresh QR Code
                  </Button>
                )}
              </>
            ) : (
              <>
                <div style={{ textAlign: "center", maxWidth: 460 }}>
                  <strong style={{ display: "block", marginBottom: 4 }}>
                    Link Admin / Clerk WhatsApp
                  </strong>
                  <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                    Messages will be sent directly from the linked phone number
                    with a safe 6–12 second gap between parents.
                  </p>
                </div>
                {!readOnly && (
                  <Button
                    type="button"
                    kind="primary"
                    icon={Smartphone}
                    disabled={busy || serviceOffline}
                    onClick={handleConnect}
                  >
                    {busy ? "Generating QR..." : "Generate Connection QR"}
                  </Button>
                )}
                {serviceOffline && (
                  <small className="muted" style={{ textAlign: "center" }}>
                    {/localhost|127\.0\.0\.1/i.test(getWhatsAppServiceUrl()) ? (
                      <>
                        Start the local service in terminal:{" "}
                        <code>npm run whatsapp:service</code>
                      </>
                    ) : (
                      <>
                        Ensure <code>ALLOWED_ORIGIN</code> on Render matches{" "}
                        <code>{window.location.origin}</code> (or <code>*</code>).
                      </>
                    )}
                  </small>
                )}
              </>
            )}
          </div>
        )}

        {/* Automated Reminder Queue */}
        <div
          style={{
            borderTop: "1px solid var(--border)",
            paddingTop: 14,
            display: "grid",
            gap: 10,
          }}
        >
          <div
            className="actions between"
            style={{ flexWrap: "wrap", gap: 10, alignItems: "center" }}
          >
            <div>
              <strong style={{ fontSize: 14 }}>
                Due Fee Reminders Today ({queue.date})
              </strong>
              <div className="muted" style={{ fontSize: 12 }}>
                {queue.ready.length} ready to send · {queue.skipped.length}{" "}
                skipped/already sent
              </div>
            </div>
            <div className="actions" style={{ flexWrap: "wrap", gap: 8 }}>
              {!readOnly && (
                <label
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 12,
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={autoEnabled}
                    onChange={(e) => toggleAuto(e.target.checked)}
                  />
                  Auto-send daily while connected
                </label>
              )}
              {!readOnly && (
                <Button
                  type="button"
                  kind="primary"
                  icon={Send}
                  disabled={
                    busy ||
                    sendingBatch ||
                    status !== "CONNECTED" ||
                    queue.ready.length === 0
                  }
                  onClick={() => runDueReminders({ silent: false })}
                >
                  {busy || sendingBatch
                    ? "Sending reminders..."
                    : `Send ${queue.ready.length} Due Reminder(s)`}
                </Button>
              )}
            </div>
          </div>

          {queue.ready.length > 0 && (
            <div style={{ display: "grid", gap: 6, maxHeight: 220, overflowY: "auto" }}>
              {queue.ready.slice(0, 12).map((item) => (
                <div
                  key={item.dedupeKey}
                  style={{
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    padding: "8px 10px",
                    fontSize: 12,
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 8,
                    flexWrap: "wrap",
                  }}
                >
                  <span>
                    <strong>{item.studentName}</strong> ({item.admission}) ·{" "}
                    {item.displayPhone}
                  </span>
                  <span className="muted">
                    Due {item.dueDate} ({item.daysOverdue}d overdue) ·{" "}
                    <strong>{formatINR(item.amountPaise)}</strong>
                  </span>
                </div>
              ))}
            </div>
          )}

          {reminderLog.length > 0 && (
            <div style={{ marginTop: 6 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 12,
                  fontWeight: 600,
                  marginBottom: 6,
                }}
              >
                <Clock size={13} /> Recent Reminder History ({reminderLog.length})
              </div>
              <div style={{ display: "grid", gap: 4, maxHeight: 160, overflowY: "auto" }}>
                {reminderLog.slice(0, 8).map((entry) => (
                  <div
                    key={entry.id}
                    className="muted"
                    style={{
                      fontSize: 12,
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 8,
                      flexWrap: "wrap",
                    }}
                  >
                    <span>
                      {entry.status === "sent" ? "Sent" : "Failed"} ·{" "}
                      <strong>{entry.studentName || entry.phone}</strong> (
                      {entry.dueDate})
                    </span>
                    <span>
                      {new Date(entry.timestamp).toLocaleString("en-IN")}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </Panel>
  );
}
