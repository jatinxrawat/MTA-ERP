import { homeworkService } from "./homeworkService.js";
import { today, isDate } from "../../shared/utils/dates.js";
import {
  MAX_FILE_SIZE_BYTES,
  uploadClassPdf,
} from "../../shared/services/fileService.js";

export const postTypes = [
  "Announcement",
  "Notes",
  "Question paper",
  "Homework",
];

export async function publishClassPost(
  db,
  { type, targets, title, description, due, file },
) {
  const announcement = type === "Announcement";
  const homework = type === "Homework";
  if (
    !postTypes.includes(type) ||
    !title.trim() ||
    ((announcement || homework) && !description.trim())
  )
    throw Error("Complete the title and message.");
  if (homework && (!isDate(due) || due < today()))
    throw Error("Choose a deadline today or later.");
  if (
    !targets.length ||
    new Set(targets.map((t) => t.classId)).size !== targets.length ||
    targets.some(
      (t) =>
        !db.teacherAssignments.some(
          (a) =>
            a.classId === t.classId &&
            (announcement || a.subjectId === t.subjectId),
        ),
    )
  )
    throw Error("Select assigned classes and subjects.");
  if (!announcement && !homework && !file) throw Error("Attach a PDF.");
  if (
    file &&
    (announcement ||
      !/\.pdf$/i.test(file.name) ||
      file.size > MAX_FILE_SIZE_BYTES ||
      (await file.slice(0, 5).text()) !== "%PDF-")
  )
    throw Error("Choose a valid PDF up to 5 MB.");

  // Each attachment belongs to exactly one section's record. Publish the
  // records together only after every private upload has succeeded.
  const items = [];
  for (const { classId, subjectId } of targets) {
    const draftId = crypto.randomUUID();
    const attachment = file
      ? await uploadClassPdf(
          file,
          homework ? "homework" : "resource",
          draftId,
          classId,
          db.teacherId,
        )
      : null;
    const teacherRecord = (db.teachers || []).find((t) => t.id === db.teacherId);
    const postedByName = teacherRecord?.name || db.actor?.name || "Teacher";
    const postedByRole = db.actor?.role === "admin"
      ? "Admin"
      : db.actor?.role === "clerk"
        ? "Clerk"
        : "Teacher";
    const common = {
      draftId,
      classId,
      subjectId: announcement ? "" : subjectId,
      title: title.trim(),
      description: description.trim(),
      postedByName,
      postedByRole,
    };
    items.push(
      homework
        ? {
            ...common,
            assigned: today(),
            due,
            maxMarks: "",
            instructions: description.trim(),
            attachments: attachment ? [attachment] : [],
            driveLink: "",
            submissionRequired: true,
            allowLateSubmission: true,
            allowResubmission: true,
            allowedFormats: "PDF, Image, Word",
          }
        : { ...common, resourceType: type, file: attachment },
    );
  }
  return homework
    ? homeworkService.save(items, "Published")
    : homeworkService.publishLearningResource(items);
}
