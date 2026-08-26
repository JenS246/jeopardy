import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "/jeopardy/",
  plugins: [
    react(),
    {
      name: "development-csp",
      apply: "serve",
      transformIndexHtml(html) {
        return html.replace("style-src 'self';", "style-src 'self' 'unsafe-inline';");
      },
    },
  ],
  server: {
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8787",
        headers: { "X-Forwarded-Proto": "https" },
      },
    },
  },
  build: { outDir: "site", emptyOutDir: true },
});
