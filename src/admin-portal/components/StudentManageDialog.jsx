import { useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { ActionDialog, RecordDetail } from "./RecordActions.jsx";
import { Credentials, RecordForm } from "./Forms.jsx";
import { StudentOverviewModal } from "./StudentOverviewModal.jsx";
import "../admin.css";

// Both directories keep their own filters while this single dialog owns every step.
export function StudentManageDialog({ db, sessionId, studentId, onClose }) {
  const [action, setAction] = useState("");
  const [credentials, setCredentials] = useState(null);
  const navigate = useNavigate();
  const student = db.students.find((s) => s.id === studentId);
  if (!student) return null;

  const clerk = Array.isArray(db.clerkPermissions);
  const props = {
    db,
    page: "students",
    row: { ...student, source: "students" },
  };
  const back = () => setAction("");
  const saved = (data) => {
    if (action === "deleteStudent") return onClose();
    back();
    if (data?.temporaryPassword) setCredentials(data);
  };

  // Render outside the role-specific shells so their layout rules cannot override the dialog.
  return createPortal(
    <div className="admin-shell student-manage" style={{ display: "contents" }}>
      {credentials ? (
        <Credentials
          data={credentials}
          onClose={() => setCredentials(null)}
          onViewProfile={() => {
            setCredentials(null);
            setAction("profile");
          }}
          onRegisterAnother={
            !clerk ||
            (db.actor?.mode !== "Preview" &&
              db.clerkPermissions.includes("students.create"))
              ? () =>
                  navigate(
                    clerk ? "/clerk/students/create" : "/admin/students/create",
                  )
              : undefined
          }
        />
      ) : action === "profile" ? (
        <StudentOverviewModal db={db} student={student} onClose={back} />
      ) : action === "edit" ? (
        <RecordForm
          {...props}
          sessionId={sessionId}
          onClose={back}
          onSaved={saved}
        />
      ) : action ? (
        <ActionDialog
          {...props}
          action={action}
          onClose={back}
          onSaved={saved}
        />
      ) : (
        <RecordDetail
          {...props}
          onClose={onClose}
          onEdit={() => setAction("edit")}
          onAction={setAction}
        />
      )}
    </div>,
    document.body,
  );
}
