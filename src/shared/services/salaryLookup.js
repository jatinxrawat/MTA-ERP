// Read the same rupee values as the teacher settings page when planning is unavailable.
export function salaryLookup(question, { db, admin, can = () => false }) {
  const q = question.toLowerCase();
  if (
    !/\b(salary|salaries|wages?|highest paid|lowest paid|tankha)\b|वेतन/.test(q)
  )
    return null;
  if (!admin && !can("payroll.manage"))
    return { title: "Your account doesn’t have payroll access." };
  if (
    /\d|\b(last|net|gross|annual|yearly|deductions?|average|median|total|second|third|increase|decrease|above|below|more|less|difference|history|paid in|past|previous)\b/.test(
      q,
    )
  )
    return null;
  const tokens = new Set(q.match(/[\p{L}\p{M}]+/gu) || []);
  const people = (db.teachers || []).filter(
    (t) => !["Archived", "Inactive", "Disabled"].includes(t.status),
  );
  const names = people.filter((t) =>
    t.name
      ?.toLowerCase()
      .split(/\s+/)
      .some((w) => w.length > 1 && tokens.has(w)),
  );
  const high = /\b(highest|largest|maximum|biggest|most)\b/.test(q);
  const low = /\b(lowest|smallest|minimum|least)\b/.test(q);
  if (!names.length && !high && !low && !/\b(all|list|every|each)\b/.test(q))
    return null;
  const byTeacher = new Map(
    (db.teacherSalarySettings || []).map((s) => [
      s.teacherId,
      Number(s.monthlySalary),
    ]),
  );
  const rows = (names.length ? names : people)
    .map((t) => [t.name, byTeacher.get(t.id)])
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1]);
  const selected =
    high || low
      ? rows.filter(
          ([, v]) =>
            (high && v === rows[0][1]) || (low && v === rows.at(-1)[1]),
        )
      : rows;
  return {
    title: names.length
      ? "Matching teachers’ monthly salaries"
      : high && !low
        ? "Highest monthly salary"
        : low && !high
          ? "Lowest monthly salary"
          : "Monthly salaries",
    columns: ["Teacher", "Monthly salary (INR)"],
    rows: selected.slice(0, 200),
    more: selected.length > 200,
    sources: ["teacherSalarySettings", "teachers"],
  };
}
