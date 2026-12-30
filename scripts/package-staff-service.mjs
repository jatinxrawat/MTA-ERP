import { copyFile, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Package only the authenticated server function and its public schema.
const target = await mkdtemp(join(tmpdir(), "erp-staff-api-"));
for (const dir of ["api", "public", "src/shared/services"]) {
  await mkdir(join(target, dir), { recursive: true });
}
for (const [source, destination] of [
  ["staff-service/staff-intent.js", "api/staff-intent.js"],
  ["staff-service/vercel.json", "vercel.json"],
  ["src/shared/services/queryPlanner.js", "src/shared/services/queryPlanner.js"],
  ["src/shared/services/schoolSchema.js", "src/shared/services/schoolSchema.js"],
]) {
  await copyFile(new URL("../" + source, import.meta.url), join(target, destination));
}
await writeFile(join(target, "package.json"), JSON.stringify({private:true,type:"module"}));
await writeFile(join(target, "public/robots.txt"), "User-agent: *\nDisallow: /\n");
console.log(target);
