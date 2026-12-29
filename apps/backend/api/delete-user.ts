import { logger } from "@stats-organization/github-readme-stats-core";

import { deleteUser } from "../src/common/database.ts";
import type { Request, Response } from "../src/common/http.ts";

/**
 * @param req The request.
 * @param res The response.
 */
export default async (req: Request, res: Response): Promise<void> => {
  const { user_key } = req.query;
  if (!user_key) {
    res.statusCode = 400;
    res.send("missing user_key");
    return;
  }
  try {
    await deleteUser(user_key);
  } catch (err) {
    logger.error(err);
    res.send(
      "Something went wrong: " +
        (err instanceof Error ? err.message : "unknown error"),
    );
    return;
  }
  res.send("ok");
};
