import { getLanguageColor } from "@stats-organization/github-readme-stats-core/renderers";
import type {
  RepositoryData,
  StatsData,
  TopLangData,
} from "@stats-organization/github-readme-stats-core/renderers";

import { RequestError } from "./http.js";

const API_URL = "https://api.github.com";
const REPO_PAGE_SIZE = 30;
const LANGUAGE_BATCH_SIZE = 4;
const REPO_NAME = /^(?!\.{1,2}$)[\w.-]{1,100}$/;
const DAY = 24 * 60 * 60 * 1000;

function githubUnavailable(): RequestError {
  return new RequestError(
    503,
    "Public GitHub data is temporarily unavailable.",
  );
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw githubUnavailable();
  }
  return value as Record<string, unknown>;
}

function count(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw githubUnavailable();
  }
  return value;
}

function publicText(value: unknown, length: number): string | null {
  if (typeof value !== "string") {
    return null;
  }
  // Upstream preserves numeric entities. Treat entity-like input from GitHub as text.
  return value
    .slice(0, length)
    .toWellFormed()
    .replace(/[\p{Cc}\uFFFE\uFFFF]/gu, " ")
    .replaceAll("&#", "＆#")
    .replaceAll("<#", "＜#")
    .replaceAll(">#", "＞#");
}

async function githubRead(path: string, query?: Record<string, string>) {
  const url = new URL(path, API_URL);
  url.search = new URLSearchParams(query).toString();
  try {
    return await fetch(url, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "stats-display",
      },
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    throw githubUnavailable();
  }
}

async function readJson(response: Response): Promise<unknown> {
  if (!response.ok) {
    await response.body?.cancel();
    throw githubUnavailable();
  }
  try {
    return (await response.json()) as unknown;
  } catch {
    throw githubUnavailable();
  }
}

function isOwnedPublicRepo(
  repo: Record<string, unknown>,
  username: string,
): repo is Record<string, unknown> & { name: string } {
  const owner = repo["owner"];
  return (
    repo["private"] === false &&
    repo["visibility"] === "public" &&
    typeof owner === "object" &&
    owner !== null &&
    "login" in owner &&
    typeof owner.login === "string" &&
    owner.login.toLowerCase() === username &&
    typeof repo["name"] === "string" &&
    REPO_NAME.test(repo["name"])
  );
}

async function publicRepositories(username: string) {
  const response = await githubRead(`/users/${username}/repos`, {
    type: "owner",
    per_page: String(REPO_PAGE_SIZE),
    sort: "pushed",
    direction: "desc",
  });
  const data = await readJson(response);
  if (!Array.isArray(data) || data.length > REPO_PAGE_SIZE) {
    throw githubUnavailable();
  }
  return {
    repos: data.map(record).filter((repo) => isOwnedPublicRepo(repo, username)),
    complete: !response.headers.get("Link")?.includes('rel="next"'),
  };
}

async function searchCount(resource: "issues" | "commits", query: string) {
  const response = await githubRead(`/search/${resource}`, {
    q: query,
    per_page: "1",
  });
  const data = record(await readJson(response));
  if (data["incomplete_results"] !== false) {
    throw githubUnavailable();
  }
  return count(data["total_count"]);
}

