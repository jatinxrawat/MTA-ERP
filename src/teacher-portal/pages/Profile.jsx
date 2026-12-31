import {PasswordForm} from "../../shared/components/PasswordForm.jsx";
import { useAuth } from "../../shared/context/AuthContext.jsx";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  BookOpen,
  UserRound,
  Pencil,
  Camera,
  Settings2,
  Mail,
  ShieldCheck,
  Sun,
  Moon,
  Monitor,
  Bell,
  KeyRound,
  Globe,
} from "lucide-react";
import {
  PageHeader,
  Panel,
  Button,
  Modal,
  FormInput,
  SelectInput,
  StatusBadge,
} from "../../shared/components/ui/index.jsx";
import { displayDate, today } from "../../shared/utils/dates.js";
import { monthlyPaidLeave } from "../../shared/services/teacherPayroll.js";
import { uploadImage } from "../../shared/services/fileService.js";
import { ImageCropModal } from "../../shared/components/ImageCropModal.jsx";
import { isCloudinaryConfigured } from "../../config/cloudinary/index.js";
import { isFirebaseConfigured } from "../../config/firebase/index.js";
import { readEnv } from "../../shared/utils/env.js";
import { useTeacherPortal } from "../hooks/useTeacherPortal.js";
import { classInfo } from "../utils/records.js";
import { teacherService } from "../services/teacherService.js";

