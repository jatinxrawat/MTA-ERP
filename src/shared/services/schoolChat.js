import { getFirebaseAuth } from "../../config/firebase/index.js";
import { encodeQuestions } from "./queryPlanner.js";
import { permittedTables, schoolTables } from "./schoolSchema.js";
import { today } from "../utils/dates.js";

function execute(payload) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(
      new URL("./schoolQuery.worker.js", import.meta.url),
      { type: "module" },
    );
    const finish = (result) => {
      clearTimeout(timer);
      worker.terminate();
      if (result?.columns) resolve(result);
      else reject(Error("query"));
    };
    const timer = setTimeout(() => finish(), 10000);
    worker.onmessage = (event) => finish(event.data);
    worker.onerror = () => finish();
    worker.postMessage(payload);
  });
}

export async function askSchool(questions, workspace) {
  const user = getFirebaseAuth()?.currentUser;
  let token = await user?.getIdToken();
  if (!token) throw Error("auth");
  const tables = permittedTables(workspace.admin, workspace.can);
  const privateWords = new Set();
  for (const table of [
    "students",
    "teachers",
    "clerks",
    "admissionEnquiries",
    "admissionApplications",
  ]) {
    if (!tables.includes(table)) continue;
    for (const row of workspace.db[table] || []) {
      const name = String(row.name || row.applicantName || "").toLowerCase();
      for (const word of name.match(/[\p{L}\p{M}]{2,}/gu) || [])
        privateWords.add(word);
    }
  }
  const { turns, values } = encodeQuestions(questions, privateWords);
  values.$today = today();
  for (const repair of [false, true]) {
    const response = await fetch("/api/staff-intent", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ turns, tables, repair }),
      signal: AbortSignal.timeout(29000),
    });
    if (!response.ok) {
      if (!repair && [401, 403].includes(response.status)) {
        token = await user.getIdToken(true);
        continue;
      }
      if (!repair && [502, 503].includes(response.status)) {
        await new Promise((resolve) => setTimeout(resolve, 750));
        continue;
      }
      throw Error(
        {
          400: "input",
          401: "auth",
          403: "auth",
          404: "setup",
          429: "quota",
          504: "timeout",
        }[response.status] || "offline",
      );
    }
    const { title, sql } = await response.json();
    if (!sql) return { title };
    const data = schoolTables({ ...workspace, sql });
    try {
      const result = await execute({ sql, tables: data, values });
      return { ...result, title };
    } catch {
      if (repair) throw Error("query");
    }
  }
}
