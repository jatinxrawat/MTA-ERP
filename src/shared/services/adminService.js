import {
  amount,
  salarySettings,
  estimateSalary,
  payrollInputs,
  frozenPayroll,
  validMonth,
} from "./teacherPayroll.js";
import { schoolConfiguration } from "../database/defaults.js";
import { callBackend, getFirestoreDb, isFirebaseConfigured } from "../../config/firebase/index.js";
import { deleteDoc, doc, serverTimestamp, setDoc } from "firebase/firestore";
import {
  DEFAULT_CLERK_PERMISSIONS,
  teachingPermissions,
} from "../constants/permissions.js";
import { DEFAULT_SECTIONS } from "../database/defaults.js";
import { audit, readDatabase, transaction, uid } from "../database/database.js";
import {
  sessionFor,
  requireAdmin,
  requireClerk,
  verifier,
  provisionFirebaseAuthUser,
} from "./authService.js";
import { readEnv } from "../utils/env.js";
import { ensureExaminationSchema } from "./examinationMigration.js";
import {
  today,
  weekday,
  dayOffset,
  isDate,
  parseWorkingDays,
  schoolWorkingDay,
} from "../utils/dates.js";
import { normalizeGoogleDriveLink } from "../utils/validation.js";
import {
  generateDefaultStudentId,
  isValidStudentId,
  isValidStudentMobile,
  normalizeStudentMobile,
  normalizeStudentUsername,
  studentIdToAuthEmail,
} from "../utils/studentId.js";
import {
  generateStudentTemporaryPassword,
  generateTeacherLoginId,
  generateTeacherTemporaryPassword,
  generateTemporaryPassword,
} from "../utils/passwordPolicy.js";
import { transferClassTeacherData } from "./classHandover.js";
import {
  MAIN_BRANCH_ID,
  normalizeBranchId,
  scopeWorkspaceByBranch,
  stampBranch,
} from "../utils/branchScope.js";

export function readAdminWorkspace() {
  const db = readDatabase();
  const actor = requireAdmin(db);
  const scoped = scopeWorkspaceByBranch(db, actor.branchId);
  scoped.users = scoped.users.map((u) => {
    const record = { ...u };
    delete record.salt;
    delete record.verifier;
    return record;
  });
  return scoped;
}
const tables = { teacher: "teachers", clerk: "clerks", student: "students" };
const stamp = () => new Date().toISOString();
function check(ok, message) {
  if (!ok) throw Error(message);
}
function ref(db, key, id) {
  const r = db[key]?.find((x) => x.id === id);
  check(r, "Select an existing " + key + " record.");
  return r;
}
function unique(rows, field, value, id) {
  check(
    !rows.some(
      (r) =>
        r.id !== id &&
        String(r[field] || "").toLowerCase() === String(value).toLowerCase(),
    ),
    "This " + field + " is already in use.",
  );
}
function serial(rows, field, prefix) {
  let n = 1001;
  const used = new Set(rows.map((x) => x[field]));
  while (used.has(prefix + n)) n++;
  return prefix + n;
}
function profileFields(input) {
  const rest = { ...input };
  for (const key of [
    "temporaryPassword",
    "monthlySalary",
    "paidLeaveAllowance",
    "unpaidLeaveRate",
    "extraPaidLeave",
    "loginId",
    "accountStatus",
    "permissions",
    "assignmentId",
    "classTeacher",
    "subjectId",
    "idempotencyKey",
    "studentId",
    "authUid",
    "admissionYear",
    "provisioningStatus",
    "createdBy",
  ])
    delete rest[key];
  return rest;
}
function enrol(db, student, input) {
  const cls = ref(db, "classes", input.classId);
  check(cls.status !== "Archived", "Choose an active class.");
  const roll =
    Number(input.roll) ||
    Math.max(
      0,
      ...db.students.filter((s) => s.classId === cls.id).map((s) => s.roll),
    ) + 1;
  const peers = db.students.filter(
    (s) => s.classId === cls.id && s.id !== student.id && s.status === "Active",
  );
  check(
    Number.isInteger(roll) && roll > 0 && !peers.some((s) => s.roll === roll),
    "Choose an available positive roll number.",
  );
  check(
    !cls.capacity || peers.length < cls.capacity,
    "This section is at capacity.",
  );
  const old = db.studentEnrollments.find(
    (e) => e.studentId === student.id && e.status === "Active",
  );
  if (!old || old.classId !== cls.id || old.roll !== roll) {
    if (old) Object.assign(old, { status: "Transferred", endDate: today() });
    db.studentEnrollments.push({
      id: uid(),
      studentId: student.id,
      sessionId: cls.sessionId,
      classId: cls.id,
      roll,
      status: "Active",
      startDate: today(),
    });
  }
  Object.assign(student, { classId: cls.id, sessionId: cls.sessionId, roll });
}
async function account(db, role, profile, input) {
  const defaultLoginId =
    role === "student"
      ? profile.studentId
      : ["teacher", "clerk"].includes(role)
        ? generateTeacherLoginId(profile.name)
        : null;
  const loginId = String(
    input.loginId || defaultLoginId || profile.employeeId || profile.admission,
  ).trim();
  check(loginId, "Enter a login ID.");
  unique(db.users, "loginId", loginId);
  const password =
    input.temporaryPassword ||
    (role === "student"
      ? generateStudentTemporaryPassword(profile.name)
      : ["teacher", "clerk"].includes(role)
        ? generateTeacherTemporaryPassword(profile.name)
        : "Mta-" + uid().slice(0, 12));
  const minPwLen = ["student", "teacher", "clerk"].includes(role) ? 6 : 8;
  check(
    password.length >= minPwLen,
    minPwLen === 6
      ? "Use at least six characters for the temporary password."
      : "Use at least eight characters for the temporary password.",
  );
  const salt = uid(),
    isInactive = input.accountStatus === "Inactive",
    accountStatus = isInactive ? "Disabled" : "Active",
    user = {
      id: input.authUid || profile.authUid || uid(),
      uid: input.authUid || profile.authUid || uid(),
      authUid: input.authUid || profile.authUid || "",
      authEmail: input.authEmail || "",
      profileId: profile.id,
      ...(role === "student" ? { studentId: profile.studentId } : {}),
      name: profile.name,
      loginId,
      loginMobile: profile.mobile || profile.phone || loginId,
      role,
      branchId: normalizeBranchId(profile.branchId),
      status: isInactive ? "Inactive" : "Active",
      accountStatus,
      permissions:
        input.permissions !== undefined
          ? input.permissions
          : role === "teacher"
            ? teachingPermissions
            : role === "clerk"
              ? [...DEFAULT_CLERK_PERMISSIONS]
              : [],
      createdAt: stamp(),
      revision: 1,
      mustChangePassword: false,
      passwordChangeRequired: false,
      googleLinked: false,
      googleEmail: "",
      googleLinkedAt: null,
      passwordChangedAt: null,
      lastLoginAt: null,
      recoveryEmail: String(input.recoveryEmail || profile.email || "").trim(),
      recoveryEmailVerified: false,
      salt,
      verifier: await verifier(password, salt),
    };
  db.users.push(user);
  const cls =
    role === "student" ? db.classes.find((c) => c.id === profile.classId) : null;
  const sec = cls
    ? db.sections.find((s) => s.id === cls.sectionId)
    : null;
  return {
    loginId,
    ...(role === "student"
      ? {
          studentId: profile.studentId,
          admission: profile.admission,
          studentName: profile.name,
          className: cls?.name || "—",
          sectionName: sec?.name || "",
          photo: profile.photo || "",
          accountStatus,
          studentPortalUrl: "/student/login",
          authUid: profile.authUid,
        }
      : {}),
    temporaryPassword: password,
    role,
    profileId: profile.id,
    userId: user.id,
  };
}

function payrollActor(db, permission) {
  return sessionFor(db)?.role === "clerk"
    ? requireClerk(db, permission)
    : requireAdmin(db);
}

function setException(db, teacherId, monthKey, value) {
  check(validMonth(monthKey), "Choose a valid exception month.");
  const id = teacherId + "_" + monthKey;
  const row = { id, teacherId, monthKey, extraPaidLeave: amount(value, true) };
  const old = db.teacherLeaveExceptions.find((e) => e.id === id);
  if (old) Object.assign(old, row);
  else db.teacherLeaveExceptions.push(row);
  return row;
}

export function saveSalarySettings(teacherId, input) {
  return transaction((db) => {
    const actor = payrollActor(db, "payroll.manage");
    ref(db, "teachers", teacherId);
    const old = db.teacherSalarySettings.find((s) => s.teacherId === teacherId);
    const row = {
      id: teacherId,
      teacherId,
      ...salarySettings(input),
      updatedAt: stamp(),
    };
    audit(
      db,
      actor,
      "Updated salary settings",
      "teacherSalarySettings",
      teacherId,
      old,
      row,
    );
    if (old) Object.assign(old, row);
    else db.teacherSalarySettings.push(row);
    if (input.extraPaidLeave != null) {
      const previous = db.teacherLeaveExceptions.find(
        (e) => e.teacherId === teacherId && e.monthKey === input.monthKey,
      );
      const before = previous ? { ...previous } : null;
      const exception = setException(
        db,
        teacherId,
        input.monthKey,
        input.extraPaidLeave,
      );
      audit(
        db,
        actor,
        "Set extra paid leave",
        "teacherLeaveExceptions",
        exception.id,
        before,
        exception,
      );
    }
  });
}

