import { createRequire } from "node:module";
import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { initializeApp, deleteApp } from "firebase/app";
import {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  getDocFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  getDocsFromServer,
  query,
  where,
  writeBatch,
  setLogLevel,
} from "firebase/firestore";

test(
  "Firestore payroll access, registration and immutable publication",
  { timeout: 60000 },
  async (t) => {
    const projectId = "demo-mta-payroll",
      host = "127.0.0.1";
    const server = createServer().listen(0, host);
    await once(server, "listening");
    const { port } = server.address();
    server.close();
    await once(server, "close");
    const jar =
      process.env.FIRESTORE_EMULATOR_JAR ||
      join(
        homedir(),
        ".cache/firebase/emulators/cloud-firestore-emulator-v1.22.0.jar",
      );
    // Resolve the JDK executable so stopping it also works with Windows Java launchers.
    const info = spawnSync("java", ["-XshowSettings:properties", "-version"], {
      encoding: "utf8",
      windowsHide: true,
    });
    const home = info.stderr?.match(/java.home = (.+)/)?.[1].trim();
    assert.ok(home, "Java is required for the Firestore emulator");
    const child = spawn(
      join(home, "bin", process.platform === "win32" ? "java.exe" : "java"),
      [
        "-jar",
        jar,
        "--host",
        host,
        "--port",
        String(port),
        "--project_id",
        projectId,
        "--rules",
        "firestore.rules",
      ],
      { windowsHide: true },
    );
    let log = "";
    for (const stream of [child.stdout, child.stderr])
      stream.on("data", (data) => {
        log = (log + data).slice(-3000);
      });
    const apps = [];
    let cleanup;
    t.after(async () => {
      try {
        await Promise.all(apps.map(deleteApp));
        await cleanup?.();
      } finally {
        child.kill();
      }
    });
    const base = "http://" + host + ":" + port;
    for (let i = 0; i < 100; i++) {
      if (child.exitCode !== null || i === 99) throw Error(log);
      try {
        await fetch(base);
        break;
      } catch {
        await delay(150);
      }
    }
    setLogLevel("silent");
    function client(sub) {
      const app = initializeApp({ projectId, apiKey: "demo" }, sub);
      apps.push(app);
      const db = getFirestore(app);
      connectFirestoreEmulator(db, host, port, { mockUserToken: { sub } });
      return db;
    }
    const seed = await fetch(
      base +
        "/v1/projects/" +
        projectId +
        "/databases/(default)/documents/users/admin",
      {
        method: "PATCH",
        headers: {
          authorization: "Bearer owner",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          fields: {
            role: { stringValue: "admin" },
            status: { stringValue: "Active" },
          },
        }),
      },
    );
    assert.ok(seed.ok, await seed.text());
    const admin = client("admin");
    async function user(id, role, permissions = [], status = "Active") {
      await setDoc(doc(admin, "users", id), {
        role,
        permissions,
        status,
        profileId: id,
      });
      return client(id);
    }
    const teacher = await user("t1", "teacher"),
      other = await user("t2", "teacher"),
      student = await user("s", "student"),
      directory = await user("office", "clerk", ["teachers.view"]),
      manager = await user("manager", "clerk", ["payroll.manage"]),
      creator = await user("creator", "clerk", ["teachers.create"]),
      disabled = await user(
        "disabled",
        "clerk",
        ["payroll.manage"],
        "Inactive",
      );
    const denied = (promise) =>
      assert.rejects(promise, (e) => e.code === "permission-denied");
    const category = "leaveTypes/casual";
    await setDoc(doc(admin, category), { name: "Casual leave" });
    assert.equal((await getDocsFromServer(collection(teacher, "leaveTypes"))).size, 1);
    await denied(updateDoc(doc(teacher, category), { annualEntitlement: 99 }));
    await denied(getDocFromServer(doc(student, category)));
    const salary = {
      id: "t1",
      teacherId: "t1",
      monthlySalary: 10000,
      paidLeaveAllowance: 1.5,
      unpaidLeaveRate: 500,
    };
    const settings = "teacherSalarySettings/t1";
    await denied(setDoc(doc(admin, "teachers/t1"), { id: "t1" }));
    async function register(monthlySalary) {
      const batch = writeBatch(creator);
      batch.set(doc(creator, "teachers/t1"), { id: "t1" });
      batch.set(doc(creator, settings), { ...salary, monthlySalary });
      await batch.commit();
    }
    await denied(register(0));
    await denied(register(1000.123));
    await register(10000.01);
    await denied(
      setDoc(doc(creator, "users/fake"), { role: "teacher", profileId: "t1" }),
    );
    await updateDoc(doc(manager, settings), { monthlySalary: 12000 });
    await denied(updateDoc(doc(manager, settings), { teacherId: "t2" }));
    await denied(updateDoc(doc(manager, settings), { monthlySalary: -1 }));
    const exception = "teacherLeaveExceptions/t1_2026-12";
    await setDoc(doc(manager, exception), {
      id: "t1_2026-12",
      teacherId: "t1",
      monthKey: "2026-12",
      extraPaidLeave: 0.5,
    });
    const slip = "payrollRecords/slip",
      estimate = "payrollEstimates/slip";
    const draft = {
      teacherId: "t1",
      monthKey: "2026-12",
      status: "Draft",
      netSalary: 12000,
    };
    await setDoc(doc(admin, slip), draft);
    await setDoc(doc(admin, estimate), { teacherId: "t1", basic: 12000 });
    await denied(getDocFromServer(doc(teacher, slip)));
    await denied(
      getDocsFromServer(collection(teacher, "teacherSalarySettings")),
    );
    await denied(
      getDocsFromServer(
        query(
          collection(teacher, "payrollRecords"),
          where("teacherId", "==", "t1"),
        ),
      ),
    );
    await updateDoc(doc(admin, slip), { status: "Approved" });
    await denied(
      updateDoc(doc(admin, slip), { netSalary: 1, status: "Published" }),
    );
    await updateDoc(doc(admin, slip), { status: "Published" });
    await denied(updateDoc(doc(admin, slip), { status: "Draft" }));
    await denied(deleteDoc(doc(admin, slip)));
    assert.equal(
      (
        await getDocsFromServer(
          query(
            collection(teacher, "payrollRecords"),
            where("teacherId", "==", "t1"),
            where("status", "==", "Published"),
          ),
        )
      ).size,
      1,
    );
    for (const path of [settings, exception, slip, estimate]) {
      assert.ok((await getDocFromServer(doc(teacher, path))).exists());
      await denied(updateDoc(doc(teacher, path), { monthlySalary: 1 }));
      for (const db of [other, student, directory, disabled, creator])
        await denied(getDocFromServer(doc(db, path)));
    }
    await denied(updateDoc(doc(directory, settings), { monthlySalary: 100 }));
    await denied(
      updateDoc(doc(directory, "users/office"), {
        permissions: ["payroll.manage"],
      }),
    );
    await updateDoc(doc(admin, "users/office"), {
      permissions: ["payroll.manage"],
    });
    assert.equal(
      (await getDocFromServer(doc(directory, settings))).data().monthlySalary,
      12000,
    );
    await updateDoc(doc(admin, "users/office"), {
      permissions: ["teachers.view"],
    });
    await denied(getDocFromServer(doc(directory, settings)));
    await denied(updateDoc(doc(manager, slip), { netSalary: 100 }));

    // Exercise the actual callable transaction against the same isolated database.
    process.env.FIRESTORE_EMULATOR_HOST = host + ":" + port;
    process.env.FIREBASE_AUTH_EMULATOR_HOST = host + ":1";
    const require = createRequire(
      new URL("../functions/package.json", import.meta.url),
    );
    const sdk = require("firebase-admin/app");
    const app = sdk.initializeApp({ projectId });
    cleanup = async () => {
      await require("firebase-admin/firestore").getFirestore(app).terminate();
      await sdk.deleteApp(app);
    };
    const auth = require("firebase-admin/auth").getAuth(app);
    const create = t.mock.method(auth, "createUser", async (data) => ({
      uid: data.uid,
    }));
    const { registerSchoolPerson } = await import("../functions/identity.js");
    const call = (uid, monthlySalary) =>
      registerSchoolPerson.run({
        auth: { uid },
        data: {
          role: "teacher",
          input: {
            idempotencyKey: "register-salary",
            email: "payroll@example.com",
            name: "Teacher",
            monthlySalary,
            paidLeaveAllowance: 1.5,
            unpaidLeaveRate: 250,
          },
        },
      });
    await assert.rejects(call("office", 1234), { code: "permission-denied" });
    await assert.rejects(call("creator", undefined), {
      code: "invalid-argument",
    });
    await assert.rejects(call("admin", -1), { code: "invalid-argument" });
    assert.equal(create.mock.callCount(), 0);
    const created = await call("creator", 1234);
    const profile = (
      await getDocFromServer(doc(admin, "teachers", created.profileId))
    ).data();
    assert.equal(profile.monthlySalary, undefined);
    const saved = (
      await getDocFromServer(
        doc(admin, "teacherSalarySettings", created.profileId),
      )
    ).data();
    assert.equal(saved.monthlySalary, 1234);
    assert.equal(saved.paidLeaveAllowance, 1.5);
    assert.equal(saved.unpaidLeaveRate, 250);
    assert.equal((await call("creator", 1234)).alreadyProvisioned, true);
    await assert.rejects(call("creator", 9999), { code: "already-exists" });
    assert.equal(create.mock.callCount(), 1);
  },
);
