import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // The dev stack (../webmail-deploy, docker-compose.dev.yml) reaches the dev
  // server through nginx under each Domain's own hostname.
  server: { allowedHosts: true },
});
