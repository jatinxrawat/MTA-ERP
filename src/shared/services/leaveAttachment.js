import { Bytes, doc, getDocFromServer, writeBatch } from "firebase/firestore";
import { getFirebaseAuth, getFirestoreDb } from "../../config/firebase/index.js";

// Keep binary bytes below Firestore's 1 MB document limit and out of workspace listeners.
const PART_SIZE = 768 * 1024;
const MAX_LEAVE_BYTES = 5 * 1024 * 1024;

export async function storeLeaveAttachment(file, recordId) {
  if (!recordId || typeof recordId !== "string" || recordId.includes("/")) {
    throw Error("Choose the leave application that will own this attachment.");
  }
  if (!file || !file.size || file.size > MAX_LEAVE_BYTES) {
    throw Error("Choose a nonempty file up to 5 MB.");
  }

  const db = getFirestoreDb();
  const uid = getFirebaseAuth()?.currentUser?.uid || "";
  if (!db) throw Error("School database is not ready yet. Please try again.");

  const docId =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `doc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const parts = Math.ceil(file.size / PART_SIZE);
  const batch = writeBatch(db);

  for (let i = 0; i < parts; i++) {
    const bytes = await file
      .slice(i * PART_SIZE, (i + 1) * PART_SIZE)
      .arrayBuffer();
    batch.set(
      doc(db, "leaveApplications", recordId, "fileParts", `${docId}_${i}`),
      {
        recordId,
        docId,
        uploadedBy: uid,
        name: file.name || "attachment",
        type: file.type || "application/octet-stream",
        bytes: Bytes.fromUint8Array(new Uint8Array(bytes)),
      },
    );
  }

  try {
    await batch.commit();
  } catch (err) {
    if (err?.code === "permission-denied") {
      throw Error(
        "Upload permission denied. Ask the administrator to publish the updated Firestore rules.",
      );
    }
    throw Error(err?.message || "Could not upload the supporting document.");
  }

  return {
    id: docId,
    name: file.name || "attachment",
    type: file.type || "application/octet-stream",
    size: file.size,
    storage: "firestore",
    provider: "firestore",
    leaveDoc: {
      recordId,
      docId,
      parts,
      type: file.type || "application/octet-stream",
    },
  };
}

export async function readLeaveAttachment({ recordId, docId, parts, type }) {
  if (
    !recordId ||
    !docId ||
    recordId.includes("/") ||
    docId.includes("/") ||
    !Number.isInteger(parts) ||
    parts < 1 ||
    parts > 7
  ) {
    throw Error("Invalid leave attachment reference.");
  }
  const db = getFirestoreDb();
  const chunks = await Promise.all(
    Array.from({ length: parts }, async (_, i) => {
      const snap = await getDocFromServer(
        doc(db, "leaveApplications", recordId, "fileParts", `${docId}_${i}`),
      );
      if (!snap.exists()) throw Error("Attachment is incomplete.");
      return snap.data().bytes.toUint8Array();
    }),
  );
  return new Blob(chunks, { type: type || "application/octet-stream" });
}
