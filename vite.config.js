import { fileURLToPath, URL } from "node:url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const fromSrc = (dir) =>
  fileURLToPath(new URL("./src/" + dir, import.meta.url));

export default defineConfig(({ mode }) => ({
  server: {
    // Vite does not serve Vercel functions. Only forward the school's own lookup.
    proxy: loadEnv(mode, process.cwd()).VITE_FIREBASE_PROJECT_ID === "mta-erp-cb53c"
      ? {
          "^/api/student-account-summary$": {
            target: "https://mtaerp.vercel.app",
            changeOrigin: true,
            configure(proxy) {
              proxy.on("proxyReq", (request) => request.removeHeader("cookie"));
            },
          },
        }
      : {},
  },
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@/teacher-portal": fromSrc("teacher-portal"),
      "@/student-portal": fromSrc("student-portal"),
      "@/admin-portal": fromSrc("admin-portal"),
      "@/clerk-portal": fromSrc("clerk-portal"),
      "@/shared": fromSrc("shared"),
      "@/config": fromSrc("config"),
      "@/assets": fromSrc("assets"),
      "@": fromSrc(""),
    },
  },
}));
