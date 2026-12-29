import { defineProject } from "vitest/config";

export default defineProject({
  resolve: {
    conditions: ["@stats/source"],
  },
  test: {
    environment: "jsdom",
    include: ["./tests/*.test.ts", "./tests/public-instance/*.test.ts"],
    setupFiles: ["./tests/_setup.ts"],
  },
});
