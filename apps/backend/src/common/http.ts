/**
 * Minimal HTTP request/response surface used by the API handlers.
 * Satisfied by Express requests and responses; avoids depending on `@types/express`.
 */

/** Query parameters as produced by the app's query parser (last value wins for duplicates). */
export type Query = Record<string, string | undefined>;

export interface Request {
  method: string;
  url: string;
  query: Query;
}

export interface Response {
  statusCode: number;
  setHeader(name: string, value: string): unknown;
  send(body?: unknown): unknown;
  end(body?: string): unknown;
}
