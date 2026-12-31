import { readEnv } from "../../shared/utils/env.js";
import { manualDeduction } from "../../shared/services/teacherPayroll.js";
import { useState } from "react";
import { Check, Copy, Plus, ChevronLeft } from "lucide-react";
import { ClassFormModal } from "./ClassFormModal.jsx";
import { Button, Field, Modal } from "../../shared/components/ui/index.jsx";
import { today, days } from "../../shared/utils/dates.js";
import { DEFAULT_SECTIONS } from "../../shared/database/defaults.js";
import { uploadFiles, uploadImage } from "../../shared/services/fileService.js";
import { ImageCropModal } from "../../shared/components/ImageCropModal.jsx";
import { isFirebaseConfigured } from "../../config/firebase/index.js";
import {
  CLERK_PERMISSION_LABELS,
  DEFAULT_CLERK_PERMISSIONS,
} from "../../shared/constants/permissions.js";
import {
  forms,
  registration,
  roleFor,
  recordLabel,
  permissionOptions,
  teachingPermissions,
  createLabels,
  collections,
} from "../catalog.js";
import {
  registerPerson,
  editPerson,
  saveRecord,
  assignMany,
} from "../../shared/services/adminService.js";
import { StudentCredentialsSuccessModal } from "../../shared/components/StudentCredentialsSuccessModal.jsx";
import { useToast } from "../../shared/context/ToastContext.jsx";