export async function registerPerson(role, input) {
  const authorize = (db) =>
    role === "teacher" ? payrollActor(db, "teachers.create") : requireAdmin(db);
  const settings = role === "teacher" ? salarySettings(input) : null;
  if (
    isFirebaseConfigured() &&
    readEnv("VITE_FIREBASE_USE_FUNCTIONS") === "true"
  ) {
    authorize(readDatabase());
    return callBackend("registerSchoolPerson", {
      role,
      input: { ...input, idempotencyKey: input.idempotencyKey || crypto.randomUUID() },
    });
  }
  const nextInput = { ...input };
  if (isFirebaseConfigured()) {
    const db = readDatabase();
    authorize(db);
    check(tables[role], "Choose a supported role.");
    check(String(nextInput.name || "").trim(), "Enter a full name.");
    if (role !== "student") {
      const staff = [...db.teachers, ...db.clerks];
      if (nextInput.employeeId) unique(staff, "employeeId", nextInput.employeeId);
      if (nextInput.email) unique(staff, "email", nextInput.email);
    }
    const tempPassword =
      nextInput.temporaryPassword ||
      (role === "student"
        ? generateStudentTemporaryPassword(nextInput.name)
        : ["teacher", "clerk"].includes(role)
          ? generateTeacherTemporaryPassword(nextInput.name)
          : "Mta-" + uid().slice(0, 12));
    const normalizedMobile = normalizeStudentMobile(
      nextInput.phone || nextInput.mobile || nextInput.loginId || "",
    );
    let authEmail = "";
    if (role === "student") {
      const rawPhone = String(nextInput.phone || nextInput.mobile || "").trim();
      const resolvedStudentId =
        normalizeStudentUsername(nextInput.studentId || nextInput.loginId || "") ||
        generateDefaultStudentId(nextInput.name, rawPhone);
      check(
        isValidStudentId(resolvedStudentId),
        "Enter a valid Student ID (at least 4 letters/digits) or father's mobile number.",
      );
      nextInput.studentId = resolvedStudentId;
      authEmail = studentIdToAuthEmail(resolvedStudentId);
    } else if (isValidStudentMobile(normalizedMobile)) {
      authEmail = `${normalizedMobile}@staff.mta.local`;
    } else if (String(nextInput.email || "").includes("@")) {
      authEmail = String(nextInput.email).trim().toLowerCase();
    } else {
      const loginSlug = String(nextInput.loginId || nextInput.employeeId || uid())
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "");
      authEmail = `${loginSlug}@staff.mta.local`;
    }
    const createdAuth = await provisionFirebaseAuthUser({
      email: authEmail,
      password: tempPassword,
      displayName: nextInput.name || normalizedMobile || authEmail,
    });
    nextInput.authUid = createdAuth.uid;
    nextInput.authEmail = createdAuth.email;
    nextInput.temporaryPassword = tempPassword;
    nextInput._rollbackAuth = createdAuth.rollback;
  }
  return transaction(async (db) => {
    const actor = authorize(db);
    if (actor.role === "clerk")
      check(
        !input.classId && !input.subjectId,
        "Assign teaching responsibilities separately.",
      );
    check(tables[role], "Choose a supported role.");
    db.idempotencyRequests ??= [];
    if (role === "student" && nextInput.idempotencyKey) {
      const existingReq = db.idempotencyRequests.find(
        (r) => r.key === `reg_stu_${nextInput.idempotencyKey}`,
      );
      if (existingReq) {
        return {
          ...existingReq.result,
          temporaryPassword: null,
          alreadyProvisioned: true,
        };
      }
    }
    const table = tables[role],
      list = db[table],
      name = input.name?.trim();
    check(name, "Enter the full name.");
    const profile = {
      ...profileFields(input),
      id: uid(),
      name,
      status: "Active",
      branchId: normalizeBranchId(actor.branchId),
      createdAt: stamp(),
    };
    if (role === "student") {
      profile.admission = input.admission || serial(list, "admission", "ADM-");
      unique(list, "admission", profile.admission);
      profile.admissionDate = input.admissionDate || today();
      const rawPhone = String(input.phone || input.mobile || "").trim();
      const normalizedMobile = normalizeStudentMobile(rawPhone);
      if (input.requireMobile || rawPhone) {
        check(
          isValidStudentMobile(normalizedMobile),
          "Enter a valid father's mobile number.",
        );
        profile.phone = rawPhone || normalizedMobile;
      }
      const explicitStudentId = normalizeStudentUsername(
        nextInput.studentId || input.studentId || input.loginId || "",
      );
      const resolvedStudentId =
        explicitStudentId ||
        generateDefaultStudentId(name, rawPhone) ||
        "";
      if (resolvedStudentId) {
        check(
          isValidStudentId(resolvedStudentId),
          "Enter a valid Student ID (at least 4 letters/digits).",
        );
        check(
          !list.some(
            (s) => String(s.studentId || "").trim().toLowerCase() === resolvedStudentId,
          ) &&
            !db.users.some(
              (u) =>
                u.role === "student" &&
                (String(u.studentId || "").trim().toLowerCase() === resolvedStudentId ||
                  String(u.loginId || "").trim().toLowerCase() === resolvedStudentId),
            ),
          `Student ID "${resolvedStudentId}" is already in use. Choose a different ID.`,
        );
        profile.studentId = resolvedStudentId;
      } else {
        profile.studentId = "";
      }
      profile.authUid = nextInput.authUid || `fb-stu-${uid().slice(0, 12)}`;
      profile.provisioningStatus = "Provisioned";
      profile.accountStatus =
        nextInput.accountStatus === "Inactive" ? "Disabled" : "Active";
      profile.createdBy =
        actor.name ||
        db.users.find((u) => u.id === actor.userId)?.name ||
        actor.userId;
      enrol(db, profile, input);
      if (input.guardianName || input.phone)
        db.guardianRelationships.push({
          id: uid(),
          studentId: profile.id,
          classId: profile.classId,
          guardianName: input.guardianName || input.fatherName || input.motherName || "Guardian",
          relationship: input.relationship || "Guardian",
          phone: input.phone || "",
          isPrimary: true,
          channelLabel: "School Parent Channel",
        });
    } else {
      const staff = [...db.teachers, ...db.clerks];
      profile.employeeId =
        input.employeeId ||
        (actor.role === "clerk" && isFirebaseConfigured()
          ? "EMP-" + profile.id.slice(0, 10)
          : serial(staff, "employeeId", "EMP-"));
      unique(staff, "employeeId", profile.employeeId);
      if (profile.email) unique(staff, "email", profile.email);
      profile.joined = input.joined || today();
      profile.photo = input.photo || "/crest.svg";
    }
    if (role === "teacher") {
      profile.joined = String(input.joined || "").trim() || today();
      profile.employmentType =
        String(input.employmentType || "").trim() || "Permanent";
      if (actor.role !== "clerk") {
        pushClerkComplianceNotice(db, {
          title: `New teacher joined: ${name}`,
          body: `${name} (${profile.employeeId || "New Staff"}) joined on ${profile.joined || today()}. Please update their details on the CBSE OASIS and UDISE+ portals.`,
          category: "General Notice",
          priority: "High",
          sender: actor.name || "Administration",
          actor,
        });
      }
    }
    if (role === "teacher" && nextInput.authUid)
      profile.authUid = nextInput.authUid;
    list.unshift(profile);
    if (role === "teacher")
      db.teacherSalarySettings.unshift({
        id: profile.id,
        teacherId: profile.id,
        ...settings,
        createdAt: stamp(),
        updatedAt: stamp(),
      });
    const credentials = await account(db, role, profile, nextInput);
    if (role === "student" && input.idempotencyKey) {
      const safeSnapshot = { ...credentials };
      delete safeSnapshot.temporaryPassword;
      db.idempotencyRequests.push({
        id: uid(),
        key: `reg_stu_${input.idempotencyKey}`,
        result: safeSnapshot,
        createdAt: stamp(),
      });
    }
    if (role === "teacher" && (input.classId || input.subjectId)) {
      const cls = ref(db, "classes", input.classId);
      const allocation = saveAcademic(
        db,
        "teacherAssignments",
        {
          classId: cls.id,
          subjectId: input.subjectId,
          teacherId: profile.id,
          sessionId: cls.sessionId,
          assignmentType: input.classTeacher
            ? "Class Teacher"
            : "Subject Teacher",
        },
        null,
      );
      audit(
        db,
        actor,
        "Allocated teacher",
        "teacherAssignments",
        allocation.id,
        null,
        allocation,
      );
    }
    audit(db, actor, "Registered " + role, table, profile.id, null, profile);
    audit(db, actor, "Created account", "users", credentials.userId, null, {
      loginId: credentials.loginId,
      role,
      profileId: profile.id,
    });
    return credentials;
  }).catch(async (err) => {
    if (typeof nextInput._rollbackAuth === "function") {
      await nextInput._rollbackAuth();
    }
    throw err;
  }).then(async (credentials) => {
    if (isFirebaseConfigured() && nextInput.authUid && nextInput.authEmail) {
      const firestore = getFirestoreDb();
      const keys = new Set(
        [credentials?.loginId, nextInput.employeeId]
          .map((v) => String(v || "").trim().toLowerCase())
          .filter((v) => v.length >= 3 && /^[a-z0-9._-]+$/.test(v)),
      );
      await Promise.all(
        [...keys].map((loginKey) =>
          setDoc(
            doc(firestore, "usernames", loginKey),
            {
              uid: nextInput.authUid,
              authEmail: String(nextInput.authEmail).trim().toLowerCase(),
              loginId: loginKey,
              updatedAt: serverTimestamp(),
            },
            { merge: true },
          ).catch(() => {}),
        ),
      );
    }
    return credentials;
  });
}

