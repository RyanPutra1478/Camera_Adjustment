import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  base: "./",
  server: {
    host: true,
    allowedHosts: [
      "442d8dd41b36.ngrok-free.app",
    ],
  },
});
