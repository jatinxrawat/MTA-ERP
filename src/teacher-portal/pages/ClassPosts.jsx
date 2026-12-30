import { useState } from "react";
import {
  BookOpen,
  Calendar,
  Check,
  FileText,
  Megaphone,
  NotebookPen,
  Send,
  Users,
} from "lucide-react";
import {
  Button,
  DatePicker,
  Field,
  FileUpload,
  FormInput,
  PageHeader,
  Panel,
  SelectInput,
  StatusBadge,
} from "../../shared/components/ui/index.jsx";
import { displayDate, today } from "../../shared/utils/dates.js";
import { useTeacherPortal } from "../hooks/useTeacherPortal.js";
import { postTypes, publishClassPost } from "../services/classPosts.js";

function typeMeta(t) {
  if (/announcement/i.test(t)) {
    return {
      icon: Megaphone,
      tone: "blue",
      accent: "#2563eb",
      bg: "rgba(37, 99, 235, 0.08)",
      desc: "Quick update on students' home feed",
    };
  }
  if (/homework/i.test(t)) {
    return {
      icon: NotebookPen,
      tone: "amber",
      accent: "#d97706",
      bg: "rgba(217, 119, 6, 0.08)",
      desc: "Task with due date & submissions",
    };
  }
  return {
    icon: FileText,
    tone: "teal",
    accent: "#0d9488",
    bg: "rgba(13, 148, 136, 0.08)",
    desc: "Notes, worksheets or study PDF",
  };
}

