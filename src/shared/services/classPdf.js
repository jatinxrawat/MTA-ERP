import { Bytes, doc, getDocFromServer, writeBatch } from "firebase/firestore";
import { getFirestoreDb } from "../../config/firebase/index.js";

// Keep the bytes out of the workspace listeners and below the document limit.
const partSize = 768 * 1024;
export async function storeClassPdf(file, kind, recordId, classId, teacherId) {
  const db = getFirestoreDb();
  const batch = writeBatch(db);
  const collection = kind === "homework" ? "homework" : "learningResources";
  const parts = Math.ceil(file.size / partSize);
  for (let i = 0; i < parts; i++) {
    const bytes = await file
      .slice(i * partSize, (i + 1) * partSize)
      .arrayBuffer();
    batch.set(doc(db, collection, recordId, "pdfParts", String(i)), {
      classId,
      teacherId,
      bytes: Bytes.fromUint8Array(new Uint8Array(bytes)),
    });
  }
  await batch.commit();
  return {
    id: recordId,
    name: file.name,
    type: "application/pdf",
    size: file.size,
    classPdf: { collection, recordId, parts },
  };
}

export async function readClassPdf({ collection, recordId, parts }) {
  if (
    !["homework", "learningResources"].includes(collection) ||
    !Number.isInteger(parts) ||
    parts < 1 ||
    parts > 7 ||
    !/^[a-f0-9-]{36}$/.test(recordId)
  )
    throw Error("Invalid PDF reference.");
  const data = await Promise.all(
    Array.from({ length: parts }, async (_, i) => {
      const part = await getDocFromServer(
        doc(getFirestoreDb(), collection, recordId, "pdfParts", String(i)),
      );
      if (!part.exists()) throw Error("PDF is incomplete.");
      return part.data().bytes.toUint8Array();
    }),
  );
  const pdf = new Blob(data, { type: "application/pdf" });
  if ((await pdf.slice(0, 5).text()) !== "%PDF-") throw Error("Invalid PDF.");
  return pdf;
}