export function editPerson(role, id, input, reason) {
  let mobileSync = null;
  return transaction((db) => {
    const actor =
        role === "student" ? payrollActor(db, "students.edit") : requireAdmin(db),
      row = ref(db, tables[role], id),
      before = structuredClone(row);
    check(reason?.trim(), "Enter a reason for this change.");
    const fields = profileFields(input);
    delete fields.id;
    delete fields.sessionId;
    check(fields.name?.trim(), "Enter a name.");
    if (role === "student") {
      unique(db.students, "admission", fields.admission || row.admission, id);
      const cloudClerk = actor.role === "clerk" && isFirebaseConfigured();
      if (cloudClerk && fields.phone !== undefined && fields.phone !== row.phone) {
        check(!row.authUid && !row.studentId, "Ask an admin to change a linked login mobile number.");
      }
      if (fields.phone !== undefined && (!cloudClerk || fields.phone !== row.phone)) {
        const nextRawPhone = String(fields.phone || "").trim();
        const nextMobile = normalizeStudentMobile(nextRawPhone);
        if (nextRawPhone) {
          check(
            isValidStudentMobile(nextMobile),
            "Enter a valid student mobile number (unique Student ID).",
          );
          check(
            !db.students.some(
              (s) =>
                s.id !== id &&
                normalizeStudentMobile(s.studentId || s.phone) === nextMobile,
            ) &&
              !db.users.some(
                (u) =>
                  u.profileId !== id &&
                  u.role === "student" &&
                  normalizeStudentMobile(u.studentId || u.loginId) === nextMobile,
              ),
            "Another student already uses this mobile number.",
          );
          const oldMobile = normalizeStudentMobile(row.studentId || row.phone);
          if (!cloudClerk && nextMobile !== oldMobile) {
            row.studentId = nextMobile;
          }
          const u = db.users.find((x) => x.profileId === id && x.role === "student");
          if (u) {
            if (nextMobile !== oldMobile) {
              u.studentId = nextMobile;
              u.loginId = nextMobile;
            }
            if (u.id && u.authEmail) {
              mobileSync = {
                uid: u.id,
                authEmail: String(u.authEmail).trim().toLowerCase(),
                oldMobile: oldMobile !== nextMobile ? oldMobile : "",
                newMobile: nextMobile,
              };
            }
          }
        }
      }
      const enrollmentChanged = (fields.classId && fields.classId !== row.classId) ||
        (fields.roll != null && Number(fields.roll) !== Number(row.roll));
      if (!cloudClerk || enrollmentChanged) enrol(db, row, {
        ...row,
        ...fields,
        roll:
          fields.roll ??
          (fields.classId && fields.classId !== row.classId ? "" : row.roll),
      });
      delete fields.roll;
    } else if (fields.employeeId)
      unique(
        [...db.teachers, ...db.clerks],
        "employeeId",
        fields.employeeId,
        id,
      );
    Object.assign(row, fields);
    // Cloud clerks edit the student profile only. Guardian links are admin-managed.
    if (role === "student" && !(actor.role === "clerk" && isFirebaseConfigured())) {
      db.guardianRelationships
        .filter((g) => g.studentId === id)
        .forEach((g) => {
          g.classId = row.classId;
        });
      const guardian =
        db.guardianRelationships.find(
          (g) => g.studentId === id && g.isPrimary !== false,
        ) || db.guardianRelationships.find((g) => g.studentId === id);
      if (guardian)
        Object.assign(guardian, {
          classId: row.classId,
          guardianName:
            row.guardianName !== undefined
              ? row.guardianName
              : guardian.guardianName,
          relationship: row.relationship || guardian.relationship,
          phone: row.phone !== undefined ? row.phone : guardian.phone,
          isPrimary: true,
        });
      else if (row.guardianName || row.phone)
        db.guardianRelationships.push({
          id: uid(),
          studentId: id,
          classId: row.classId,
          guardianName: row.guardianName || "Guardian",
          relationship: row.relationship || "Guardian",
          phone: row.phone || "",
          isPrimary: true,
          channelLabel: "School Parent Channel",
        });
    }
    audit(db, actor, "Updated " + role, tables[role], id, before, row, reason);
  }).then(async (res) => {
    if (mobileSync && isFirebaseConfigured()) {
      try {
        const firestore = getFirestoreDb();
        await setDoc(
          doc(firestore, "usernames", mobileSync.newMobile),
          {
            uid: mobileSync.uid,
            authEmail: mobileSync.authEmail,
            loginId: mobileSync.newMobile,
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );
        if (mobileSync.oldMobile && mobileSync.oldMobile !== mobileSync.newMobile) {
          await deleteDoc(doc(firestore, "usernames", mobileSync.oldMobile)).catch(() => {});
        }
      } catch {
        // Keep edit saved even if lookup cleanup fails
      }
    }
    return res;
  });
}
export function manageAccount(id, action, value, reason, options = {}) {
  return transaction(async (db) => {
    const actor = requireAdmin(db),
      u = ref(db, "users", id),
      before = { ...u };
    check(
      u.role !== "admin" || action === "reset",
      "The Super Admin account must remain active.",
    );
    check(reason?.trim(), "Enter a reason.");
    let credentials;
    if (action === "reset") {
      const nextLoginId = String(options?.loginId || "").trim();
      if (nextLoginId && nextLoginId.toLowerCase() !== String(u.loginId || "").trim().toLowerCase()) {
        check(
          !db.users.some(
            (other) =>
              other.id !== u.id &&
              String(other.loginId || "").trim().toLowerCase() === nextLoginId.toLowerCase(),
          ),
          `Login ID "${nextLoginId}" is already in use.`,
        );
        u.loginId = nextLoginId;
        if (u.role === "student") {
          u.studentId = nextLoginId;
          const stuMatch = db.students.find((s) => s.id === u.profileId);
          if (stuMatch) stuMatch.studentId = nextLoginId;
        }
      }
      const password =
        value ||
        (u.role === "student"
          ? generateTemporaryPassword(14)
          : ["teacher", "clerk"].includes(u.role)
            ? generateTeacherTemporaryPassword(u.name)
            : "Mta-" + uid().slice(0, 12));
      const minPwLen = ["student", "teacher", "clerk"].includes(u.role) ? 6 : 8;
      check(
        password.length >= minPwLen,
        minPwLen === 6
          ? "Use at least six characters."
          : "Use at least eight characters.",
      );
      u.salt = uid();
      u.verifier = await verifier(password, u.salt);
      u.mustChangePassword = true;
      u.passwordChangeRequired = true;
      u.lastResetAt = stamp();
      if (u.role === "student") {
        u.accountStatus = "Password Setup Pending";
        const stu = db.students.find((s) => s.id === u.profileId);
        if (stu) stu.accountStatus = "Password Setup Pending";
      }
      u.revision++;
      const stu =
        u.role === "student"
          ? db.students.find((s) => s.id === u.profileId)
          : null;
      const cls = stu
        ? db.classes.find((c) => c.id === stu.classId)
        : null;
      const sec = cls
        ? db.sections.find((s) => s.id === cls.sectionId)
        : null;
      credentials = {
        loginId: u.loginId,
        studentId: u.studentId || stu?.studentId,
        ...(stu
          ? {
              admission: stu.admission,
              studentName: stu.name,
              className: cls?.name || "—",
              sectionName: sec?.name || "",
              photo: stu.photo || "",
              accountStatus: "Password Setup Pending",
              studentPortalUrl: "/student/login",
            }
          : {}),
        temporaryPassword: password,
        role: u.role,
        profileId: u.profileId,
      };
    } else if (action === "permissions") {
      check(Array.isArray(value), "Choose permissions.");
      u.permissions = value;
    } else if (action === "status") {
      check(["Active", "Inactive"].includes(value), "Choose a valid status.");
      u.status = value;
      if (u.role === "student") {
        u.accountStatus =
          value === "Inactive"
            ? "Disabled"
            : u.mustChangePassword || u.passwordChangeRequired
              ? "Password Setup Pending"
              : "Active";
        const stu = db.students.find((s) => s.id === u.profileId);
        if (stu) stu.accountStatus = u.accountStatus;
      }
      u.revision++;
    } else throw Error("Unknown account action.");
    audit(db, actor, "Account " + action, "users", id, before, u, reason);
    return credentials;
  });
}

export const managedTypes = [
  "academicSessions",
  "sections",
  "classes",
  "subjects",
  "teacherAssignments",
  "timetables",
  "syllabi",
  "syllabusChapters",
  "syllabusTopics",
  "examinations",
  "tasks",
  "payrollRecords",
  "notices",
  "academicEvents",
  "teacherReviews",
  "homework",
  "leaveTypes",
  "leaveBalances",
  "gradingSchemes",
];
function saveAcademic(db, type, input, existing) {
  const r = {
    ...existing,
    ...input,
    id: existing?.id || uid(),
    sessionId: input.sessionId || existing?.sessionId || db.sessionId,
    updatedAt: stamp(),
  };
  if (!existing) r.createdAt = stamp();
  const peers = db[type].filter(
    (x) => x.id !== r.id && x.status !== "Archived",
  );
  if (r.teacherId) ref(db, "teachers", r.teacherId);
  const cls = r.classId ? ref(db, "classes", r.classId) : null;
  if (cls) {
    if (
      cls.sessionId &&
      db.academicSessions.some((s) => s.id === cls.sessionId)
    ) {
      r.sessionId = cls.sessionId;
    }
    if (cls.sectionId) r.sectionId = cls.sectionId;
    check(cls.status !== "Archived", "Class is archived.");
  }
  if (r.subjectId) ref(db, "subjects", r.subjectId);
  if (type !== "academicSessions") {
    const validSession = db.academicSessions.some((s) => s.id === r.sessionId);
    if (!validSession) {
      const fallbackSession =
        db.academicSessions.find((s) => s.status === "Active") ||
        db.academicSessions[0];
      if (fallbackSession) {
        r.sessionId = fallbackSession.id;
      }
    }
    ref(db, "academicSessions", r.sessionId);
  }
  if (
    [
      "academicSessions",
      "sections",
      "classes",
      "subjects",
      "examinations",
      "leaveTypes",
      "gradingSchemes",
    ].includes(type)
  )
    check(r.name?.trim(), "Enter a name.");
  if (
    [
      "syllabi",
      "syllabusChapters",
      "syllabusTopics",
      "tasks",
      "notices",
      "academicEvents",
      "homework",
    ].includes(type)
  )
    check(r.title?.trim(), "Enter a title.");
  if (r.startDate && r.endDate)
    check(r.endDate >= r.startDate, "End date must follow the start date.");
  if (type === "academicSessions") {
    check(
      !r.workingDays || parseWorkingDays(r.workingDays).length,
      "Select at least one working day.",
    );
    check(
      (!r.vacationStart && !r.vacationEnd) ||
      (isDate(r.vacationStart) &&
        isDate(r.vacationEnd) &&
        r.vacationEnd >= r.vacationStart),
      "Choose a valid vacation date range.",
    );
    unique(peers, "name", r.name);
    check(isDate(r.startDate) && isDate(r.endDate), "Choose session dates.");
    if(!r.workingDays && db.settings.workingDays) r.schoolWorkingDays=db.settings.workingDays;
    if (r.status === "Active") {
      db.academicSessions
        .filter((s) => s.id !== r.id && s.status === "Active")
        .forEach((s) => (s.status = "Closed"));
      db.sessionId = r.id;
    } else check(db.sessionId !== r.id, "Activate another session first.");
  }
  if (type === "classes") {
    r.status ||= "Active";
    r.name = String(r.name || "").trim().replace(/\s+/g, " ");
    check(r.name, "Enter a class name.");
    check(r.sectionId, "Select a section.");
    if (
      !db.sections.some((s) => s.id === r.sectionId) &&
      DEFAULT_SECTIONS.some((s) => s.id === r.sectionId)
    ) {
      db.sections.push({
        ...DEFAULT_SECTIONS.find((s) => s.id === r.sectionId),
      });
    }
    ref(db, "sections", r.sectionId);
    const normalizeClassName = (val) =>
      String(val || "")
        .trim()
        .toLowerCase()
        .replace(/^class\s+/i, "")
        .replace(/\s+/g, " ");
    const targetName = normalizeClassName(r.name);
    check(
      !peers.some(
        (c) =>
          c.status !== "Archived" &&
          c.sessionId === r.sessionId &&
          c.sectionId === r.sectionId &&
          normalizeClassName(c.name) === targetName,
      ),
      "This class and section already exist in the selected academic session.",
    );
    r.grade = r.name.replace(/^Class\s+/i, "");
    r.capacity = Number(r.capacity) || 0;
  }
  if (["sections", "subjects"].includes(type)) unique(peers, "name", r.name);
  if (type === "subjects") {
    if (r.code) unique(peers, "code", r.code);
    for (const id of r.classIds || []) ref(db, "classes", id);
    r.tone ||= "blue";
  }
  if (type === "teacherAssignments") {
    r.status ||= "Active";
    check(
      !r.startDate || isDate(r.startDate),
      "Choose a valid effective start.",
    );
    check(!r.endDate || isDate(r.endDate), "Choose a valid effective end.");
    check(
      cls && r.teacherId && r.subjectId,
      "Choose a teacher, class and subject.",
    );
    check(
      db.users.some(
        (u) => u.profileId === r.teacherId && u.status === "Active",
      ),
      "Choose an active teacher account.",
    );
    const subject = ref(db, "subjects", r.subjectId);
    check(
      !subject.classIds?.length || subject.classIds.includes(cls.id),
      "This subject is restricted to other classes.",
    );
    r.classTeacher = r.assignmentType === "Class Teacher";
    const overlap = peers.filter(
      (a) =>
        a.classId === r.classId &&
        (!a.endDate || !r.startDate || a.endDate >= r.startDate) &&
        (!r.endDate || !a.startDate || r.endDate >= a.startDate),
    );
    check(
      !overlap.some(
        (a) =>
          a.teacherId === r.teacherId &&
          a.subjectId === r.subjectId &&
          !!a.classTeacher === r.classTeacher,
      ),
      "This allocation already exists.",
    );
    if (r.classTeacher) {
      const previousClassTeachers = overlap.filter(
        (a) => a.classTeacher && a.teacherId !== r.teacherId,
      );
      for (const prev of previousClassTeachers) {
        prev.status = "Archived";
        prev.endDate = r.startDate || today();
        transferClassTeacherData(db, r.classId, prev.teacherId, r.teacherId, {
          handoverDate: r.startDate || today(),
        });
      }
      if (!previousClassTeachers.length && cls.classTeacherId && cls.classTeacherId !== r.teacherId) {
        transferClassTeacherData(
          db,
          r.classId,
          cls.classTeacherId,
          r.teacherId,
          { handoverDate: r.startDate || today() },
        );
      } else {
        cls.classTeacherId = r.teacherId;
      }
    }
  }
  if (
    ["timetables", "examinations", "syllabi", "homework"].includes(type) &&
    !(type === "timetables" && ["Break", "Free"].includes(r.kind))
  ) {
    check(cls && r.subjectId, "Choose a class and subject.");
    const when = r.examDate || r.assigned || today();
    const allocation = db.teacherAssignments.find(
      (a) =>
        a.classId === r.classId &&
        a.subjectId === r.subjectId &&
        a.status !== "Archived" &&
        (!a.startDate || a.startDate <= when) &&
        (!a.endDate || a.endDate >= when) &&
        (!r.teacherId || a.teacherId === r.teacherId),
    );
    check(
      allocation,
      "Allocate this teacher to the selected class and subject first.",
    );
    r.teacherId = allocation.teacherId;
  }
  if (type === "timetables") {
    if (["Break", "Free"].includes(r.kind)) {
      r.classId = null;
      r.subjectId = null;
      r.label ||= r.kind;
    }
    r.day = Number(r.day);
    r.period = Number(r.period);
    check(
      r.teacherId &&
      r.day >= 1 &&
      r.day <= 6 &&
      r.period > 0 &&
      r.start &&
      r.end > r.start,
      "Choose a teacher, weekday, period and valid start/end times.",
    );
    check(
      !peers.some(
        (p) =>
          p.sessionId === r.sessionId &&
          p.day === r.day &&
          p.start < r.end &&
          r.start < p.end &&
          (p.teacherId === r.teacherId ||
            (r.classId && p.classId === r.classId) ||
            (r.room &&
              (p.room || db.classes.find((c) => c.id === p.classId)?.room) ===
              r.room)),
      ),
      "Timetable conflict for the teacher, class or room.",
    );
    r.kind ||= "Lesson";
    r.status ||= "Published";
  }
  if (r.plannedStartDate && r.plannedCompletionDate)
    check(
      r.plannedCompletionDate >= r.plannedStartDate,
      "Completion must follow planned start.",
    );
  if (type === "syllabusChapters" || type === "syllabusTopics") {
    const parent = ref(
      db,
      type === "syllabusTopics" ? "syllabusChapters" : "syllabi",
      type === "syllabusTopics" ? r.chapterId : r.syllabusId,
    );
    Object.assign(r, {
      classId: parent.classId,
      teacherId: parent.teacherId,
      subjectId: parent.subjectId,
      sessionId: parent.sessionId,
      syllabusId: parent.syllabusId || parent.id,
      resources: existing?.resources || [],
      status: existing?.status || "Not Started",
    });
    r.chapterNumber =
      Number(r.chapterNumber) ||
      peers.filter((x) => x.syllabusId === r.syllabusId).length + 1;
    r.order = Number(r.order) || r.chapterNumber;
  }
  if (type === "examinations") {
    check(
      isDate(r.examDate) && r.marksEntryDeadline >= r.examDate,
      "Choose an exam date and a deadline on or after it.",
    );
    const components = (input.components || []).filter(
      (c) => c.name && Number(c.maxMarks) > 0,
    );
    if (!existing || components.length) {
      check(
        !db.studentMarks.some((m) => m.examId === r.id),
        "Assessment components are locked after marks entry.",
      );
      check(
        components.length,
        "Add at least one assessment component with positive marks.",
      );
      db.assessmentComponents = db.assessmentComponents.filter(
        (c) => c.examId !== r.id,
      );
      components.forEach((c, i) =>
        db.assessmentComponents.push({
          id: uid(),
          examId: r.id,
          sessionId: r.sessionId,
          name: c.name,
          maxMarks: Number(c.maxMarks),
          required: true,
          order: i + 1,
        }),
      );
      r.maxMarks = components.reduce((n, c) => n + Number(c.maxMarks), 0);
    }
    delete r.components;
    r.gradingSchemeId ||= db.gradingSchemes[0].id;
    ref(db, "gradingSchemes", r.gradingSchemeId);
    r.startDate ||= r.examDate;
    r.endDate ||= r.examDate;
    r.marksEntryOpenDate ||= today();
    r.status ||= "Published";
    r.resultStatus ||= "Not Generated";
  }
  if (type === "tasks") {
    check(
      db.users.some(
        (u) => u.profileId === r.teacherId && u.status === "Active",
      ),
      "Choose an active teacher.",
    );
    delete r.targetDepartment;
    delete r.teacherIds;
    check(r.teacherId && isDate(r.deadline), "Choose a teacher and deadline.");
    Object.assign(r, {
      assignedBy: "Super Admin",
      assignedDate: r.assignedDate || today(),
      attachments: r.attachments || [],
      evidenceAttachments: r.evidenceAttachments || [],
      progressPercent: r.progressPercent || 0,
      status: existing?.status || "Pending",
      isCustom: false,
    });
  }
  if (type === "homework") {
    r.originalTeacherId =
      existing?.originalTeacherId || existing?.teacherId || r.teacherId;
    check(
      isDate(r.assigned) && isDate(r.due) && r.due >= r.assigned,
      "Choose a valid homework date range.",
    );
    r.state ||= "Published";
    r.attachments ||= [];
    r.driveLink = normalizeGoogleDriveLink(r.driveLink);
  }
  if (type === "notices") {
    r.publishedDate ||= today();
    r.date ||= r.publishedDate;
    r.createdAt ||= stamp();
    r.publishedBy = r.publishedBy || "Super Admin";
    r.shortDescription = r.content?.slice(0, 150);
    r.attachments ||= [];
    r.readBy ||= [];
    r.targetRole = r.targetRole || "All";
    r.audience = r.targetRole;
    r.status ||= "Published";
  }
  if (type === "academicEvents") {
    check(isDate(r.date), "Enter an event date.");
    r.attachments ||= [];
    r.editable = false;
    r.organiser = "Super Admin";
  }
  if (type === "teacherReviews") {
    r.reviewedBy = "Super Admin";
    r.reviewDate ||= today();
    r.reviewerRole = "Management";
    r.readOnly = true;
  }
  if (type === "payrollRecords") {
    const teacher = ref(db, "teachers", r.teacherId);
    check(validMonth(r.monthKey), "Select the salary month.");
    check(
      !peers.some(
        (x) => x.teacherId === r.teacherId && x.monthKey === r.monthKey,
      ),
      "This employee already has a salary record for the month.",
    );
    if (frozenPayroll(existing)) {
      const publishing =
        existing.status !== "Published" && input.status === "Published";
      check(
        Object.keys(input).every(
          (k) => input[k] === existing[k] || (publishing && k === "status"),
        ),
        "Finalized payslips are frozen.",
      );
      if (publishing) existing.status = "Published";
      return existing;
    }
    r.status ||= "Draft";
    check(
      ["Draft", "Approved", "Finalized", "Published"].includes(r.status),
      "Check payslip status.",
    );
    if (existing)
      check(
        existing.teacherId === r.teacherId && existing.monthKey === r.monthKey,
        "A salary record cannot be reassigned.",
      );
    if (input.extraPaidLeave != null)
      setException(
        db,
        r.teacherId,
        r.monthKey,
        input.extraPaidLeave === "" ? 0 : input.extraPaidLeave,
      );
    const source = { ...existing, ...input };
    check(existing?.status !== "Archived", "Archived salary records cannot be reopened.");
    if (input.deduction === "") source.deduction = 0;
    if (input.allowances === "") source.allowances = 0;
    for (const key of ["paidLeaveAllowance", "unpaidLeaveRate"])
      if (source[key] === "") delete source[key];
    const values = payrollInputs(db, r.teacherId, r.monthKey, source);
    const {
      basic,
      grossSalary,
      summary: leavePayroll,
      totalDeductions,
      netSalary,
    } = estimateSalary(db, values);
    const deduct = amount(values.deduction),
      allow = amount(values.allowances),
      leaveDeduction = leavePayroll.unpaidLeaveDeduction;
    check(basic > 0 && netSalary >= 0, "Check salary amounts and deductions.");
    // Drafts inherit recurring leave settings until a monthly override is entered.
    const projection = {
      id: r.id,
      teacherId: r.teacherId,
      monthKey: r.monthKey,
      basic,
      allowances: allow,
      deduction: deduct,
    };
    for (const key of ["paidLeaveAllowance", "unpaidLeaveRate"]) {
      if (source[key] != null) projection[key] = Number(source[key]);
      else {
        delete r[key];
        if (existing) delete existing[key];
      }
    }
    db.payrollEstimates = db.payrollEstimates.filter((p) => p.id !== r.id);
    if (r.status === "Draft")
      db.payrollEstimates.push({
        ...projection,
        extraPaidLeave: values.extraPaidLeave,
      });
    else Object.assign(r, values);
    Object.assign(r, {
      ...projection,
      extraPaidLeave: values.extraPaidLeave,
      employeeId: teacher.employeeId,
      employeeName: teacher.name,
      designation: teacher.designation || "",
      department: teacher.department || "",
      year: r.monthKey.slice(0, 4),
      month: r.monthKey.slice(5),
      earnings: [
        { label: "Basic salary", amount: basic },
        { label: "Allowances", amount: allow },
      ],
      deductions: [
        { label: "Other deductions", amount: deduct },
        { label: "Unpaid leave", amount: leaveDeduction },
      ],
      grossSalary,
      totalAllowances: allow,
      totalDeductions,
      netSalary,
      leaveSummary: leavePayroll,
      referenceNo: "PAY-" + r.id.slice(0, 8),
      paymentStatus: r.paymentStatus || "Pending",
      paymentMode: "School payroll ledger",
      paymentDate: r.paymentDate || today(),
      isSample: false,
    });
  }
  if (type === "leaveBalances") {
    ref(db, "teachers", r.teacherId);
    ref(db, "leaveTypes", r.leaveTypeId);
    check(
      !peers.some(
        (x) =>
          x.teacherId === r.teacherId &&
          x.leaveTypeId === r.leaveTypeId &&
          (x.sessionId || x.academicSessionId) === r.sessionId,
      ),
      "Edit the existing balance.",
    );
    r.allocated = Number(r.allocated);
    check(r.allocated >= 0, "Enter a valid entitlement.");
  }
  if (type === "gradingSchemes") {
    check(Array.isArray(r.bands) && r.bands.length, "Define grade bands.");
    for (let score = 0; score <= 100; score++)
      check(
        r.bands.filter(
          (b) =>
            b.grade &&
            Number.isInteger(b.min) &&
            Number.isInteger(b.max) &&
            b.min >= 0 &&
            b.max <= 100 &&
            b.min <= score &&
            b.max >= score,
        ).length === 1,
        "Grade bands must cover 0–100 without gaps or overlaps.",
      );
  }
  r.academicSessionId = r.sessionId;
  if (existing) Object.assign(existing, r);
  else db[type].unshift(r);
  if (type === "examinations") ensureExaminationSchema(db);
  return r;
}
export function createClassOrSectionViaClerk(type, input) {
  return transaction((db) => {
    check(type === "classes" || type === "sections", "Choose a class or section.");
    const actor = requireClerk(db, type + ".create");
    const data = { name: String(input.name || "").trim(), sessionId: input.sessionId || db.sessionId };
    if (type === "classes") {
      check(ref(db, "sections", input.sectionId).status !== "Archived", "Choose an active section.");
      const capacity = Number(input.capacity || 0);
      check(Number.isSafeInteger(capacity) && capacity >= 0, "Enter a non-negative whole number for capacity.");
      Object.assign(data, {
        sectionId: input.sectionId,
        room: String(input.room || "").trim(),
        capacity,
        sortOrder: input.sortOrder || "",
      });
    }
    const row = saveAcademic(db, type, data, null);
    audit(db, actor, "Created record", type, row.id, null, row);
    return row.id;
  });
}

export async function deleteClass(id, reason) {
  return transaction((db) => {
    const actor = payrollActor(db, "classes.create");
    check(reason?.trim(), "Enter a reason to delete this class.");
    const cls = ref(db, "classes", id);
    const before = structuredClone(cls);
    db.classes = (db.classes || []).filter((c) => c.id !== id);
    audit(
      db,
      actor,
      "Deleted class",
      "classes",
      id,
      before,
      null,
      reason.trim(),
    );
    return id;
  });
}
export function saveRecord(type, input, id = null, reason = "") {
  return transaction((db) => {
    const actor =
      !id && type === "classes"
        ? payrollActor(db, "classes.create")
        : !id && type === "sections"
          ? payrollActor(db, "sections.create")
          : requireAdmin(db);
    check(managedTypes.includes(type), "Unsupported record.");
    const old = id ? ref(db, type, id) : null,
      before = old ? structuredClone(old) : null;
    if (old) check(reason.trim(), "Enter a reason for editing this record.");
    const row = saveAcademic(db, type, input, old);
    audit(
      db,
      actor,
      old ? "Updated record" : "Created record",
      type,
      row.id,
      before,
      row,
      reason,
    );
    return row.id;
  });
}
export function archiveRecord(type, id, reason) {
  return transaction((db) => {
    const actor =
      type === "students"
        ? payrollActor(db, "students.edit")
        : requireAdmin(db);
    check(
      [...managedTypes, ...Object.values(tables)].includes(type) &&
      reason?.trim(),
      "Enter a reason to archive this record.",
    );
    const row = ref(db, type, id),
      before = { ...row };
    check(
      type !== "academicSessions" || id !== db.sessionId,
      "Activate another academic session first.",
    );
    if (type === "payrollRecords") {
      check(!frozenPayroll(row), "Finalized payslips are frozen.");
      db.payrollEstimates = db.payrollEstimates.filter((p) => p.id !== id);
    }
    row.status = "Archived";
    if (type === "homework") row.state = "Archived";
    if (type === "teacherAssignments") row.endDate = today();
    if (type === "students")
      db.studentEnrollments
        .filter((e) => e.studentId === id && e.status === "Active")
        .forEach((e) =>
          Object.assign(e, { status: "Withdrawn", endDate: today() }),
        );
    const user = db.users.find((u) => u.profileId === id);
    if (user) {
      user.status = "Inactive";
      if (user.role === "student") {
        user.accountStatus = "Disabled";
        row.accountStatus = "Disabled";
      }
      user.revision++;
    }
    audit(db, actor, "Archived record", type, id, before, row, reason);
  });
}

function pushClerkComplianceNotice(
  db,
  {
    title,
    body,
    category = "General Notice",
    priority = "High",
    sender = "Administration",
    actor = null,
  },
) {
  db.notices ??= [];
  const dateStr = today();
  db.notices.unshift(
    stampBranch(
      {
        id: `notice-cb-${uid().slice(0, 8)}`,
        title,
        body,
        content: body,
        shortDescription: body.slice(0, 140),
        category,
        priority,
        audience: "Clerk",
        targetRole: "Clerk",
        date: dateStr,
        publishedDate: dateStr,
        sessionId: db.sessionId,
        sender,
        publishedBy: sender,
        sourceRole: "admin",
        status: "Published",
        readBy: [],
        attachments: [],
      },
      actor,
    ),
  );
}

export function createSchoolBranchAdmin({
  branchName,
  branchCode = "",
  adminName,
  loginId,
  temporaryPassword = "",
}) {
  return transaction(async (db) => {
    const actor = requireAdmin(db);
    check(
      normalizeBranchId(actor.branchId) === MAIN_BRANCH_ID,
      "Only the Super Admin can create new school branches and branch admins.",
    );
    const name = String(branchName || "").trim();
    const cleanedAdminName = String(adminName || "").trim() || `${name} Admin`;
    const cleanedLogin = String(loginId || "").trim().toLowerCase().replace(/\s+/g, "");
    check(name, "Enter the school / branch name.");
    check(cleanedLogin && cleanedLogin.length >= 3, "Enter a valid admin login ID (at least 3 characters).");
    unique(db.users, "loginId", cleanedLogin);

    const code =
      String(branchCode || "").trim().toLowerCase().replace(/[^a-z0-9-]/g, "") ||
      name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") ||
      `branch-${uid().slice(0, 6)}`;

    db.schoolBranches ??= [];
    check(
      !db.schoolBranches.some((b) => String(b.code || "").toLowerCase() === code),
      `Branch code "${code}" already exists.`,
    );

    const password = temporaryPassword || generateTeacherTemporaryPassword(cleanedAdminName);
    check(password.length >= 6, "Use at least six characters for the temporary password.");

    const branch = {
      id: `branch-${uid().slice(0, 8)}`,
      name,
      code,
      status: "Active",
      createdAt: stamp(),
      createdBy: actor.name || actor.userId,
    };

    const salt = uid();
    const userId = uid();
    const adminUser = {
      id: userId,
      uid: userId,
      profileId: userId,
      name: cleanedAdminName,
      loginId: cleanedLogin,
      loginMobile: cleanedLogin,
      role: "admin",
      isSuperAdmin: false,
      branchId: branch.id,
      branchName: branch.name,
      status: "Active",
      accountStatus: "Active",
      permissions: [],
      createdAt: stamp(),
      revision: 1,
      mustChangePassword: true,
      passwordChangeRequired: true,
      googleLinked: false,
      googleEmail: "",
      googleLinkedAt: null,
      passwordChangedAt: null,
      lastLoginAt: null,
      recoveryEmail: "",
      recoveryEmailVerified: false,
      salt,
      verifier: await verifier(password, salt),
    };

    branch.adminUserId = adminUser.id;
    branch.adminLoginId = adminUser.loginId;
    db.schoolBranches.push(branch);
    db.users.push(adminUser);

    audit(
      db,
      actor,
      "Created school branch and admin",
      "schoolBranches",
      branch.id,
      null,
      { id: branch.id, name: branch.name, code: branch.code, adminLoginId: adminUser.loginId },
    );

    return {
      branch,
      credentials: {
        loginId: adminUser.loginId,
        temporaryPassword: password,
        branchName: branch.name,
        adminName: adminUser.name,
      },
    };
  });
}

export async function deleteClerk(id, reason) {
  let removedUser = null;
  let removedClerk = null;
  await transaction((db) => {
    const actor = requireAdmin(db);
    check(reason?.trim(), "Enter a reason to delete this clerk.");
    const clerk = ref(db, "clerks", id);
    removedClerk = { ...clerk };
    removedUser =
      db.users.find((u) => u.profileId === id && u.role === "clerk") || null;

    db.clerks = (db.clerks || []).filter((c) => c.id !== id);
    db.users = db.users.filter(
      (u) => !(u.profileId === id && u.role === "clerk"),
    );

    audit(
      db,
      actor,
      "Deleted clerk",
      "clerks",
      id,
      removedClerk,
      null,
      reason.trim(),
    );
  });

  if (isFirebaseConfigured()) {
    const firestore = getFirestoreDb();
    const cleanups = [deleteDoc(doc(firestore, "clerks", id)).catch(() => {})];
    if (removedUser?.id) {
      cleanups.push(
        deleteDoc(doc(firestore, "users", removedUser.id)).catch(() => {}),
      );
    }
    const keys = new Set(
      [removedUser?.loginId, removedClerk?.employeeId]
        .map((v) => String(v || "").trim().toLowerCase())
        .filter((v) => v.length >= 3 && /^[a-z0-9._-]+$/.test(v)),
    );
    for (const loginKey of keys) {
      cleanups.push(
        deleteDoc(doc(firestore, "usernames", loginKey)).catch(() => {}),
      );
    }
    await Promise.all(cleanups);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("mta-workspace-change"));
    }
  }
}

