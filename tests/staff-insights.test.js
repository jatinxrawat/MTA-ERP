import test from "node:test";
import assert from "node:assert/strict";
import { insights } from "../src/shared/services/staffInsights.js";
import { concepts, localIntent } from "../src/shared/services/staffIntent.js";
import { createHandler, verifyStaff } from "../staff-service/staff-intent.js";
test("Gemini requires an active admin or clerk account", async () => {
  const env = {
    VITE_FIREBASE_PROJECT_ID: "demo-school",
    VITE_FIREBASE_API_KEY: "fake",
  };
  let role = "clerk",
    status = "Active",
    uid = "staff2",
    disabled = false,
    reads = 0;
  const mock = async (url, options) => {
    if (url.startsWith("https://identitytoolkit.googleapis.com/")) {
      assert.deepEqual(JSON.parse(options.body), { idToken: "test" });
      return {
        ok: true,
        json: async () => ({ users: [{ localId: uid, disabled }] }),
      };
    }
    reads++;
    assert.match(url, /documents\/users\/staff2\?mask/);
    assert.equal(options.headers.Authorization, "Bearer test");
    return {
      ok: true,
      json: async () => ({
        fields: {
          role: { stringValue: role },
          status: { stringValue: status },
        },
      }),
    };
  };
  const verify = () => verifyStaff("test", env, mock);
  const clerkTables = await verify();
  assert.ok(clerkTables.includes("classes"));
  assert.ok(!clerkTables.includes("teacherSalarySettings"));
  role = "student";
  assert.equal(await verify(), false);
  role = "admin";
  status = "Inactive";
  assert.equal(await verify(), false);
  status = "Active";
  disabled = true;
  assert.equal(await verify(), false);
  disabled = false;
  role = "teacher";
  assert.equal(await verify(), false);
  role = "admin";
  assert.ok((await verify()).includes("teacherSalarySettings"));
  assert.equal(reads, 5);
});
const date = "2026-12-30";
const db = {
  teachers: [{ id: "t", name: "Teacher" }],
  syllabi: [{ id: "s", teacherId: "t", sessionId: "a" }],
  syllabusChapters: [{ id: "c", syllabusId: "s" }],
  syllabusTopics: ["Pending", "Completed", "Archived"].map((status) => ({
    status,
    chapterId: "c",
    plannedCompletionDate: "2026-12-29",
    title: "Fractions",
  })),
  academicEvents: [
    { date, title: "Meeting" },
    { date, sessionId: "b" },
    { date: "2027-01-06" },
  ],
};
const fees = {
  rows: [
    {
      student: { name: "Sample" },
      balancePaise: 40000,
      instalments: [
        { remainingPaise: 30000 },
        { remainingPaise: 10000, dueDate: "2026-12-20" },
        { remainingPaise: 0, dueDate: "2026-12-01" },
      ],
    },
  ],
};
test("clerk access and overdue amounts", () => {
  assert.deepEqual(insights({ db, fees, date }), []);
  const reports = insights({ db, fees, date, can: (p) => p === "fees.view" });
  assert.deepEqual(
    reports.map((g) => g.id),
    ["overdue", "balance"],
  );
  assert.deepEqual(
    reports.map((g) => g.total),
    ["₹100", "₹400"],
  );
});
test("selected session, week boundary and topic completion", () => {
  const reports = insights({ db, date, sessionId: "a", admin: true });
  assert.deepEqual(reports.find((g) => g.id === "events").rows, [
    ["Meeting", "30 Dec"],
  ]);
  assert.deepEqual(reports.find((g) => g.id === "syllabus").rows, [
    ["Teacher", "Fractions · due 29 Dec"],
  ]);
});
test("questions stay local and unknown input cannot become a prompt", () => {
  assert.equal(localIntent(concepts("Which teachers are behind?")), "syllabus");
  assert.equal(localIntent(concepts("फीस बाकी है")), "balance");
});
test("endpoint gates access and only transmits fixed vocabulary", async (t) => {
  const original = { ...process.env };
  t.after(() => {
    process.env = original;
  });
  process.env.GEMINI_API_KEY = "fake";
  const req = {
    headers: { authorization: "Bearer test" },
    method: "POST",
    body: {
      turns: [["show", "fees"]],
      tables: ["feePayments"],
      name: "Private",
    },
  };
  const res = {
    status(n) {
      this.code = n;
      return this;
    },
    end() {
      return this.code;
    },
    json(value) {
      return value;
    },
  };
  let allowed = false,
    calls = 0;
  const handler = createHandler(
    async () => allowed && ["feePayments"],
    async (url, options) => {
      calls++;
      assert.doesNotMatch(options.body, /Private/);
      return {
        ok: true,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      title: "Fees",
                      sql: "SELECT COUNT(*) FROM feePayments",
                    }),
                  },
                ],
              },
            },
          ],
        }),
      };
    },
  );
  process.env.VITE_STAFF_ONLY = "false";
  assert.equal(await handler(req, res), 404);
  process.env.VITE_STAFF_ONLY = "true";
  assert.equal(await handler(req, res), 403);
  allowed = true;
  assert.equal(
    await handler(
      { ...req, body: { ...req.body, tables: ["teacherSalarySettings"] } },
      res,
    ),
    403,
  );
  assert.equal(
    await handler(
      {
        ...req,
        body: { turns: [["late", "Private"]], tables: ["attendance"] },
      },
      res,
    ),
    400,
  );
  assert.deepEqual(await handler(req, res), {
    title: "Fees",
    sql: "SELECT COUNT(*) FROM feePayments",
  });
  assert.equal(calls, 1);
});
