/**
 * @file Contains a simple cloud function that can be used to check if the PATs are still
 * functional.
 *
 * @description This function is currently rate limited to 1 request per 3 minutes.
 */

import {
  logger,
  rateLimitFetcher,
  retryer,
} from "@stats-organization/github-readme-stats-core";

import type { Request, Response } from "../../src/common/http.ts";

export const RATE_LIMIT_SECONDS = 60 * 3; // 1 request per 3 minutes

/** Shields.io response object. */
interface ShieldsResponse {
  schemaVersion: number;
  label: string;
  message: "up" | "down";
  color: "brightgreen" | "red";
  isError: boolean;
}

/**
 * Creates Json response that can be used for shields.io dynamic card generation.
 *
 * @param up Whether the PATs are up or not.
 * @returns Dynamic shields.io JSON response object.
 *
 * @see https://shields.io/endpoint.
 */
const shieldsUptimeBadge = (up: boolean): ShieldsResponse => {
  const schemaVersion = 1;
  const isError = true;
  const label = "Public Instance";
  const message = up ? "up" : "down";
  const color = up ? "brightgreen" : "red";
  return {
    schemaVersion,
    label,
    message,
    color,
    isError,
  };
};

/**
 * Cloud function that returns whether the PATs are still functional.
 *
 * @param req The request.
 * @param res The response.
 * @returns Nothing.
 */
export default async (req: Request, res: Response): Promise<void> => {
  const { type } = req.query;
  const responseType = type ? type.toLowerCase() : "boolean";

  res.setHeader("Content-Type", "application/json");

  try {
    let PATsValid = true;
    try {
      await retryer(rateLimitFetcher, {});
    } catch {
      PATsValid = false;
    }

    if (PATsValid) {
      res.setHeader(
        "Cache-Control",
        `max-age=0, s-maxage=${RATE_LIMIT_SECONDS}`,
      );
    } else {
      res.setHeader("Cache-Control", "no-store");
    }

    switch (responseType) {
      case "shields":
        res.send(shieldsUptimeBadge(PATsValid));
        break;
      case "json":
        res.send({ up: PATsValid });
        break;
      default:
        res.send(PATsValid);
        break;
    }
  } catch (err) {
    // Return fail boolean if something went wrong.
    logger.error(err);
    res.setHeader("Cache-Control", "no-store");
    res.send(
      "Something went wrong: " +
        (err instanceof Error ? err.message : "unknown error"),
    );
  }
};
