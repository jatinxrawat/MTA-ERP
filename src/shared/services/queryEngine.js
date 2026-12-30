import { schema } from "./schoolSchema.js";

// The model only supplies a single read statement. The isolated DB has no Firestore
// connection, file mounts, application callbacks or write privileges during execution.
export function checkStatement(sql, values) {
  if (
    typeof sql !== "string" ||
    sql.length > 5000 ||
    !/^\s*(select|with)\b/i.test(sql) ||
    /;|--|\/\*|\0|\b(attach|detach|pragma|sqlite_\w*|pragma_\w*|insert|update|delete|replace\s+into|alter|drop|create|vacuum|analyze|reindex|transaction|commit|rollback|recursive|randomblob|zeroblob|printf|format|load_extension|readfile|writefile|fts3_tokenizer|eval)\b/i.test(
      sql,
    )
  )
    throw Error("Unsupported statement");
  for (const key of sql.match(/\$\w+/g) || [])
    if (!Object.hasOwn(values, key)) throw Error("Unknown parameter");
  if (
    /\b(?:teacherSalarySettings|payrollRecords|payrollEstimates|fee\w+)\b/i.test(
      sql,
    ) &&
    /(?:\/\s*\(*\s*100(?:\.0*)?(?![\d.])|\*\s*0?\.01\b)/i.test(sql)
  )
    throw Error("Currency already in rupees");
}
export function runQuery(SQL, { tables, sql, values }) {
  checkStatement(sql, values);
  const db = new SQL.Database();
  try {
    db.run("PRAGMA temp_store=MEMORY");
    db.run("BEGIN");
    const sources = [];
    for (const [name, rows] of Object.entries(tables)) {
      if (!Object.hasOwn(schema, name)) throw Error("Invalid table");
      const fields = schema[name];
      db.run(
        'CREATE TABLE "' +
          name +
          '" (' +
          fields.map((f) => '"' + f + '" COLLATE NOCASE').join(",") +
          ")",
      );
      if (!new RegExp("\\b" + name + "\\b", "i").test(sql)) continue;
      sources.push(name);
      const insert = db.prepare(
        'INSERT INTO "' +
          name +
          '" VALUES (' +
          fields.map(() => "?").join(",") +
          ")",
      );
      try {
        for (const row of rows) insert.run(row);
      } finally {
        insert.free();
      }
    }
    if (!sources.length) throw Error("Missing source");
    db.run("COMMIT");
    db.run("PRAGMA query_only=ON");
    const stmt = db.prepare("SELECT * FROM (" + sql + ") LIMIT 201");
    try {
      stmt.bind(values);
      const columns = stmt.getColumnNames();
      if (columns.length > 24) throw Error("Too many columns");
      const rows = [];
      while (stmt.step())
        rows.push(
          stmt.get().map((v) => (typeof v === "string" ? v.slice(0, 500) : v)),
        );
      return {
        columns,
        rows: rows.slice(0, 200),
        more: rows.length > 200,
        sources,
      };
    } finally {
      stmt.free();
    }
  } finally {
    db.close();
  }
}
