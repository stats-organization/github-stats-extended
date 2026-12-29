import supertest from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { app } from "../app.ts";
import router from "../router.ts";
import type { Request, Response } from "../src/common/http.ts";

vi.mock(import("../router.ts"), () => ({
  default: vi.fn((_req: Request, res: Response) => {
    res.statusCode = 200;
    res.send("ok");
    return Promise.resolve();
  }),
}));

const routerMock = vi.mocked(router);

/**
 * Reads the request passed to the first router call.
 *
 * @returns The request.
 */
const getRouterRequest = (): Request => {
  const call = routerMock.mock.calls[0];
  if (!call) {
    throw new Error("router was not called");
  }
  return call[0];
};

beforeEach(() => {
  routerMock.mockClear();
});

describe("Test Express app query parser", () => {
  it("should use the last value when a query parameter is duplicated", async () => {
    await supertest(app)
      .get("/api/wakatime?username=alan&title_color=111111&title_color=222222")
      .expect(200);

    expect(routerMock).toHaveBeenCalledOnce();
    const req = getRouterRequest();
    expect(req.query).toEqual({
      username: "alan",
      title_color: "222222",
    });
    // should use a null-prototype query object without inherited Object.prototype keys
    expect<unknown>(Reflect.get(req.query, "toString")).toBeUndefined();
  });

  it("should pass an empty query object when no query string is provided", async () => {
    await supertest(app).get("/api/wakatime").expect(200);

    expect(routerMock).toHaveBeenCalledOnce();
    const req = getRouterRequest();
    expect(req.query).toEqual({});
  });
});

describe("Test Express app root redirect", () => {
  it("should redirect / to /frontend/docs/", async () => {
    await supertest(app)
      .get("/")
      .expect("Location", "/frontend/docs/")
      .expect(302);

    expect(routerMock).not.toHaveBeenCalled();
  });
});

describe("Test Express app trailing-slash stripping", () => {
  it("should strip trailing slash from pathname without query string", async () => {
    await supertest(app).get("/api/wakatime/").expect(200);

    expect(routerMock).toHaveBeenCalledOnce();
    const req = getRouterRequest();
    expect(req.url).toBe("/api/wakatime");
  });

  it("should strip trailing slash while preserving query string", async () => {
    await supertest(app)
      .get("/api/wakatime/?username=alan&theme=dark")
      .expect(200);

    expect(routerMock).toHaveBeenCalledOnce();
    const req = getRouterRequest();
    expect(req.url).toBe("/api/wakatime?username=alan&theme=dark");
    expect(req.query).toEqual({
      username: "alan",
      theme: "dark",
    });
  });

  it("should leave paths without trailing slash unchanged", async () => {
    await supertest(app).get("/api/wakatime?username=alan").expect(200);

    expect(routerMock).toHaveBeenCalledOnce();
    const req = getRouterRequest();
    expect(req.url).toBe("/api/wakatime?username=alan");
  });
});
