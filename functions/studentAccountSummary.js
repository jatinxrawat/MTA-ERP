// Only return fields needed by the student Manage dialog.
export async function studentAccountSummary(db, clerk, profileId) {
  if (typeof profileId !== "string" || !profileId || profileId.includes("/")) return null;
  const student = (await db.collection("students").doc(profileId).get()).data();
  if (!student || (student.branchId || "main") !== (clerk.branchId || "main")) {
    return null;
  }
  const users = db.collection("users");
  let user;
  if (typeof student.authUid === "string" && student.authUid && !student.authUid.includes("/")) {
    const linked = (await users.doc(student.authUid).get()).data();
    if (linked?.role === "student" && linked.profileId === profileId) user = linked;
  }
  if (!user) {
    const result = await users.where("profileId", "==", profileId)
      .where("role", "==", "student").limit(1).get();
    user = result.docs[0]?.data();
  }
  if (user?.branchId && user.branchId !== (clerk.branchId || "main")) return null;
  if (!user) return { account: null };
  const account = { role: "student", profileId, summaryOnly: true, linked: true };
  for (const key of ["status", "accountStatus", "mustChangePassword",
    "passwordChangeRequired", "createdAt", "lastLoginAt", "lastResetAt", "passwordChangedAt"]) {
    const value = user[key];
    account[key] = value?.toDate?.().toISOString() ?? value ?? null;
  }
  return { account };
}
