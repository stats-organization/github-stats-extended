import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import worker from "../src/index.js";

const owner = { login: "TetewHeroez" };
const publicRepo = {
  name: "stats-display",
  owner,
  private: false,
  visibility: "public",
  fork: false,
  language: "TypeScript",
  stargazers_count: 24,
  forks_count: 4,
  description: "A public repository",
};
const privateRepo = {
  ...publicRepo,
  name: "PRIVATE_REPOSITORY_FIXTURE",
  visibility: "private",
  private: true,
  stargazers_count: 900,
};
const waitUntil = vi.fn<(work: Promise<unknown>) => void>();
const assetFetch = vi.fn(() => Promise.resolve(new Response("Wizard")));
const env = { GITHUB_USERNAME: "tetewheroez", ASSETS: { fetch: assetFetch } };

const upstreamFetch = vi.fn<typeof fetch>();

function request(path: string, method = "GET") {
  return worker.fetch(
    new Request(`https://stats.example.test${path}`, { method }),
    env,
    { waitUntil },
  );
}

function search(total: number) {
  return Response.json({ total_count: total, incomplete_results: false });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("caches", undefined);
  vi.stubGlobal("fetch", upstreamFetch);
  upstreamFetch.mockImplementation((input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    expect(url.origin).toBe("https://api.github.com");
    expect(new Headers(init?.headers).has("Authorization")).toBe(false);
    expect(init?.redirect).toBe("manual");

    switch (url.pathname) {
      case "/users/tetewheroez/repos":
        return Promise.resolve(
          Response.json([
            publicRepo,
            privateRepo,
            {
              ...publicRepo,
              name: "public-fork",
              fork: true,
              stargazers_count: 0,
            },
          ]),
        );
      case "/repos/tetewheroez/stats-display/languages":
        return Promise.resolve(Response.json({ TypeScript: 800, CSS: 200 }));
      case "/repos/tetewheroez/stats-display":
        return Promise.resolve(Response.json(publicRepo));
      case "/search/commits":
        expect(url.searchParams.get("q")).toContain("author:tetewheroez");
        return Promise.resolve(search(78));
      case "/search/issues": {
        const query = url.searchParams.get("q") ?? "";
        expect(query).toContain("author:tetewheroez");
        return Promise.resolve(
          search(
            query.includes("is:merged") ? 12 : query.includes("is:pr") ? 17 : 9,
          ),
        );
      }
      default:
        throw new Error("Unexpected upstream request.");
    }
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("personal public Worker cards", () => {
  it.each(["default", "dark", "tokyonight"])(
    "renders the three Extended cards in %s",
    async (theme) => {
      const [stats, languages, pinned] = await Promise.all([
        request(
          `/api?theme=${theme}&show=contributions,prs_merged&show_icons=true`,
        ),
        request(`/api/top-langs?theme=${theme}&layout=compact`),
        request(`/api/pin?theme=${theme}&repo=stats-display&show_owner=true`),
      ]);
      for (const response of [stats, languages, pinned]) {
        expect(response.status).toBe(200);
        expect(response.headers.get("Content-Type")).toBe(
          "image/svg+xml; charset=utf-8",
        );
        expect(response.headers.get("Content-Security-Policy")).toContain(
          "sandbox",
        );
        expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
      }
      const statsSvg = await stats.text();
      expect(statsSvg).toMatch(/data-testid="stars"\s*>24</);
      expect(statsSvg).toMatch(/data-testid="commits"\s*>78</);
      expect(statsSvg).toMatch(/data-testid="prs_merged"\s*>12</);
      expect(statsSvg).toMatch(/data-testid="contributions"\s*>N\/A</);
      expect(statsSvg).not.toContain("Rank:");
      const languageSvg = await languages.text();
      expect(languageSvg).toContain("TypeScript");
      expect(languageSvg).toContain("CSS");
      expect(languageSvg).not.toContain(privateRepo.name);
      const pinSvg = await pinned.text();
      expect(pinSvg).toContain("tetewheroez/stats-display");
      expect(pinSvg).toContain("A public repository");
      expect(upstreamFetch).toHaveBeenCalledTimes(8);
    },
  );

  it.each([
    ["/api?username=another-account", 400],
    ["/api/stats?username=tetewheroez&username=tetewheroez", 400],
    ["/api?owner=tetewheroez", 400],
    ["/api/top-langs?role=COLLABORATOR", 400],
    ["/api/top-langs?langs_count=50", 400],
    ["/api?theme=constructor", 400],
    ["/api?title_color=90,fff,000", 400],
    ["/api?custom_title=%3Cb%3Eexample%3C%2Fb%3E", 400],
    ["/api/pin?repo=other-account%2Fstats-display", 404],
    ["/api/pin?repo=PRIVATE_REPOSITORY_FIXTURE", 404],
    ["/api/pin?repo=stats-display&browser_rendering=true", 400],
    ["/api/user-access", 404],
    ["/api/authenticate", 404],
  ])("rejects %s before reaching GitHub", async (path, status) => {
    const response = await request(path);
    expect(response.status).toBe(status);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.text()).not.toContain(privateRepo.name);
    expect(upstreamFetch).not.toHaveBeenCalled();
  });

  it("applies the public visibility check even to an allowlisted repository", async () => {
    upstreamFetch.mockResolvedValueOnce(
      Response.json({
        ...privateRepo,
        name: "stats-display",
        description: "PRIVATE_DESCRIPTION_FIXTURE",
      }),
    );
    const response = await request("/api/pin?repo=stats-display");
    expect(response.status).toBe(404);
    const body = await response.text();
    expect(body).toContain("Repository unavailable.");
    expect(body).not.toContain("stats-display");
    expect(body).not.toContain("PRIVATE_DESCRIPTION_FIXTURE");
    expect(waitUntil).not.toHaveBeenCalled();
  });

  it("keeps upstream error details out of responses and the cache", async () => {
    upstreamFetch.mockResolvedValueOnce(
      new Response("UPSTREAM_DETAIL_FIXTURE", { status: 429 }),
    );
    const response = await request("/api/pin?repo=stats-display");
    expect(response.status).toBe(503);
    expect(response.headers.get("Retry-After")).toBe("60");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.text()).not.toContain("UPSTREAM_DETAIL_FIXTURE");
    expect(waitUntil).not.toHaveBeenCalled();
  });

  it("does not follow upstream redirects", async () => {
    upstreamFetch.mockResolvedValueOnce(
      new Response(null, {
        status: 301,
        headers: { Location: "https://redirect.example.test/" },
      }),
    );
    const response = await request("/api/pin?repo=stats-display");
    expect(response.status).toBe(503);
    expect(upstreamFetch).toHaveBeenCalledOnce();
    expect(waitUntil).not.toHaveBeenCalled();
  });

  it("caches only the rendered SVG and normalizes equivalent public requests", async () => {
    const entries = new Map<string, Response>();
    const cache = {
      match(key: Request) {
        return Promise.resolve(entries.get(key.url)?.clone());
      },
      put(key: Request, response: Response) {
        entries.set(key.url, response);
        return Promise.resolve();
      },
    };
    vi.stubGlobal("caches", { default: cache });
    const first = await request(
      "/api/pin?theme=dark&repo=tetewheroez%2Fstats-display",
    );
    await Promise.all(waitUntil.mock.calls.map(([work]) => work));
    const second = await request(
      "/api/pin/?repo=stats-display&client=wizard&username=tetewheroez&theme=dark",
    );
    expect(first.headers.get("Cache-Control")).toBe("public, max-age=3600");
    expect(await second.text()).toBe(await first.text());
    expect(upstreamFetch).toHaveBeenCalledOnce();
    expect([...entries.keys()][0]).toContain("/public-v1/");
  });

  it("handles only GET and delegates the wizard to its static assets", async () => {
    const denied = await request("/api", "POST");
    expect(denied.status).toBe(405);
    expect(denied.headers.get("Allow")).toBe("GET");
    const health = await request("/health");
    expect(await health.json()).toEqual({ ok: true });
    const wizard = await request("/frontend/");
    expect(await wizard.text()).toBe("Wizard");
    expect(upstreamFetch).not.toHaveBeenCalled();
  });
});
