import { logger } from "@stats-organization/github-readme-stats-core";

import type { Request, Response } from "../src/common/http.ts";
import { authenticate } from "../src/users.ts";

/**
 * @param req The request.
 * @param res The response.
 */
export default async (req: Request, res: Response): Promise<void> => {
  const { code, private_access, user_key } = req.query;
  if (!code || !user_key) {
    res.statusCode = 400;
    res.send("missing code or user_key");
    return;
  }
  try {
    const { userId, needDowngrade } = await authenticate(
      code,
      private_access === "true",
      user_key,
    );
    res.send({ userId, needDowngrade });
  } catch (err) {
    logger.error(err);
    res.send(
      "Something went wrong: " +
        (err instanceof Error ? err.message : "unknown error"),
    );
  }
};