export default function Profile() {
  const { db, photo, setPhoto, run, notify } = useTeacherPortal(),
    { session } = useAuth(),
    t = db.teachers[0] || { email: "", phone: "", photo: "/crest.svg", name: "Teacher" },
    salarySetting = (db.teacherSalarySettings || []).find(
      (s) => s.teacherId === (db.teacherId || t.id) || s.id === (db.teacherId || t.id),
    ),
    paidLeave = monthlyPaidLeave(db, today()),
    displayEmail = t.email || session?.googleEmail || "",
    displayPhone = t.phone || session?.mobile || session?.phone || "",
    [edit, setEdit] = useState(false),
    [email, setEmail] = useState(displayEmail),
    [phone, setPhone] = useState(displayPhone),
    [busy, setBusy] = useState(false),
    [cropFile, setCropFile] = useState(null);
  return (
    <>
      <PageHeader
        title="My profile"
        subtitle="Your teaching profile and school contact details."
      >
        <Link className="btn" to="/teacher/settings">
          <Settings2 size={16} />
          Account settings
        </Link>
      </PageHeader>
      <div className="profile-banner">
        <label
          className="profile-avatar-upload"
          data-busy={busy ? "true" : undefined}
          title={busy ? "Uploading photo…" : "Change profile photo"}
        >
          <img
            src={photo || t.photo || "/crest.svg"}
            alt={t.name}
            onError={(e) => {
              e.currentTarget.onerror = null;
              e.currentTarget.src = "/crest.svg";
            }}
          />
          <span className="profile-avatar-badge" aria-hidden="true">
            <Camera size={14} />
          </span>
          <input
            type="file"
            accept="image/*"
            disabled={busy}
            aria-label="Upload profile photo"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              if (!f.type.startsWith("image/")) {
                notify("Select a valid image file.", true);
                return;
              }
              setCropFile(f);
            }}
          />
        </label>
        {cropFile && (
          <ImageCropModal
            file={cropFile}
            title="Crop Profile Photograph"
            busy={busy}
            onCancel={() => setCropFile(null)}
            onConfirm={async ({ file: croppedFile, dataUrl }) => {
              setBusy(true);
              try {
                let url = dataUrl;
                const useFunctions =
                  isFirebaseConfigured() &&
                  readEnv("VITE_FIREBASE_USE_FUNCTIONS") === "true";
                if (useFunctions || isCloudinaryConfigured()) {
                  const uploaded = await uploadImage(croppedFile, {
                    folder: "mta-erp/profiles",
                  });
                  url = uploaded.secureUrl || uploaded.url;
                }
                if (!url) throw Error("Choose a supported image.");
                setPhoto(url);
                await run(
                  teacherService.updatePhoto(url),
                  useFunctions || isCloudinaryConfigured()
                    ? "Profile photo uploaded"
                    : "Profile photo cropped & saved",
                );
                setCropFile(null);
              } catch (err) {
                notify(err.message, true);
              } finally {
                setBusy(false);
              }
            }}
          />
        )}
        <div>
          <span className="hero-label">FACULTY PROFILE</span>
          <h2>{t.name}</h2>
          {t.designation && <p>{t.designation}</p>}
          <small>
            {[t.employeeId, t.department].filter(Boolean).join(" · ")}
          </small>
        </div>
      </div>
      <div className="dashboard-grid">
        <Panel
          title="Employment details"
          icon={UserRound}
          action={<StatusBadge>Read-only</StatusBadge>}
        >
          <dl className="details padded">
            {[
              ["Employee ID", t.employeeId],
              ["Designation", t.designation],
              ["Department", t.department],
              ["Qualifications", t.qualifications],
              ["Experience", t.experience],
              [
                "Joining date",
                displayDate(t.joined, {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                }),
              ],
            ].map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </Panel>
        <div>
          <Panel
            title="Contact information"
            icon={Mail}
            action={
              <button
                className="text-btn"
                onClick={() => {
                  setEmail(displayEmail);
                  setPhone(displayPhone);
                  setEdit(true);
                }}
              >
                <Pencil size={14} />
                Edit
              </button>
            }
          >
            <dl className="details padded">
              <div>
                <dt>Email</dt>
                <dd>{displayEmail || "Not added"}</dd>
              </div>
              <div>
                <dt>Phone</dt>
                <dd>{displayPhone || "Not added"}</dd>
              </div>
            </dl>
          </Panel>
        </div>
        <Panel title="Leave & salary policy" icon={ShieldCheck}>
          <dl className="details padded">
            <div>
              <dt>Monthly salary</dt>
              <dd>
                {salarySetting?.monthlySalary
                  ? `₹${Number(salarySetting.monthlySalary).toLocaleString("en-IN")}`
                  : "Not configured"}
              </dd>
            </div>
            <div>
              <dt>Paid leave allowance (per month)</dt>
              <dd>
                {paidLeave
                  ? `${paidLeave.allowance} days`
                  : `${Number(salarySetting?.paidLeaveAllowance ?? 0)} days`}
              </dd>
            </div>
            <div>
              <dt>Paid leave remaining this month</dt>
              <dd>
                {paidLeave
                  ? `${paidLeave.remaining} days (${paidLeave.used} used)`
                  : `${Number(salarySetting?.paidLeaveAllowance ?? 0)} days`}
              </dd>
            </div>
            <div>
              <dt>Unpaid leave deduction (per day)</dt>
              <dd>
                ₹{Number(salarySetting?.unpaidLeaveRate ?? 0).toLocaleString("en-IN")}
              </dd>
            </div>
          </dl>
        </Panel>
        <Panel title="Teaching assignments" icon={BookOpen}>
          {db.classes.map((x) => {
            const c = classInfo(db, x.id);
            return (
              <Link
                className="mini-row"
                to={"/teacher/classes/" + c.id}
                key={c.id}
              >
                <strong>{c.label}</strong>
                <small>{c.subject.name}</small>
              </Link>
            );
          })}
        </Panel>
      </div>
      {edit && (
        <Modal title="Edit contact information" onClose={() => setEdit(false)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              if (
                await run(
                  teacherService.updateContact(email, phone),
                  "Contact details saved",
                )
              )
                setEdit(false);
              setBusy(false);
            }}
          >
            <FormInput
              label="Contact email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <FormInput
              label="Phone number"
              type="tel"
              pattern="[+]?[0-9\s\(\)\-]{7,20}"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
            <small>Your school sign-in ID stays the same.</small>
            <Button type="submit" kind="primary" disabled={busy}>
              Save contact details
            </Button>
          </form>
        </Modal>
      )}
    </>
  );
}

