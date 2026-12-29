import { api, getConfig } from "@stats-organization/github-readme-stats-core";
import { Pool } from "pg";
import supertest from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { app } from "../app.ts";
import { CACHE_TTL, DURATIONS } from "../src/common/cache.ts";
import {
  getRecentRequests,
  getUserAccessByName,
  storeRequest,
} from "../src/common/database.ts";

import { mockConfig } from "./utils.ts";

vi.mock(import("@stats-organization/github-readme-stats-core"), async () => {
  const { mockCore } = await import("./utils.ts");
  return mockCore();
});

vi.mock(import("../src/common/database.ts"), async (importOriginal) => ({
  ...(await importOriginal()),
  pool: new Pool(),
  deleteOldRequests: vi.fn(),
  getRecentRequests: vi.fn(),
  storeRequest: vi.fn(),
  getUserAccessByName: vi.fn(),
}));

const apiMock = vi.mocked(api);
const getConfigMock = vi.mocked(getConfig);
const storeRequestMock = vi.mocked(storeRequest);
const getUserAccessByNameMock = vi.mocked(getUserAccessByName);

const defaultCacheHeader =
  `max-age=${CACHE_TTL.STATS_CARD.DEFAULT}, ` +
  `s-maxage=${CACHE_TTL.STATS_CARD.DEFAULT}, ` +
  `stale-while-revalidate=${DURATIONS.ONE_DAY}`;

const errorCacheHeader =
  `max-age=${CACHE_TTL.ERROR}, ` +
  `s-maxage=${CACHE_TTL.ERROR}, ` +
  `stale-while-revalidate=${DURATIONS.ONE_DAY}`;

beforeEach(() => {
  apiMock.mockReset();
  getConfigMock.mockReset().mockReturnValue(mockConfig());
  storeRequestMock.mockReset().mockResolvedValue(undefined);
  getUserAccessByNameMock.mockReset().mockResolvedValue(null);
  // CACHE_SECONDS is not set here, this is just to safeguard against CACHE_SECONDS being set externally
  delete process.env["CACHE_SECONDS"];
});

describe("Test /api backend routing", () => {
  it("happy path should pass query params and user PAT, respond with stats content and persist request", async () => {
    getUserAccessByNameMock.mockResolvedValue({
      token: "user-pat",
      privateAccess: false,
    });
    apiMock.mockResolvedValue({
      status: "success",
      content: "mock-stats-svg",
    });

    const res = await supertest(app)
      .get("/api?username=anuraghazra&theme=dark&hide=issues,prs,contribs")
      .expect("Cache-Control", defaultCacheHeader)
      .expect("Content-Type", "image/svg+xml")
      .expect(200);

    expect(getUserAccessByNameMock).toHaveBeenCalledWith("anuraghazra");
    expect(apiMock).toHaveBeenCalledWith(
      {
        username: "anuraghazra",
        theme: "dark",
        hide: "issues,prs,contribs",
      },
      "user-pat",
    );
    expect(res.body).toStrictEqual(Buffer.from("mock-stats-svg"));
    expect(storeRequestMock).toHaveBeenCalledOnce();
  });

  it("should use the shorter error cache for temporary stats errors", async () => {
    apiMock.mockResolvedValue({
      status: "error - temporary",
      content: "temporary-error-svg",
    });

    const res = await supertest(app)
      .get("/api?username=anuraghazra")
      .expect("Cache-Control", errorCacheHeader)
      .expect("Content-Type", "image/svg+xml")
      .expect(200);

    expect(getUserAccessByNameMock).toHaveBeenCalledWith("anuraghazra");
    expect(apiMock).toHaveBeenCalledWith(
      {
        username: "anuraghazra",
      },
      null,
    );
    expect(res.body).toStrictEqual(Buffer.from("temporary-error-svg"));
    expect(storeRequestMock).toHaveBeenCalledOnce();
  });

  it("should not persist permanent stats errors returned by core", async () => {
    apiMock.mockResolvedValue({
      status: "error - permanent",
      content: "permanent-error-svg",
    });

    const res = await supertest(app)
      .get("/api?username=anuraghazra")
      .expect("Cache-Control", defaultCacheHeader)
      .expect("Content-Type", "image/svg+xml")
      .expect(200);

    expect(getUserAccessByNameMock).toHaveBeenCalledWith("anuraghazra");
    expect(apiMock).toHaveBeenCalledWith(
      {
        username: "anuraghazra",
      },
      null,
    );
    expect(res.body).toStrictEqual(Buffer.from("permanent-error-svg"));
    expect(storeRequestMock).not.toHaveBeenCalled();
  });

  it("should reject blacklisted usernames before calling core logic", async () => {
    const res = await supertest(app)
      .get("/api?username=renovate-bot")
      .expect("Cache-Control", defaultCacheHeader)
      .expect("Content-Type", "image/svg+xml")
      .expect(200);

    expect(apiMock).not.toHaveBeenCalled();
    expect(getUserAccessByNameMock).not.toHaveBeenCalled();
    expect(res.body).toStrictEqual(
      Buffer.from("render-error:This username is blacklisted"),
    );
    expect(storeRequestMock).not.toHaveBeenCalled();
  });

  it("should reject non-whitelisted usernames before calling core logic", async () => {
    getConfigMock.mockReturnValue(mockConfig({ whitelist: ["allowed-user"] }));

    const res = await supertest(app)
      .get("/api?username=blocked-user")
      .expect("Cache-Control", defaultCacheHeader)
      .expect("Content-Type", "image/svg+xml")
      .expect(200);

    expect(apiMock).not.toHaveBeenCalled();
    expect(getUserAccessByNameMock).not.toHaveBeenCalled();
    expect(res.body).toStrictEqual(
      Buffer.from("render-error:This username is not whitelisted"),
    );
    expect(storeRequestMock).not.toHaveBeenCalled();
  });
});

describe("Account and replay endpoints", () => {
  it.each([
    ["POST", "/api/authenticate?user_key=test-key", "missing code or user_key"],
    ["POST", "/api/authenticate?code=test-code", "missing code or user_key"],
    ["GET", "/api/delete-user", "missing user_key"],
    ["GET", "/api/user-access", "missing user_key"],
  ])(
    "%s %s returns 400 for a missing query parameter",
    async (method, path, body) => {
      const request = supertest(app);
      await request[method === "POST" ? "post" : "get"](path).expect(400, body);
    },
  );

  it("returns 500 when requests are queued but no replay base URL is configured", async ({
    onTestFinished,
  }) => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    onTestFinished(() => {
      consoleError.mockRestore();
      vi.unstubAllEnvs();
    });
    vi.stubEnv("REPEAT_BASE_URL", undefined);
    vi.stubEnv("VERCEL_BRANCH_URL", undefined);
    vi.mocked(getRecentRequests).mockResolvedValueOnce([
      "/api?username=octocat",
    ]);

    await supertest(app).post("/api/repeat-recent").expect(500, {
      error: "Neither REPEAT_BASE_URL nor VERCEL_BRANCH_URL is set.",
    });
  });
});
