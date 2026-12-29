import {
  fetchWakatimeStats,
  logger,
} from "@stats-organization/github-readme-stats-core";

import type { Request, Response } from "../src/common/http.ts";

/**
 * @param req The request.
 * @param res The response.
 */
export default async (req: Request, res: Response): Promise<void> => {
  const { username } = req.query;
  res.setHeader("Content-Type", "application/json");
  try {
    const stats = await fetchWakatimeStats({ username });
    res.send(stats);
  } catch (err) {
    logger.error(err);
    res.send(
      "Something went wrong: " +
        (err instanceof Error ? err.message : "unknown error"),
    );
  }
};
