import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Download,
  IndianRupee,
  MessageSquare,
  Plus,
  Printer,
  RotateCcw,
} from "lucide-react";
import {
  Button,
  EmptyState,
  Field,
  Modal,
  PageHeader,
  Panel,
  SearchBar,
  StatusBadge,
} from "../../shared/components/ui/index.jsx";
import {
  applyLateFeeToInstalment,
  assignStructureToClass,
  collectStudentFee,
  computeDailyFeeSummary,
  computeOutstandingSummary,
  computeStudentFeeAccount,
  logReceiptReprint,
  requestConcession,
  requestReceiptCancellation,
  saveFeeCategory,
  saveFeeStructure,
} from "../../shared/services/clerkFeeService.js";
import { recordClerkExport } from "../../shared/services/clerkOperationsService.js";
import {
  generateFeeReceiptPdf,
  generateFeeReportPdf,
  generateFeeStatementPdf,
} from "../../shared/utils/clerkPdfExport.js";
import { exportToCsv } from "../../shared/utils/exportUtils.js";
import {
  formatINR,
  formatINRAscii,
  paiseToRupeesNumber,
  rupeesToPaise,
} from "../../shared/utils/moneyUtils.js";
import { normalizeParentPhone } from "../../shared/utils/phoneUtils.js";
import { displayDate, today } from "../../shared/utils/dates.js";
import { audit, transaction, uid } from "../../shared/database/database.js";
import { sessionFor } from "../../shared/services/authService.js";
import { currentAcademicYearKey } from "../../shared/components/StudentFeeTracker.jsx";
import { useToast } from "../../shared/context/ToastContext.jsx";
import { WhatsAppAutomationPanel } from "../../shared/components/WhatsAppAutomationPanel.jsx";
import { resolveGuardianPhone } from "../../shared/services/feeReminderService.js";
import { sendWhatsAppDirectMessage } from "../../shared/services/whatsappAutomationService.js";
import { classLabel, sessionLabel } from "../hooks/useClerkWorkspace.js";