export async function deleteTeacher(id, reason) {
  let removedUser = null;
  let removedTeacher = null;
  let removedAssignmentIds = [];
  await transaction((db) => {
    const actor = requireAdmin(db);
    check(reason?.trim(), "Enter a reason to delete this teacher.");
    const teacher = ref(db, "teachers", id);
    removedTeacher = { ...teacher };
    removedUser =
      db.users.find((u) => u.profileId === id && u.role === "teacher") || null;
    removedAssignmentIds = db.teacherAssignments
      .filter((a) => a.teacherId === id)
      .map((a) => a.id);

    db.teachers = db.teachers.filter((t) => t.id !== id);
    db.users = db.users.filter(
      (u) => !(u.profileId === id && u.role === "teacher"),
    );
    db.teacherAssignments = db.teacherAssignments.filter(
      (a) => a.teacherId !== id,
    );

    audit(
      db,
      actor,
      "Deleted teacher",
      "teachers",
      id,
      removedTeacher,
      null,
      reason.trim(),
    );
    pushClerkComplianceNotice(db, {
      title: `Teacher removed: ${removedTeacher.name}`,
      body: `${removedTeacher.name} (${removedTeacher.employeeId || "Staff"}) was deleted from the ERP. Reason: ${reason.trim()}. Please update the CBSE OASIS and UDISE+ portals accordingly.`,
      category: "Urgent Alert",
      priority: "High",
      sender: actor.name || "Administration",
      actor,
    });
  });

  if (isFirebaseConfigured()) {
    const firestore = getFirestoreDb();
    const cleanups = [
      deleteDoc(doc(firestore, "teachers", id)).catch(() => {}),
      deleteDoc(doc(firestore, "teacherAccess", id)).catch(() => {}),
      ...removedAssignmentIds.map((aid) =>
        deleteDoc(doc(firestore, "teacherAssignments", aid)).catch(() => {}),
      ),
    ];
    if (removedUser?.id) {
      cleanups.push(deleteDoc(doc(firestore, "users", removedUser.id)).catch(() => {}));
    }
    const keys = new Set(
      [removedUser?.loginId, removedTeacher?.employeeId]
        .map((v) => String(v || "").trim().toLowerCase())
        .filter((v) => v.length >= 3 && /^[a-z0-9._-]+$/.test(v)),
    );
    for (const loginKey of keys) {
      cleanups.push(
        deleteDoc(doc(firestore, "usernames", loginKey)).catch(() => {}),
      );
    }
    await Promise.all(cleanups);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("mta-workspace-change"));
    }
  }
}

