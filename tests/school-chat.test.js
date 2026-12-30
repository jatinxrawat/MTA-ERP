import test from "node:test";
import assert from "node:assert/strict";
import initSqlJs from "sql.js";
import {
  queryPrompt,
  encodeQuestions,
} from "../src/shared/services/queryPlanner.js";
import { runQuery } from "../src/shared/services/queryEngine.js";
import { salaryLookup } from "../src/shared/services/salaryLookup.js";
import {
  schoolTables,
  permittedTables,
} from "../src/shared/services/schoolSchema.js";
const SQL = await initSqlJs();
const db = {
  teachers: [
    { id: "t1", name: "Alpha" },
    { id: "t2", name: "Beta" },
  ],
  teacherSalarySettings: [
    { teacherId: "t1", monthlySalary: 55000 },
    { teacherId: "t2", monthlySalary: 28000 },
  ],
  users: [{ password: "secret" }],
  students: [
    { id: "one", name: "TestPerson", phone: "secret", classId: "a" },
    { id: "two", name: "Other", classId: "a" },
  ],
  classes: [{ name: "8", id: "a" }],
  attendance: [
    {
      date: "2026-12-29",
      classId: "a",
      status: "Submitted",
      marks: { one: "Late", two: "Absent" },
    },
    {
      date: "2026-12-29",
      classId: "a",
      status: "Draft",
      marks: { one: "Late" },
    },
  ],
  feePayments: [
    {
      sessionId: "s",
      studentId: "one",
      amountPaise: 24900,
      status: "Completed",
    },
    {
      sessionId: "s",
      studentId: "two",
      amountPaise: 55000,
      status: "Completed",
    },
    {
      sessionId: "old",
      studentId: "one",
      amountPaise: 9000,
      status: "Completed",
    },
  ],
};
test("chat salary and fees are rupees even when the model proposes a second conversion", () => {
  assert.deepEqual(
    execute(
      "SELECT monthlySalaryINR FROM teacherSalarySettings ORDER BY monthlySalaryINR DESC",
    ).rows,
    [[55000], [28000]],
  );
  assert.throws(
    () => execute("SELECT monthlySalaryINR / 100.0 FROM teacherSalarySettings"),
    /Currency/,
  );
  assert.deepEqual(execute("SELECT SUM(amountINR) FROM feePayments").rows, [
    [799],
  ]);
  assert.throws(() =>
    execute("SELECT monthlySalaryINR FROM teacherSalarySettings", false),
  );
});
test("offline salary lookups preserve rupees, permissions and joint highest salaries", () => {
  const question = "What is the highest salary of any teacher and what it is?";
  assert.deepEqual(salaryLookup(question, { db, admin: true }).rows, [
    ["Alpha", 55000],
  ]);
  assert.deepEqual(
    salaryLookup("Beta’s monthly salary?", {
      db,
      can: (p) => p === "payroll.manage",
    }).rows,
    [["Beta", 28000]],
  );
  assert.match(salaryLookup(question, { db }).title, /access/);
  const tied = {
    ...db,
    teacherSalarySettings: db.teacherSalarySettings.map((r) => ({
      ...r,
      monthlySalary: 55000,
    })),
  };
  assert.equal(
    salaryLookup(question, { db: tied, admin: true }).rows.length,
    2,
  );
});
test("natural phrasing stays intact while names and amounts remain local", () => {
  const { turns, values } = encodeQuestions(
    [
      "Which class brought in the most money?",
      "What is Alpha’s salary?",
      "Do we have any teachers earning above 40,000?",
    ],
    new Set(["alpha"]),
  );
  assert.equal(turns[0].join(" "), "which class brought in the most money ?");
  assert.equal(turns[1].join(" "), "what is $person0 salary ?");
  assert.equal(values.$num1, 40000);
  assert.doesNotMatch(
    queryPrompt({ turns, tables: permittedTables(true) }),
    /alpha|40000/i,
  );
});
function execute(sql, admin = true, values = {}) {
  const tables = schoolTables({
    db,
    sessionId: "s",
    admin,
    can: (p) => p === "attendance.view",
    sql,
  });
  return runQuery(SQL, { sql, tables, values });
}
test("plan combines school records and binds values without sending rows", () => {
  const { turns, values } = encodeQuestions([
    "How much did TestPerson pay?",
    "show late students above 200",
  ]);
  const prompt = queryPrompt({ tables: permittedTables(true), turns });
  assert.ok(prompt);
  assert.doesNotMatch(prompt, /TestPerson|200|secret/);
  assert.equal(
    queryPrompt({ tables: ["students"], turns: [["TestPerson"]] }),
    null,
  );
  assert.equal(queryPrompt({ tables: ["users"], turns }), null);
  assert.equal(Object.values(values).includes(200), true);
  const result = execute(
    "SELECT s.name, sum(f.amountINR) AS INR FROM students s JOIN studentAttendance a ON s.id=a.studentId JOIN feePayments f ON f.studentId=s.id WHERE a.mark='Late' GROUP BY s.id HAVING INR > $num0",
    true,
    { $num0: 200 },
  );
  assert.deepEqual(result.rows, [["TestPerson", 249]]);
});
test("bound private text cannot change a query", () => {
  const sql = "SELECT name FROM students WHERE name=$text0";
  assert.deepEqual(execute(sql, true, { $text0: "' OR 1=1 --" }).rows, []);
  assert.deepEqual(execute(sql, true, { $text0: "TestPerson" }).rows, [
    ["TestPerson"],
  ]);
});
test("no authentication fields or restricted collections, no writes", () => {
  for (const sql of [
    "SELECT * FROM users",
    "SELECT phone FROM students",
    "DELETE FROM students",
    "SELECT * FROM students; DROP TABLE students",
    "SELECT * FROM students JOIN pragma_table_info('students')",
    "SELECT randomblob(500) FROM students",
    "SELECT $missing FROM classes",
  ])
    assert.throws(() => execute(sql));
  assert.throws(() => execute("SELECT name FROM students", false));
  assert.throws(() => execute("SELECT SUM(amountINR) FROM feePayments", false));
  assert.deepEqual(
    execute("SELECT count(id),sum(present) FROM studentAttendance", false).rows,
    [[2, 1]],
  );
});
test("query returns ranked groups and supports multi-step SQL", () => {
  const result = execute(
    "WITH totals AS (SELECT classId, SUM(amountINR) AS paid FROM feePayments JOIN students ON studentId=students.id GROUP BY classId) SELECT name, paid FROM totals JOIN classes ON classes.id=classId ORDER BY paid DESC",
  );
  assert.deepEqual(result.rows, [["8", 799]]);
});
