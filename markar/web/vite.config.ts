import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";

/** History-API fallback per app: /captain/* → captain.html, /admin/* → admin.html, everything else → index.html. */
function multiAppFallback(): Plugin {
  return {
    name: "markar-multi-app-fallback",
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const url = req.url ?? "/";
        const path = url.split("?")[0];
        if (path.startsWith("/api") || path.startsWith("/socket.io") || path.startsWith("/uploads") || path.startsWith("/@") || path.includes(".")) return next();
        if (path === "/captain" || path.startsWith("/captain/")) req.url = "/captain.html";
        else if (path === "/admin" || path.startsWith("/admin/")) req.url = "/admin.html";
        else req.url = "/index.html";
        next();
      });
    },
  };
}

const api = process.env.API_URL ?? "http://localhost:4000";

export default defineConfig({
  plugins: [react(), multiAppFallback()],
  server: {
    port: 5173,
    host: true,
    proxy: {
      "/api": api,
      "/uploads": api,
      "/socket.io": { target: api, ws: true },
    },
  },
  build: {
    rollupOptions: {
      input: { index: resolve(__dirname, "index.html"), captain: resolve(__dirname, "captain.html"), admin: resolve(__dirname, "admin.html") },
    },
  },
});
