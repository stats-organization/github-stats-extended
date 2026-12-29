/**
 * @file Tests for access token storage in `authenticated_users`.
 */

import { randomBytes } from "node:crypto";

import { logger } from "@stats-organization/github-readme-stats-core";
import {
  afterAll,
  assert,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type * as Database from "../src/common/database.ts";
import { AccessTokenCipher } from "../src/common/tokenEncryption.ts";

const { queryMock } = vi.hoisted(() => ({ queryMock: vi.fn() }));

vi.mock(import("pg"), () => {
  class Pool {
    query = queryMock;
    end = vi.fn();
  }

  return { Pool };
});

/**
 * Reads the arguments of a `pool.query` call.
 *
 * @param index Index of the call.
 * @returns SQL text and values of the call.
 */
const getQueryCall = (
  index: number,
): [sql: string, values: ReadonlyArray<unknown>] => {
  const call = queryMock.mock.calls[index];
  if (!call) {
    throw new Error(`pool.query was called less than ${index + 1} times`);
  }
  const [sql, values = []] = call as [string, ReadonlyArray<unknown>?];
  return [sql, values];
};

const KEY = randomBytes(32);
const OLD_KEY = randomBytes(32);
const cipher = new AccessTokenCipher([KEY]);

let storeUser: typeof Database.storeUser,
  getUserAccessByName: typeof Database.getUserAccessByName,
  getUserAccessByKey: typeof Database.getUserAccessByKey,
  encryptStoredAccessTokens: typeof Database.encryptStoredAccessTokens;

beforeAll(async () => {
  vi.stubEnv("POSTGRES_URL", "postgres://user:password@localhost:5432/test");
  vi.stubEnv("TOKEN_ENCRYPTION_KEY", KEY.toString("base64"));

  ({
    storeUser,
    getUserAccessByName,
    getUserAccessByKey,
    encryptStoredAccessTokens,
  } = await import("../src/common/database.ts"));
});

beforeEach(() => {
  queryMock.mockReset().mockResolvedValue({ rows: [], rowCount: 0 });
});

afterAll(() => {
  vi.unstubAllEnvs();
});

const row = (user_id: string, access_token: string, private_access = true) => ({
  user_id,
  access_token,
  private_access,
});

describe("Test database access token storage", () => {
  it("should never send the plaintext token to Postgres", async () => {
    await storeUser("anuraghazra", "gho_secret", "user-key", true);

    const [, values] = getQueryCall(0);
    expect(values).toEqual([
      "anuraghazra",
      expect.stringMatching(/^gse\.v1\./),
      "user-key",
      true,
    ]);
    expect(JSON.stringify(values)).not.toContain("gho_secret");
  });

  it("should decrypt the token when reading it back", async () => {
    await storeUser("anuraghazra", "gho_secret", "user-key", true);
    const [, [, storedToken]] = getQueryCall(0);
    assert(
      typeof storedToken === "string",
      "Expected stored token to be a string",
    );
    queryMock.mockResolvedValue({ rows: [row("anuraghazra", storedToken)] });

    await expect(getUserAccessByName("anuraghazra")).resolves.toEqual({
      token: "gho_secret",
      privateAccess: true,
    });
    await expect(getUserAccessByKey("user-key")).resolves.toEqual({
      token: "gho_secret",
      privateAccess: true,
    });
  });

  it("should read back a token stored before encryption was enabled", async () => {
    queryMock.mockResolvedValue({
      rows: [row("anuraghazra", "gho_legacy", false)],
    });

    await expect(getUserAccessByName("anuraghazra")).resolves.toEqual({
      token: "gho_legacy",
      privateAccess: false,
    });
  });

  it("should return a null token when it cannot be decrypted", async () => {
    const error = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    queryMock.mockResolvedValue({
      rows: [row("anuraghazra", "gse.v1.aaa.bbb.ccc")],
    });

    await expect(getUserAccessByName("anuraghazra")).resolves.toEqual({
      token: null,
      privateAccess: true,
    });
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("(user: anuraghazra)"),
    );
    expect(JSON.stringify(error.mock.calls)).not.toContain("gse.v1.aaa");
    error.mockRestore();
  });

  it("should re-encrypt only the tokens not yet on the current key", async () => {
    vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const current = cipher.encrypt("gho_current", "rickstaa");
    const old = new AccessTokenCipher([OLD_KEY]).encrypt("gho_old", "qwerty");
    queryMock
      .mockResolvedValueOnce({
        rows: [
          row("anuraghazra", "gho_legacy"),
          row("rickstaa", current),
          row("qwerty", old),
        ],
      })
      .mockResolvedValue({ rows: [], rowCount: 1 });

    await expect(encryptStoredAccessTokens()).resolves.toEqual({
      encrypted: 1,
      failed: ["qwerty"],
    });

    expect(queryMock).toHaveBeenCalledTimes(2);
    const [sql, values] = getQueryCall(1);
    // compare-and-swap on the value that was read
    expect(sql).toMatch(/AND access_token = \$3/);
    expect(values[0]).toBe("anuraghazra");
    const storedToken = values[1];
    assert(
      typeof storedToken === "string",
      "Expected stored token to be a string",
    );
    expect(cipher.decrypt(storedToken, "anuraghazra")).toBe("gho_legacy");
    expect(values[2]).toBe("gho_legacy");
    vi.restoreAllMocks();
  });

  it("should not count a token that was rewritten by a login in the meantime", async () => {
    queryMock
      .mockResolvedValueOnce({ rows: [row("anuraghazra", "gho_legacy")] })
      .mockResolvedValue({ rows: [], rowCount: 0 });

    await expect(encryptStoredAccessTokens()).resolves.toEqual({
      encrypted: 0,
      failed: [],
    });
  });

  it("should report nothing to encrypt when the table does not exist", async () => {
    queryMock.mockRejectedValue(Object.assign(new Error(), { code: "42P01" }));

    await expect(encryptStoredAccessTokens()).resolves.toEqual({
      encrypted: 0,
      failed: [],
    });
  });
});
