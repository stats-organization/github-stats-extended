/**
 * @file Contains a simple cloud function that can be used to check which PATs are no
 * longer working. It returns a list of valid PATs, expired PATs and PATs with errors.
 *
 * @description This function is currently rate limited to 1 request per 3 minutes.
 */
import {
  dateDiff,
  getConfig,
  logger,
  rateLimitFetcher,
} from "@stats-organization/github-readme-stats-core";
import { isAxiosError } from "axios";

import type { Request, Response } from "../../src/common/http.ts";

export const RATE_LIMIT_SECONDS = 60 * 3; // 1 request per 3 minutes

/** Status details of a single PAT. */
interface PATDetails {
  status: string;
  [key: string]: unknown;
}

const getAllPATs = () => {
  return getConfig().pats;
};

/**
 * Check whether any of the PATs is expired.
 *
 * @returns The response.
 */
const getPATInfo = async () => {
  const details: Record<string, PATDetails> = {};
  const PATs = getAllPATs();

  for (const pat of PATs) {
    try {
      // `data` may be null or absent when there are errors, e.g. when rate limited
      const { data, errors } = (await rateLimitFetcher({}, pat.value)).data;
      const hasErrors = Boolean(errors);
      const firstError = errors?.[0];
      const errorType = firstError?.type;
      const rateLimit = data?.rateLimit;
      const isRateLimited =
        (hasErrors && errorType === "RATE_LIMITED") ||
        rateLimit?.remaining === 0;

      // Store PATs with errors.
      if (hasErrors && errorType !== "RATE_LIMITED") {
        details[pat.name] = {
          status: "error",
          error: {
            type: firstError?.type,
            message: firstError?.message,
          },
        };
        continue;
      } else if (isRateLimited) {
        const date1 = new Date();
        const date2 = new Date(rateLimit?.resetAt ?? NaN);
        details[pat.name] = {
          status: "exhausted",
          remaining: 0,
          resetIn: `${dateDiff(date2, date1)} minutes`,
        };
      } else {
        if (!rateLimit) {
          throw new Error("Unexpected rateLimit response from GitHub.");
        }
        details[pat.name] = {
          status: "valid",
          remaining: rateLimit.remaining,
        };
      }
    } catch (err) {
      // Store the PAT if it is expired.
      const errorMessage = isAxiosError<{ message?: string } | undefined>(err)
        ? err.response?.data?.message?.toLowerCase()
        : undefined;
      if (errorMessage === "bad credentials") {
        details[pat.name] = {
          status: "expired",
        };
      } else if (errorMessage === "sorry. your account was suspended.") {
        details[pat.name] = {
          status: "suspended",
        };
      } else {
        throw err;
      }
    }
  }

  const filterPATsByStatus = (status: string): Array<string> => {
    return Object.entries(details)
      .filter(([, patDetails]) => patDetails.status === status)
      .map(([name]) => name);
  };

  const sortedDetails = Object.fromEntries(
    Object.entries(details).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );

  return {
    validPATs: filterPATsByStatus("valid"),
    expiredPATs: filterPATsByStatus("expired"),
    exhaustedPATs: filterPATsByStatus("exhausted"),
    suspendedPATs: filterPATsByStatus("suspended"),
    errorPATs: filterPATsByStatus("error"),
    details: sortedDetails,
  };
};

/**
 * Cloud function that returns information about the used PATs.
 *
 * @param _ The request.
 * @param res The response.
 * @returns The response.
 */
export default async (_: Request, res: Response): Promise<void> => {
  res.setHeader("Content-Type", "application/json");
  try {
    // Add header to prevent abuse.
    const PATsInfo = await getPATInfo();
    res.setHeader("Cache-Control", `max-age=0, s-maxage=${RATE_LIMIT_SECONDS}`);
    res.send(JSON.stringify(PATsInfo, null, 2));
  } catch (err) {
    // Throw error if something went wrong.
    logger.error(err);
    res.setHeader("Cache-Control", "no-store");
    res.send(
      "Something went wrong: " +
        (err instanceof Error ? err.message : "unknown error"),
    );
  }
};
