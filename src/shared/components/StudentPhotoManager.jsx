import { useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import { Button, StudentAvatar } from "./ui/index.jsx";
import { ImageCropModal } from "./ImageCropModal.jsx";
import { updateOfficialStudentPhoto } from "../services/studentPhotoService.js";
import { useToast } from "../context/ToastContext.jsx";

/**
 * Official Student Photograph uploader & square crop tool for Admin and
 * authorised Clerks ONLY. No source file size limit — images are cropped
 * and auto-compressed in the browser before upload.
 */
export function StudentPhotoManager({ student, readOnly = false, onUpdated }) {
  const { notify } = useToast();
  const [selectedFile, setSelectedFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!student) return null;

  function onFileSelect(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Select a valid image photograph.");
      return;
    }
    setError("");
    setSelectedFile(file);
  }

  async function saveCroppedPhoto({ blob, dataUrl }) {
    setBusy(true);
    setError("");
    try {
      await updateOfficialStudentPhoto(student.id, {
        blob,
        dataUrl,
        reason: "Updated official student photograph",
      });
      notify("Official student photograph updated across all portals");
      setSelectedFile(null);
      onUpdated?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function removePhoto() {
    setBusy(true);
    setError("");
    try {
      await updateOfficialStudentPhoto(student.id, {
        remove: true,
        reason: "Removed official student photograph",
      });
      notify("Official photograph removed");
      onUpdated?.();
    } catch (err) {
      notify(err.message, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
      <StudentAvatar
        name={student.name}
        index={student.roll || 0}
        photo={student.photo}
        photoId={student.photoId}
      />
      <div style={{ display: "grid", gap: 4 }}>
        <strong>Official Photograph</strong>
        <small className="muted">
          {student.photo
            ? `Updated ${student.photoUpdatedAt ? student.photoUpdatedAt.slice(0, 10) : "on file"}`
            : "No photograph uploaded yet (initials shown)"}
        </small>
        {error && !selectedFile && (
          <small className="error">{error}</small>
        )}
      </div>
      {!readOnly && (
        <div className="actions">
          <label className="btn" style={{ cursor: "pointer" }}>
            <Camera size={16} />
            {student.photo ? "Replace Photo" : "Upload Photo"}
            <input
              type="file"
              accept="image/*"
              hidden
              onChange={onFileSelect}
            />
          </label>
          {student.photo && (
            <Button icon={Trash2} disabled={busy} onClick={removePhoto}>
              Remove
            </Button>
          )}
        </div>
      )}

      {selectedFile && (
        <ImageCropModal
          file={selectedFile}
          title={`Crop Official Photograph · ${student.name}`}
          busy={busy}
          error={error}
          onCancel={() => {
            setSelectedFile(null);
            setError("");
          }}
          onConfirm={saveCroppedPhoto}
        />
      )}
    </div>
  );
}
