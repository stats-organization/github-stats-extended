import type { IncomingHttpHeaders } from "node:http";

import { logger } from "@stats-organization/github-readme-stats-core";
import type { Pool } from "pg";

import { AccessTokenCipher, TokenDecryptionError } from "./tokenEncryption.ts";

/** SQLSTATE `undefined_table`, see https://www.postgresql.org/docs/current/errcodes-appendix.html */
const UNDEFINED_TABLE = "42P01";

interface UserTokenRow {
  user_id: string;
  access_token: string;
}

interface AuthenticatedUserRow extends UserTokenRow {
  private_access: boolean;
}

interface TokenInfo {
  token: string | null;
  privateAccess: boolean;
}

export let pool: Pool | null = null;
if (process.env["POSTGRES_URL"]) {
  const { Pool } = await import("pg");
  pool = new Pool({
    connectionString: process.env["POSTGRES_URL"],
  });
  if (!process.env["TOKEN_ENCRYPTION_KEY"]) {
    logger.error(
      "TOKEN_ENCRYPTION_KEY is not set: GitHub access tokens are stored in plaintext. " +
        "Generate a key with `openssl rand -base64 32` and set it to encrypt them at rest.",
    );
  }
}

let cipher: AccessTokenCipher | null = null;

/**
 * Parsed once, on first use, so a bad key only fails the token paths and not every endpoint.
 *
 * @returns Cipher for `TOKEN_ENCRYPTION_KEY`
 */
function getCipher(): AccessTokenCipher {
  cipher ??= AccessTokenCipher.fromEnv();
  return cipher;
}

/**
 * @param err Error thrown by a query
 * @returns true if the error says that a table does not exist
 */
function isUndefinedTableError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    err.code === UNDEFINED_TABLE
  );
}

/**
 * Creates all required tables if they do not exist.
 */