export async function deleteStudent(id, reason) {
  if (isFirebaseConfigured()) {
    const db = readDatabase();
    const actor = payrollActor(db, "students.edit");
    check(reason?.trim(), "Enter a reason to delete this student.");
    const student = ref(db, "students", id);
    const removedUser =
      db.users.find((u) => u.profileId === id && u.role === "student") || null;
    const removedEnrollmentIds = (db.studentEnrollments || [])
      .filter((e) => e.studentId === id)
      .map((e) => e.id);
    const removedGuardianIds = (db.guardianRelationships || [])
      .filter((g) => g.studentId === id)
      .map((g) => g.id);

    const firestore = getFirestoreDb();
    await deleteDoc(doc(firestore, "students", id));

    const cleanups = [
      ...removedEnrollmentIds.map((eid) =>
        deleteDoc(doc(firestore, "studentEnrollments", eid)).catch(() => {}),
      ),
      ...removedGuardianIds.map((gid) =>
        deleteDoc(doc(firestore, "guardianRelationships", gid)).catch(() => {}),
      ),
    ];
    if (removedUser?.id) {
      cleanups.push(
        deleteDoc(doc(firestore, "users", removedUser.id)).catch(() => {}),
      );
    }
    const keys = new Set(
      [removedUser?.loginId, student?.studentId, student?.admission]
        .map((v) => String(v || "").trim().toLowerCase())
        .filter((v) => v.length >= 3 && /^[a-z0-9._-]+$/.test(v)),
    );
    for (const loginKey of keys) {
      cleanups.push(
        deleteDoc(doc(firestore, "usernames", loginKey)).catch(() => {}),
      );
    }
    const auditId = uid();
    cleanups.push(
      setDoc(doc(firestore, "auditLogs", auditId), {
        id: auditId,
        actorId: actor.userId,
        actingTeacherId: actor.actingTeacherId || null,
        action: "Deleted student",
        entityType: "students",
        entityId: id,
        timestamp: new Date().toISOString(),
        previous: {
          name: student.name || "",
          studentId: student.studentId || "",
          admission: student.admission || "",
        },
        updated: null,
        reason: reason.trim(),
      }).catch(() => {}),
    );
    await Promise.all(cleanups);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("mta-workspace-change"));
    }
    return;
  }

  await transaction((db) => {
    const actor = requireAdmin(db);
    check(reason?.trim(), "Enter a reason to delete this student.");
    const student = ref(db, "students", id);
    const removedStudent = { ...student };

    db.students = db.students.filter((s) => s.id !== id);
    db.users = db.users.filter(
      (u) => !(u.profileId === id && u.role === "student"),
    );
    db.studentEnrollments = (db.studentEnrollments || []).filter(
      (e) => e.studentId !== id,
    );
    db.guardianRelationships = (db.guardianRelationships || []).filter(
      (g) => g.studentId !== id,
    );

    audit(
      db,
      actor,
      "Deleted student",
      "students",
      id,
      removedStudent,
      null,
      reason.trim(),
    );
  });
}
export const approvalTypes = {
  tasks: "Task",
  leaveApplications: "Leave",
  marksSubmissions: "Examination marks",
  lessonPlans: "Lesson plan",
  attendanceCorrectionRequests: "Student attendance correction",
  staffAttendanceCorrectionRequests: "Staff attendance correction",
  marksCorrectionRequests: "Marks correction",
  feeConcessionRequests: "Fee concession request",
  feeReceiptCancellationRequests: "Receipt cancellation request",
  feeRefundRequests: "Fee refund request",
  admissionApplications: "Admission application",
  certificateRecords: "Certificate issuance request",
  approvalRequests: "Clerk administrative request",
  studentProfileCorrectionRequests: "Student profile correction",
  studentDocumentRequests: "Student certificate request",
};
export function approvals(db) {
  return Object.entries(approvalTypes).flatMap(([type, label]) =>
    db[type]
      .filter((r) =>
        [
          "Submitted",
          "Under Review",
          "Cancellation Requested",
          ...(type.endsWith("Requests") || type === "certificateRecords"
            ? ["Pending"]
            : []),
        ].includes(r.status),
      )
      .map((r) => ({ ...r, source: type, category: label })),
  );
}
export function review(type, id, decision, remarks, correction = {}) {
  return transaction((db) => {
    const actor = requireAdmin(db);
    check(
      approvalTypes[type] &&
      ["Approve", "Reject", "Request changes"].includes(decision),
      "Choose a review decision.",
    );
    check(remarks?.trim(), "Add your review remarks.");
    const r = ref(db, type, id),
      before = structuredClone(r);
    check(
      approvals(db).some((x) => x.source === type && x.id === id),
      "This submission has already been reviewed.",
    );
    const approved = decision === "Approve",
      revise = decision === "Request changes",
      now = stamp();
    let status = approved
      ? "Approved"
      : revise
        ? "Changes Requested"
        : "Rejected";
    if (type === "tasks") {
      status = approved ? "Completed" : "Rejected";
      db.taskReviews.unshift({
        id: uid(),
        taskId: id,
        decision: status,
        remarks,
        reviewedBy: "Super Admin",
        reviewedAt: now,
      });
    }
    if (type === "marksSubmissions") {
      if (!approved) status = "Correction Requested";
      const resp = (db.examinationResponsibilities || []).find(
        (x) =>
          x.id === r.responsibilityId ||
          (x.examId === r.examId &&
            x.classId === r.classId &&
            x.subjectId === r.subjectId),
      );
      if (resp) {
        resp.status = approved ? "Approved" : "Returned for Correction";
        if (approved) {
          resp.approvedAt = now;
          resp.approvedByUserId = actor.userId;
        }
        resp.reviewRemarks = remarks;
        resp.lastUpdatedAt = now;
      }
    }
    if (type === "leaveApplications") {
      if (
        approved &&
        correction.substituteId &&
        r.teacherId &&
        before.status !== "Cancellation Requested"
      ) {
        const sub = ref(db, "teachers", correction.substituteId);
        check(
          sub.id !== r.teacherId &&
          db.users.some(
            (u) => u.profileId === sub.id && u.status === "Active",
          ),
          "Choose another active teacher.",
        );
        check(
          !db.leaveApplications.some(
            (l) =>
              l.teacherId === sub.id &&
              l.status === "Approved" &&
              l.startDate <= r.endDate &&
              l.endDate >= r.startDate,
          ),
          "The substitute has approved leave.",
        );
        r.managementSubstitute = sub.name;
        r.substituteId = sub.id;
        const periods = [];
        for (let d = r.startDate; d <= r.endDate; d = dayOffset(1, d)) {
          if (
            db.academicEvents.some(
              (e) => e.category === "Holidays" && e.date === d,
            )
          )
            continue;
          for (const period of db.timetables.filter(
            (p) =>
              p.teacherId === r.teacherId &&
              p.classId &&
              p.day === weekday(d) &&
              (!p.status || p.status === "Published"),
          )) {
            check(
              !db.timetables.some(
                (p) =>
                  p.teacherId === sub.id &&
                  p.classId &&
                  p.day === period.day &&
                  p.start < period.end &&
                  p.end > period.start &&
                  (!p.status || p.status === "Published"),
              ),
              "The substitute already teaches during an affected period.",
            );
            const cls = ref(db, "classes", period.classId);
            periods.push({
              id: uid(),
              leaveId: id,
              ownerTeacherId: sub.id,
              sessionId: r.sessionId,
              date: d,
              title: "Substitute teaching · " + cls.name,
              category: "Academic activities",
              startTime: period.start,
              endTime: period.end,
              location: period.room || cls.room,
              description: r.reason,
              organiser: "Super Admin",
              attachments: [],
              editable: false,
            });
          }
        }
        db.academicEvents.push(...periods);
      }
      if (before.status === "Cancellation Requested")
        status = approved ? "Cancelled" : "Approved";
      else if (revise) status = "Draft";
      db.leaveApprovals.unshift({
        id: uid(),
        applicationId: id,
        decision: status,
        managementRemarks: remarks,
        reviewedAt: now,
      });
      if (status === "Cancelled")
        db.academicEvents
          .filter((e) => e.leaveId === id)
          .forEach((e) => (e.status = "Archived"));
      if (status === "Cancelled")
        db.staffAttendance
          .filter((a) => a.leaveId === id)
          .forEach((a) => {
            a.status = "Cancelled";
            a.submitted = false;
          });
      if (status === "Approved" && !r.halfDay) {
        for (
          let date = r.startDate;
          date <= r.endDate;
          date = dayOffset(1, date)
        ) {
          if (!schoolWorkingDay(db, date, r.sessionId)) continue;
          if (
            !db.staffAttendance.some(
              (a) =>
                (a.teacherId || a.clerkId) === (r.teacherId || r.clerkId) &&
                a.date === date,
            )
          )
            db.staffAttendance.push({
              id: uid(),
              leaveId: id,
              [r.teacherId ? "teacherId" : "clerkId"]: r.teacherId || r.clerkId,
              sessionId: r.sessionId,
              date,
              status: "On Leave",
              workingMinutes: 0,
              submitted: true,
            });
        }
      }
    }
    if (type === "marksCorrectionRequests" && approved) {
      const sub = db.marksSubmissions.find(
        (s) =>
          (r.responsibilityId && s.responsibilityId === r.responsibilityId) ||
          s.examId === r.examId,
      );
      if (sub) {
        sub.status = "Correction Requested";
        sub.feedback = remarks;
      }
      const resp = (db.examinationResponsibilities || []).find(
        (x) =>
          (r.responsibilityId && x.id === r.responsibilityId) ||
          (x.examId === r.examId &&
            x.classId === r.classId &&
            x.subjectId === r.subjectId),
      );
      if (resp) {
        resp.status = "Returned for Correction";
        resp.reviewRemarks = remarks;
        resp.lastUpdatedAt = now;
      }
    }
    if (type === "staffAttendanceCorrectionRequests" && approved) {
      check(correction.status, "Select the corrected attendance status.");
      let rec = db.staffAttendance.find(
        (x) => x.teacherId === r.teacherId && x.date === r.date,
      );
      if (!rec) {
        rec = {
          id: uid(),
          date: r.date,
          teacherId: r.teacherId,
          sessionId: r.sessionId,
        };
        db.staffAttendance.push(rec);
      }
      updateStaff(rec, correction);
    }
    if (type === "feeConcessionRequests" && approved) {
      db.feeConcessions ??= [];
      db.feeConcessions.unshift({
        id: uid(),
        requestId: id,
        studentId: r.studentId,
        classId: r.classId,
        sessionId: r.sessionId,
        category: r.category || "Admin Approved Concession",
        amountPaise: Number(r.amountPaise || 0),
        reason: remarks || r.reason || "Approved by Super Admin",
        approvedBy: "Super Admin",
        approvedAt: today(),
        status: "Approved",
      });
    }
    if (type === "feeReceiptCancellationRequests" && approved) {
      const receipt = (db.feeReceipts || []).find(
        (rec) => rec.id === r.receiptId || rec.receiptNumber === r.receiptNumber,
      );
      if (receipt) {
        receipt.status = "Cancelled";
        receipt.cancelledAt = now;
        receipt.cancellationReason = remarks || r.reason;
      }
      const payment = (db.feePayments || []).find(
        (p) => p.id === (r.paymentId || receipt?.paymentId),
      );
      if (payment) {
        payment.status = "Cancelled";
        payment.cancelledAt = now;
        payment.cancellationReason = remarks || r.reason;
      }
      (db.paymentAllocations || [])
        .filter((a) => a.paymentId === (r.paymentId || receipt?.paymentId))
        .forEach((a) => {
          a.status = "Cancelled";
        });
    }
    if (type === "feeRefundRequests" && approved) {
      db.feeAdjustments ??= [];
      db.feeAdjustments.unshift({
        id: uid(),
        refundRequestId: id,
        studentId: r.studentId,
        classId: r.classId,
        sessionId: r.sessionId,
        kind: "Refund",
        amountPaise: Number(r.amountPaise || 0),
        mode: r.mode || "Bank Transfer",
        reason: remarks || r.reason || "Approved refund",
        approvedBy: "Super Admin",
        approvedAt: today(),
        status: "Approved",
      });
    }
    if (type === "certificateRecords") {
      if (approved) {
        status = "Issued";
        r.issuedDate ||= today();
        r.approvedBy = "Super Admin";
        if (!r.certificateNumber) {
          const year = today().slice(0, 4);
          const count = (db.certificateRecords || []).length + 1;
          r.certificateNumber = `MTA/CERT/${year}/${String(count).padStart(4, "0")}`;
        }
      }
    }
    if (type === "approvalRequests" && approved) {
      if (r.requestKind === "StudentStatusChange" && r.studentId && r.targetStatus) {
        const stu = db.students.find((s) => s.id === r.studentId);
        if (stu) stu.status = r.targetStatus;
      }
      if (r.requestKind === "AttendanceCorrection" && r.attendanceId && r.studentId && r.targetStatus) {
        const att = db.attendance.find((a) => a.id === r.attendanceId);
        if (att && Object.hasOwn(att.marks || {}, r.studentId)) {
          att.marks[r.studentId] = r.targetStatus;
        }
      }
    }
    if (type === "studentProfileCorrectionRequests" && approved) {
      const stu = db.students.find((s) => s.id === r.studentId);
      const allowedFields = [
        "phone",
        "email",
        "address",
        "dob",
        "bloodGroup",
        "fatherName",
        "motherName",
        "guardianName",
      ];
      if (stu && allowedFields.includes(r.field) && r.requestedValue) {
        stu[r.field] = r.requestedValue;
      }
    }
    if (type === "studentDocumentRequests" && approved) {
      const stu = db.students.find((s) => s.id === r.studentId);
      const year = today().slice(0, 4);
      const count = (db.certificateRecords || []).length + 1;
      db.certificateRecords ??= [];
      db.certificateRecords.unshift({
        id: `cert-${uid().slice(0, 8)}`,
        certificateNumber: `MTA/CERT/${year}/${String(count).padStart(4, "0")}`,
        templateId: "cert-tpl-bonafide",
        type: r.type || "Bonafide Certificate",
        name: `${r.type || "Certificate"} · ${stu?.name || "Student"}`,
        studentId: r.studentId,
        classId: stu?.classId || "",
        sessionId: stu?.sessionId || db.sessionId,
        purpose: r.purpose || "Student request",
        issuedDate: today(),
        issuedBy: "Super Admin",
        status: "Issued",
        isSample: true,
        createdAt: now,
      });
    }
    Object.assign(r, {
      status,
      feedback: remarks,
      reviewRemarks: remarks,
      reviewedBy: "Super Admin",
      updatedAt: now,
    });
    audit(db, actor, decision, type, id, before, r, remarks);
  });
}
function updateStaff(r, input) {
  check(
    ["Present", "Absent", "Late", "Half Day", "On Leave", "Holiday"].includes(
      input.status,
    ),
    "Choose a valid attendance status.",
  );
  const start = input.checkInTime || r.checkInTime || "",
    end = input.checkOutTime || r.checkOutTime || "";
  check(!end || (start && end >= start), "Check-out must follow check-in.");
  const minutes = (time) =>
    Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  Object.assign(r, {
    status: input.status,
    checkInTime: start,
    checkOutTime: end,
    workingMinutes: start && end ? minutes(end) - minutes(start) : 0,
    updatedAt: stamp(),
    isLate: input.status === "Late",
    submitted: true,
  });
}
export function correctAttendance(type, id, input, reason) {
  return transaction((db) => {
    const actor = requireAdmin(db);
    check(
      ["attendance", "staffAttendance"].includes(type) && reason?.trim(),
      "Enter a correction reason.",
    );
    const row = ref(db, type, id),
      before = structuredClone(row);
    if (type === "attendance") {
      check(
        Object.hasOwn(row.marks, input.studentId) &&
        ["Present", "Absent", "Late"].includes(input.status),
        "Choose a student and a valid attendance mark.",
      );
      row.marks[input.studentId] = input.status;
    } else updateStaff(row, input);
    row.reviewRemarks = reason;
    audit(db, actor, "Corrected attendance", type, id, before, row, reason);
  });
}
export function recordExport(type, count, format) {
  return transaction((db) =>
    audit(db, requireAdmin(db), "Exported " + format, type, "report", null, {
      count,
    }),
  );
}
export function schoolSettings(input, reason) {
  return transaction((db) => {
    const actor = requireAdmin(db);
    Object.assign(db, schoolConfiguration(db));
    check(
      reason?.trim() && input.schoolName?.trim(),
      "Enter the school name and change reason.",
    );
    check(
      parseWorkingDays(input.workingDays || db.settings.workingDays).length,
      "Use weekday names separated by commas or a range such as Monday–Saturday.",
    );
    const before = { ...db.settings };
    Object.assign(db.settings, input);
    db.staffAttendancePolicy.workingDays = db.settings.workingDays;
    for(const session of db.academicSessions) if(!session.workingDays) session.schoolWorkingDays=db.settings.workingDays;
    if (input.scheduledStart && input.scheduledEnd) {
      check(
        input.scheduledEnd > input.scheduledStart,
        "End time must follow start time.",
      );
      Object.assign(db.staffAttendancePolicy, {
        scheduledStart: input.scheduledStart,
        scheduledEnd: input.scheduledEnd,
      });
    }
    audit(
      db,
      actor,
      "Updated school settings",
      "settings",
      "school",
      before,
      db.settings,
      reason,
    );
  });
}

