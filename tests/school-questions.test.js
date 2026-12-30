import { test } from "node:test";
import assert from "node:assert/strict";
import {
  schoolAnswer,
  schoolQuery,
} from "../src/shared/services/schoolQuestions.js";
const date = "2027-01-01";
const question = "How many students were present yesterday in the school?";
const register = {
  classId: "a",
  date: "2026-12-31",
  sessionId: "s",
  status: "Submitted",
  marks: { one: "Present", two: "Late", three: "Absent" },
};
const db = {
  classes: [
    { id: "a", name: "Class 8", sectionId: "sec" },
    { id: "b", name: "Class 9" },
    { id: "x", name: "Class 10" },
  ],
  sections: [{ id: "sec", name: "A" }],
  attendance: [
    register,
    { ...register, classId: "b", marks: { one: "Present", four: "Present" } },
    { ...register, status: "Draft", classId: "x", marks: { five: "Present" } },
    { ...register, sessionId: "other", marks: { six: "Present" } },
    { ...register, date, marks: { seven: "Absent" } },
  ],
  staffAttendance: [
    { date, teacherId: "t", status: "Late" },
    { date, clerkId: "c", status: "Present" },
  ],
  feePayments: [
    {
      status: "Completed",
      amountPaise: 40010,
      paymentDate: register.date,
      sessionId: "s",
    },
    { status: "Cancelled", amountPaise: 80000, paymentDate: register.date },
  ],
  studentEnrollments: [
    { studentId: "one", classId: "a", status: "Active" },
    { studentId: "two", classId: "a", status: "Withdrawn" },
  ],
};
const ctx = { db, sessionId: "s", date, admin: true };
const answer = (q, context = ctx) =>
  schoolAnswer(schoolQuery(q, date), context);
test("school-wide attendance deduplicates students, includes late and flags missing registers", () => {
  const reply = answer(question);
  assert.match(
    reply,
    /31 Dec 2026.*3 present.*1 late.*1 absent.*75%.*2 submitted.*Missing registers.*Class 10/,
  );
  assert.equal(answer("कल कितने छात्र उपस्थित थे?"), reply);
  assert.equal(answer("kal kitne bachhe present the"), reply);
  assert.equal(answer("Attendance 31/12/2026"), reply);
  assert.equal(answer("Attendance 31 December 2026"), reply);
  assert.match(answer("Attendance today"), /0 present.*1 absent/);
});
test("class and date follow-ups preserve scope", () => {
  const plan = schoolQuery(
    "What about Class 8A?",
    date,
    schoolQuery(question, date),
  );
  assert.match(schoolAnswer(plan, ctx), /Class 8 A.*2 present/);
  assert.match(
    schoolAnswer(schoolQuery("And today?", date, plan), ctx),
    /Class 8 A.*0 present/,
  );
  assert.match(answer("Class 10 attendance yesterday"), /unknown/);
  assert.match(answer("Class 11 attendance yesterday"), /find that class/);
  assert.match(answer("Attendance last week"), /one past or current day/);
});
test("check permissions before computing results, including after permissions change", () => {
  const clerk = { ...ctx, admin: false, can: (p) => p === "attendance.view" };
  assert.equal(answer(question, clerk), answer(question));
  assert.match(
    answer("How much did we collect in fees yesterday?", clerk),
    /permission/,
  );
  assert.match(answer(question, { ...clerk, can: () => false }), /permission/);
  assert.match(answer("Teacher attendance today", clerk), /1 late/);
  assert.doesNotMatch(answer("Teacher attendance today", clerk), /1 present/);
});
test("enrolment and collection totals use current records", () => {
  assert.match(answer("How many students are in Class 8?"), /1 active student/);
  assert.match(
    answer("How much did we collect in fees yesterday?"),
    /400.10.*1 completed/,
  );
  assert.equal(schoolQuery("Which teachers are behind schedule?", date), null);
});
test("ambiguous duplicates are excluded explicitly", () => {
  const attendance = [register, { ...register, marks: { one: "Absent" } }];
  assert.match(
    answer(question, { ...ctx, db: { ...db, attendance } }),
    /1 present.*1 conflicting/,
  );
});
