import { topLangs } from "@stats-organization/github-readme-stats-core";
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

const topLangsMock = vi.mocked(topLangs);
const storeRequestMock = vi.mocked(storeRequest);
const getUserAccessByNameMock = vi.mocked(getUserAccessByName);

const defaultCacheHeader =
  `max-age=${CACHE_TTL.TOP_LANGS_CARD.DEFAULT}, ` +
  `s-maxage=${CACHE_TTL.TOP_LANGS_CARD.DEFAULT}, ` +
  `stale-while-revalidate=${DURATIONS.ONE_DAY}`;

beforeEach(() => {
  topLangsMock.mockReset();
  storeRequestMock.mockReset().mockResolvedValue(undefined);
  getUserAccessByNameMock.mockReset().mockResolvedValue(null);
  // CACHE_SECONDS is not set here, this is just to safeguard against CACHE_SECONDS being set externally
  delete process.env["CACHE_SECONDS"];
});

describe("Test /api/top-langs backend routing", () => {
  it("happy path should pass query params and user PAT, respond with top languages content and persist request", async () => {
    getUserAccessByNameMock.mockResolvedValue({
      token: "user-pat",
      privateAccess: false,
    });
    topLangsMock.mockResolvedValue({
      status: "success",
      content: "mock-top-langs-svg",
    });

    const res = await supertest(app)
      .get("/api/top-langs?username=anuraghazra&layout=compact&langs_count=5")
      .expect("Cache-Control", defaultCacheHeader)
      .expect("Content-Type", "image/svg+xml")
      .expect(200);

    expect(getUserAccessByNameMock).toHaveBeenCalledWith("anuraghazra");
    expect(topLangsMock).toHaveBeenCalledWith(
      {
        username: "anuraghazra",
        layout: "compact",
        langs_count: "5",
      },
      "user-pat",
    );
    expect(res.body).toStrictEqual(Buffer.from("mock-top-langs-svg"));
    expect(storeRequestMock).toHaveBeenCalledOnce();
  });
});
