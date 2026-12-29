import { wakatime } from "@stats-organization/github-readme-stats-core";
import supertest from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { app } from "../app.ts";
import { CACHE_TTL, DURATIONS } from "../src/common/cache.ts";
import { getUserAccessByName, storeRequest } from "../src/common/database.ts";

vi.mock(import("@stats-organization/github-readme-stats-core"), async () => {
  const { mockCore } = await import("./utils.ts");
  return mockCore();
});

vi.mock(import("../src/common/database.ts"), async (importOriginal) => ({
  ...(await importOriginal()),
  storeRequest: vi.fn(),
  getUserAccessByName: vi.fn(),
}));

const wakatimeMock = vi.mocked(wakatime);
const storeRequestMock = vi.mocked(storeRequest);
const getUserAccessByNameMock = vi.mocked(getUserAccessByName);

const defaultCacheHeader =
  `max-age=${CACHE_TTL.WAKATIME_CARD.DEFAULT}, ` +
  `s-maxage=${CACHE_TTL.WAKATIME_CARD.DEFAULT}, ` +
  `stale-while-revalidate=${DURATIONS.ONE_DAY}`;

beforeEach(() => {
  wakatimeMock.mockReset();
  storeRequestMock.mockReset().mockResolvedValue(undefined);
  getUserAccessByNameMock.mockReset().mockResolvedValue(null);
  // CACHE_SECONDS is not set here, this is just to safeguard against CACHE_SECONDS being set externally
  delete process.env["CACHE_SECONDS"];
});

describe("Test /api/wakatime backend routing", () => {
  it("happy path should pass query params, respond with wakatime content and persist request", async () => {
    wakatimeMock.mockResolvedValue({
      status: "success",
      content: "mock-wakatime-svg",
    });

    const res = await supertest(app)
      .get("/api/wakatime?username=anuraghazra&theme=dark&layout=compact")
      .expect("Cache-Control", defaultCacheHeader)
      .expect("Content-Type", "image/svg+xml")
      .expect(200);

    expect(wakatimeMock).toHaveBeenCalledWith({
      username: "anuraghazra",
      theme: "dark",
      layout: "compact",
    });
    expect(getUserAccessByNameMock).not.toHaveBeenCalled();
    expect(res.body).toStrictEqual(Buffer.from("mock-wakatime-svg"));
    expect(storeRequestMock).toHaveBeenCalledOnce();
  });
});
