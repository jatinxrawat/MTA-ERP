import { useState } from "react";
import { Button, Field, Panel } from "./ui/index.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { monthKey } from "../utils/dates.js";
import { saveSalarySettings } from "../services/adminService.js";

export default function SalarySettings({ db }) {
  const [id, setId] = useState("");
  const [month, setMonth] = useState(monthKey);
  const [busy, setBusy] = useState(false);
  const { notify } = useToast();
  const settings = db.teacherSalarySettings.find((s) => s.teacherId === id);
  const exception = db.teacherLeaveExceptions.find(
    (e) => e.teacherId === id && e.monthKey === month,
  );
  async function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    try {
      await saveSalarySettings(id, { ...values, monthKey: month });
      notify("Salary and leave settings saved");
    } catch (error) {
      notify(error.message, true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel title="Teacher salary and paid leave">
      <form className="padded form-grid" onSubmit={submit}>
        <Field label="Teacher">
          <select
            aria-label="Teacher"
            required
            value={id}
            onChange={(e) => setId(e.target.value)}
          >
            <option value="">Select a teacher</option>
            {db.teachers
              .filter((t) => t.status !== "Archived")
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.employeeId})
                </option>
              ))}
          </select>
        </Field>
        {id && (
          <>
            <Field label="Monthly salary (INR)" key={id + "salary"}>
              <input
                name="monthlySalary"
                type="number"
                min="0.01"
                step="0.01"
                required
                defaultValue={settings?.monthlySalary ?? ""}
              />
            </Field>
            <Field label="Paid leave per month (days)" key={id + "days"}>
              <input
                name="paidLeaveAllowance"
                type="number"
                min="0"
                step="0.5"
                required
                defaultValue={settings?.paidLeaveAllowance ?? 0}
              />
            </Field>
            <Field label="Unpaid deduction per day (INR)" key={id + "rate"}>
              <input
                name="unpaidLeaveRate"
                type="number"
                min="0"
                step="0.01"
                required
                defaultValue={settings?.unpaidLeaveRate ?? 0}
              />
            </Field>
            <Field label="Exception month">
              <input
                type="month"
                required
                value={month}
                onChange={(e) => setMonth(e.target.value)}
              />
            </Field>
            <Field
              label="Extra paid leave for this month (days)"
              key={id + month}
            >
              <input
                name="extraPaidLeave"
                type="number"
                min="0"
                step="0.5"
                required
                defaultValue={exception?.extraPaidLeave ?? 0}
              />
            </Field>
            <p className="muted span2">
              Only the extra leave applies to the selected month. Monthly
              payroll overrides take priority over defaults. Finalized payslips
              stay unchanged.
            </p>
            <Button type="submit" kind="primary" disabled={busy}>
              Save salary settings
            </Button>
          </>
        )}
      </form>
    </Panel>
  );
}
