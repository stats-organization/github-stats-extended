import {
  renderError,
  renderRepoCard,
  renderStatsCard,
  renderTopLanguages,
} from "@stats-organization/github-readme-stats-core/renderers";

import project from "../project.json" with { type: "json" };

import { publicLanguages, publicRepo, publicStats } from "./github.js";
import { RequestError } from "./http.js";
import { parseOptions } from "./options.js";
import type { CardRoute } from "./options.js";

interface Env {
  GITHUB_USERNAME: string;
  STATS_CACHE_SECONDS?: string;
  ASSETS: { fetch(request: Request): Promise<Response> };
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

function svgResponse(body: string, status: number, cacheSeconds = 0): Response {
  const headers = new Headers({
    "Cache-Control": cacheSeconds
      ? `public, max-age=${cacheSeconds}`
      : "no-store",
    "Content-Security-Policy":
      "default-src 'none'; style-src 'unsafe-inline'; sandbox; base-uri 'none'",
    "Content-Type": "image/svg+xml; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
  });
  if (status === 503) {
    headers.set("Retry-After", "60");
  }
  return new Response(body, { status, headers });
}

function getRoute(pathname: string): CardRoute | undefined {
  switch (pathname) {
    case "/api":
    case "/api/stats":
      return "stats";
    case "/api/top-langs":
      return "top-langs";
    case "/api/pin":
      return "pin";
    default:
      return undefined;
  }
}

function cacheDuration(value: string | undefined): number {
  const seconds = Number(value ?? "3600");
  return Number.isSafeInteger(seconds) && seconds >= 0 && seconds <= 36000
    ? seconds
    : 3600;
}

async function publicSvg(
  route: CardRoute,
  url: URL,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  const username = env.GITHUB_USERNAME;
  if (username !== project.username) {
    throw new RequestError(503, "This card is temporarily unavailable.");
  }

  const card = parseOptions(route, url.searchParams, username);
  const ttl = cacheDuration(env.STATS_CACHE_SECONDS);
  const storage = globalThis.caches as
    (CacheStorage & { default?: Cache }) | undefined;
  const cache = ttl > 0 ? storage?.default : undefined;
  const key = new URL(`/api/cache/public-v1/${username}/${route}`, url.origin);
  for (const [name, value] of Object.entries(card.options)) {
    key.searchParams.set(name, JSON.stringify(value));
  }
  key.searchParams.sort();
  const cacheRequest = new Request(key);
  const hit = await cache?.match(cacheRequest).catch(() => undefined);
  if (hit) {
    return hit;
  }

  let body: string;
  switch (card.route) {
    case "stats": {
      const statsOptions = card.options;
      const { stats, unavailable } = await publicStats(username, {
        allCommits: statsOptions.include_all_commits ?? false,
        year: statsOptions.commits_year,
        showMerged:
          statsOptions.show?.some(
            (name) => name === "prs_merged" || name === "prs_merged_percentage",
          ) ?? false,
      });
      body = renderStatsCard(
        stats,
        { ...statsOptions, hide_rank: true, unavailable_stats: unavailable },
        username,
      );
      break;
    }
    case "top-langs": {
      const languageOptions = card.options;
      const languages = await publicLanguages(
        username,
        languageOptions.size_weight ?? 1,
        languageOptions.count_weight ?? 0,
      );
      body = renderTopLanguages(languages, languageOptions);
      break;
    }
    case "pin": {
      const { repo, card_width: width, ...pinOptions } = card.options;
      body = renderRepoCard(await publicRepo(username, repo), {
        ...pinOptions,
        ...(width === undefined ? {} : { card_width_input: width }),
      });
      break;
    }
  }

  const response = svgResponse(body, 200, ttl);
  if (cache) {
    ctx.waitUntil(
      cache.put(cacheRequest, response.clone()).catch(() => undefined),
    );
  }
  return response;
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);
    if (request.method !== "GET") {
      return new Response(null, {
        status: 405,
        headers: { Allow: "GET", "Cache-Control": "no-store" },
      });
    }

    const pathname = url.pathname.replace(/\/$/, "");
    if (pathname === "") {
      return Response.redirect(new URL("/frontend/", url.origin));
    }
    if (pathname === "/health") {
      return url.search
        ? new Response(null, { status: 400 })
        : Response.json(
            { ok: true },
            { headers: { "Cache-Control": "no-store" } },
          );
    }
    if (pathname === "/frontend" || pathname.startsWith("/frontend/")) {
      return env.ASSETS.fetch(request);
    }

    const route = getRoute(pathname);
    try {
      if (route === undefined) {
        throw new RequestError(404, "Card unavailable.");
      }
      return await publicSvg(route, url, env, ctx);
    } catch (error) {
      const status = error instanceof RequestError ? error.status : 503;
      const message =
        error instanceof RequestError
          ? error.message
          : "This card is temporarily unavailable.";
      return svgResponse(
        renderError({ message, renderOptions: { show_repo_link: false } }),
        status,
      );
    }
  },
};
