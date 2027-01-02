import { queryPrompt } from "../src/shared/services/queryPlanner.js";
import { permittedTables } from "../src/shared/services/schoolSchema.js";

export async function verifyStaff(token, env = process.env, request = fetch) {
  const { VITE_FIREBASE_API_KEY: key, VITE_FIREBASE_PROJECT_ID: project } = env;
  if (!key || !project) return false;
  const auth = await request(
    "https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" +
      encodeURIComponent(key),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: token }),
      signal: AbortSignal.timeout(4000),
    },
  );
  if (!auth.ok) return false;
  const account = (await auth.json()).users?.[0];
  const uid = account?.localId;
  if (!uid || account.disabled) return false;
  // Read only the signed-in user's access fields under Firestore rules.
  const result = await request(
    "https://firestore.googleapis.com/v1/projects/" +
      encodeURIComponent(project) +
      "/databases/(default)/documents/users/" +
      encodeURIComponent(uid) +
      "?mask.fieldPaths=role&mask.fieldPaths=status&mask.fieldPaths=accountStatus&mask.fieldPaths=permissions",
    {
      headers: { Authorization: "Bearer " + token },
      signal: AbortSignal.timeout(4000),
    },
  );
  if (!result.ok) return false;
  const user = (await result.json()).fields;
  const role = user?.role?.stringValue;
  if (
    user?.status?.stringValue !== "Active" ||
    ["Disabled", "Inactive"].includes(user.accountStatus?.stringValue) ||
    !["admin", "clerk"].includes(role)
  )
    return false;
  const permissions = new Set(
    (user.permissions?.arrayValue?.values || []).map((p) => p.stringValue),
  );
  return permittedTables(role === "admin", (permission) =>
    permissions.has(permission),
  );
}
export function createHandler(verify, request, env = process.env) {
  return async (req, res) => {
    res.setHeader?.("Cache-Control", "private, no-store");
    const key = env.GEMINI_API_KEY;
    if (env.VITE_STAFF_ONLY !== "true" || !key) return res.status(404).end();
    if (req.method !== "POST") return res.status(405).end();
    const token = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
    if (!token) return res.status(401).end();
    const prompt = queryPrompt(req.body);
    if (!prompt) return res.status(400).end();
    let allowed;
    try {
      allowed = await verify(token);
      if (!allowed || !req.body.tables.every((name) => allowed.includes(name)))
        return res.status(403).end();
    } catch {
      return res.status(504).end();
    }
    try {
      const response = await request(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": key,
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0,
              responseMimeType: "application/json",
              responseSchema: {
                type: "OBJECT",
                properties: {
                  title: { type: "STRING" },
                  sql: { type: "STRING" },
                },
                required: ["title", "sql"],
              },
              maxOutputTokens: 2048,
            },
          }),
          signal: AbortSignal.timeout(18000),
        },
      );
      if (!response.ok)
        return res
          .status(
            response.status === 429 ? 429 : response.status === 503 ? 503 : 502,
          )
          .end();

      const parts =
        (await response.json()).candidates?.[0]?.content?.parts || [];
      const plan = JSON.parse(
        parts
          .filter((p) => !p.thought)
          .map((p) => p.text)
          .join(""),
      );
      if (typeof plan.sql !== "string" || typeof plan.title !== "string")
        return res.status(502).end();
      const allowedSet = new Set(allowed.map((t) => String(t).toLowerCase()));
      const sqlRefs = [
        ...plan.sql.matchAll(/\b(?:from|join)\s+["`[]?([a-zA-Z_][a-zA-Z0-9_]*)["`\]]?/gi),
      ].map((m) => m[1].toLowerCase());
      if (sqlRefs.some((t) => t && !allowedSet.has(t))) {
        return res.status(403).json({ error: "Requested data is not permitted for this account." });
      }
      return res.status(200).json({
        title: plan.title.slice(0, 200),
        sql: plan.sql.trim().replace(/;$/, ""),
      });
    } catch (error) {
      return res.status(error.name === "TimeoutError" ? 504 : 502).end();
    }
  };
}
export default createHandler(verifyStaff, fetch);
