import { useEffect, useState } from "react";
import { ExternalLink, MessageCircle, Save, Trash2 } from "lucide-react";
import { Button, Field, Panel } from "./ui/index.jsx";
import {
  getWhatsAppLinks,
  saveWhatsAppLinks,
} from "../services/whatsappLinksService.js";
import { useToast } from "../context/ToastContext.jsx";

export function WhatsAppLinksManager({ db, readOnly = false }) {
  const saved = getWhatsAppLinks(db);
  const { notify } = useToast();
  const [form, setForm] = useState({
    commonUrl: saved.commonUrl,
    studentUrl: saved.studentUrl,
    teacherUrl: saved.teacherUrl,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setForm({
      commonUrl: saved.commonUrl,
      studentUrl: saved.studentUrl,
      teacherUrl: saved.teacherUrl,
    });
  }, [saved.commonUrl, saved.studentUrl, saved.teacherUrl]);

  const fields = [
    {
      key: "commonUrl",
      label: "Common WhatsApp Group Link (Students & Teachers)",
      placeholder: "https://chat.whatsapp.com/...",
      hint: "Shown on both the Student Portal and Teachers Portal.",
    },
    {
      key: "studentUrl",
      label: "Student WhatsApp Group Link",
      placeholder: "https://chat.whatsapp.com/...",
      hint: "Shown only on the Student Portal.",
    },
    {
      key: "teacherUrl",
      label: "Teacher WhatsApp Group Link",
      placeholder: "https://chat.whatsapp.com/...",
      hint: "Shown only on the Teachers Portal.",
    },
  ];

  async function onSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await saveWhatsAppLinks(form);
      notify("WhatsApp group links saved");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Panel title="WhatsApp Group Links" icon={MessageCircle}>
      <div className="padded">
        <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
          Add a common group link for everyone, separate group links for
          students and teachers, or both. Leaving a field empty hides that
          button from the portal.
        </p>
        <form
          onSubmit={onSubmit}
          style={{ display: "grid", gap: 14, maxWidth: 680 }}
        >
          {fields.map(({ key, label, placeholder, hint }) => (
            <div key={key} style={{ display: "grid", gap: 4 }}>
              <Field label={label}>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <input
                    type="url"
                    value={form[key]}
                    disabled={readOnly || saving}
                    placeholder={placeholder}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, [key]: e.target.value }))
                    }
                    style={{ flex: 1 }}
                  />
                  {form[key]?.trim() && (
                    <a
                      href={form[key]}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn"
                      title="Open link in new tab"
                      aria-label={`Open ${label}`}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        whiteSpace: "nowrap",
                      }}
                    >
                      <ExternalLink size={15} /> Open
                    </a>
                  )}
                  {!readOnly && form[key]?.trim() && (
                    <Button
                      type="button"
                      icon={Trash2}
                      disabled={saving}
                      title={`Clear ${label}`}
                      onClick={() =>
                        setForm((prev) => ({ ...prev, [key]: "" }))
                      }
                    >
                      Clear
                    </Button>
                  )}
                </div>
              </Field>
              <small className="muted">{hint}</small>
            </div>
          ))}

          {error && <p className="error" style={{ margin: 0 }}>{error}</p>}

          <div
            className="actions between"
            style={{ flexWrap: "wrap", gap: 8, marginTop: 4 }}
          >
            <small className="muted">
              {saved.updatedAt
                ? `Last updated ${new Date(saved.updatedAt).toLocaleString("en-IN")}${saved.updatedBy ? ` by ${saved.updatedBy}` : ""}`
                : "No WhatsApp group links configured yet."}
            </small>
            {!readOnly && (
              <Button
                type="submit"
                kind="primary"
                icon={Save}
                disabled={saving}
              >
                {saving ? "Saving..." : "Save links"}
              </Button>
            )}
          </div>
        </form>
      </div>
    </Panel>
  );
}