async function createAllTables(): Promise<void> {
  if (!pool) {
    return;
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS requests (
      request TEXT PRIMARY KEY,
      requested_at TIMESTAMP NOT NULL DEFAULT now(),
      user_requested_at TIMESTAMP NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS authenticated_users (
      user_id TEXT PRIMARY KEY,
      access_token TEXT NOT NULL,
      user_key TEXT,
      private_access BOOLEAN NOT NULL DEFAULT false
    );
  `);
}

/** The parts of an incoming HTTP request that are stored. */
interface StorableRequest {
  url: string;
  headers?: IncomingHttpHeaders | undefined;
}

/**
 * Stores or updates a request in the database.
 *
 * @param req Incoming request; with the `x-bypass-store` header, `user_requested_at` is left unchanged
 */
export async function storeRequest(req: StorableRequest): Promise<void> {
  if (!pool) {
    return;
  }

  const isBypass = req.headers?.["x-bypass-store"];
  const insertQuery = isBypass
    ? `
        INSERT INTO requests (request, requested_at)
        VALUES ($1, NOW())
        ON CONFLICT (request)
        DO UPDATE SET requested_at = EXCLUDED.requested_at
      `
    : `
        INSERT INTO requests (request, requested_at, user_requested_at)
        VALUES ($1, NOW(), NOW())
        ON CONFLICT (request)
        DO UPDATE SET requested_at = EXCLUDED.requested_at, user_requested_at = EXCLUDED.user_requested_at
      `;

  try {
    await pool.query(insertQuery, [req.url]);
  } catch (err) {
    if (isUndefinedTableError(err)) {
      await createAllTables();
      // Retry the insert after creating the table
      await pool.query(insertQuery, [req.url]);
    } else {
      throw err; // Re-throw if it's some other error
    }
  }
}

/**
 * Deletes all requests older than the specified time from the database.
 *
 * @param interval Postgres interval, e.g. `"7 days"`
 */
export async function deleteOldRequests(interval: string): Promise<void> {
  if (!pool) {
    return;
  }

  const deleteQuery = `
      DELETE FROM requests
      WHERE user_requested_at < NOW() - INTERVAL '${interval}'
    `;
  try {
    const result = await pool.query(deleteQuery);
    console.log(`Deleted ${result.rowCount ?? 0} old requests.`);
  } catch (err) {
    if (isUndefinedTableError(err)) {
      console.log("Error deleting requests, table doesn't exist");
    } else {
      throw err;
    }
  }
}

/**
 * Fetches all requests which are between minInterval and maxInterval old.
 *
 * @param minInterval Postgres interval, the minimum age
 * @param maxInterval Postgres interval, the maximum age
 * @returns Array of all requests between minInterval and maxInterval old.
 */
export async function getRecentRequests(
  minInterval: string,
  maxInterval: string,
): Promise<Array<string>> {
  if (!pool) {
    return [];
  }

  const query = `
      SELECT request
      FROM requests
      WHERE requested_at >= NOW() - INTERVAL '${maxInterval}'
        AND requested_at < NOW() - INTERVAL '${minInterval}'
      ORDER BY requested_at ASC
      `;
  try {
    const { rows } = await pool.query<{ request: string }>(query);
    return rows.map((row) => row.request);
  } catch (err) {
    if (isUndefinedTableError(err)) {
      console.log("Error fetching requests, table doesn't exist");
      return [];
    }
    throw err;
  }
}

/**
 * Inserts or updates a user in the database.
 *
 * @param userId GitHub userId (login name)
 * @param accessToken GitHub access token
 * @param userKey Optional user key
 * @param privateAccess Whether private access was requested
 */
export async function storeUser(
  userId: string,
  accessToken: string,
  userKey: string | null,
  privateAccess: boolean,
): Promise<void> {
  if (!pool) {
    return;
  }

  const insertQuery = `
      INSERT INTO authenticated_users (user_id, access_token, user_key, private_access)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (user_id)
      DO UPDATE SET
        access_token = EXCLUDED.access_token,
        user_key = EXCLUDED.user_key,
        private_access = EXCLUDED.private_access
  `;

  const values = [
    userId,
    getCipher().encrypt(accessToken, userId),
    userKey,
    privateAccess,
  ];

  try {
    await pool.query(insertQuery, values);
  } catch (err) {
    if (isUndefinedTableError(err)) {
      await createAllTables();
      await pool.query(insertQuery, values);
    } else {
      throw err;
    }
  }
}

/**
 * @param row Database row
 * @returns Plaintext token, or null if it cannot be decrypted (config errors propagate)
 */
function tryDecrypt(row: UserTokenRow): string | null {
  try {
    return getCipher().decrypt(row.access_token, row.user_id);
  } catch (err) {
    if (!(err instanceof TokenDecryptionError)) {
      throw err;
    }
    logger.error(`${err.message} (user: ${row.user_id})`);
    return null;
  }
}

/**
 * @param row Database row
 * @returns token is null when it cannot be decrypted and the user has to log in again
 */
function toUserAccess(row: AuthenticatedUserRow): TokenInfo {
  return { token: tryDecrypt(row), privateAccess: row.private_access };
}

/**
 * Delete a user from the database.
 *
 * @param userKey user key of the user which is to be deleted.
 */
export async function deleteUser(userKey: string): Promise<void> {
  if (!pool) {
    return;
  }

  const deleteQuery = `
      DELETE FROM authenticated_users
      WHERE user_key = $1
    `;
  try {
    await pool.query(deleteQuery, [userKey]);
  } catch (err) {
    if (isUndefinedTableError(err)) {
      console.log("Error deleting user, table doesn't exist");
    } else {
      throw err;
    }
  }
}

/**
 * Fetches token and private access status for a given user_key.
 *
 * @param userKey user key of the user to fetch information for
 * @returns token and private access status, null if user not found, token null if they must log in again
 */
export async function getUserAccessByKey(
  userKey: string,
): Promise<TokenInfo | null> {
  if (!pool) {
    return null;
  }

  const query = `
      SELECT user_id, access_token, private_access
      FROM authenticated_users
      WHERE user_key = $1
      LIMIT 1
    `;
  try {
    const { rows } = await pool.query<AuthenticatedUserRow>(query, [userKey]);
    const [row] = rows;
    return row ? toUserAccess(row) : null;
  } catch (err) {
    if (isUndefinedTableError(err)) {
      return null;
    }
    throw err;
  }
}

/**
 * Fetches token and private access status for a given username.
 *
 * @param userName GitHub username of the user to fetch information for
 * @returns token and private access status, null if user not found, token null if they must log in again
 */
export async function getUserAccessByName(
  userName: string,
): Promise<TokenInfo | null> {
  if (!pool) {
    return null;
  }

  const query = `
      SELECT user_id, access_token, private_access
      FROM authenticated_users
      WHERE user_id = $1
      LIMIT 1
    `;
  try {
    const { rows } = await pool.query<AuthenticatedUserRow>(query, [userName]);
    const [row] = rows;
    return row ? toUserAccess(row) : null;
  } catch (err) {
    if (isUndefinedTableError(err)) {
      return null;
    }
    throw err;
  }
}

/**
 * Re-encrypts every stored token that is not yet encrypted with the first key.
 * Covers legacy plaintext rows and rows written with a rotated-out key.
 *
 * @returns Rewritten row count and users whose token could not be read
 */
export async function encryptStoredAccessTokens(): Promise<{
  encrypted: number;
  failed: Array<string>;
}> {
  if (!pool) {
    throw new Error("POSTGRES_URL is not set");
  }
  const cipher = getCipher();
  if (!cipher.isEnabled) {
    throw new Error(
      "TOKEN_ENCRYPTION_KEY is not set, there is nothing to encrypt",
    );
  }

  let rows: Array<UserTokenRow>;
  try {
    ({ rows } = await pool.query<UserTokenRow>(
      "SELECT user_id, access_token FROM authenticated_users",
    ));
  } catch (err) {
    if (isUndefinedTableError(err)) {
      return { encrypted: 0, failed: [] };
    }
    throw err;
  }

  let encrypted = 0;
  const failed: Array<string> = [];

  for (const row of rows) {
    if (cipher.isCurrent(row.access_token, row.user_id)) {
      continue;
    }
    const token = tryDecrypt(row);
    if (token === null) {
      failed.push(row.user_id);
      continue;
    }

    // compare-and-swap so a login since the SELECT is not overwritten
    const { rowCount } = await pool.query(
      "UPDATE authenticated_users SET access_token = $2 WHERE user_id = $1 AND access_token = $3",
      [row.user_id, cipher.encrypt(token, row.user_id), row.access_token],
    );
    encrypted += rowCount ?? 0;
  }

  return { encrypted, failed };
}
