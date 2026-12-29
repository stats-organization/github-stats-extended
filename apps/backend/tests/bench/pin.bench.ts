import { beforeAll, test, vi } from "vitest";

import type Router from "../../router.ts";
import { createRequestResponse, data_user, mockGraphQL } from "../utils.ts";

let router: typeof Router;

beforeAll(async () => {
  vi.stubEnv("CACHE_SECONDS", "");
  vi.stubEnv("GIST_WHITELIST", "");
  vi.stubEnv("POSTGRES_URL", "");
  vi.stubEnv("WHITELIST", "");

  ({ default: router } = await import("../../router.ts"));

  mockGraphQL(data_user);
});

test("bench /api/pin", async ({ bench }) => {
  await bench("base", async () => {
    const { req, res } = createRequestResponse(
      "/api/pin?username=anuraghazra&repo=convoychat",
    );
    await router(req, res);
  }).run({ warmupIterations: 50 });
});
