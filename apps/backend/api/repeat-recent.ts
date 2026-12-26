import type { Request, Response } from "../src/common/http.ts";
import { repeatRecentRequests } from "../src/repeatRequests.ts";

/**
 * @param req The request.
 * @param res The response.
 */
export default async (req: Request, res: Response): Promise<void> => {
  if (req.method !== "POST") {
    res.statusCode = 405;
    res.send({ error: "Method Not Allowed" });
    return;
  }
  try {
    await repeatRecentRequests();
    res.statusCode = 200;
    res.send({ message: "Recent requests repeated successfully." });
  } catch (error) {
    console.error("Error repeating recent requests:", error);
    res.statusCode = 500;
    res.send({
      error:
        error instanceof Error && error.message
          ? error.message
          : "Internal Server Error",
    });
  }
};
