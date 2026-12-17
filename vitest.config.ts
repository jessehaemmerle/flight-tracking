import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // Unit tests talk to the (mocked) APIs directly; the proxy tests pass their own proxy URL.
    env: { VITE_PROXY_URL: "" },
  },
});
