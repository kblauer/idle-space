import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // The same address for the page and for signing in, as in production. The original host is passed on.
  server: { proxy: { "/api": "http://localhost:2567" } },
  // three.js alone is larger than the default 500 kB warning limit.
  build: { chunkSizeWarningLimit: 1500 },
});
