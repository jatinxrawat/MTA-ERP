import { createServer } from "vite";
import { readFile } from "node:fs/promises";
import { parseEnv } from "node:util";
import { createHandler, verifyStaff } from "../staff-service/staff-intent.js";

process.env.VITE_STAFF_ONLY = "true";
const app = await createServer({
  server: { host: "127.0.0.1", port: 5174, strictPort: true, cors: false },
  plugins: [
    {
      name: "staff-preview",
      configureServer(server) {
        server.middlewares.use("/api/staff-intent", async (req, res) => {
          res.setHeader("Cache-Control", "no-store");
          res.status = (code) => {
            res.statusCode = code;
            return res;
          };
          res.json = (data) => {
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify(data));
          };
          if (req.method !== "POST") return res.status(405).end();
          if (!req.headers["content-type"]?.startsWith("application/json"))
            return res.status(415).end();
          try {
            let body = "";
            for await (const chunk of req) {
              body += chunk;
              if (body.length > 8192) return res.status(413).end();
            }
            req.body = JSON.parse(body);
          } catch {
            return res.status(400).end();
          }
          try {
            const env = parseEnv(await readFile(".env.local", "utf8"));
            env.VITE_STAFF_ONLY = "true";
            const handler = createHandler(
              (token) => verifyStaff(token, env),
              fetch,
              env,
            );
            await handler(req, res);
          } catch {
            res.status(503).end();
          }
        });
      },
    },
  ],
});
await app.listen();
app.printUrls();
if (!process.env.GEMINI_API_KEY)
  console.warn("Gemini unavailable. Set GEMINI_API_KEY in .env.local.");
