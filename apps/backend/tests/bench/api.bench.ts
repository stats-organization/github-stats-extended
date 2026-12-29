import { beforeAll, test, vi } from "vitest";

import type Router from "../../router.ts";
import { createRequestResponse, data_stats, mockGraphQL } from "../utils.ts";

let router: typeof Router;

beforeAll(async () => {
  vi.stubEnv("CACHE_SECONDS", "");
  vi.stubEnv("GIST_WHITELIST", "");
  vi.stubEnv("POSTGRES_URL", "");
  vi.stubEnv("WHITELIST", "");

  ({ default: router } = await import("../../router.ts"));

  mockGraphQL(data_stats);
});

test("bench /api", async ({ bench }) => {
  await bench("base", async () => {
    const { req, res } = createRequestResponse("/api?username=anuraghazra");
    await router(req, res);
  }).run({ warmupIterations: 50 });
});
