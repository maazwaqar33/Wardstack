import { defineConfig } from "vite";
const headers = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
};
export default defineConfig({
  server: {
    host: "127.0.0.1",
    port: Number(process.env.WARDSTACK_PREVIEW_PORT || 5173),
    strictPort: true,
    headers,
    fs: { strict: true, allow: ["."] },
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
