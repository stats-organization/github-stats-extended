import { renderStatsCard } from "../cards/stats.js";
import type { ColorParams } from "../common/color.js";
import { findInvalidColorParam, pickColorParams } from "../common/color.js";
import {
  MissingParamError,
  describeError,
  retrieveSecondaryMessage,
} from "../common/error.js";
import {
  parseArray,
  parseBoolean,
  parseBorderRadius,
  parseEnum,
  parseInteger,
} from "../common/ops.js";
import { renderError } from "../common/render.js";
import { fetchStats } from "../fetchers/stats.js";
import { isLocaleAvailable } from "../translations.js";

import type { ApiResult } from "./api-result.js";

/** Query params the stats endpoint accepts, on top of the shared color params. */
interface StatsApiQuery extends ColorParams {
  username?: string;
  repo?: string;
  owner?: string;
  hide?: string;
  hide_title?: string;
  hide_border?: string;
  card_width?: string;
  hide_rank?: string;
  show_icons?: string;
  include_all_commits?: string;
  commits_year?: string;
  line_height?: string;
  text_bold?: string;
  exclude_repo?: string;
  custom_title?: string;
  locale?: string;
  disable_animations?: string;
  border_radius?: string;
  number_format?: string;
  role?: string;
  number_precision?: string;
  rank_icon?: string;
  show?: string;
  contribs_include_own_repos?: string;
}

/** Characters a username, repository or owner may contain. */
const SAFE_PATTERN = /^[-\w/.,]+$/;

/** Accepted `rank_icon` values; anything else falls back to the default icon. */
const RANK_ICONS = ["default", "github", "percentile"] as const;

/**
 * Render the stats card for a set of query params.
 *
 * @param query Raw query params.
 * @param query.username GitHub username.
 * @param query.repo Comma-separated repositories to scope stats to.
 * @param query.owner Comma-separated owners to scope stats to.
 * @param query.hide Comma-separated stats to hide.
 * @param query.hide_title Whether to hide the title.
 * @param query.hide_border Whether to hide the card border.
 * @param query.card_width Card width.
 * @param query.hide_rank Whether to hide the rank.
 * @param query.show_icons Whether to show icons.
 * @param query.include_all_commits Whether to count all commits.
 * @param query.commits_year Year to count commits for.
 * @param query.line_height Line height.
 * @param query.text_bold Whether to render text bold.
 * @param query.exclude_repo Comma-separated repositories to exclude.
 * @param query.custom_title Custom card title.
 * @param query.locale Locale.
 * @param query.disable_animations Whether to disable all animations.
 * @param query.border_radius Card border radius.
 * @param query.number_format Number format.
 * @param query.role Comma-separated owner affiliations.
 * @param query.number_precision Number precision.
 * @param query.rank_icon Rank icon.
 * @param query.show Comma-separated additional stats to show.
 * @param query.contribs_include_own_repos Whether contributions include own repos.
 * @param pat Optional PAT override.
 * @returns The rendered card, or a rendered error.
 */
export default async (
  {
    username,
    repo,
    owner,
    hide,
    hide_title,
    hide_border,
    card_width,
    hide_rank,
    show_icons,
    include_all_commits,
    commits_year,
    line_height,
    text_bold,
    exclude_repo,
    custom_title,
    locale,
    disable_animations,
    border_radius,
    number_format,
    role,
    number_precision,
    rank_icon,
    show,
    contribs_include_own_repos,
    ...remainingParams
  }: StatsApiQuery,
  pat: string | null = null,
): Promise<ApiResult> => {
  const colorParams = pickColorParams(remainingParams);

  const invalidColorInput = findInvalidColorParam(colorParams);
  if (invalidColorInput) {
    return {
      status: "error - permanent",
      content: renderError({
        message: "Something went wrong",
        secondaryMessage: `Invalid color input for parameter "${invalidColorInput}"`,
      }),
    };
  }

  if (locale && !isLocaleAvailable(locale)) {
    return {
      status: "error - permanent",
      content: renderError({
        message: "Something went wrong",
        secondaryMessage: "Language not found",
        renderOptions: colorParams,
      }),
    };
  }

  if (
    (username && !SAFE_PATTERN.test(username)) ||
    (repo && !SAFE_PATTERN.test(repo)) ||
    (owner && !SAFE_PATTERN.test(owner))
  ) {
    return {
      status: "error - permanent",
      content: renderError({
        message: "Something went wrong",
        secondaryMessage:
          "Username, repository or owner contains unsafe characters",
        renderOptions: colorParams,
      }),
    };
  }

  // anything but a four-digit year builds a DateTime GitHub rejects
  if (commits_year !== undefined && !/^\d{4}$/.test(commits_year)) {
    return {
      status: "error - permanent",
      content: renderError({
        message: "Something went wrong",
        secondaryMessage: 'Invalid number input for parameter "commits_year"',
        renderOptions: colorParams,
      }),
    };
  }
  const commitsYearParsed =
    commits_year === undefined ? undefined : Number(commits_year);

  const borderRadius = parseBorderRadius(border_radius, colorParams);
  if (!borderRadius.ok) {
    return borderRadius.error;
  }

  try {
    const showStats = parseArray(show);
    const repoOwner = parseArray(owner);
    const repository = parseArray(repo).map((repo) =>
      repo.includes("/") ? repo : `${username ?? ""}/${repo}`,
    );

    const stats = await fetchStats(
      username,
      parseBoolean(include_all_commits),
      parseArray(exclude_repo),
      showStats.includes("prs_merged") ||
        showStats.includes("prs_merged_percentage"),
      showStats.includes("discussions_started"),
      showStats.includes("discussions_answered"),
      commitsYearParsed,
      repository,
      repoOwner,
      showStats.includes("prs_authored"),
      showStats.includes("prs_commented"),
      showStats.includes("prs_reviewed"),
      showStats.includes("issues_authored"),
      showStats.includes("issues_commented"),
      parseArray(role),
      showStats.includes("contributions"),
      showStats.includes("all_time_contribs"),
      parseBoolean(contribs_include_own_repos),
      pat,
    );

    return {
      status: "success",
      content: renderStatsCard(
        stats,
        {
          ...colorParams,
          hide: parseArray(hide),
          show_icons: parseBoolean(show_icons),
          hide_title: parseBoolean(hide_title),
          hide_border: parseBoolean(hide_border),
          card_width: parseInteger(card_width),
          hide_rank: parseBoolean(hide_rank),
          include_all_commits: parseBoolean(include_all_commits),
          commits_year: commitsYearParsed,
          line_height,
          text_bold: parseBoolean(text_bold),
          custom_title,
          border_radius: borderRadius.value,
          number_format,
          number_precision: parseInteger(number_precision),
          locale: locale?.toLowerCase(),
          disable_animations: parseBoolean(disable_animations),
          rank_icon: parseEnum(rank_icon, RANK_ICONS),
          show: showStats,
        },
        username,
        repository,
        repoOwner,
      ),
    };
  } catch (err) {
    if (err instanceof Error) {
      return {
        status: "error - temporary",
        error: describeError(err),
        content: renderError({
          message: err.message,
          secondaryMessage: retrieveSecondaryMessage(err),
          renderOptions: {
            ...colorParams,
            show_repo_link: !(err instanceof MissingParamError),
          },
        }),
      };
    }
    return {
      status: "error - temporary",
      content: renderError({
        message: "An unknown error occurred",
        renderOptions: colorParams,
      }),
    };
  }
};