export function FieldEditor({ spec, form, set, db, role }) {
  const [uploadGroup] = useState(() => crypto.randomUUID());
  const [cropFile, setCropFile] = useState(null);
  const { key, label, type, required } = spec,
    currency = ["monthlySalary", "basic", "unpaidLeaveRate", "allowances", "deduction"].includes(key),
    leaveDays = ["paidLeaveAllowance", "extraPaidLeave", "paidDays", "workingDays"].includes(key),
    val = form[key] ?? "",
    props = {
      name: key,
      "aria-label": label,
      required: required || (role==="teacher" && key==="email" && readEnv("VITE_FIREBASE_USE_FUNCTIONS")==="true"),
      value: val,
      onChange: (e) => set(key, e.target.value),
    };
  const [query, setQuery] = useState(""),
    [uploading, setUploading] = useState(false),
    { notify } = useToast();
  if (typeof type === "string" && type.startsWith("@")) {
    const table = type.slice(1);
    const sourceRows =
      table === "sections"
        ? [
            ...(db.sections || []),
            ...DEFAULT_SECTIONS.filter(
              (ds) => !(db.sections || []).some((s) => s.id === ds.id),
            ),
          ].sort((a, b) =>
            String(a.name || "").localeCompare(String(b.name || "")),
          )
        : db[table];
    const nonArchived = sourceRows.filter(
      (r) => r.status !== "Archived" || r.id === val,
    );
    const sessionMatched =
      table === "classes" && form.sessionId
        ? nonArchived.filter(
            (r) => !r.sessionId || r.sessionId === form.sessionId,
          )
        : nonArchived;
    const rows =
      table === "classes" && sessionMatched.length === 0
        ? nonArchived
        : sessionMatched;
    const options = rows.filter(
      (r) =>
        r.id === val ||
        recordLabel(db, table, r).toLowerCase().includes(query.toLowerCase()),
    );
    if (table === "classes") {
      options.sort((a, b) =>
        recordLabel(db, table, a).localeCompare(
          recordLabel(db, table, b),
          undefined,
          { numeric: true, sensitivity: "base" },
        ),
      );
    }
    return (
      <div className="field">
        {rows.length > 12 && (
          <input
            aria-label={"Find " + label}
            placeholder={"Find " + label.toLowerCase()}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        )}
        <Field label={label} required={Boolean(required)}>
          <select
            {...props}
            required={
              required &&
              !(
                ["Break", "Free"].includes(form.kind) &&
                ["classId", "subjectId"].includes(key)
              )
            }
          >
            <option value="">Select {label.toLowerCase()}</option>
            {options.map((r) => (
              <option key={r.id} value={r.id}>
                {recordLabel(db, table, r)}
              </option>
            ))}
          </select>
        </Field>
      </div>
    );
  }
  if (["classChoices", "subjectChoices"].includes(type)) {
    const table = type === "classChoices" ? "classes" : "subjects";
    const rows = db[table].filter(
      (r) =>
        r.status !== "Archived" &&
        (type === "classChoices" || r.optional) &&
        (!r.classIds?.length || r.classIds.includes(form.classId)),
    );
    return (
      <fieldset className="field span2">
        <legend>{label}</legend>
        <div className="permission-grid">
          {rows.map((r) => (
            <label key={r.id} className="check-label">
              <input
                type="checkbox"
                checked={(val || []).includes(r.id)}
                onChange={(e) =>
                  set(
                    key,
                    e.target.checked
                      ? [...(val || []), r.id]
                      : val.filter((id) => id !== r.id),
                  )
                }
              />
              {recordLabel(db, table, r)}
            </label>
          ))}
        </div>
        {!rows.length && (
          <small>No elective subjects configured for this class.</small>
        )}
      </fieldset>
    );
  }
  if (type === "workweek") {
    const selected = Array.isArray(val) ? val : [1, 2, 3, 4, 5, 6];
    return (
      <fieldset className="field span2">
        <legend>{label}</legend>
        <div className="permission-grid">
          {days.map((day, i) => (
            <label className="check-label" key={day}>
              <input
                type="checkbox"
                checked={selected.includes(i)}
                onChange={(e) =>
                  set(
                    key,
                    e.target.checked
                      ? [...selected, i]
                      : selected.filter((d) => d !== i),
                  )
                }
              />
              {day}
            </label>
          ))}
        </div>
      </fieldset>
    );
  }
  if (type === "departments")
    return (
      <Field label={label}>
        <select {...props}>
          <option value="">Choose department (optional)</option>
          {[
            ...new Set(db.teachers.map((t) => t.department).filter(Boolean)),
          ].map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
      </Field>
    );
  if (type === "teachersMultiple")
    return (
      <fieldset className="field span2">
        <legend>{label}</legend>
        <div className="permission-grid">
          {db.teachers
            .filter((t) => t.status !== "Archived")
            .map((t) => (
              <label className="check-label" key={t.id}>
                <input
                  type="checkbox"
                  checked={(val || []).includes(t.id)}
                  onChange={(e) =>
                    set(
                      key,
                      e.target.checked
                        ? [...(val || []), t.id]
                        : val.filter((id) => id !== t.id),
                    )
                  }
                />
                {t.name}
              </label>
            ))}
        </div>
      </fieldset>
    );
  if (type === "permissions") {
    const list = role === "teacher" ? teachingPermissions : permissionOptions;
    return (
      <fieldset className="field span2">
        <legend>{label}</legend>
        {role === "clerk" && (
          <div className="actions" style={{ marginBottom: 8 }}>
            <Button
              type="button"
              onClick={() => set(key, [...DEFAULT_CLERK_PERMISSIONS])}
            >
              Default clerk set
            </Button>
            <Button type="button" onClick={() => set(key, [...list])}>
              Select all
            </Button>
            <Button type="button" onClick={() => set(key, [])}>
              Clear
            </Button>
          </div>
        )}
        <div className="permission-grid">
          {list.map((p) => (
            <label className="check-label" key={p} title={p}>
              <input
                type="checkbox"
                checked={(val || []).includes(p)}
                onChange={(e) =>
                  set(
                    key,
                    e.target.checked
                      ? [...(val || []), p]
                      : val.filter((x) => x !== p),
                  )
                }
              />
              {role === "teacher" ? p : CLERK_PERMISSION_LABELS[p] || p}
            </label>
          ))}
        </div>
      </fieldset>
    );
  }
  if (type === "components" || type === "bands") {
    const bands = type === "bands",
      keys = bands ? ["grade", "min", "max"] : ["name", "maxMarks"];
    const rows = val || [];
    return (
      <fieldset className="field span2">
        <legend>{label}</legend>
        {rows.map((row, i) => (
          <div className="component-inputs" key={i}>
            {keys.map((k, j) => (
              <input
                key={k}
                aria-label={k + " " + (i + 1)}
                placeholder={k}
                type={j ? "number" : "text"}
                min="0"
                required
                value={row[k] ?? ""}
                onChange={(e) =>
                  set(
                    key,
                    rows.map((r, n) =>
                      i === n
                        ? {
                            ...r,
                            [k]: j ? Number(e.target.value) : e.target.value,
                          }
                        : r,
                    ),
                  )
                }
              />
            ))}
            <Button
              aria-label={"Remove row " + (i + 1)}
              onClick={() =>
                set(
                  key,
                  rows.filter((_, n) => n !== i),
                )
              }
            >
              ×
            </Button>
          </div>
        ))}
        <Button icon={Plus} onClick={() => set(key, [...rows, {}])}>
          Add {bands ? "grade band" : "component"}
        </Button>
      </fieldset>
    );
  }
  if (type === "yesno") {
    const current =
      String(val || "No").toLowerCase() === "yes" ? "Yes" : "No";
    return (
      <fieldset className="wide-field">
        <legend>{label}</legend>
        <div className="actions" style={{ gap: 16 }}>
          {["Yes", "No"].map((opt) => (
            <label className="check-label" key={opt}>
              <input
                type="checkbox"
                checked={current === opt}
                onChange={() => set(key, opt)}
              />
              {opt}
            </label>
          ))}
        </div>
      </fieldset>
    );
  }
  if (type === "checkbox")
    return (
      <label className="check-label">
        <input
          type="checkbox"
          checked={!!val}
          onChange={(e) => set(key, e.target.checked)}
        />
        {label}
      </label>
    );
  if (type === "photo" || type === "files")
    return (
      <>
        <Field label={label} required={Boolean(required)}>
          <input
            type="file"
            disabled={uploading}
            accept={type === "photo" ? "image/*" : undefined}
            multiple={type === "files"}
            onChange={async (e) => {
              const files = [...e.target.files];
              e.target.value = "";
              if (!files.length) return;
              if (type === "photo") {
                if (!files[0].type.startsWith("image/")) {
                  notify("Select a valid image photograph.", true);
                  return;
                }
                setCropFile(files[0]);
                return;
              }
              setUploading(true);
              try {
                const uploaded = await uploadFiles(files, {
                  folder: "mta-erp/admin", kind:"office", recordId:form.id || uploadGroup,
                });
                set(key, uploaded);
              } catch (err) {
                notify(err.message, true);
              } finally {
                setUploading(false);
              }
            }}
          />
        </Field>
        {type === "photo" && cropFile && (
          <ImageCropModal
            file={cropFile}
            title={`Crop ${label}`}
            busy={uploading}
            onCancel={() => setCropFile(null)}
            onConfirm={async ({ file: croppedFile, dataUrl }) => {
              setUploading(true);
              try {
                if (
                  isFirebaseConfigured() &&
                  readEnv("VITE_FIREBASE_USE_FUNCTIONS") === "true"
                ) {
                  const uploaded = await uploadImage(croppedFile, {
                    folder: "mta-erp/profiles",
                    kind: "office",
                    recordId: form.id || uploadGroup,
                  });
                  set(key, uploaded.secureUrl || uploaded.url);
                  notify("Photograph cropped & uploaded");
                } else {
                  set(key, dataUrl);
                  notify("Photograph cropped & compressed");
                }
                setCropFile(null);
              } catch (err) {
                notify(err.message, true);
              } finally {
                setUploading(false);
              }
            }}
          />
        )}
      </>
    );
  return (
    <Field
      label={label}
      wide={type === "textarea"}
      required={Boolean(props.required)}
    >
      {Array.isArray(type) ? (
        <select {...props}>
          {type.map((v) => (
            <option key={v} value={v}>
              {v || "Select"}
            </option>
          ))}
        </select>
      ) : type === "weekday" ? (
        <select {...props}>
          {days.slice(1).map((d, i) => (
            <option key={d} value={i + 1}>
              {d}
            </option>
          ))}
        </select>
      ) : type === "textarea" ? (
        <textarea {...props} rows="3" />
      ) : type === "className" ? (
        <>
          <input
            {...props}
            type="text"
            list={`roman-numerals-${key}`}
            autoComplete="off"
          />
          <datalist id={`roman-numerals-${key}`}>
            {["I","II","III","IV","V","VI","VII","VIII","IX","X","XI","XII"].map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>
        </>
      ) : (
        <input
          type={type}
          {...props}
          min={["monthlySalary", "basic"].includes(key) ? 0.01 : type === "number" ? 0 : undefined}
          step={leaveDays ? 0.5 : currency ? 0.01 : undefined}
          minLength={type === "password" ? 6 : undefined}
          autoComplete={type === "password" ? "new-password" : "off"}
        />
      )}
    </Field>
  );
}
function defaults(fields, sessionId) {
  const out = { sessionId };
  for (const { key, type, required } of fields) {
    if (Array.isArray(type)) out[key] = type[0];
    if (type === "yesno") out[key] = "No";
    if (type === "date" && required) out[key] = today();
    if (type === "weekday") out[key] = "1";
    if (type === "workweek") out[key] = [1, 2, 3, 4, 5, 6];
    if (type === "components") out[key] = [{ name: "Theory", maxMarks: 100 }];
    if (type === "bands")
      out[key] = [
        { grade: "A", min: 75, max: 100 },
        { grade: "B", min: 50, max: 74 },
        { grade: "C", min: 0, max: 49 },
      ];
  }
  return out;
}
export function Credentials({ data, onClose, onViewProfile, onRegisterAnother }) {
  const { notify } = useToast();
  if (data?.role === "student" && data?.studentId) {
    return (
      <StudentCredentialsSuccessModal
        data={data}
        onClose={onClose}
        onViewProfile={onViewProfile}
        onRegisterAnother={onRegisterAnother}
      />
    );
  }
  return (
    <Modal title="Account credentials" onClose={onClose}>
      <p>Copy these temporary credentials before closing this dialog.</p>
      {[
        ["Login ID", data.loginId],
        ["Temporary password", data.temporaryPassword],
      ].map(([label, v]) => (
        <div className="credential-line" key={label}>
          <div>
            <small>{label}</small>
            <strong>{v}</strong>
          </div>
          <Button
            icon={Copy}
            aria-label={"Copy " + label}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(v);
                notify(label + " copied");
              } catch {
                notify("Select and copy the value manually.", true);
              }
            }}
          >
            Copy
          </Button>
        </div>
      ))}
      <p className="muted">{data.role} · School account authentication</p>
      <Button kind="primary" onClick={onClose}>
        Done
      </Button>
    </Modal>
  );
}
export function RecordForm({ page, db, sessionId, row, onClose, onSaved }) {
  if (page === "classes") {
    return <ClassFormModal {...{ db, sessionId, row, onClose, onSaved }} />;
  }
  return <GenericRecordForm {...{ page, db, sessionId, row, onClose, onSaved }} />;
}

