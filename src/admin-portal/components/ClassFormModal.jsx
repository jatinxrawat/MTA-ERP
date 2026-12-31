import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { DEFAULT_SECTIONS } from "../../shared/database/defaults.js";
import { saveRecord } from "../../shared/services/adminService.js";
import { useToast } from "../../shared/context/ToastContext.jsx";
import "./ClassFormModal.css";

function normalizeClassName(val) {
  return String(val || "")
    .trim()
    .toLowerCase()
    .replace(/^class\s+/i, "")
    .replace(/\s+/g, " ");
}

function getAllSections(db) {
  const existing = db?.sections || [];
  return [
    ...existing,
    ...DEFAULT_SECTIONS.filter((ds) => !existing.some((s) => s.id === ds.id)),
  ]
    .filter((s) => s.status !== "Archived")
    .sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
}

function getNextSortOrder(db, sessionId) {
  const classes = (db?.classes || []).filter(
    (c) => (!sessionId || c.sessionId === sessionId) && c.status !== "Archived",
  );
  const max = classes.reduce((m, c) => {
    const n = Number(c.sortOrder);
    return Number.isFinite(n) && n > m ? n : m;
  }, 0);
  return String(max + 1);
}

function SearchableSectionSelect({
  sections,
  value,
  onChange,
  disabled,
  hasError,
  inputId,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const wrapRef = useRef(null);
  const searchRef = useRef(null);

  const selected = sections.find((s) => s.id === value) || null;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sections;
    return sections.filter((s) => String(s.name || "").toLowerCase().includes(q));
  }, [sections, query]);

  useEffect(() => {
    if (!open) return;
    setTimeout(() => searchRef.current?.focus(), 10);
    const onDocClick = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  return (
    <div className="cls-combo" ref={wrapRef}>
      <button
        id={inputId}
        type="button"
        disabled={disabled}
        className={`cls-combo-trigger ${hasError ? "is-invalid" : ""}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          setOpen((v) => !v);
          setQuery("");
        }}
      >
        <span className={selected ? "" : "cls-placeholder"}>
          {selected ? `Section ${selected.name}` : "Select section"}
        </span>
        <ChevronDown
          size={16}
          aria-hidden="true"
          className={open ? "cls-chev-open" : ""}
        />
      </button>

      {open && (
        <div className="cls-combo-menu">
          <div className="cls-combo-search">
            <Search size={14} aria-hidden="true" />
            <input
              ref={searchRef}
              type="text"
              placeholder="Search section (A–Z)…"
              aria-label="Search sections"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.stopPropagation();
                  setOpen(false);
                  setQuery("");
                }
                if (e.key === "Enter" && filtered.length === 1) {
                  e.preventDefault();
                  onChange(filtered[0].id);
                  setOpen(false);
                  setQuery("");
                }
              }}
            />
          </div>
          <ul className="cls-combo-list" role="listbox" aria-label="Sections">
            {filtered.length === 0 ? (
              <li className="cls-combo-empty">No sections found</li>
            ) : (
              filtered.map((s) => {
                const isSelected = s.id === value;
                return (
                  <li key={s.id} role="option" aria-selected={isSelected}>
                    <button
                      type="button"
                      className={`cls-combo-option ${isSelected ? "is-selected" : ""}`}
                      onClick={() => {
                        onChange(s.id);
                        setOpen(false);
                        setQuery("");
                      }}
                    >
                      <span>{s.name}</span>
                      {isSelected && <Check size={14} aria-hidden="true" />}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

export function ClassFormModal({ db, sessionId, row, onClose, onSaved }) {
  const { notify } = useToast();
  const dialogRef = useRef(null);
  const nameInputRef = useRef(null);

  const sections = useMemo(() => getAllSections(db), [db]);
  const activeSessionId = row?.sessionId || sessionId || db?.sessionId || "";
  const sessionRecord = (db?.academicSessions || []).find(
    (s) => s.id === activeSessionId,
  );
  const sessionName = sessionRecord?.name || activeSessionId || "—";

  const initialForm = useMemo(
    () => ({
      sessionId: activeSessionId,
      name: row?.name || "",
      sectionId: row?.sectionId || "",
      room: row?.room || "",
      capacity:
        row?.capacity !== undefined && row?.capacity !== null && row?.capacity !== 0
          ? String(row.capacity)
          : "",
      sortOrder:
        row?.sortOrder !== undefined && row?.sortOrder !== null && row?.sortOrder !== ""
          ? String(row.sortOrder)
          : getNextSortOrder(db, activeSessionId),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [step, setStep] = useState(0); // 0 = form, 1 = review
  const [form, setForm] = useState(initialForm);
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const isDirty = useMemo(
    () =>
      form.name !== initialForm.name ||
      form.sectionId !== initialForm.sectionId ||
      form.room !== initialForm.room ||
      form.capacity !== initialForm.capacity ||
      reason.trim().length > 0,
    [form, initialForm, reason],
  );

  const requestClose = () => {
    if (busy) return;
    if (isDirty) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  };

  // Focus first empty field on open
  useEffect(() => {
    const t = setTimeout(() => {
      if (!form.name) nameInputRef.current?.focus();
    }, 20);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Trap focus & handle Escape
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (confirmDiscard) setConfirmDiscard(false);
        else requestClose();
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  });

  const setField = (key, val) => {
    setForm((prev) => ({ ...prev, [key]: val }));
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setSubmitError("");
  };

  const validateStep1 = () => {
    const next = {};
    const cleanName = form.name.trim().replace(/\s+/g, " ");
    if (!cleanName) {
      next.name = "Enter a class name.";
    }
    if (!form.sectionId) {
      next.sectionId = "Select a section.";
    }
    if (cleanName && form.sectionId) {
      const targetNorm = normalizeClassName(cleanName);
      const duplicate = (db?.classes || []).some(
        (c) =>
          c.id !== row?.id &&
          c.status !== "Archived" &&
          c.sessionId === form.sessionId &&
          c.sectionId === form.sectionId &&
          normalizeClassName(c.name) === targetNorm,
      );
      if (duplicate) {
        next.sectionId =
          "This class and section already exist in the selected session.";
      }
    }
    if (form.capacity !== "") {
      const cap = Number(form.capacity);
      if (!Number.isInteger(cap) || cap <= 0) {
        next.capacity = "Enter a whole number greater than 0.";
      }
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleContinue = (e) => {
    e.preventDefault();
    if (step === 0) {
      if (!validateStep1()) return;
      setStep(1);
      setSubmitError("");
      return;
    }
    handleSubmit();
  };

  const handleSubmit = async () => {
    if (busy) return;
    if (row && !reason.trim()) {
      setErrors({ reason: "Enter a brief reason for this change." });
      return;
    }
    setBusy(true);
    setSubmitError("");
    try {
      const payload = {
        ...form,
        name: form.name.trim().replace(/\s+/g, " "),
        room: form.room.trim(),
        capacity: form.capacity === "" ? 0 : Number(form.capacity),
        sortOrder: form.sortOrder === "" ? 0 : Number(form.sortOrder),
      };
      await saveRecord("classes", payload, row?.id, reason.trim());
      notify(row ? "Class updated" : "Class created");
      onSaved?.();
    } catch (err) {
      setSubmitError(err?.message || "Could not save class. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const selectedSection = sections.find((s) => s.id === form.sectionId);

  return (
    <div
      className="cls-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        ref={dialogRef}
        className="cls-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cls-modal-title"
      >
        {/* Fixed Header */}
        <header className="cls-modal-head">
          <div className="cls-modal-head-row">
            <h2 id="cls-modal-title">
              {row ? `Edit ${row.name || "class"}` : "Create class"}
            </h2>
            <button
              type="button"
              className="cls-close-btn"
              aria-label="Close dialog"
              onClick={requestClose}
              disabled={busy}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          <div className="cls-step-row">
            <div className="cls-progress" aria-hidden="true">
              <span className="is-done" />
              <span className={step === 1 ? "is-done" : ""} />
            </div>
            <span className="cls-step-label">Step {step + 1} of 2</span>
          </div>
        </header>

        {/* Scrollable Body */}
        <form
          id="cls-modal-form"
          className="cls-modal-body"
          onSubmit={handleContinue}
          noValidate
        >
          {step === 0 ? (
            <div className="cls-grid">
              {/* Row 1: Academic session | Class name */}
              <div className="cls-field">
                <label htmlFor="cls-session">Academic session</label>
                <input
                  id="cls-session"
                  type="text"
                  value={sessionName}
                  readOnly
                  aria-readonly="true"
                />
              </div>

              <div className="cls-field">
                <label htmlFor="cls-name">Class name</label>
                <input
                  ref={nameInputRef}
                  id="cls-name"
                  type="text"
                  list="cls-roman-list"
                  autoComplete="off"
                  placeholder="e.g. Class 5"
                  value={form.name}
                  className={errors.name ? "is-invalid" : ""}
                  aria-invalid={Boolean(errors.name)}
                  onChange={(e) => setField("name", e.target.value)}
                  disabled={busy}
                />
                <datalist id="cls-roman-list">
                  {[
                    "Class 1",
                    "Class 2",
                    "Class 3",
                    "Class 4",
                    "Class 5",
                    "Class 6",
                    "Class 7",
                    "Class 8",
                    "Class 9",
                    "Class 10",
                    "Class 11",
                    "Class 12",
                  ].map((item) => (
                    <option key={item} value={item} />
                  ))}
                </datalist>
                {errors.name && (
                  <small className="cls-error">{errors.name}</small>
                )}
              </div>

              {/* Row 2: Section | Classroom */}
              <div className="cls-field">
                <label htmlFor="cls-section">Section</label>
                <SearchableSectionSelect
                  inputId="cls-section"
                  sections={sections}
                  value={form.sectionId}
                  onChange={(id) => setField("sectionId", id)}
                  disabled={busy}
                  hasError={Boolean(errors.sectionId)}
                />
                {errors.sectionId && (
                  <small className="cls-error">{errors.sectionId}</small>
                )}
              </div>

              <div className="cls-field">
                <label htmlFor="cls-room">
                  Classroom <span className="cls-optional">Optional</span>
                </label>
                <input
                  id="cls-room"
                  type="text"
                  placeholder="e.g. Room 204"
                  value={form.room}
                  onChange={(e) => setField("room", e.target.value)}
                  disabled={busy}
                />
              </div>

              {/* Row 3: Section capacity */}
              <div className="cls-field cls-span2">
                <label htmlFor="cls-capacity">
                  Section capacity <span className="cls-optional">Optional</span>
                </label>
                <input
                  id="cls-capacity"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  step={1}
                  placeholder="e.g. 40"
                  value={form.capacity}
                  className={errors.capacity ? "is-invalid" : ""}
                  aria-invalid={Boolean(errors.capacity)}
                  onChange={(e) => setField("capacity", e.target.value)}
                  disabled={busy}
                />
                {errors.capacity && (
                  <small className="cls-error">{errors.capacity}</small>
                )}
              </div>
            </div>
          ) : (
            <div className="cls-review">
              <p className="cls-review-lead">
                Review the details below before {row ? "saving changes" : "creating this class"}.
              </p>
              <dl className="cls-review-grid">
                <div>
                  <dt>Academic session</dt>
                  <dd>{sessionName}</dd>
                </div>
                <div>
                  <dt>Class name</dt>
                  <dd>{form.name.trim()}</dd>
                </div>
                <div>
                  <dt>Section</dt>
                  <dd>{selectedSection ? selectedSection.name : "—"}</dd>
                </div>
                <div>
                  <dt>Classroom</dt>
                  <dd>{form.room.trim() || "Not set"}</dd>
                </div>
                <div>
                  <dt>Section capacity</dt>
                  <dd>{form.capacity || "Not set"}</dd>
                </div>
              </dl>

              {row && (
                <div className="cls-field" style={{ marginTop: 14 }}>
                  <label htmlFor="cls-reason">Reason for change</label>
                  <textarea
                    id="cls-reason"
                    rows={2}
                    placeholder="Briefly describe what changed"
                    value={reason}
                    className={errors.reason ? "is-invalid" : ""}
                    onChange={(e) => {
                      setReason(e.target.value);
                      setErrors((prev) => ({ ...prev, reason: undefined }));
                    }}
                    disabled={busy}
                  />
                  {errors.reason && (
                    <small className="cls-error">{errors.reason}</small>
                  )}
                </div>
              )}
            </div>
          )}

          {submitError && (
            <p className="cls-submit-error" role="alert">
              {submitError}
            </p>
          )}
        </form>

        {/* Discard Confirmation Overlay */}
        {confirmDiscard && (
          <div className="cls-discard-bar" role="alertdialog" aria-label="Discard unsaved changes">
            <span>Discard your unsaved changes?</span>
            <div className="cls-discard-actions">
              <button
                type="button"
                className="cls-btn cls-btn-secondary"
                onClick={() => setConfirmDiscard(false)}
              >
                Keep editing
              </button>
              <button
                type="button"
                className="cls-btn cls-btn-danger"
                onClick={onClose}
              >
                Discard
              </button>
            </div>
          </div>
        )}

        {/* Fixed Footer */}
        <footer className="cls-modal-foot">
          <button
            type="button"
            className="cls-btn cls-btn-secondary"
            onClick={() => (step === 1 ? setStep(0) : requestClose())}
            disabled={busy}
          >
            {step === 1 ? "Back" : "Cancel"}
          </button>
          <button
            type="submit"
            form="cls-modal-form"
            className="cls-btn cls-btn-primary"
            disabled={busy}
          >
            {busy
              ? row
                ? "Saving…"
                : "Creating…"
              : step === 1
                ? row
                  ? "Save changes"
                  : "Create class"
                : "Continue"}
          </button>
        </footer>
      </div>
    </div>
  );
}
