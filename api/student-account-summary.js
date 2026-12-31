import { studentAccountSummary } from "../functions/studentAccountSummary.js";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getAdminApp } from "./_firebaseAdmin.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method !== "POST") return res.status(405).end();
  const profileId = req.body?.profileId;
  if (typeof profileId !== "string" || !profileId || profileId.includes("/")) {
    return res.status(400).end();
  }
  try {
    const app = getAdminApp();
    const token = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
    const caller = token && await getAuth(app).verifyIdToken(token, true).catch(() => null);
    if (!caller) return res.status(401).end();
    const db = getFirestore(app);
    const clerk = (await db.collection("users").doc(caller.uid).get()).data();
    if (clerk?.role !== "clerk" || clerk.status !== "Active" ||
        ["Disabled", "Inactive"].includes(clerk.accountStatus) ||
        !Array.isArray(clerk.permissions) || !clerk.permissions.includes("students.view")) return res.status(403).end();
    const summary = await studentAccountSummary(db, clerk, profileId);
    if (!summary) return res.status(404).end();
    return res.json(summary);
  } catch {
    return res.status(500).json({ error: "Could not load student account details." });
  }
}