export function Settings() {
  const { db, run, theme, setTheme } = useTeacherPortal(),
    { session } = useAuth(),
    [params, setParams] = useSearchParams();
  const teacher = db.teachers[0] || { name: "Teacher", employeeId: "", email: "", phone: "" };

  return (
    <>
      <PageHeader
        title="Settings"
        subtitle="Manage appearance, language architecture, notifications and session details."
      />
      <Panel title="Appearance" icon={Sun}>
        <div className="setting-row">
          <div>
            <h3>Workspace theme</h3>
            <small>
              Choose Light, Dark, or follow your operating system preference.
            </small>
          </div>
          <div className="segmented">
            {[
              [Sun, "light", "Light"],
              [Moon, "dark", "Dark"],
              [Monitor, "system", "System"],
            ].map(([Icon, t, label]) => (
              <button
                key={t}
                aria-pressed={theme === t}
                onClick={() => setTheme(t)}
              >
                <Icon size={15} />
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="setting-row">
          <div>
            <h3>
              <Globe size={15} style={{ display: "inline", marginRight: 6 }} />
              Interface language
            </h3>
            <small>
              Preference saved locally; multi-language packs require Phase 4
              localization setup.
            </small>
          </div>
          <SelectInput
            label="Interface language"
            value={db.preferences.language || "en-IN"}
            onChange={(val) =>
              run(
                teacherService.preference("language", val),
                "Language preference saved",
              )
            }
            options={[
              ["en-IN", "English (India)"],
              ["en-US", "English (International)"],
              ["hi-IN", "Hindi (Planned)"],
            ]}
          />
        </div>
      </Panel>

      <Panel title="Notification preferences" icon={Bell}>
        {[
          ["school", "School notices"],
          ["attendance", "Student attendance reminders"],
          ["homework", "Homework deadlines"],
          ["timetable", "Timetable updates"],
          ["syllabus", "Syllabus progress & delays"],
          ["examinations", "Examination & marks deadlines"],
          ["calendar", "Academic calendar reminders"],
          ["tasks", "Assigned tasks & deadlines"],
          ["leave", "Leave approval updates"],
          ["communication", "Parent contact & PTM reminders"],
          ["staffAttendance", "Staff attendance corrections"],
        ].map(([k, label]) => (
          <div className="setting-row" key={k}>
            <span>{label}</span>
            <button
              role="switch"
              aria-checked={db.preferences[k] !== false}
              aria-label={label}
              className="switch"
              onClick={() =>
                run(
                  teacherService.preference(k, !(db.preferences[k] !== false)),
                  "Notification preference saved",
                )
              }
            >
              <i />
            </button>
          </div>
        ))}
      </Panel>

      <Panel title="Account & session" icon={ShieldCheck}>
        <div className="setting-row">
          <div>
            <h3>Active session</h3>
            <small>
              Signed in as {teacher.name} ({teacher.employeeId}) · Session{" "}
              {db.academicSessions[0]?.name || "Current"}
            </small>
          </div>
          <Button icon={KeyRound} onClick={() => setParams({ password: "1" })}>
            Change password
          </Button>
        </div>
        <div className="setting-row">
          <div>
            <h3>Connected Google account</h3>
            <small>
              {session?.googleLinked
                ? session.googleEmail || "Google recovery account linked"
                : "Not linked yet"}
            </small>
          </div>
          <Link className="text-btn" to="/google-setup">
            {session?.googleLinked ? "Manage" : "Link Google"}
          </Link>
        </div>
        <div className="setting-row">
          <div>
            <h3>Personal contact information</h3>
            <small>
              {[
                teacher.email || session?.googleEmail,
                teacher.phone || session?.mobile || session?.phone,
              ]
                .filter(Boolean)
                .join(" · ") || "Not added yet"}
            </small>
          </div>
          <Link className="text-btn" to="/teacher/profile">
            Manage profile
          </Link>
        </div>
      </Panel>

      {params.has("password") && (
        <Modal title="Change password" onClose={() => setParams({})}>
          <PasswordForm onDone={()=>setParams({})}/>
        </Modal>
      )}
    </>
  );
}
