import { createServer } from "vite";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";

// Local memory-backed test mode only. Do not read .env.local or contact remote services.
const server = await createServer({
  mode: "test",
  envDir: false,
  server: { host: "127.0.0.1", port: 0, hmr: false },
  plugins: [
    {
      name: "local-payroll-fixture",
      enforce: "pre",
      transform(code, id) {
        if (id.endsWith("/context/AuthContext.jsx"))
          return code.replace(
            / {2}if \(!isFirebaseConfigured\(\)\) return <main .*<\/main>;/,
            "",
          );
      },
    },
  ],
});
let browser, page;
try {
  await server.listen();
  const base = server.resolvedUrls.local[0];
  browser = await chromium.launch({ channel: "chrome", headless: true });
  page = await browser.newPage();
  page.setDefaultTimeout(15000);
  page.setDefaultNavigationTimeout(90000);
  await page.route("**/*", (r) =>
    r.request().url().startsWith(base) ? r.continue() : r.abort(),
  );
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  await page.goto(base);
  await page.evaluate(async () => {
    const { isFirebaseConfigured } =
      await import("/src/config/firebase/index.js");
    if (isFirebaseConfigured())
      throw Error("Local test requires Firebase disabled");
    const { authService } = await import("/src/shared/services/authService.js");
    const { registerPerson } =
      await import("/src/shared/services/adminService.js");
    await authService.login("admin", "AdminDemo1", false);
    const clerk = await registerPerson("clerk", {
      name: "Payroll clerk",
      permissions: ["teachers.create", "payroll.manage"],
    });
    await authService.login(clerk.loginId, clerk.temporaryPassword, false);
  });
  await page.goto(base + "clerk/teachers");
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await button("Add teacher");
  await page.getByLabel("Full name", { exact: true }).fill("Test Teacher");
  await button("Continue");
  const salary = page.getByLabel("Monthly salary", { exact: true });
  await button("Continue");
  assert.equal(await salary.evaluate((el) => el.validity.valueMissing), true);
  await salary.fill("30000");
  await button("Continue");
  await button("Continue");
  await button("Confirm and create");
  await page.getByText("Account credentials", { exact: true }).waitFor();
  const creds = await page.locator(".credential-line strong").allTextContents();
  await button("Done");
  await page.getByLabel("Teacher", { exact: true }).selectOption({ index: 1 });
  await page.locator("[name=paidLeaveAllowance]").fill("1.5");
  await page.locator("[name=unpaidLeaveRate]").fill("500");
  await page.locator("[name=extraPaidLeave]").fill("1");
  await button("Save salary settings");
  await page.getByText("Salary and leave settings saved").waitFor();
  await page.evaluate(async ([login, password]) => {
    const { authService } = await import("/src/shared/services/authService.js");
    await authService.login(login, password, false);
  }, creds);
  await page.goto(base + "teacher/salary");
  await page.getByText("Expected net salary", { exact: true }).waitFor();
  await page.getByText("2.5 days", { exact: true }).waitFor();
  assert.match(await page.locator("body").innerText(), /30,000/);
  await page.goto(base + "teacher/leave");
  await page.getByText("2.5 of 2.5 paid days remaining", { exact: true }).waitFor();
  await page.getByText("Casual Leave", { exact: true }).first().waitFor();
  await page.goto(base + "teacher/leave/apply");
  await page.getByText(/2\.5 of 2\.5 paid days remaining/).waitFor();
  const month = await page.evaluate(async () => {
    const { authService } = await import("/src/shared/services/authService.js");
    await authService.login("admin", "AdminDemo1", false);
    return (await import("/src/shared/utils/dates.js")).monthKey();
  });
  await page.goto(base + "admin/payroll/create");
  const modal = page.getByRole("dialog");
  await modal.locator("select[name=teacherId]").selectOption({ index: 1 });
  await modal.locator("input[name=monthKey]").fill(month);
  assert.equal(await modal.locator("input[name=basic]").inputValue(), "30000");
  assert.equal(
    await modal.locator("input[name=extraPaidLeave]").inputValue(),
    "1",
  );
  await modal.locator("input[name=deduction]").fill("120");
  await modal.locator("select[name=status]").selectOption("Published");
  await button("Continue");
  await button("Confirm and create");
  await modal.waitFor({ state: "hidden" });
  await page.evaluate(async ([login, password]) => {
    const { authService } = await import("/src/shared/services/authService.js");
    await authService.login(login, password, false);
  }, creds);
  await page.goto(base + "teacher/salary");
  await page.getByText("Published net salary", { exact: true }).waitFor();
  assert.equal(await page.getByText("Expected net salary").count(), 0);
  assert.match(await page.locator("body").innerText(), /29,880/);
  await page.getByText("View payslip", { exact: true }).click();
  await page.getByText("Other deductions", { exact: true }).waitFor();
  await page.goto(base + "teacher/leave");
  await page.getByText(/Published payslip .*0 paid days used/).waitFor();
  assert.deepEqual(errors, []);
  console.log("Clerk registration, settings and teacher salary page passed.");
} catch (error) {
  console.error(error.message);
  throw error;
} finally {
  await browser?.close();
  await server.close();
}
