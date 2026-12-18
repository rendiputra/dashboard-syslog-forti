/// <reference types="vitest" />
import path from "node:path";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  build: {
    rollupOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "vendor-utils",
              test: /node_modules[\\/](tslib|@floating-ui|aria-hidden|react-remove-scroll|get-nonce|use-callback-ref|use-sidecar)/,
              priority: 50,
            },
            { name: "echarts", test: /node_modules[\\/](echarts|zrender)/, priority: 40 },
            { name: "radix-ui", test: /node_modules[\\/]@radix-ui/, priority: 30 },
            { name: "router-vendor", test: /node_modules[\\/](react-router|@remix-run)/, priority: 20 },
            {
              name: "query-vendor",
              test: /node_modules[\\/](@tanstack[\\/]react-query|@tanstack[\\/]query-core)/,
              priority: 20,
            },
            { name: "react-vendor", test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 20 },
          ],
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8080",
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    css: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
  },
});
