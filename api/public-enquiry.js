import crypto from "node:crypto";
import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const ALLOWED_ORIGINS = [
  "https://motherteresaacademybaraut.in",
  "https://www.motherteresaacademybaraut.in",
];

function isAllowedOrigin(origin) {
  if (!origin) return true;
  if (ALLOWED_ORIGINS.includes(origin)) return true;
  try {
    const { hostname } = new URL(origin);
    return (
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname.endsWith(".motherteresaacademybaraut.in") ||
      hostname.endsWith(".vercel.app") ||
      hostname.endsWith(".web.app") ||
      hostname.endsWith(".firebaseapp.com") ||
      hostname.endsWith(".netlify.app")
    );
  } catch {
    return false;
  }
}

function setCorsHeaders(req, res) {
  const origin = String(req.headers.origin || "");
  if (origin && isAllowedOrigin(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  } else {
    res.setHeader("Access-Control-Allow-Origin", "*");
  }
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

function getAdminApp() {
  if (getApps().length) return getApps()[0];
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) {
    throw Error(
      "Server is missing FIREBASE_SERVICE_ACCOUNT environment variable.",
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

function cleanText(value, maxLength = 500) {
  return String(value ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, maxLength);
}

function istToday() {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(new Date());
}

async function resolveActiveSessionId(db) {
  try {
    const activeSnap = await db
      .collection("academicSessions")
      .where("status", "==", "Active")
      .limit(1)
      .get();
    if (!activeSnap.empty) return activeSnap.docs[0].id;
    const wsSnap = await db.collection("workspaces").doc("school-erp-v2").get();
    if (wsSnap.exists && wsSnap.data()?.sessionId) {
      return String(wsSnap.data().sessionId);
    }
  } catch {
    // Non-fatal: enquiry is still saved even if session lookup fails
  }
  return "";
}

export default async function handler(req, res) {
  setCorsHeaders(req, res);

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed." });
  }

  try {
    const body =
      typeof req.body === "string"
        ? JSON.parse(req.body || "{}")
        : req.body || {};

    const guardianName = cleanText(
      body.guardianName || body.parentName || body.name,
      120,
    );
    const applicantName =
      cleanText(body.applicantName || body.studentName, 120) || guardianName;
    const guardianPhone = cleanText(body.phone || body.guardianPhone, 30);
    const guardianEmail = cleanText(body.email || body.guardianEmail, 160);
    const targetClassLabel = cleanText(
      body.grade || body.targetClassLabel || "General Admission Enquiry",
      120,
    );
    const notes = cleanText(body.message || body.notes, 1500);
    const rawSource = cleanText(body.source, 80);
    const source = rawSource
      ? rawSource.toLowerCase().startsWith("website")
        ? rawSource
        : `Website · ${rawSource}`
      : "Website";

    if (!guardianName) {
      return res
        .status(400)
        .json({ error: "Parent / guardian name is required." });
    }
    const phoneDigits = guardianPhone.replace(/\D/g, "");
    if (phoneDigits.length < 6) {
      return res
        .status(400)
        .json({ error: "A valid contact phone number is required." });
    }

    const app = getAdminApp();
    const db = getFirestore(app);
    const sessionId = await resolveActiveSessionId(db);
    const enquiryDate = istToday();
    const year = enquiryDate.slice(0, 4);
    const randomSuffix = String(crypto.randomInt(1000, 9999));
    const id = `enq-web-${crypto.randomBytes(5).toString("hex")}`;
    const enquiryNo = `ENQ-${year}-W${randomSuffix}`;
    const now = new Date().toISOString();

    const record = {
      id,
      enquiryNo,
      applicantName,
      guardianName,
      guardianPhone,
      guardianEmail,
      targetClassId: "",
      targetClassLabel,
      sessionId,
      enquiryDate,
      followUpDate: "",
      source,
      notes,
      status: "New",
      handledBy: "Website Sync",
      createdAt: now,
      updatedAt: now,
    };

    await db.collection("admissionEnquiries").doc(id).set(record);

    return res.status(201).json({
      success: true,
      id,
      enquiryNo,
    });
  } catch (err) {
    console.error("[public-enquiry]", err);
    return res.status(500).json({
      error: err?.message || "Failed to record admission enquiry.",
    });
  }
}
