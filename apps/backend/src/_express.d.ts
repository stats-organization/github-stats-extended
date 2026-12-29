/**
 * `express` ships no type definitions and `@types/express` is not installed.
 * Declare the minimal surface used by `app.ts` and `express.ts`.
 */
declare module "express" {
  import type { IncomingMessage, Server, ServerResponse } from "node:http";

  export interface Request extends IncomingMessage {
    method: string;
    url: string;
    /** Shaped by the app's "query parser" setting. */
    query: Record<string, string | undefined>;
  }

  export interface Response extends ServerResponse {
    redirect(url: string): void;
    send(body?: unknown): this;
  }

  export type RequestHandler = (req: Request, res: Response) => unknown;

  export interface Express {
    set(
      setting: "query parser",
      parser: (str: string | undefined) => Record<string, string>,
    ): this;
    get(path: string, handler: RequestHandler): this;
    use(handler: RequestHandler): this;
    use(path: string, handler: RequestHandler): this;
    listen(
      port: number,
      hostname: string,
      callback?: (error?: Error) => void,
    ): Server;
  }

  interface ExpressStatic {
    (): Express;
    static(root: string, options?: { maxAge?: number }): RequestHandler;
  }

  const express: ExpressStatic;
  export default express;
}
