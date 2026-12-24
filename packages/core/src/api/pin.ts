import { renderRepoCard } from "../cards/repo.js";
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
  parseInteger,
} from "../common/ops.js";
import { renderError } from "../common/render.js";
import { fetchRepo } from "../fetchers/repo.js";
import { isLocaleAvailable } from "../translations.js";

import type { ApiResult } from "./api-result.js";

/** Query params the pin endpoint accepts, on top of the shared color params. */
interface PinApiQuery extends ColorParams {
  username?: string;
  repo?: string;
  hide_border?: string;
  card_width?: string;
  show_owner?: string;
  browser_rendering?: string;
  show?: string;
  show_icons?: string;
  number_format?: string;
  text_bold?: string;
  line_height?: string;
  locale?: string;
  border_radius?: string;
  description_lines_count?: string;
  disable_animations?: string;
}

/** Characters a username or repository may contain. */
const SAFE_PATTERN = /^[-\w/.,]+$/;

/**
 * Render the repo card for a set of query params.
 *
 * @param query Raw query params.
 * @param query.username GitHub username (repository owner).
 * @param query.repo Repository name, optionally as `owner/repo`.
 * @param query.hide_border Whether to hide the card border.
 * @param query.card_width Card width.
 * @param query.show_owner Whether to show the repository owner.
 * @param query.browser_rendering Whether the browser wraps the description text.
 * @param query.show Comma-separated additional stats to show.
 * @param query.show_icons Whether to show icons.
 * @param query.number_format Number format.
 * @param query.text_bold Whether to render text bold.
 * @param query.line_height Line height.
 * @param query.locale Locale.
 * @param query.border_radius Card border radius.
 * @param query.description_lines_count Number of description lines.
 * @param query.disable_animations Whether to disable all animations.
 * @param pat Optional PAT override.
 * @returns The rendered card, or a rendered error.
 */
export default async (
  {
    username,
    repo,
    hide_border,
    card_width,
    show_owner,
    browser_rendering,
    show,
    show_icons,
    number_format,
    text_bold,
    line_height,
    locale,
    border_radius,
    description_lines_count,
    disable_animations,
    ...remainingParams
  }: PinApiQuery,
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
    (repo && !SAFE_PATTERN.test(repo))
  ) {
    return {
      status: "error - permanent",
      content: renderError({
        message: "Something went wrong",
        secondaryMessage: "Username or repository contains unsafe characters",
        renderOptions: colorParams,
      }),
    };
  }

  const borderRadius = parseBorderRadius(border_radius, colorParams);
  if (!borderRadius.ok) {
    return borderRadius.error;
  }

  try {
    const showStats = parseArray(show);
    const repoData = await fetchRepo(
      username,
      repo,
      showStats.includes("prs_authored"),
      showStats.includes("prs_commented"),
      showStats.includes("prs_reviewed"),
      showStats.includes("issues_authored"),
      showStats.includes("issues_commented"),
      pat,
    );

    return {
      status: "success",
      content: renderRepoCard(repoData, {
        ...colorParams,
        hide_border: parseBoolean(hide_border),
        border_radius: borderRadius.value,
        card_width_input: parseInteger(card_width),
        show_owner: parseBoolean(show_owner),
        browser_rendering: parseBoolean(browser_rendering),
        show: showStats,
        show_icons: parseBoolean(show_icons),
        number_format,
        text_bold: parseBoolean(text_bold),
        line_height,
        username,
        locale: locale?.toLowerCase(),
        description_lines_count: parseInteger(description_lines_count),
        disable_animations: parseBoolean(disable_animations),
      }),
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
