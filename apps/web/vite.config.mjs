import { defineConfig } from "vite";
const headers = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
};
export default defineConfig({
  build: {
    rolldownOptions: { input: { main: "index.html", access: "access.html" } },
  },
  server: {
    host: "127.0.0.1",
    port: Number(process.env.WARDSTACK_PREVIEW_PORT || 5173),
    strictPort: true,
    headers,
    fs: {
      strict: true,
      allow: [
        ".",
        "../../packages/observability/index.ts",
        "../../packages/observability/diagnostics.ts",
      ],
    },
  },
  preview: {
    host: "127.0.0.1",
    headers: {
      ...headers,
      "Content-Security-Policy":
        "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    },
  },
});
