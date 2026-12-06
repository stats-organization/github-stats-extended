import { renderRepoCard } from "../../packages/core/build/cards/repo.js";
import { renderStatsCard } from "../../packages/core/build/cards/stats.js";
import { renderTopLanguages } from "../../packages/core/build/cards/top-languages.js";

export const themes = ["default", "dark", "tokyonight"];
export const publicContributionTotal = 120;

export function renderStatsFixture(
  theme,
  totalContributions = publicContributionTotal,
) {
  return renderStatsCard(
    {
      name: "Fixture User",
      totalPRs: 17,
      totalPRsMerged: 12,
      mergedPRsPercentage: 70.59,
      totalReviews: 6,
      totalCommits: 78,
      totalIssues: 9,
      totalStars: 24,
      totalDiscussionsStarted: 2,
      totalDiscussionsAnswered: 1,
      contributedTo: 5,
      allTimeContributedTo: 8,
      totalPRsAuthored: 17,
      totalPRsCommented: 3,
      totalPRsReviewed: 6,
      totalIssuesAuthored: 9,
      totalIssuesCommented: 4,
      totalContributions,
      rank: { level: "B+", percentile: 42 },
    },
    { theme, show: ["contributions"], show_icons: true, number_format: "long" },
  );
}

export const cards = {
  stats: renderStatsFixture,
  "top-langs": (theme) =>
    renderTopLanguages(
      {
        TypeScript: {
          name: "TypeScript",
          color: "#3178c6",
          size: 5000,
          count: 2,
        },
        JavaScript: {
          name: "JavaScript",
          color: "#f1e05a",
          size: 3000,
          count: 1,
        },
        CSS: { name: "CSS", color: "#663399", size: 2000, count: 1 },
      },
      { theme },
    ),
  pin: (theme) =>
    renderRepoCard(
      {
        name: "fixture-repo",
        nameWithOwner: "fixture-user/fixture-repo",
        description: "Public repository fixture for the upstream Repo Card.",
        isPrivate: false,
        isArchived: false,
        isTemplate: false,
        primaryLanguage: { name: "TypeScript", color: "#3178c6" },
        stargazerCount: 12,
        forkCount: 4,
      },
      { theme },
    ),
};
