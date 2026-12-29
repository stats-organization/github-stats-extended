/**
 * `supertest` ships no type definitions and `@types/supertest` is not installed.
 * Declare the minimal surface used by the tests.
 */
declare module "supertest" {
  import type { Express } from "express";

  interface Response {
    status: number;
    /** Parsed body; a `Buffer` for binary content types such as `image/svg+xml`. */
    body: unknown;
  }

  interface Test extends Promise<Response> {
    expect(status: number, body?: unknown): this;
    expect(field: string, value: string | RegExp): this;
  }

  interface Agent {
    get(url: string): Test;
    post(url: string): Test;
  }

  function supertest(app: Express): Agent;
  export default supertest;
}
