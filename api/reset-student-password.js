import crypto from "node:crypto";
import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";

function getAdminApp() {
  if (getApps().length) return getApps()[0];
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) {
    throw Error(
      "Server is missing FIREBASE_SERVICE_ACCOUNT environment variable. Add your Firebase service account JSON in Vercel Project Settings → Environment Variables.",
    );
  }
  let serviceAccount;
  try {
    serviceAccount = JSON.parse(raw);
  } catch {
    throw Error("FIREBASE_SERVICE_ACCOUNT is not valid JSON.");
  }
  return initializeApp({ credential: cert(serviceAccount) });
}

function generateTempPassword(length = 14) {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const symbols = "!@#$%&*?";
  const all = upper + lower + digits + symbols;
  const pick = (str) => str[crypto.randomInt(str.length)];
  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  while (chars.length < length) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

export default async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    return res.status(204).end();
  }
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed." });
  }

  try {
    const app = getAdminApp();
    const auth = getAuth(app);
    const db = getFirestore(app);

    const header = String(req.headers.authorization || "");
    const idToken = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    if (!idToken) {
      return res.status(401).json({ error: "Sign in required." });
    }

    const decoded = await auth.verifyIdToken(idToken);
    const callerSnap = await db.collection("users").doc(decoded.uid).get();
    const caller = callerSnap.data();
    if (!caller || caller.status !== "Active" || caller.accountStatus === "Disabled") {
      return res.status(403).json({ error: "Account is unavailable." });
    }
    const isAdmin = caller.role === "admin";
    const isPermittedClerk =
      caller.role === "clerk" &&
      Array.isArray(caller.permissions) &&
      caller.permissions.includes("students.resetPassword");
    if (!isAdmin && !isPermittedClerk) {
      return res.status(403).json({ error: "Insufficient permissions to reset student passwords." });
    }

    const { profileId, reason, identityVerified, newPassword } = req.body || {};
    if (!profileId || typeof profileId !== "string") {
      return res.status(400).json({ error: "Student profileId is required." });
    }
    if (!identityVerified) {
      return res.status(400).json({ error: "Verify student or guardian identity first." });
    }
    if (!String(reason || "").trim()) {
      return res.status(400).json({ error: "Provide an audit reason for resetting this password." });
    }

    const stuSnap = await db.collection("students").doc(profileId).get();
    if (!stuSnap.exists) {
      return res.status(404).json({ error: "Student record not found." });
    }
    const student = stuSnap.data();

    const userQuery = await db
      .collection("users")
      .where("profileId", "==", profileId)
      .where("role", "==", "student")
      .limit(1)
      .get();

    if (userQuery.empty) {
      return res.status(404).json({ error: "This student does not have a portal login account yet." });
    }

    const userDoc = userQuery.docs[0];
    const user = userDoc.data();
    const authUid = user.authUid || user.uid || userDoc.id;

    const temporaryPassword =
      typeof newPassword === "string" && newPassword.trim().length >= 6
        ? newPassword.trim()
        : generateTempPassword(14);

    await auth.updateUser(authUid, { password: temporaryPassword });
    await auth.revokeRefreshTokens(authUid);

    const now = new Date().toISOString();
    await userDoc.ref.set(
      {
        mustChangePassword: true,
        passwordChangeRequired: true,
        accountStatus: "Password Setup Pending",
        lastResetAt: now,
        lastResetBy: decoded.uid,
        revision: (Number(user.revision) || 1) + 1,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );

    const auditId = crypto.randomUUID();
    await db.collection("auditLogs").doc(auditId).set({
      id: auditId,
      actorId: decoded.uid,
      action: "Reset student password",
      entityType: "users",
      entityId: userDoc.id,
      timestamp: now,
      previous: { accountStatus: user.accountStatus || "Active" },
      updated: { accountStatus: "Password Setup Pending", lastResetAt: now },
      reason: String(reason).trim(),
    });

    return res.status(200).json({
      loginId: user.loginId || student.studentId || student.phone || "",
      studentId: student.studentId || user.loginId || "",
      temporaryPassword,
      studentName: student.name || "",
      profileId,
      role: "student",
    });
  } catch (err) {
    console.error("[reset-student-password]", err);
    return res.status(500).json({
      error: err?.message || "Failed to reset student password.",
    });
  }
}