function GenericRecordForm({ page, db, sessionId, row, onClose, onSaved }) {
  const person = roleFor[page],
    type = collections[page];
  const steps = person
    ? row
      ? registration[page].filter(
          ([label]) =>
            !["Login account", "Academic responsibilities"].includes(label),
        )
      : registration[page].filter(
          ([label]) =>
            !db.clerkPermissions || label !== "Academic responsibilities",
        )
    : [[createLabels[page], forms[type]]];
  const all = steps.flatMap((x) => x[1]),
    [step, setStep] = useState(0),
    [form, setForm] = useState(() => ({
      ...defaults(all, sessionId),
      permissions: person === "teacher" ? teachingPermissions : [],
      ...(row || {}),
      ...(row && type === "examinations" ? { components: [] } : {}),
      ...(row && type === "payrollRecords"
        ? {
            basic: row.basic ?? row.earnings?.[0]?.amount,
            allowances: row.allowances ?? row.totalAllowances,
            deduction: manualDeduction(row),
            extraPaidLeave:
              db.teacherLeaveExceptions.find(
                (e) =>
                  e.teacherId === row.teacherId && e.monthKey === row.monthKey,
              )?.extraPaidLeave ??
              row.extraPaidLeave ??
              0,
          }
        : {}),
    })),
    [reason, setReason] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [multiTeachers, setMultiTeachers] = useState(false),
    [idempotencyKey] = useState(
      () => `adm-reg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    );
  const confirm = step === steps.length,
    set = (k, v) =>
      setForm((f) => {
        const updated = { ...f, [k]: v };
        if (k === "sessionId") updated.classId = "";
        if (k === "teacherId" && type === "payrollRecords" && !row) {
          const salary = db.teacherSalarySettings.find(
            (s) => s.teacherId === v,
          );
          Object.assign(updated, {
            basic: salary?.monthlySalary ?? "",
            paidLeaveAllowance: "",
            unpaidLeaveRate: "",
            allowances: "",
            deduction: "",
            workingDays: "",
            paidDays: "",
          });
        }
        if (
          type === "payrollRecords" &&
          ["teacherId", "monthKey"].includes(k)
        ) {
          updated.extraPaidLeave =
            db.teacherLeaveExceptions.find(
              (e) =>
                e.teacherId === updated.teacherId &&
                e.monthKey === updated.monthKey,
            )?.extraPaidLeave ?? 0;
        }
        return updated;
      });
  const { notify } = useToast();
  async function submit(e) {
    e.preventDefault();
    setError("");
    if (!confirm) {
      setStep(step + 1);
      return;
    }
    setBusy(true);
    try {
      let result;
      if (person)
        result = row
          ? await editPerson(person, row.id, form, reason)
          : await registerPerson(person, {
              ...form,
              idempotencyKey,
              requireMobile: person === "student",
            });
      else if (type === "tasks" && !row) {
        const ids = [
          ...new Set(
            [
              form.teacherId,
              ...(form.teacherIds || []),
              ...db.teachers
                .filter(
                  (t) =>
                    form.targetDepartment &&
                    t.department === form.targetDepartment &&
                    t.status !== "Archived",
                )
                .map((t) => t.id),
            ].filter(Boolean),
          ),
        ];
        await assignMany({
          type,
          items: ids.map((teacherId) => ({ ...form, teacherId })),
        });
      } else if (type === "payrollRecords" && !row) {
        const ids = [
          ...new Set(
            [
              form.teacherId,
              ...(multiTeachers ? form.teacherIds || [] : []),
            ].filter(Boolean),
          ),
        ];
        if (!ids.length) throw Error("Select at least one teacher.");
        await assignMany({
          type: "payrollRecords",
          items: ids.map((teacherId) => ({ ...form, teacherId })),
        });
        notify(
          ids.length > 1
            ? `Created ${ids.length} salary records`
            : "Record created",
        );
        onSaved(result);
        return;
      } else await saveRecord(type, form, row?.id, reason);
      notify(row ? "Changes saved" : "Record created");
      onSaved(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={
        row ? "Edit " + (row.name || row.title || "record") : createLabels[page]
      }
      onClose={onClose}
      variant="admin-form"
    >
      <form onSubmit={submit}>
        <div className="step-progress">
          {[...steps, ["Review"]].map(([n], i) => (
            <i key={n} className={i <= step ? "done" : ""} />
          ))}
        </div>
        <small className="muted">
          Step {step + 1} of {steps.length + 1}
        </small>
        <h3>{confirm ? "Review and confirm" : steps[step][0]}</h3>
        {type === "notices" && !confirm && (
          <div
            style={{
              display: "grid",
              gap: 8,
              padding: 12,
              borderRadius: 10,
              border: "1px solid var(--border)",
              background: "var(--page)",
              marginBottom: 14,
            }}
          >
            <small style={{ fontWeight: 600, color: "var(--muted)" }}>
              Send notice to (quick select)
            </small>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {[
                "All",
                "Teacher",
                "Clerk",
                "Student",
                "Teachers & Clerks",
                "Students & Teachers",
              ].map((aud) => {
                const active = (form.targetRole || "All") === aud;
                return (
                  <button
                    key={aud}
                    type="button"
                    className={"btn" + (active ? " primary" : "")}
                    style={{ padding: "6px 12px", fontSize: 13, minHeight: 34 }}
                    onClick={() => set("targetRole", aud)}
                  >
                    {aud}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {type === "payrollRecords" && (
          <p className="muted">
            Blank leave and rate fields use the teacher defaults. Approval or
            publication permanently freezes these amounts.
          </p>
        )}
        {confirm ? (
          <>
            <dl className="admin-details">
              {all
                .filter(
                  (f) =>
                    f.key !== "temporaryPassword" &&
                    form[f.key] &&
                    !["photo", "files"].includes(f.type),
                )
                .map((f) => (
                  <div key={f.key}>
                    <dt>{f.label}</dt>
                    <dd>{formatValue(db, f.key, form[f.key], f.type)}</dd>
                  </div>
                ))}
            </dl>
            {row && (
              <Field
                label={
                  <>
                    Reason for change
                    <span style={{ color: "#dc2626", fontWeight: 700 }}> *</span>
                  </>
                }
              >
                <textarea
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </Field>
            )}
          </>
        ) : (
          <div className="form-grid">
            {steps[step][1]
              .filter(
                (spec) =>
                  !(type === "notices" && spec.key === "targetRole") &&
                  !(
                    type === "payrollRecords" &&
                    spec.key === "teacherIds" &&
                    (!multiTeachers || row)
                  ) &&
                  (!row ||
                    ![
                      "targetDepartment",
                      "teacherIds",
                      "monthlySalary",
                      ...(type === "payrollRecords"
                        ? ["teacherId", "monthKey"]
                        : ["paidLeaveAllowance", "unpaidLeaveRate"]),
                    ].includes(spec.key)),
              )
              .map((spec) => (
                <div
                  key={spec.key}
                  style={{ display: "contents" }}
                >
                  <FieldEditor
                    role={person}
                    {...{ spec, form, set, db }}
                  />
                  {type === "payrollRecords" &&
                    !row &&
                    spec.key === "teacherId" && (
                      <label
                        className="check-label"
                        style={{
                          gridColumn: "1 / -1",
                          fontSize: 13,
                          fontWeight: 600,
                          marginTop: -4,
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={multiTeachers}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setMultiTeachers(checked);
                            if (!checked) set("teacherIds", []);
                          }}
                        />
                        Add multiple teachers (same salary)
                      </label>
                    )}
                </div>
              ))}
          </div>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <footer className="form-actions">
          <Button
            icon={ChevronLeft}
            onClick={() => (step ? setStep(step - 1) : onClose())}
          >
            {step ? "Back" : "Cancel"}
          </Button>
          <Button
            kind="primary"
            type="submit"
            disabled={busy}
            icon={confirm ? Check : null}
          >
            {busy
              ? "Saving…"
              : confirm
                ? row
                  ? "Confirm changes"
                  : "Confirm and create"
                : "Continue"}
          </Button>
        </footer>
      </form>
    </Modal>
  );
}
export function formatValue(db, key, value, type) {
  const refs = {
    teacherId: "teachers",
    subjectId: "subjects",
    classId: "classes",
    sessionId: "academicSessions",
    academicSessionId: "academicSessions",
    sectionId: "sections",
    studentId: "students",
    leaveTypeId: "leaveTypes",
    chapterId: "syllabusChapters",
    syllabusId: "syllabi",
    actorId: "users",
    createdBy: "users",
    actingTeacherId: "teachers",
    examId: "examinations",
    gradingSchemeId: "gradingSchemes",
  };
  const table =
    typeof type === "string" && type.startsWith("@")
      ? type.slice(1)
      : refs[key];
  if (table && value) {
    const row = db[table]?.find((x) => x.id === value);
    if (row) return recordLabel(db, table, row);
  }
  if (Array.isArray(value))
    return (
      value
        .map((v) =>
          typeof v === "object" ? v.name || v.grade || v.label || v.id : v,
        )
        .join(", ") || "—"
    );
  if (typeof value === "object")
    return Object.entries(value || {})
      .map(
        ([k, v]) =>
          (db.students.find((s) => s.id === k)?.name || k) +
          " · " +
          (typeof v === "object" ? JSON.stringify(v) : v),
      )
      .join(", ");
  return typeof value === "boolean"
    ? value
      ? "Yes"
      : "No"
    : value == null || value === ""
      ? "—"
      : String(value);
}
