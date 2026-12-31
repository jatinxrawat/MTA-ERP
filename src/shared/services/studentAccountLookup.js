import { callBackend, getFirebaseAuth } from "../../config/firebase/index.js";
import { readEnv } from "../utils/env.js";

export async function lookupStudentAccount(profileId, signal) {
  if (readEnv("VITE_FIREBASE_USE_FUNCTIONS") === "true") {
    try {
      return (await callBackend("clerkStudentAccountSummary", { profileId })).account;
    } catch (error) {
      if (!["functions/unavailable", "functions/unimplemented"].includes(error.code)) throw error;
    }
  }
  const auth = getFirebaseAuth();
  await auth.authStateReady();
  return requestStudentSummary(auth.currentUser, profileId, signal);
}

export async function requestStudentSummary(user, profileId, signal, send = fetch) {
  if (!user) throw Error("Sign in again to load student account details.");
  for (const forceRefresh of [false, true]) {
    signal.throwIfAborted();
    const token = await user.getIdToken(forceRefresh);
    const response = await send("/api/student-account-summary", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ profileId }),
      signal,
    });
    if (response.status === 401 && !forceRefresh) continue;
    if (response.status === 401) throw Error("Sign in again to load student account details.");
    if (response.status === 403) throw Error("Your Clerk account needs permission to view students.");
    if (response.status === 404) throw Error("Student account lookup unavailable for this branch or server.");
    if (!response.ok) throw Error("Student account service unavailable (" + response.status + ").");
    const payload = await response.json().catch(() => null);
    if (!payload || !Object.hasOwn(payload, "account")) throw Error("Student account service is not configured on this server.");
    return payload.account;
  }
}