export function FeeDashboardPage({ workspace }) {
  const { db, sessionId, can } = workspace;
  const summary = useMemo(
    () => computeOutstandingSummary(db, { sessionId }),
    [db, sessionId],
  );
  const daily = useMemo(() => computeDailyFeeSummary(db, today()), [db]);

  const classChartData = useMemo(() => {
    const map = new Map();
    for (const acc of summary.rows) {
      const label = classLabel(db, acc.student.classId);
      const entry = map.get(label) || {
        name: label,
        collected: 0,
        outstanding: 0,
      };
      entry.collected += paiseToRupeesNumber(acc.netCollectedPaise);
      entry.outstanding += paiseToRupeesNumber(Math.max(0, acc.balancePaise));
      map.set(label, entry);
    }
    return [...map.values()];
  }, [db, summary]);

  return (
    <>
      <PageHeader
        title="Fee Management Dashboard"
        subtitle="Real-time ledger totals computed from immutable assessments, concessions and receipts."
        action={
          can("fees.collect") && (
            <Link
              to={
                workspace.clerkProfile?.designation === "Super Admin"
                  ? "/admin/student-fees"
                  : "/clerk/fees/tracker"
              }
            >
              <Button kind="primary" icon={IndianRupee}>
                Collect Fee
              </Button>
            </Link>
          )
        }
      />

      <section className="clerk-stats-grid">
        <div className="clerk-stat-card">
          <small>Today&apos;s Collection</small>
          <strong>{formatINR(daily.totalPaise)}</strong>
          <small>{daily.transactionCount} transaction(s)</small>
        </div>
        <div className="clerk-stat-card">
          <small>Total Billed (Session)</small>
          <strong>{formatINR(summary.totalBilledPaise)}</strong>
          <small>{summary.rows.length} student ledger(s)</small>
        </div>
        <div className="clerk-stat-card">
          <small>Net Collected</small>
          <strong>{formatINR(summary.totalCollectedPaise)}</strong>
          <small>{summary.paidCount} fully settled account(s)</small>
        </div>
        <div className="clerk-stat-card">
          <small>Total Outstanding</small>
          <strong>{formatINR(summary.totalOutstandingPaise)}</strong>
          <small>{summary.defaulterCount} overdue account(s)</small>
        </div>
        <div className="clerk-stat-card">
          <small>Approved Concessions</small>
          <strong>{formatINR(summary.totalConcessionsPaise)}</strong>
          <small>Approved via Super Admin</small>
        </div>
      </section>

      <div className="clerk-two-col">
        <Panel title="Class-wise Collected vs Outstanding (INR)">
          <div className="padded" style={{ height: 270 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={classChartData}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                <XAxis dataKey="name" fontSize={11} />
                <YAxis fontSize={11} />
                <Tooltip />
                <Bar dataKey="collected" name="Collected (INR)" fill="#0f766e" radius={[4, 4, 0, 0]} />
                <Bar dataKey="outstanding" name="Outstanding (INR)" fill="#d97706" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Recent Receipts & Mode Split">
          <div className="padded" style={{ display: "grid", gap: 10 }}>
            {daily.modeBreakdown.length > 0 && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {daily.modeBreakdown.map((m) => (
                  <span
                    key={m.mode}
                    style={{
                      border: "1px solid var(--border)",
                      borderRadius: 8,
                      padding: "6px 10px",
                      fontSize: 12,
                    }}
                  >
                    {m.mode}: <strong>{formatINR(m.amountPaise)}</strong>
                  </span>
                ))}
              </div>
            )}
            {(db.feeReceipts || []).slice(0, 5).map((r) => {
              const stu = db.students.find((s) => s.id === r.studentId);
              return (
                <div
                  key={r.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    borderBottom: "1px solid var(--border)",
                    paddingBottom: 8,
                  }}
                >
                  <div>
                    <strong>{r.receiptNumber}</strong> · {stu?.name || "Student"}
                    <div className="muted" style={{ fontSize: 12 }}>
                      {r.mode} · {displayDate(r.issuedAt)}
                    </div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <strong>{formatINR(r.amountPaise)}</strong>
                    <div>
                      <StatusBadge status={r.status} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>
      </div>

      <DailyCollectionAndReportsPage workspace={workspace} />
    </>
  );
}

export function CollectFeesPage({ workspace }) {
  const { db, sessionId, isPreview } = workspace;
  const [params] = useSearchParams();
  const { notify } = useToast();

  const [query, setQuery] = useState("");
  const [studentId, setStudentId] = useState(
    params.get("student") || db.students?.[0]?.id || "",
  );
  const [selectedInstIds, setSelectedInstIds] = useState([]);
  const [amountRupees, setAmountRupees] = useState("");
  const [mode, setMode] = useState("UPI");
  const [paymentDate, setPaymentDate] = useState(today());
  const [referenceNumber, setReferenceNumber] = useState("");
  const [remarks, setRemarks] = useState("");
  const [allowAdvance, setAllowAdvance] = useState(false);
  const [paymentKey, setPaymentKey] = useState(() => crypto.randomUUID());
  const [lastReceipt, setLastReceipt] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const matchingStudents = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (db.students || [])
      .filter((s) => s.status !== "Archived")
      .filter(
        (s) =>
          !q ||
          [s.name, s.admission, s.phone, s.guardianName]
            .join(" ")
            .toLowerCase()
            .includes(q),
      );
  }, [db.students, query]);

  const account = useMemo(
    () =>
      studentId
        ? computeStudentFeeAccount(db, studentId, { sessionId })
        : null,
    [db, studentId, sessionId],
  );

  function selectStudent(id) {
    setStudentId(id);
    setSelectedInstIds([]);
    setLastReceipt(null);
    setError("");
    const acc = computeStudentFeeAccount(db, id, { sessionId });
    if (acc && acc.balancePaise > 0) {
      setAmountRupees(String(paiseToRupeesNumber(acc.balancePaise)));
    } else {
      setAmountRupees("");
    }
  }

  function toggleInstalment(inst) {
    setSelectedInstIds((prev) => {
      const next = prev.includes(inst.id)
        ? prev.filter((x) => x !== inst.id)
        : [...prev, inst.id];
      const totalSelected = (account?.instalments || [])
        .filter((i) => next.includes(i.id))
        .reduce((s, i) => s + i.remainingPaise, 0);
      if (totalSelected > 0) {
        setAmountRupees(String(paiseToRupeesNumber(totalSelected)));
      }
      return next;
    });
  }

  async function handleCollect(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const amountPaise = rupeesToPaise(amountRupees);
      const res = await collectStudentFee(studentId, {
        idempotencyKey: paymentKey,
        sessionId,
        amountPaise,
        mode,
        paymentDate,
        referenceNumber,
        remarks,
        allowAdvance,
        instalmentIds: selectedInstIds,
      });
      setLastReceipt(res.receipt);
      setPaymentKey(crypto.randomUUID());
      setAmountRupees("");
      setReferenceNumber("");
      setRemarks("");
      setSelectedInstIds([]);
      notify(`Fee collected · Receipt ${res.receipt.receiptNumber}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Collect Fees & Generate Receipt"
        subtitle="Record partial or full payments in INR (exact integer-paise ledger) and issue sample PDF receipts."
      />

      <div className="clerk-two-col">
        <Panel title="1. Select Student & Fee Instalments">
          <div className="padded" style={{ display: "grid", gap: 12 }}>
            <SearchBar
              value={query}
              onChange={setQuery}
              placeholder="Search student name or admission no"
            />
            <Field label="Student">
              <select
                value={studentId}
                onChange={(e) => selectStudent(e.target.value)}
              >
                {matchingStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.admission}) · {classLabel(db, s.classId)}
                  </option>
                ))}
              </select>
            </Field>

            {account && (
              <>
                <div className="clerk-stats-grid">
                  <div className="clerk-stat-card">
                    <small>Total Billed</small>
                    <strong>{formatINR(account.totalAssessedPaise)}</strong>
                  </div>
                  <div className="clerk-stat-card">
                    <small>Collected + Concessions</small>
                    <strong>
                      {formatINR(
                        account.netCollectedPaise +
                          account.approvedConcessionPaise -
                          account.approvedRefundPaise,
                      )}
                    </strong>
                  </div>
                  <div className="clerk-stat-card">
                    <small>Balance Due</small>
                    <strong>{formatINR(account.balancePaise)}</strong>
                  </div>
                </div>

                <div style={{ display: "grid", gap: 8 }}>
                  <strong>Instalment Breakdown</strong>
                  {account.instalments.map((inst) => (
                    <label
                      key={inst.id}
                      style={{
                        border: "1px solid var(--border)",
                        borderRadius: 8,
                        padding: 10,
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        {inst.remainingPaise > 0 && (
                          <input
                            type="checkbox"
                            checked={selectedInstIds.includes(inst.id)}
                            onChange={() => toggleInstalment(inst)}
                          />
                        )}
                        <span>
                          <strong>{inst.label}</strong>
                          <div className="muted" style={{ fontSize: 12 }}>
                            Due {displayDate(inst.dueDate)} · Total{" "}
                            {formatINR(inst.totalWithLatePaise)}
                          </div>
                        </span>
                      </span>
                      <div style={{ textAlign: "right" }}>
                        <strong>{formatINR(inst.remainingPaise)}</strong>
                        <div>
                          <StatusBadge status={inst.status} />
                        </div>
                      </div>
                    </label>
                  ))}
                </div>
              </>
            )}
          </div>
        </Panel>

        <Panel title="2. Record Fee Payment">
          <form
            className="padded"
            onSubmit={handleCollect}
            style={{ display: "grid", gap: 12 }}
          >
            <Field label="Amount Received (INR) *">
              <input
                required
                type="number"
                step="0.01"
                min="1"
                value={amountRupees}
                onChange={(e) => setAmountRupees(e.target.value)}
                placeholder="e.g. 4200"
              />
            </Field>
            <Field label="Payment Mode *">
              <select value={mode} onChange={(e) => setMode(e.target.value)}>
                <option value="UPI">UPI</option>
                <option value="Cash">Cash</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Card">Card</option>
                <option value="Cheque">Cheque</option>
              </select>
            </Field>
            <Field label="Payment Date">
              <input
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
              />
            </Field>
            <Field
              label={
                mode === "Cash"
                  ? "Counter Slip Reference (optional)"
                  : `Transaction / UTR / Cheque Ref (${mode}) *`
              }
            >
              <input
                required={mode !== "Cash"}
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                placeholder={mode === "Cash" ? "Optional cash ref" : "Enter reference ID"}
              />
            </Field>
            <Field label="Remarks">
              <input
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="e.g. Q2 tuition fee paid"
              />
            </Field>
            <label className="check-label">
              <input
                type="checkbox"
                checked={allowAdvance}
                onChange={(e) => setAllowAdvance(e.target.checked)}
              />
              Allow advance / excess credit payment
            </label>
            {error && <p className="error" role="alert">{error}</p>}
            <Button
              type="submit"
              kind="primary"
              icon={IndianRupee}
              disabled={busy || isPreview || !studentId}
            >
              {busy ? "Recording…" : "Confirm Payment & Issue Receipt"}
            </Button>

            {lastReceipt && (
              <div className="clerk-receipt-box">
                <strong>Receipt Generated: {lastReceipt.receiptNumber}</strong>
                <span>
                  Amount: {formatINR(lastReceipt.amountPaise)} · Mode:{" "}
                  {lastReceipt.mode}
                </span>
                <div className="actions">
                  <Button
                    icon={Download}
                    onClick={() =>
                      generateFeeReceiptPdf({
                        db,
                        receiptId: lastReceipt.id,
                        layout: "a4",
                      })
                    }
                  >
                    Download Receipt (A4)
                  </Button>
                  <Button
                    icon={Printer}
                    onClick={() =>
                      generateFeeReceiptPdf({
                        db,
                        receiptId: lastReceipt.id,
                        layout: "compact",
                      })
                    }
                  >
                    Compact Slip PDF
                  </Button>
                </div>
              </div>
            )}
          </form>
        </Panel>
      </div>
    </>
  );
}

export function FeeAccountsPage({ workspace }) {
  const { db, sessionId } = workspace;
  const [params] = useSearchParams();
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState(
    params.get("student") || db.students?.[0]?.id || "",
  );
  const summary = useMemo(
    () => computeOutstandingSummary(db, { sessionId }),
    [db, sessionId],
  );
  const selected = useMemo(
    () =>
      selectedId
        ? computeStudentFeeAccount(db, selectedId, { sessionId })
        : null,
    [db, selectedId, sessionId],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return summary.rows.filter(
      (r) =>
        !q ||
        [r.student.name, r.student.admission].join(" ").toLowerCase().includes(q),
    );
  }, [summary.rows, search]);

  return (
    <>
      <PageHeader
        title="Student Fee Accounts & Ledgers"
        subtitle="Inspect per-student assessments, approved concessions, payments and net balance."
      />
      <div className="clerk-two-col">
        <Panel title="Student Fee Accounts">
          <div className="padded" style={{ display: "grid", gap: 10 }}>
            <SearchBar
              value={search}
              onChange={setSearch}
              placeholder="Search student"
            />
            {filtered.map((acc) => (
              <button
                key={acc.student.id}
                type="button"
                onClick={() => setSelectedId(acc.student.id)}
                style={{
                  border:
                    selectedId === acc.student.id
                      ? "2px solid var(--accent)"
                      : "1px solid var(--border)",
                  background: "var(--card)",
                  borderRadius: 8,
                  padding: 10,
                  textAlign: "left",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <div>
                  <strong>{acc.student.name}</strong>
                  <div className="muted" style={{ fontSize: 12 }}>
                    {acc.student.admission} · {classLabel(db, acc.student.classId)}
                  </div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <strong>{formatINR(acc.balancePaise)}</strong>
                  <div>
                    <StatusBadge status={acc.accountStatus} />
                  </div>
                </div>
              </button>
            ))}
          </div>
        </Panel>

        <Panel
          title={
            selected ? `Ledger · ${selected.student.name}` : "Select a student"
          }
          action={
            selected && (
              <Button
                icon={Download}
                onClick={() =>
                  generateFeeStatementPdf({
                    db,
                    account: selected,
                    classLabelText: classLabel(db, selected.student.classId),
                    sessionName: sessionLabel(db, selected.sessionId),
                  })
                }
              >
                Statement PDF
              </Button>
            )
          }
        >
          {selected ? (
            <div className="padded" style={{ display: "grid", gap: 12 }}>
              <dl className="admin-details">
                <div><dt>Assessed</dt><dd>{formatINR(selected.totalAssessedPaise)}</dd></div>
                <div><dt>Concessions</dt><dd>{formatINR(selected.approvedConcessionPaise)}</dd></div>
                <div><dt>Collected</dt><dd>{formatINR(selected.netCollectedPaise)}</dd></div>
                <div><dt>Refunds</dt><dd>{formatINR(selected.approvedRefundPaise)}</dd></div>
                <div><dt>Balance Due</dt><dd><strong>{formatINR(selected.balancePaise)}</strong></dd></div>
                <div><dt>Status</dt><dd><StatusBadge status={selected.accountStatus} /></dd></div>
              </dl>
              <strong>Transactions</strong>
              {selected.payments.map((p) => (
                <div
                  key={p.id}
                  style={{
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    padding: 10,
                    display: "flex",
                    justifyContent: "space-between",
                  }}
                >
                  <div>
                    <strong>{p.receiptNumber}</strong> · {p.mode}
                    <div className="muted" style={{ fontSize: 12 }}>
                      {displayDate(p.paymentDate)} · {p.referenceNumber || "—"}
                    </div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <strong>{formatINR(p.amountPaise)}</strong>
                    <div><StatusBadge status={p.status} /></div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="Select a student" body="Choose a student to view full fee ledger." />
          )}
        </Panel>
      </div>
    </>
  );
}

export function FeeStructuresPage({ workspace }) {
  const { db, sessionId, can, isPreview } = workspace;
  const { notify } = useToast();
  const [catOpen, setCatOpen] = useState(false);
  const [strOpen, setStrOpen] = useState(false);
  const [catForm, setCatForm] = useState({ name: "", code: "", description: "" });
  const [strForm, setStrForm] = useState({
    name: "",
    classId: db.classes?.[0]?.id || "",
    tuition: "14400",
    exam: "1200",
    library: "800",
  });

  return (
    <>
      <PageHeader
        title="Fee Categories & Versioned Structures"
        subtitle="Configure fee heads and publish versioned fee plans without changing past receipts."
        action={
          can("fees.configure") &&
          !isPreview && (
            <div className="actions">
              <Button icon={Plus} onClick={() => setCatOpen(true)}>
                New Category
              </Button>
              <Button kind="primary" icon={Plus} onClick={() => setStrOpen(true)}>
                New Structure
              </Button>
            </div>
          )
        }
      />

      <div className="clerk-two-col">
        <Panel title="Fee Categories">
          <div className="padded" style={{ display: "grid", gap: 8 }}>
            {(db.feeCategories || []).map((c) => (
              <div
                key={c.id}
                style={{
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  padding: 10,
                  display: "flex",
                  justifyContent: "space-between",
                }}
              >
                <div>
                  <strong>{c.name}</strong> ({c.code})
                  <div className="muted" style={{ fontSize: 12 }}>
                    {c.description}
                  </div>
                </div>
                <StatusBadge status={c.status} />
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="Active Fee Structures">
          <div className="padded" style={{ display: "grid", gap: 10 }}>
            {(db.feeStructures || []).map((st) => (
              <div
                key={st.id}
                style={{
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                  padding: 12,
                  display: "grid",
                  gap: 6,
                }}
              >
                <div className="actions between">
                  <strong>
                    {st.name} (v{st.version || 1})
                  </strong>
                  <strong>{formatINR(st.totalPaise)}</strong>
                </div>
                <div className="muted" style={{ fontSize: 12 }}>
                  Class: {classLabel(db, st.classId)} · Effective{" "}
                  {displayDate(st.effectiveFrom)}
                </div>
                <div className="actions between">
                  <small className="muted">
                    {(st.items || [])
                      .map((i) => `${i.name}: ${formatINR(i.amountPaise)}`)
                      .join(" · ")}
                  </small>
                  {can("fees.configure") && !isPreview && (
                    <Button
                      onClick={async () => {
                        const cnt = await assignStructureToClass(st.id);
                        notify(`Applied structure to ${cnt} student(s)`);
                      }}
                    >
                      Apply to Class Students
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      {catOpen && (
        <Modal title="Add Fee Category" onClose={() => setCatOpen(false)}>
          <form
            style={{ display: "grid", gap: 10 }}
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await saveFeeCategory(catForm);
                notify("Fee category added");
                setCatOpen(false);
              } catch (err) {
                notify(err.message, true);
              }
            }}
          >
            <Field label="Category Name">
              <input
                required
                value={catForm.name}
                onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
              />
            </Field>
            <Field label="Short Code">
              <input
                required
                value={catForm.code}
                onChange={(e) => setCatForm({ ...catForm, code: e.target.value })}
              />
            </Field>
            <Button type="submit" kind="primary">Save Category</Button>
          </form>
        </Modal>
      )}

      {strOpen && (
        <Modal title="Create Versioned Fee Structure" onClose={() => setStrOpen(false)}>
          <form
            style={{ display: "grid", gap: 10 }}
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await saveFeeStructure({
                  name: strForm.name,
                  classId: strForm.classId,
                  sessionId,
                  items: [
                    { categoryId: "fcat-tuition", name: "Tuition Fee", amountPaise: rupeesToPaise(strForm.tuition) },
                    { categoryId: "fcat-exam", name: "Examination Fee", amountPaise: rupeesToPaise(strForm.exam) },
                    { categoryId: "fcat-library", name: "Library & Labs", amountPaise: rupeesToPaise(strForm.library) },
                  ],
                });
                notify("Fee structure saved");
                setStrOpen(false);
              } catch (err) {
                notify(err.message, true);
              }
            }}
          >
            <Field label="Plan Title">
              <input
                required
                value={strForm.name}
                onChange={(e) => setStrForm({ ...strForm, name: e.target.value })}
                placeholder="e.g. Class IX Annual Fee Plan"
              />
            </Field>
            <Field label="Class & Section">
              <select
                value={strForm.classId}
                onChange={(e) => setStrForm({ ...strForm, classId: e.target.value })}
              >
                {(db.classes || []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {classLabel(db, c.id)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Tuition Amount (INR)">
              <input
                type="number"
                required
                value={strForm.tuition}
                onChange={(e) => setStrForm({ ...strForm, tuition: e.target.value })}
              />
            </Field>
            <Field label="Examination Fee (INR)">
              <input
                type="number"
                required
                value={strForm.exam}
                onChange={(e) => setStrForm({ ...strForm, exam: e.target.value })}
              />
            </Field>
            <Field label="Library & Labs (INR)">
              <input
                type="number"
                required
                value={strForm.library}
                onChange={(e) => setStrForm({ ...strForm, library: e.target.value })}
              />
            </Field>
            <Button type="submit" kind="primary">Save Structure</Button>
          </form>
        </Modal>
      )}
    </>
  );
}

export function FeeInstalmentsPage({ workspace }) {
  const { db, sessionId, can, isPreview } = workspace;
  const { notify } = useToast();
  const [statusFilter, setStatusFilter] = useState("Overdue");
  const [lateTarget, setLateTarget] = useState(null);
  const [lateAmount, setLateAmount] = useState("150");
  const [lateReason, setLateReason] = useState("Late fee penalty per school schedule");

  const summary = useMemo(
    () => computeOutstandingSummary(db, { sessionId }),
    [db, sessionId],
  );
  const items = useMemo(
    () =>
      summary.rows
        .flatMap((acc) =>
          acc.instalments.map((inst) => ({ ...inst, student: acc.student })),
        )
        .filter((i) => !statusFilter || i.status === statusFilter),
    [summary.rows, statusFilter],
  );

  return (
    <>
      <PageHeader
        title="Fee Instalments Tracker"
        subtitle="Monitor quarterly due dates, remaining balances and late fees."
      />
      <Panel title="Instalments by Status">
        <div className="padded" style={{ display: "grid", gap: 12 }}>
          <div className="actions">
            {["", "Overdue", "Partial", "Pending", "Paid"].map((st) => (
              <Button
                key={st || "all"}
                kind={statusFilter === st ? "primary" : undefined}
                onClick={() => setStatusFilter(st)}
              >
                {st || "All"}
              </Button>
            ))}
          </div>
          {items.slice(0, 40).map((i) => (
            <div
              key={i.id}
              style={{
                border: "1px solid var(--border)",
                borderRadius: 8,
                padding: 10,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 8,
              }}
            >
              <div>
                <strong>
                  {i.student.name} ({i.student.admission})
                </strong>{" "}
                · {i.label}
                <div className="muted" style={{ fontSize: 12 }}>
                  Due {displayDate(i.dueDate)} · Remaining{" "}
                  <strong>{formatINR(i.remainingPaise)}</strong>
                </div>
              </div>
              <div className="actions">
                <StatusBadge status={i.status} />
                {can("fees.configure") && !isPreview && i.remainingPaise > 0 && (
                  <Button onClick={() => setLateTarget(i)}>Apply Late Fee</Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Panel>

      {lateTarget && (
        <Modal title="Apply Late Fee" onClose={() => setLateTarget(null)}>
          <form
            style={{ display: "grid", gap: 10 }}
            onSubmit={async (e) => {
              e.preventDefault();
              await applyLateFeeToInstalment(
                lateTarget.id,
                rupeesToPaise(lateAmount),
                lateReason,
              );
              notify("Late fee added to instalment");
              setLateTarget(null);
            }}
          >
            <Field label="Late Fee Amount (INR)">
              <input
                type="number"
                required
                min="1"
                value={lateAmount}
                onChange={(e) => setLateAmount(e.target.value)}
              />
            </Field>
            <Field label="Reason">
              <input
                required
                value={lateReason}
                onChange={(e) => setLateReason(e.target.value)}
              />
            </Field>
            <Button type="submit" kind="primary">Apply Penalty</Button>
          </form>
        </Modal>
      )}
    </>
  );
}

export function OutstandingFeesPage({ workspace }) {
  const { db, sessionId, isPreview } = workspace;
  const { notify } = useToast();
  const [classFilter, setClassFilter] = useState("");
  const [reminderAcc, setReminderAcc] = useState(null);
  const [templateMsg, setTemplateMsg] = useState("");
  const [sendingDirect, setSendingDirect] = useState(false);

  const summary = useMemo(
    () => computeOutstandingSummary(db, { sessionId, classId: classFilter }),
    [db, sessionId, classFilter],
  );
  const dues = summary.rows.filter((r) => r.balancePaise > 0);

  return (
    <>
      <PageHeader
        title="Outstanding Fees & Reminders"
        subtitle={`${dues.length} student account(s) with remaining dues (${formatINR(summary.totalOutstandingPaise)} total).`}
      />
      <WhatsAppAutomationPanel
        db={db}
        sessionId={sessionId}
        readOnly={Boolean(isPreview)}
      />
      <Panel title="Pending & Overdue Accounts">
        <div className="padded" style={{ display: "grid", gap: 12 }}>
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            aria-label="Filter by class"
          >
            <option value="">All classes</option>
            {(db.classes || []).map((c) => (
              <option key={c.id} value={c.id}>
                {classLabel(db, c.id)}
              </option>
            ))}
          </select>

          {dues.map((acc) => {
            const phone = resolveGuardianPhone(db, acc.student);
            return (
              <div
                key={acc.student.id}
                style={{
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                  padding: 12,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 10,
                }}
              >
                <div>
                  <strong>
                    {acc.student.name} ({acc.student.admission})
                  </strong>{" "}
                  · {classLabel(db, acc.student.classId)}
                  <div className="muted" style={{ fontSize: 12 }}>
                    Balance: <strong>{formatINR(acc.balancePaise)}</strong> · Overdue:{" "}
                    {formatINR(acc.overduePaise)} · Contact: {phone.display}
                  </div>
                </div>
                <div className="actions">
                  <StatusBadge status={acc.accountStatus} />
                  {!isPreview && (
                    <Button
                      icon={MessageSquare}
                      onClick={() => {
                        setReminderAcc(acc);
                        setTemplateMsg(
                          `Dear Parent, gentle fee reminder from Mother Teresa Academy for ${acc.student.name} (${acc.student.admission}). Outstanding session balance is ${formatINRAscii(acc.balancePaise)}. Kindly clear dues at the school office.`,
                        );
                      }}
                    >
                      Prepare Reminder
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Panel>

      {reminderAcc && (
        <Modal
          title={`Fee Reminder Template · ${reminderAcc.student.name}`}
          onClose={() => setReminderAcc(null)}
        >
          <div style={{ display: "grid", gap: 10 }}>
            <Field label="Editable Message (User-confirmed WhatsApp / Copy only)">
              <textarea
                rows={4}
                value={templateMsg}
                onChange={(e) => setTemplateMsg(e.target.value)}
              />
            </Field>
            <div className="actions" style={{ flexWrap: "wrap", gap: 8 }}>
              <Button
                onClick={() => {
                  navigator.clipboard?.writeText(templateMsg);
                  notify("Reminder copied to clipboard");
                }}
              >
                Copy Notice Text
              </Button>
              {resolveGuardianPhone(db, reminderAcc.student).whatsappNumber && (
                <Button
                  kind="primary"
                  disabled={sendingDirect}
                  onClick={async () => {
                    const phoneInfo = resolveGuardianPhone(
                      db,
                      reminderAcc.student,
                    );
                    setSendingDirect(true);
                    try {
                      await sendWhatsAppDirectMessage(
                        phoneInfo.whatsappNumber,
                        templateMsg,
                      );
                      notify(
                        `WhatsApp reminder sent to guardian (${phoneInfo.display})`,
                      );
                      setReminderAcc(null);
                    } catch (err) {
                      notify(err.message);
                    } finally {
                      setSendingDirect(false);
                    }
                  }}
                >
                  {sendingDirect ? "Sending..." : "Send via Linked WhatsApp"}
                </Button>
              )}
              {resolveGuardianPhone(db, reminderAcc.student).whatsappUrl && (
                <a
                  className="btn"
                  href={`${resolveGuardianPhone(db, reminderAcc.student).whatsappUrl}?text=${encodeURIComponent(templateMsg)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open WhatsApp Draft
                </a>
              )}
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

export function PaymentsAndReceiptsPage({ workspace, mode = "receipts" }) {
  const { db, can, isPreview } = workspace;
  const { notify } = useToast();
  const [search, setSearch] = useState("");
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState("");

  const receipts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (db.feeReceipts || []).filter((r) => {
      const stu = db.students.find((s) => s.id === r.studentId);
      if (!q) return true;
      return [r.receiptNumber, stu?.name, stu?.admission, r.mode]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [db, search]);

  return (
    <>
      <PageHeader
        title={mode === "payments" ? "Fee Payment History" : "Fee Receipts & Cancellations"}
        subtitle="Download A4/compact PDF receipts, reprint duplicate copies or request Admin cancellation."
      />

      <Panel title="Receipts & Transactions">
        <div className="padded" style={{ display: "grid", gap: 12 }}>
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Search receipt number, student or payment mode"
          />

          {receipts.map((rec) => {
            const stu = db.students.find((s) => s.id === rec.studentId);
            return (
              <div
                key={rec.id}
                style={{
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                  padding: 12,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 10,
                }}
              >
                <div>
                  <strong>
                    {rec.receiptNumber} · {stu?.name || "Student"} ({stu?.admission || "—"})
                  </strong>
                  <div className="muted" style={{ fontSize: 12 }}>
                    {formatINR(rec.amountPaise)} · {rec.mode} · Issued{" "}
                    {displayDate(rec.issuedAt)} · Reprints: {rec.reprintCount || 0}
                  </div>
                </div>
                <div className="actions">
                  <StatusBadge status={rec.status} />
                  {can("fees.receipt.generate") && (
                    <Button
                      icon={Download}
                      onClick={async () => {
                        await logReceiptReprint(rec.id);
                        await generateFeeReceiptPdf({
                          db,
                          receiptId: rec.id,
                          copyType: rec.reprintCount > 0 ? "Duplicate Copy" : "Original Copy",
                        });
                        notify(`Downloaded ${rec.receiptNumber}`);
                      }}
                    >
                      PDF Receipt
                    </Button>
                  )}
                  {can("fees.receipt.cancel.request") &&
                    !isPreview &&
                    rec.status === "Active" && (
                      <Button
                        icon={RotateCcw}
                        onClick={() => {
                          setCancelTarget(rec);
                          setCancelReason("");
                        }}
                      >
                        Request Cancellation
                      </Button>
                    )}
                </div>
              </div>
            );
          })}
        </div>
      </Panel>

      {cancelTarget && (
        <Modal
          title={`Request Cancellation · ${cancelTarget.receiptNumber}`}
          onClose={() => setCancelTarget(null)}
        >
          <form
            style={{ display: "grid", gap: 10 }}
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await requestReceiptCancellation(cancelTarget.id, cancelReason);
                notify("Cancellation request sent to Super Admin Approval Centre");
                setCancelTarget(null);
              } catch (err) {
                notify(err.message, true);
              }
            }}
          >
            <p className="muted">
              Clerks cannot cancel receipts unilaterally. Super Admin approval
              will reverse the receipt in the student ledger while keeping an
              audit record.
            </p>
            <Field label="Reason for Cancellation *">
              <textarea
                required
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="e.g. Incorrect payment mode or duplicate cheque bounce"
              />
            </Field>
            <Button type="submit" kind="primary">
              Submit Cancellation Request
            </Button>
          </form>
        </Modal>
      )}
    </>
  );
}

export function ConcessionsAndRefundsPage({ workspace }) {
  const { db, sessionId, isPreview } = workspace;
  const { notify } = useToast();
  const yearKey = currentAcademicYearKey();
  const [search, setSearch] = useState("");
  const [studentQuery, setStudentQuery] = useState("");
  const [conOpen, setConOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [cForm, setCForm] = useState({
    studentId: "",
    category: "Sibling Discount",
    amount: "",
    reason: "",
  });

  const activeStudents = useMemo(
    () => (db.students || []).filter((s) => s.status !== "Archived"),
    [db.students],
  );

  const matchingStudents = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    if (!q) return activeStudents;
    return activeStudents.filter((s) =>
      [s.name, s.admission, s.studentId, s.phone]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [activeStudents, studentQuery]);

  const concessionRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (db.studentFeePlans || [])
      .filter((p) => Number(p.concessionAmount || 0) > 0)
      .map((p) => {
        const stu = (db.students || []).find((s) => s.id === p.studentId);
        return { plan: p, student: stu };
      })
      .filter(({ plan, student }) => {
        if (!q) return true;
        return [
          student?.name,
          student?.admission,
          student?.studentId,
          plan.concessionReason,
          plan.concessionCategory,
          classLabel(db, student?.classId || plan.classId),
        ]
          .join(" ")
          .toLowerCase()
          .includes(q);
      });
  }, [db, search]);

  const totalDiscount = useMemo(
    () =>
      concessionRows.reduce(
        (sum, r) => sum + Math.max(0, Number(r.plan.concessionAmount || 0)),
        0,
      ),
    [concessionRows],
  );

  const selectedStudentPlan = useMemo(() => {
    if (!cForm.studentId) return null;
    return (
      (db.studentFeePlans || []).find(
        (p) => p.studentId === cForm.studentId && p.yearKey === yearKey,
      ) ||
      (db.studentFeePlans || []).find((p) => p.studentId === cForm.studentId) ||
      null
    );
  }, [db.studentFeePlans, cForm.studentId, yearKey]);

  const previewAnnual = Number(selectedStudentPlan?.annualTotal || 0);
  const previewPaid = Number(selectedStudentPlan?.paidAmount || 0);
  const previewAmount = Math.max(0, Number(cForm.amount || 0));
  const previewPending = Math.max(0, previewAnnual - previewAmount - previewPaid);

  async function handleGrantConcession(e) {
    e.preventDefault();
    if (saving) return;
    if (!cForm.studentId) {
      notify("Select a student.", true);
      return;
    }
    const amt = Math.max(0, Number(cForm.amount || 0));
    if (!amt) {
      notify("Enter a positive concession amount.", true);
      return;
    }
    if (!cForm.reason.trim()) {
      notify("Enter a reason for the concession.", true);
      return;
    }
    setSaving(true);
    try {
      await transaction((draftDb) => {
        const actor = sessionFor(draftDb);
        if (!actor || !["admin", "clerk"].includes(actor.role)) {
          throw new Error("Sign in as Admin or Clerk to grant concessions.");
        }
        const stu = (draftDb.students || []).find((s) => s.id === cForm.studentId);
        if (!stu) throw new Error("Student not found.");
        const now = new Date().toISOString();
        const reasonText = `${cForm.category}: ${cForm.reason.trim()}`;
        const plans = (draftDb.studentFeePlans ||= []);
        const docId = `${stu.id}_${yearKey}`;
        const existing = plans.find(
          (p) => p.id === docId || (p.studentId === stu.id && p.yearKey === yearKey),
        );
        if (existing) {
          const before = structuredClone(existing);
          const annual = Number(existing.annualTotal || Number(existing.monthlyFee || 0) * 12);
          const paid = Number(existing.paidAmount || 0);
          existing.concessionAmount = amt;
          existing.concessionCategory = cForm.category;
          existing.concessionReason = reasonText;
          existing.pendingAmount = Math.max(0, annual - amt - paid);
          existing.updatedAt = now;
          existing.updatedBy = actor.name || actor.role;
          audit(draftDb, actor, "Granted fee concession", "studentFeePlans", existing.id, before, existing, reasonText);
        } else {
          const created = {
            id: docId,
            studentId: stu.id,
            classId: stu.classId || "",
            sessionId: sessionId || draftDb.sessionId || "",
            yearKey,
            monthlyFee: 0,
            annualTotal: 0,
            paidMonths: [],
            paidCount: 0,
            paidAmount: 0,
            concessionAmount: amt,
            concessionCategory: cForm.category,
            concessionReason: reasonText,
            pendingAmount: 0,
            payments: [],
            createdAt: now,
            updatedAt: now,
            updatedBy: actor.name || actor.role,
          };
          plans.unshift(created);
          audit(draftDb, actor, "Granted fee concession", "studentFeePlans", created.id, null, created, reasonText);
        }
        draftDb.feeConcessionRequests ??= [];
        draftDb.feeConcessionRequests.unshift({
          id: `fcon-${uid().slice(0, 8)}`,
          studentId: stu.id,
          name: stu.name,
          category: cForm.category,
          amountPaise: Math.round(amt * 100),
          reason: cForm.reason.trim(),
          status: "Approved",
          approvedAt: today(),
          approvedBy: actor.name || actor.role,
        });
      });
      notify("Concession applied directly to student fees & receipt.");
      setConOpen(false);
      setStudentQuery("");
      setCForm({ studentId: "", category: "Sibling Discount", amount: "", reason: "" });
    } catch (err) {
      notify(err?.message || "Could not apply concession.", true);
    } finally {
      setSaving(false);
    }
  }

  async function handleRemoveConcession(plan) {
    try {
      await transaction((draftDb) => {
        const actor = sessionFor(draftDb);
        if (!actor || !["admin", "clerk"].includes(actor.role)) {
          throw new Error("Admin or Clerk sign-in required.");
        }
        const target = (draftDb.studentFeePlans || []).find((p) => p.id === plan.id);
        if (!target) return;
        const before = structuredClone(target);
        const annual = Number(target.annualTotal || Number(target.monthlyFee || 0) * 12);
        const paid = Number(target.paidAmount || 0);
        target.concessionAmount = 0;
        target.concessionCategory = "";
        target.concessionReason = "";
        target.pendingAmount = Math.max(0, annual - paid);
        target.updatedAt = new Date().toISOString();
        audit(draftDb, actor, "Removed fee concession", "studentFeePlans", target.id, before, target);
      });
      notify("Concession removed");
    } catch (err) {
      notify(err?.message || "Could not remove concession.", true);
    }
  }

  return (
    <>
      <PageHeader
        title="Fee Concessions"
        subtitle="Grant direct fee discounts with a reason — instantly deducted from student pending fees and shown on receipts."
        action={
          !isPreview && (
            <Button
              kind="primary"
              icon={Plus}
              onClick={() => {
                setStudentQuery("");
                setCForm({
                  studentId: activeStudents[0]?.id || "",
                  category: "Sibling Discount",
                  amount: "",
                  reason: "",
                });
                setConOpen(true);
              }}
            >
              Grant Concession
            </Button>
          )
        }
      />

      <section className="clerk-stats-grid" aria-label="Concession metrics">
        <div className="clerk-stat-card">
          <span className="muted" style={{ fontSize: 12 }}>Students with Concession</span>
          <strong>{concessionRows.length}</strong>
          <small>Active direct discounts</small>
        </div>
        <div className="clerk-stat-card">
          <span className="muted" style={{ fontSize: 12 }}>Total Discount Granted</span>
          <strong style={{ color: "#2563eb" }}>
            {formatINR(Math.round(totalDiscount * 100))}
          </strong>
          <small>Deducted from pending balances</small>
        </div>
      </section>

      <Panel title={`Granted Concessions (${concessionRows.length})`}>
        <div className="padded" style={{ display: "grid", gap: 12 }}>
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Search student name, admission no., category or reason"
          />

          {concessionRows.map(({ plan, student }) => (
            <div
              key={plan.id}
              style={{
                border: "1px solid var(--border)",
                borderRadius: 10,
                padding: "12px 14px",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 10,
              }}
            >
              <div style={{ display: "grid", gap: 3 }}>
                <strong>
                  {student?.name || "Student"}{" "}
                  <small className="muted">
                    ({student?.admission || student?.studentId || "—"}) ·{" "}
                    {classLabel(db, student?.classId || plan.classId)}
                  </small>
                </strong>
                <div className="muted" style={{ fontSize: 12.5 }}>
                  {plan.concessionReason || plan.concessionCategory || "Fee discount"}
                </div>
                <div className="muted" style={{ fontSize: 12 }}>
                  Annual Fee: {formatINR(Math.round(Number(plan.annualTotal || 0) * 100))} · Pending after discount:{" "}
                  <strong>{formatINR(Math.round(Number(plan.pendingAmount || 0) * 100))}</strong>
                </div>
              </div>
              <div className="actions" style={{ gap: 8 }}>
                <StatusBadge tone="green">
                  −{formatINR(Math.round(Number(plan.concessionAmount || 0) * 100))}
                </StatusBadge>
                {!isPreview && (
                  <Button
                    type="button"
                    onClick={() => handleRemoveConcession(plan)}
                  >
                    Remove
                  </Button>
                )}
              </div>
            </div>
          ))}

          {!concessionRows.length && (
            <EmptyState
              title="No concessions granted yet"
              body="Click Grant Concession above to directly discount a student's fee with a reason."
            />
          )}
        </div>
      </Panel>

      {conOpen && (
        <Modal
          title="Grant Direct Fee Concession"
          onClose={() => {
            if (!saving) setConOpen(false);
          }}
        >
          <form style={{ display: "grid", gap: 12 }} onSubmit={handleGrantConcession}>
            <Field label="Search Student">
              <SearchBar
                value={studentQuery}
                onChange={(val) => {
                  setStudentQuery(val);
                  const q = val.trim().toLowerCase();
                  const first = activeStudents.find(
                    (s) =>
                      !q ||
                      [s.name, s.admission, s.studentId, s.phone]
                        .join(" ")
                        .toLowerCase()
                        .includes(q),
                  );
                  if (first) setCForm((prev) => ({ ...prev, studentId: first.id }));
                }}
                placeholder="Search by name, admission no., or phone"
              />
            </Field>
            <Field label="Select Student" required>
              <select
                required
                value={cForm.studentId}
                onChange={(e) => setCForm({ ...cForm, studentId: e.target.value })}
              >
                {matchingStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.admission || s.studentId || "—"}) · {classLabel(db, s.classId)}
                  </option>
                ))}
                {!matchingStudents.length && (
                  <option value="">No matching students</option>
                )}
              </select>
            </Field>
            <div className="clerk-form-grid">
              <Field label="Concession Category">
                <select
                  value={cForm.category}
                  onChange={(e) => setCForm({ ...cForm, category: e.target.value })}
                >
                  <option>Sibling Discount</option>
                  <option>Merit Scholarship</option>
                  <option>Staff Ward Waiver</option>
                  <option>Financial Hardship Relief</option>
                  <option>Other</option>
                </select>
              </Field>
              <Field label="Discount Amount (₹)" required>
                <input
                  type="number"
                  required
                  min="1"
                  value={cForm.amount}
                  onChange={(e) => setCForm({ ...cForm, amount: e.target.value })}
                  placeholder="e.g. 2000"
                />
              </Field>
            </div>
            <Field label="Reason for Concession" required>
              <textarea
                required
                rows={2}
                value={cForm.reason}
                onChange={(e) => setCForm({ ...cForm, reason: e.target.value })}
                placeholder="Explain clearly why this concession is being granted..."
              />
            </Field>
            <div
              style={{
                padding: "10px 12px",
                borderRadius: 10,
                background: "var(--soft)",
                border: "1px solid var(--border)",
                display: "grid",
                gridTemplateColumns: "repeat(3, 1fr)",
                gap: 8,
                textAlign: "center",
                fontSize: 12.5,
              }}
            >
              <div>
                <small className="muted">Annual Fee</small>
                <div><strong>{formatINR(Math.round(previewAnnual * 100))}</strong></div>
              </div>
              <div>
                <small className="muted">Discount</small>
                <div style={{ color: "#2563eb" }}>
                  <strong>−{formatINR(Math.round(previewAmount * 100))}</strong>
                </div>
              </div>
              <div>
                <small className="muted">New Pending</small>
                <div style={{ color: previewPending > 0 ? "#dc2626" : "#15803d" }}>
                  <strong>{formatINR(Math.round(previewPending * 100))}</strong>
                </div>
              </div>
            </div>
            <div className="actions" style={{ justifyContent: "flex-end" }}>
              <Button type="button" disabled={saving} onClick={() => setConOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" kind="primary" disabled={saving}>
                {saving ? "Applying…" : "Apply Concession"}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

export function DailyCollectionAndReportsPage({ workspace, isReportHub = false }) {
  const { db, sessionId } = workspace;
  const { notify } = useToast();
  const [date, setDate] = useState(today());
  const [search, setSearch] = useState("");
  const daily = useMemo(() => computeDailyFeeSummary(db, date), [db, date]);
  const summary = useMemo(
    () => computeOutstandingSummary(db, { sessionId }),
    [db, sessionId],
  );
  const visiblePayments = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return daily.payments;
    return daily.payments.filter((p) => {
      const s = (db.students || []).find((x) => x.id === p.studentId);
      return [
        p.receiptNumber,
        s?.name,
        s?.admission,
        classLabel(db, s?.classId),
        p.mode,
        p.referenceNumber,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [daily.payments, db, search]);

  async function downloadPdf(kind) {
    await Promise.resolve(recordClerkExport(`Fee-${kind}`, "PDF")).catch(() => {});
    if (kind === "daily") {
      await generateFeeReportPdf({
        db,
        title: `DAILY FEE COLLECTION REGISTER (${displayDate(date)})`,
        subtitle: `Transactions: ${daily.transactionCount} · Total: ${formatINRAscii(daily.totalPaise)}`,
        headers: ["Receipt No", "Student", "Class", "Mode", "Reference", "Amount"],
        rows: daily.payments.map((p) => {
          const s = db.students.find((x) => x.id === p.studentId);
          return [
            p.receiptNumber,
            s?.name || "—",
            classLabel(db, s?.classId),
            p.mode,
            p.referenceNumber || "—",
            formatINRAscii(p.amountPaise),
          ];
        }),
      });
    } else {
      await generateFeeReportPdf({
        db,
        title: "CONSOLIDATED OUTSTANDING FEES REPORT",
        subtitle: `Total Billed: ${formatINRAscii(summary.totalBilledPaise)} · Collected: ${formatINRAscii(summary.totalCollectedPaise)} · Due: ${formatINRAscii(summary.totalOutstandingPaise)}`,
        headers: ["Adm No", "Student", "Class", "Assessed", "Collected", "Balance", "Status"],
        rows: summary.rows.map((r) => [
          r.student.admission,
          r.student.name,
          classLabel(db, r.student.classId),
          formatINRAscii(r.totalAssessedPaise),
          formatINRAscii(r.netCollectedPaise),
          formatINRAscii(r.balancePaise),
          r.accountStatus,
        ]),
      });
    }
    notify("Report PDF downloaded");
  }

  return (
    <>
      <PageHeader
        title={isReportHub ? "Fee Reports & Exports" : "Daily Fee Collection Register"}
        subtitle="Reconcile end-of-day cash/UPI/bank totals and download official reports."
        action={
          <div className="actions">
            <Button icon={Download} onClick={() => downloadPdf("daily")}>
              Daily Collection PDF
            </Button>
            <Button kind="primary" icon={Download} onClick={() => downloadPdf("consolidated")}>
              Outstanding Summary PDF
            </Button>
          </div>
        }
      />

      {isReportHub && (
        <section className="clerk-stats-grid">
          <div className="clerk-stat-card">
            <small>Total Billed (Session)</small>
            <strong>{formatINR(summary.totalBilledPaise)}</strong>
            <small>{summary.rows.length} student account(s)</small>
          </div>
          <div className="clerk-stat-card">
            <small>Total Collected</small>
            <strong style={{ color: "#15803d" }}>
              {formatINR(summary.totalCollectedPaise)}
            </strong>
            <small>All completed receipts</small>
          </div>
          <div className="clerk-stat-card">
            <small>Total Outstanding</small>
            <strong style={{ color: "#b91c1c" }}>
              {formatINR(summary.totalOutstandingPaise)}
            </strong>
            <small>Pending balance across classes</small>
          </div>
          <div className="clerk-stat-card">
            <small>Pending Accounts</small>
            <strong>
              {summary.rows.filter((r) => r.balancePaise > 0).length}
            </strong>
            <small>Students with dues remaining</small>
          </div>
        </section>
      )}

      <Panel title={`Collection Register · ${displayDate(date)}`}>
        <div className="padded" style={{ display: "grid", gap: 14 }}>
          <div className="actions between" style={{ flexWrap: "wrap", gap: 10 }}>
            <div className="actions" style={{ flexWrap: "wrap", gap: 10 }}>
              <Field label="Select Collection Date">
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </Field>
              <Field label="Search receipt or student">
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Name, receipt no., class, mode..."
                />
              </Field>
            </div>
            <Button
              onClick={async () => {
                await Promise.resolve(
                  recordClerkExport("Fee-Consolidated-CSV", "CSV"),
                ).catch(() => {});
                exportToCsv(
                  "fee-ledger-report",
                  ["Adm No", "Student", "Class", "Assessed INR", "Collected INR", "Balance INR", "Status"],
                  summary.rows.map((r) => [
                    r.student.admission,
                    r.student.name,
                    classLabel(db, r.student.classId),
                    paiseToRupeesNumber(r.totalAssessedPaise),
                    paiseToRupeesNumber(r.netCollectedPaise),
                    paiseToRupeesNumber(r.balancePaise),
                    r.accountStatus,
                  ]),
                );
                notify("Fee report CSV exported");
              }}
            >
              Export Ledger CSV
            </Button>
          </div>

          <div className="clerk-stats-grid">
            <div className="clerk-stat-card">
              <small>Selected Date Total</small>
              <strong>{formatINR(daily.totalPaise)}</strong>
              <small>{daily.transactionCount} receipt(s)</small>
            </div>
            {daily.modeBreakdown.map((m) => (
              <div key={m.mode} className="clerk-stat-card">
                <small>{m.mode} Total</small>
                <strong>{formatINR(m.amountPaise)}</strong>
              </div>
            ))}
          </div>

          {visiblePayments.length ? (
            <div className="table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Receipt No</th>
                    <th>Student</th>
                    <th>Class</th>
                    <th>Mode</th>
                    <th>Reference / UTR</th>
                    <th style={{ textAlign: "right" }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {visiblePayments.map((p) => {
                    const stu = db.students.find((s) => s.id === p.studentId);
                    return (
                      <tr key={p.id}>
                        <td>
                          <strong>{p.receiptNumber}</strong>
                        </td>
                        <td>{stu?.name || "Student"}</td>
                        <td>{classLabel(db, stu?.classId)}</td>
                        <td>
                          <StatusBadge status={p.mode || "Offline"} />
                        </td>
                        <td>{p.referenceNumber || "—"}</td>
                        <td style={{ textAlign: "right" }}>
                          <strong>{formatINR(p.amountPaise)}</strong>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              title="No fee collections on this date"
              detail={`No completed payments matched for ${displayDate(date)}.`}
            />
          )}
        </div>
      </Panel>
    </>
  );
}