export function provisionAccount(role, profileId, input, reason) {
  return transaction(async (db) => {
    const actor = requireAdmin(db),
      profile = ref(db, tables[role], profileId);
    check(
      reason?.trim() && !db.users.some((u) => u.profileId === profileId),
      "This profile needs an unlinked account and a creation reason.",
    );
    const credentials = await account(db, role, profile, input);
    audit(
      db,
      actor,
      "Provisioned account",
      "users",
      credentials.userId,
      null,
      { role, profileId, loginId: credentials.loginId },
      reason,
    );
    return credentials;
  });
}
export function updateAccount(id, input, reason) {
  return transaction((db) => {
    const actor = requireAdmin(db),
      u = ref(db, "users", id),
      before = { ...u };
    check(
      reason?.trim() && u.role !== "admin",
      "A staff or student account and a reason are required.",
    );
    check(
      ["Active", "Inactive"].includes(input.status) &&
      Array.isArray(input.permissions),
      "Choose account settings.",
    );
    const role = input.role || u.role;
    if (role !== u.role) {
      check(
        ["teacher", "clerk"].includes(role) &&
        ["teacher", "clerk"].includes(u.role),
        "Only staff accounts can change between teacher and clerk roles.",
      );
      const original = ref(db, tables[u.role], u.profileId);
      let next = db[tables[role]].find(
        (p) => p.employeeId === original.employeeId,
      );
      if (!next) {
        next = { ...original, id: uid(), status: "Active" };
        db[tables[role]].push(next);
      }
      if (role === "teacher") {
        const existing = db.teacherSalarySettings.find(
          (s) => s.teacherId === next.id,
        );
        const salary = salarySettings({
          ...existing,
          monthlySalary: input.monthlySalary,
        });
        if (existing) Object.assign(existing, salary);
        else
          db.teacherSalarySettings.push({
            id: next.id,
            teacherId: next.id,
            ...salary,
          });
      }
      next.status = "Active";
      original.status = "Archived";
      if (u.role === "teacher")
        db.teacherAssignments
          .filter((a) => a.teacherId === original.id && a.status !== "Archived")
          .forEach((a) => {
            a.status = "Archived";
            a.endDate = today();
          });
      u.role = role;
      u.profileId = next.id;
    }
    Object.assign(u, {
      status: input.status,
      permissions: input.permissions,
      revision: u.revision + 1,
    });
    audit(
      db,
      actor,
      "Updated account permissions and access",
      "users",
      id,
      before,
      u,
      reason,
    );
  });
}
export function assignMany(input) {
  return transaction((db) => {
    const actor = requireAdmin(db);
    const { type, items, reason } = input;
    check(
      ["teacherAssignments", "tasks", "payrollRecords"].includes(type) &&
        items?.length,
      "Choose at least one recipient.",
    );
    return items.map((item) => {
      const row = saveAcademic(db, type, item, null);
      audit(
        db,
        actor,
        type === "tasks"
          ? "Assigned task"
          : type === "payrollRecords"
            ? "Created salary record"
            : "Allocated teacher",
        type,
        row.id,
        null,
        row,
        reason,
      );
      return row.id;
    });
  });
}
export function endAllocations(ids, reason) {
  return transaction((db) => {
    const actor = requireAdmin(db);
    check(
      reason?.trim() && ids.length,
      "Choose allocations and enter the reason.",
    );
    for (const id of ids) {
      const r = ref(db, "teacherAssignments", id),
        before = { ...r };
      check(r.status !== "Archived", "This allocation has already ended.");
      r.status = "Archived";
      r.endDate = today();
      audit(
        db,
        actor,
        "Ended teacher allocation",
        "teacherAssignments",
        id,
        before,
        r,
        reason,
      );
    }
  });
}
export function publishResults(id, reason) {
  return transaction((db) => {
    const actor = requireAdmin(db),
      exam = ref(db, "examinations", id);
    check(
      reason?.trim() &&
      db.marksSubmissions.some(
        (s) => s.examId === id && s.status === "Approved",
      ),
      "Approve the marks and enter a publication reason first.",
    );
    check(!exam.publishedAt, "These results are already published.");
    exam.publishedAt = stamp();
    exam.resultStatus = "Published";
    audit(
      db,
      actor,
      "Published approved results",
      "examinations",
      id,
      null,
      { publishedAt: exam.publishedAt },
      reason,
    );
  });
}
export function correctMark(id, scores, reason) {
  return transaction((db) => {
    const actor = requireAdmin(db),
      mark = ref(db, "studentMarks", id),
      before = structuredClone(mark);
    check(
      reason?.trim() && mark.examStatus === "Present",
      "A reason and a present student mark are required.",
    );
    const components = db.assessmentComponents.filter(
      (c) => c.examId === mark.examId,
    ),
      clean = {};
    for (const c of components) {
      const v = scores[c.id];
      check(
        v !== "" &&
        v != null &&
        Number.isFinite(Number(v)) &&
        Number(v) >= 0 &&
        Number(v) <= c.maxMarks,
        "Enter valid marks for " + c.name,
      );
      clean[c.id] = Number(v);
    }
    mark.scores = clean;
    mark.updatedAt = stamp();
    audit(
      db,
      actor,
      "Corrected examination marks",
      "studentMarks",
      id,
      before,
      mark,
      reason,
    );
    const sub = db.marksSubmissions.find((s) => s.examId === mark.examId);
    if (sub) sub.feedback = reason;
  });
}
export function recordStaffAttendance(input) {
  return transaction((db) => {
    const actor = requireAdmin(db);
    const teacher = db.teachers.find((t) => t.id === input.staffId),
      staff = teacher || db.clerks.find((c) => c.id === input.staffId);
    check(
      staff &&
      isDate(input.date) &&
      input.date <= today() &&
      input.reason?.trim(),
      "Choose an employee, a date up to today and a reason.",
    );
    const row = db.staffAttendance.find(
      (r) => (r.teacherId || r.clerkId) === staff.id && r.date === input.date,
    );
    const before = row ? structuredClone(row) : null;
    const record = row || {
      id: uid(),
      sessionId: db.sessionId,
      date: input.date,
      [teacher ? "teacherId" : "clerkId"]: staff.id,
    };
    updateStaff(record, input);
    record.isEarlyDeparture =
      !!record.checkOutTime &&
      record.checkOutTime < db.staffAttendancePolicy.scheduledEnd;
    if (!row) db.staffAttendance.unshift(record);
    audit(
      db,
      actor,
      "Recorded staff attendance",
      "staffAttendance",
      record.id,
      before,
      record,
      input.reason,
    );
  });
}

