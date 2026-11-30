import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    environment: "node",
  },
  resolve: {
    // mirrors the "@/*" alias in tsconfig.json so tests can import like the app does
    alias: { "@": path.resolve(__dirname) },
  },
});
