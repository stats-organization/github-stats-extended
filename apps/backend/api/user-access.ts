import { logger } from "@stats-organization/github-readme-stats-core";

import { deleteUser, getUserAccessByKey } from "../src/common/database.ts";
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
    const result = await getUserAccessByKey(user_key);

    if (!result) {
      res.statusCode = 404;
      res.send("user not found");
      return;
    }
    if (result.token === null) {
      // the stored token cannot be decrypted: drop it so the user can log in again
      await deleteUser(user_key);
      res.statusCode = 404;
      res.send("user must log in again");
      return;
    }

    res.send({
      privateAccess: result.privateAccess,
      token: result.token,
    });
  } catch (err) {
    logger.error(err);
    res.send(
      "Something went wrong: " +
        (err instanceof Error ? err.message : "unknown error"),
    );
  }
};