export async function publicStats(
  username: string,
  options: {
    allCommits: boolean;
    year: number | undefined;
    showMerged: boolean;
  },
): Promise<{ stats: StatsData; unavailable: Set<string> }> {
  const author = `author:${username}`;
  const date =
    options.year === undefined
      ? `>=${new Date(Date.now() - 365 * DAY).toISOString().slice(0, 10)}`
      : `${options.year}-01-01..${options.year}-12-31`;
  const [repos, commits, prs, issues, merged] = await Promise.all([
    publicRepositories(username),
    searchCount(
      "commits",
      options.allCommits ? author : `${author} author-date:${date}`,
    ),
    searchCount("issues", `${author} is:pr is:public`),
    searchCount("issues", `${author} is:issue is:public`),
    options.showMerged
      ? searchCount("issues", `${author} is:pr is:merged is:public`)
      : 0,
  ]);

  const unavailable = new Set([
    "contribs",
    "contributions",
    "all_time_contribs",
    "reviews",
    "discussions_started",
    "discussions_answered",
    "prs_commented",
    "prs_reviewed",
    "issues_commented",
  ]);
  if (!repos.complete) {
    unavailable.add("stars");
  }
  if (merged > prs) {
    unavailable.add("prs_merged_percentage");
  }
  return {
    unavailable,
    stats: {
      name: username,
      totalStars: repos.repos.reduce(
        (sum, repo) => sum + count(repo["stargazers_count"]),
        0,
      ),
      totalCommits: commits,
      totalPRs: prs,
      totalIssues: issues,
      totalPRsAuthored: prs,
      totalIssuesAuthored: issues,
      totalPRsMerged: merged,
      mergedPRsPercentage: prs ? (merged / prs) * 100 : 0,
      // These fields are unavailable from the selected public REST sources.
      totalReviews: 0,
      totalDiscussionsStarted: 0,
      totalDiscussionsAnswered: 0,
      contributedTo: 0,
      allTimeContributedTo: 0,
      totalPRsCommented: 0,
      totalPRsReviewed: 0,
      totalIssuesCommented: 0,
      totalContributions: 0,
      rank: { level: "", percentile: 100 },
    },
  };
}

async function repoLanguages(username: string, name: string) {
  const response = await githubRead(`/repos/${username}/${name}/languages`);
  const languages = record(await readJson(response));
  return Object.entries(languages)
    .map(
      ([language, bytes]) =>
        [publicText(language, 64) ?? "", count(bytes)] as const,
    )
    .filter(([language, bytes]) => language.length > 0 && bytes > 0)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 10);
}

export async function publicLanguages(
  username: string,
  sizeWeight: number,
  countWeight: number,
): Promise<TopLangData> {
  const { repos } = await publicRepositories(username);
  const sources = repos.filter(
    (repo) => repo["fork"] === false && typeof repo["language"] === "string",
  );
  const totals: TopLangData = Object.create(null) as TopLangData;
  for (let offset = 0; offset < sources.length; offset += LANGUAGE_BATCH_SIZE) {
    const batch = sources.slice(offset, offset + LANGUAGE_BATCH_SIZE);
    const collected = await Promise.all(
      batch.map(({ name }) => repoLanguages(username, name)),
    );
    for (const languages of collected) {
      for (const [name, size] of languages) {
        const language = (totals[name] ??= {
          name,
          size: 0,
          count: 0,
          color: getLanguageColor(name),
        });
        language.size += size;
        language.count += 1;
      }
    }
  }
  for (const item of Object.values(totals)) {
    item.size =
      Math.pow(item.size, sizeWeight) * Math.pow(item.count, countWeight);
  }
  return Object.fromEntries(
    Object.entries(totals).sort(([, a], [, b]) => b.size - a.size),
  );
}

export async function publicRepo(
  username: string,
  name: string,
): Promise<RepositoryData> {
  const response = await githubRead(`/repos/${username}/${name}`);
  if (response.status === 404 || response.status === 410) {
    await response.body?.cancel();
    throw new RequestError(404, "Repository unavailable.");
  }
  const repo = record(await readJson(response));
  if (!isOwnedPublicRepo(repo, username) || repo.name.toLowerCase() !== name) {
    throw new RequestError(404, "Repository unavailable.");
  }

  const language = publicText(repo["language"], 64);
  return {
    name: repo.name,
    nameWithOwner: `${username}/${repo.name}`,
    description: publicText(repo["description"], 350),
    isPrivate: false,
    isArchived: repo["archived"] === true,
    isTemplate: repo["is_template"] === true,
    primaryLanguage: language
      ? { name: language, color: getLanguageColor(language) }
      : null,
    stargazerCount: count(repo["stargazers_count"]),
    forkCount: count(repo["forks_count"]),
  };
}
