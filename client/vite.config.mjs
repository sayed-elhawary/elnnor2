import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: "./", // 🆕 مهم جداً للـ Electron عشان يقرأ الملفات من file://
  server: {
    host: "0.0.0.0",
    port: 5173,
    proxy: {
      "/api": {
        target: "http://81.10.85.200:5000",
        changeOrigin: true,
      },
      "/uploads": {
        target: "http://81.10.85.200:5000",
        changeOrigin: true,
      },
    },
  },
});