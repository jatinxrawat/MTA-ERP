import initSqlJs from "sql.js";
import wasm from "sql.js/dist/sql-wasm.wasm?url";
import { runQuery } from "./queryEngine.js";
self.onmessage = async ({ data }) => {
  try {
    const SQL = await initSqlJs({ locateFile: () => wasm });
    self.postMessage(runQuery(SQL, data));
  } catch {
    self.postMessage({ error: true });
  }
};