export function submitClerkLeave(clerkId, input) {
  return transaction((db) => {
    const actor = requireAdmin(db);
    ref(db, "clerks", clerkId);
    ref(db, "leaveTypes", input.leaveTypeId);
    check(
      isDate(input.startDate) &&
      isDate(input.endDate) &&
      input.endDate >= input.startDate &&
      input.reason?.trim(),
      "Enter valid dates and a reason.",
    );
    check(
      !db.leaveApplications.some(
        (r) =>
          r.clerkId === clerkId &&
          ["Submitted", "Approved"].includes(r.status) &&
          r.startDate <= input.endDate &&
          r.endDate >= input.startDate,
      ),
      "This application overlaps existing leave.",
    );
    let requestedDays = 0;
    for (let d = input.startDate; d <= input.endDate; d = dayOffset(1, d))
      if (schoolWorkingDay(db, d)) requestedDays++;
    check(requestedDays > 0, "Select dates that include working days.");
    const row = {
      ...input,
      id: uid(),
      clerkId,
      requestedDays,
      createdAt: stamp(),
      sessionId: db.sessionId,
      status: "Submitted",
    };
    db.leaveApplications.unshift(row);
    audit(
      db,
      actor,
      "Recorded clerk leave application",
      "leaveApplications",
      row.id,
      null,
      row,
      input.reason,
    );
  });
}
