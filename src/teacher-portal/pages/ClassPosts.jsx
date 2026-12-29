import { useState } from "react";
import { Send } from "lucide-react";
import {
  PageHeader,
  Panel,
  SelectInput,
  Field,
  FormInput,
  FileUpload,
  DatePicker,
  Button,
} from "../../shared/components/ui/index.jsx";
import { today, displayDate } from "../../shared/utils/dates.js";
import { useTeacherPortal } from "../hooks/useTeacherPortal.js";
import { postTypes, publishClassPost } from "../services/classPosts.js";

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
  const all = targets.length === classes.length;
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
  return (
    <>
      <PageHeader
        title="Class posts"
        subtitle="Share announcements, study materials and homework with your classes."
      />
      <Panel title="New post">
        <form onSubmit={publish}>
          <fieldset
            className="form-grid padded"
            style={{ border: 0, margin: 0, minWidth: 0 }}
            disabled={busy}
          >
            <Field label="Post type">
              <SelectInput
                label="Post type"
                value={type}
                onChange={setType}
                options={postTypes}
              />
            </Field>
            <FormInput label="Title" name="title" required maxLength={150} />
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
              />
            </Field>
            {!announcement && (
              <FileUpload
                label={
                  homework ? "PDF (optional, up to 5 MB)" : "PDF (up to 5 MB)"
                }
                name="pdf"
                required={!homework}
                accept=".pdf,application/pdf"
              />
            )}
            {homework && (
              <DatePicker name="due" label="Due date" min={today()} required />
            )}
            <div className="span2">
              <div className="actions between">
                <strong>
                  Classes and sections ({targets.length} selected)
                </strong>
                <button
                  type="button"
                  className="text-btn"
                  disabled={!classes.length}
                  onClick={() =>
                    setSelected(all ? [] : classes.map((c) => c.id))
                  }
                >
                  {all ? "Clear selection" : "Select all"}
                </button>
              </div>
              {!classes.length && <p>No active teaching assignments.</p>}
              {classes.map((c) => {
                const checked = selected.includes(c.id);
                return (
                  <div
                    className="actions between"
                    style={{
                      padding: "10px 0",
                      borderBottom: "1px solid var(--border)",
                    }}
                    key={c.id}
                  >
                    <label className="actions">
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
                      />
                      {c.label}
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
            <div className="actions between span2">
              <small className="muted">
                Students will see this in{" "}
                {announcement
                  ? "their home page announcements"
                  : homework
                    ? "Assignments"
                    : "Study Materials"}
                .
              </small>
              <Button
                kind="primary"
                type="submit"
                disabled={busy || !targets.length}
                icon={Send}
              >
                {busy ? "Publishing…" : "Publish"}
              </Button>
            </div>
          </fieldset>
        </form>
      </Panel>
      <Panel title="Recent posts">
        <div className="padded">
          {[
            ...db.learningResources,
            ...db.homework.filter((h) => h.state === "Published"),
          ]
            .sort((a, b) =>
              String(
                b.publishedAt || b.updated || b.publishedDate,
              ).localeCompare(
                String(a.publishedAt || a.updated || a.publishedDate),
              ),
            )
            .slice(0, 12)
            .map((p) => (
              <div
                className="actions between"
                key={p.id}
                style={{
                  padding: "10px 0",
                  borderBottom: "1px solid var(--border)",
                }}
              >
                <strong>{p.title}</strong>
                <small>
                  {p.resourceType || "Homework"} ·{" "}
                  {classes.find((c) => c.id === p.classId)?.label} ·{" "}
                  {displayDate(p.publishedDate || p.assigned)}
                </small>
              </div>
            ))}
          {!db.learningResources.length &&
            !db.homework.some((h) => h.state === "Published") &&
            "No posts yet."}
        </div>
      </Panel>
    </>
  );
}
