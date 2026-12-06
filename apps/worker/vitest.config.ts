import { defineProject } from "vitest/config";

export default defineProject({
  test: { name: "worker", include: ["tests/**/*.test.ts"] },
  resolve: { conditions: ["@stats/source"] },
});
