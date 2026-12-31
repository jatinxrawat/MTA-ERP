import { initializeApp, cert, getApps } from "firebase-admin/app";

export function getAdminApp() {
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