export default function ClassPosts() {
  const { db, run } = useTeacherPortal();
  const [type, setType] = useState(postTypes[0]);
  const [selected, setSelected] = useState([]);
  const [subjects, setSubjects] = useState({});
  const [busy, setBusy] = useState(false);

  const announcement = type === "Announcement";
  const homework = type === "Homework";

  const classes = db.classes
    .map((c) => ({
      id: c.id,
      label: [c.name, db.sections.find((s) => s.id === c.sectionId)?.name]
        .filter(Boolean)
        .join(" · "),
      options: db.subjects
        .filter((s) =>
          db.teacherAssignments.some(
            (a) => a.classId === c.id && a.subjectId === s.id,
          ),
        )
        .map((s) => [s.id, s.name]),
    }))
    .filter((c) => c.options.length);

  const targets = classes
    .filter((c) => selected.includes(c.id))
    .map((c) => ({
      classId: c.id,
      subjectId: subjects[c.id] || c.options[0][0],
    }));
  const all = classes.length > 0 && targets.length === classes.length;

  async function publish(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get("pdf");
    setBusy(true);
    try {
      const ok = await run(
        publishClassPost(db, {
          type,
          targets,
          title: data.get("title"),
          description: data.get("description"),
          due: data.get("due"),
          file: file?.name ? file : null,
        }),
        "Published to " +
          targets.length +
          (targets.length === 1 ? " class" : " classes"),
      );
      if (ok) {
        form.reset();
        setSelected([]);
        setSubjects({});
        setType(postTypes[0]);
      }
    } finally {
      setBusy(false);
    }
  }

  const recentPosts = [
    ...db.learningResources,
    ...db.homework.filter((h) => h.state === "Published"),
  ].sort((a, b) =>
    String(b.publishedAt || b.updated || b.publishedDate).localeCompare(
      String(a.publishedAt || a.updated || a.publishedDate),
    ),
  );

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <PageHeader
        title="Class Posts"
        subtitle="Publish announcements, study materials, or homework to one or multiple classes at once."
      />

      <Panel title="Create a post" icon={Send}>
        <form onSubmit={publish}>
          <fieldset
            className="padded"
            style={{
              border: 0,
              margin: 0,
              minWidth: 0,
              display: "grid",
              gap: 18,
            }}
            disabled={busy}
          >
            {/* Segmented Post Type Cards */}
            <div style={{ display: "grid", gap: 8 }}>
              <small
                className="muted"
                style={{
                  fontWeight: 700,
                  fontSize: 11.5,
                  textTransform: "uppercase",
                  letterSpacing: "0.05em",
                }}
              >
                Choose post type
              </small>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
                  gap: 10,
                }}
              >
                {postTypes.map((pt) => {
                  const meta = typeMeta(pt);
                  const Icon = meta.icon;
                  const active = type === pt;
                  return (
                    <button
                      key={pt}
                      type="button"
                      onClick={() => setType(pt)}
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        gap: 10,
                        textAlign: "left",
                        padding: "12px 14px",
                        borderRadius: 12,
                        border: active
                          ? `1.5px solid ${meta.accent}`
                          : "1px solid var(--border)",
                        background: active ? meta.bg : "var(--card)",
                        cursor: "pointer",
                        transition: "all 140ms ease",
                      }}
                    >
                      <span
                        style={{
                          width: 34,
                          height: 34,
                          borderRadius: 9,
                          background: active ? meta.accent : "var(--soft)",
                          color: active ? "#fff" : "var(--muted)",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        <Icon size={17} />
                      </span>
                      <span style={{ display: "grid", gap: 2 }}>
                        <strong
                          style={{
                            fontSize: 13.5,
                            color: active ? meta.accent : "var(--text)",
                          }}
                        >
                          {pt}
                        </strong>
                        <small className="muted" style={{ fontSize: 11.5, lineHeight: 1.3 }}>
                          {meta.desc}
                        </small>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Title & Message */}
            <div style={{ display: "grid", gap: 14 }}>
              <FormInput
                label="Title"
                name="title"
                required
                maxLength={150}
                placeholder={
                  announcement
                    ? "e.g. Tomorrow's science lab timing"
                    : homework
                      ? "e.g. Chapter 4 Exercise 4.2"
                      : "e.g. Chapter 4 Revision Notes PDF"
                }
              />
              <Field
                wide
                label={
                  announcement
                    ? "Message"
                    : homework
                      ? "Homework instructions"
                      : "Description (optional)"
                }
              >
                <textarea
                  name="description"
                  rows={4}
                  maxLength={5000}
                  required={announcement || homework}
                  placeholder={
                    announcement
                      ? "Write the announcement clearly for students..."
                      : homework
                        ? "Describe what students need to complete and submit..."
                        : "Add a short note about this study material..."
                  }
                />
              </Field>
            </div>

            {/* File Upload & Due Date */}
            {(!announcement || homework) && (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: homework
                    ? "repeat(auto-fit, minmax(220px, 1fr))"
                    : "1fr",
                  gap: 14,
                  alignItems: "start",
                }}
              >
                {!announcement && (
                  <FileUpload
                    label={
                      homework
                        ? "Attachment PDF (optional, up to 5 MB)"
                        : "PDF file (up to 5 MB)"
                    }
                    name="pdf"
                    required={!homework}
                    accept=".pdf,application/pdf"
                  />
                )}
                {homework && (
                  <DatePicker
                    name="due"
                    label="Submission due date"
                    min={today()}
                    required
                  />
                )}
              </div>
            )}

            {/* Target Classes Grid */}
            <div style={{ display: "grid", gap: 10 }}>
              <div className="actions between" style={{ flexWrap: "wrap", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Users size={16} className="muted" />
                  <strong style={{ fontSize: 13.5 }}>
                    Select target classes
                  </strong>
                  <StatusBadge tone={targets.length ? "blue" : "neutral"}>
                    {targets.length} selected
                  </StatusBadge>
                </div>
                <button
                  type="button"
                  className="text-btn"
                  disabled={!classes.length}
                  onClick={() =>
                    setSelected(all ? [] : classes.map((c) => c.id))
                  }
                >
                  {all ? "Clear selection" : "Select all classes"}
                </button>
              </div>

              {!classes.length ? (
                <p className="muted" style={{ margin: 0 }}>
                  No active teaching assignments found.
                </p>
              ) : (
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))",
                    gap: 10,
                  }}
                >
                  {classes.map((c) => {
                    const checked = selected.includes(c.id);
                    return (
                      <div
                        key={c.id}
                        style={{
                          padding: "11px 13px",
                          borderRadius: 11,
                          border: checked
                            ? "1.5px solid #2563eb"
                            : "1px solid var(--border)",
                          background: checked
                            ? "rgba(37, 99, 235, 0.06)"
                            : "var(--soft)",
                          display: "grid",
                          gap: 8,
                        }}
                      >
                        <label
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 9,
                            cursor: "pointer",
                            fontWeight: 600,
                            fontSize: 13.5,
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelected(
                                checked
                                  ? selected.filter((id) => id !== c.id)
                                  : [...selected, c.id],
                              )
                            }
                            style={{ width: 16, height: 16, cursor: "pointer" }}
                          />
                          <span style={{ flex: 1 }}>{c.label}</span>
                          {checked && (
                            <Check size={15} style={{ color: "#2563eb" }} />
                          )}
                        </label>
                        {checked && !announcement && (
                          <SelectInput
                            label={"Subject for " + c.label}
                            options={c.options}
                            value={subjects[c.id] || c.options[0][0]}
                            onChange={(v) =>
                              setSubjects({ ...subjects, [c.id]: v })
                            }
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Publish Footer Bar */}
            <div
              className="actions between"
              style={{
                flexWrap: "wrap",
                gap: 10,
                paddingTop: 14,
                borderTop: "1px solid var(--border)",
              }}
            >
              <small className="muted" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <BookOpen size={14} />
                Students will see this in{" "}
                <strong>
                  {announcement
                    ? "Home Announcements"
                    : homework
                      ? "Assignments"
                      : "Study Materials"}
                </strong>
                .
              </small>
              <Button
                kind="primary"
                type="submit"
                disabled={busy || !targets.length}
                icon={Send}
              >
                {busy
                  ? "Publishing…"
                  : targets.length > 0
                    ? `Publish to ${targets.length} ${targets.length === 1 ? "class" : "classes"}`
                    : "Publish"}
              </Button>
            </div>
          </fieldset>
        </form>
      </Panel>

      {/* Recent Posts */}
      <Panel
        title={`Recent posts (${recentPosts.slice(0, 12).length})`}
        icon={Calendar}
      >
        <div className="padded" style={{ display: "grid", gap: 8 }}>
          {recentPosts.slice(0, 12).map((p) => {
            const pType = p.resourceType || "Homework";
            const meta = typeMeta(pType);
            const cls =
              classes.find((c) => c.id === p.classId)?.label ||
              db.classes.find((c) => c.id === p.classId)?.name ||
              "Class";
            return (
              <div
                key={p.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 10,
                  padding: "11px 14px",
                  borderRadius: 10,
                  border: "1px solid var(--border)",
                  background: "var(--card)",
                }}
              >
                <div style={{ display: "grid", gap: 3 }}>
                  <strong style={{ fontSize: 13.5 }}>{p.title}</strong>
                  <small className="muted">
                    {cls} · {displayDate(p.publishedDate || p.assigned)}
                    {p.postedByName ? ` · Posted by ${p.postedByRole || "Teacher"} (${p.postedByName})` : ""}
                  </small>
                </div>
                <StatusBadge tone={meta.tone}>{pType}</StatusBadge>
              </div>
            );
          })}
          {!recentPosts.length && (
            <p className="muted" style={{ margin: 0, textAlign: "center", padding: "12px 0" }}>
              No posts published yet.
            </p>
          )}
        </div>
      </Panel>
    </div>
  );
}
