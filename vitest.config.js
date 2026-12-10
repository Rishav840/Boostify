// Unit tests only need plain Node; keep the React Router / Shopify dev plugins in vite.config.js out of them.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
  },
});
