import { renderWakatimeCard } from "../cards/wakatime.js";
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
import { fetchWakatimeStats } from "../fetchers/wakatime.js";
import { isLocaleAvailable } from "../translations.js";

import type { ApiResult } from "./api-result.js";

/** Query params the wakatime endpoint accepts, on top of the shared color params. */
interface WakatimeApiQuery extends ColorParams {
  username?: string;
  hide_border?: string;
  card_width?: string;
  line_height?: string;
  hide_title?: string;
  hide_progress?: string;
  custom_title?: string;
  locale?: string;
  layout?: string;
  langs_count?: string;
  hide?: string;
  api_domain?: string;
  border_radius?: string;
  display_format?: string;
  disable_animations?: string;
}

/** Characters a username may contain. */
const SAFE_PATTERN = /^[-\w/.,]+$/;

/** Accepted `layout` values; anything else renders the normal layout. */
const LAYOUTS = ["compact", "normal"] as const;

/** Accepted `display_format` values; anything else renders times. */
const DISPLAY_FORMATS = ["time", "percent"] as const;

/**
 * Render the WakaTime card for a set of query params.
 *
 * @param query Raw query params.
 * @param query.username WakaTime username.
 * @param query.hide_border Whether to hide the card border.
 * @param query.card_width Card width.
 * @param query.line_height Line height.
 * @param query.hide_title Whether to hide the title.
 * @param query.hide_progress Whether to hide the progress bars.
 * @param query.custom_title Custom card title.
 * @param query.locale Locale.
 * @param query.layout Card layout.
 * @param query.langs_count Number of languages to show.
 * @param query.hide Comma-separated languages to hide.
 * @param query.api_domain WakaTime API domain.
 * @param query.border_radius Card border radius.
 * @param query.display_format Whether to show times or percentages.
 * @param query.disable_animations Whether to disable all animations.
 * @returns The rendered card, or a rendered error.
 */
export default async ({
  username,
  hide_border,
  card_width,
  line_height,
  hide_title,
  hide_progress,
  custom_title,
  locale,
  layout,
  langs_count,
  hide,
  api_domain,
  border_radius,
  display_format,
  disable_animations,
  ...remainingParams
}: WakatimeApiQuery): Promise<ApiResult> => {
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

  if (username && !SAFE_PATTERN.test(username)) {
    return {
      status: "error - permanent",
      content: renderError({
        message: "Something went wrong",
        secondaryMessage: "Username contains unsafe characters",
        renderOptions: colorParams,
      }),
    };
  }

  const borderRadius = parseBorderRadius(border_radius, colorParams);
  if (!borderRadius.ok) {
    return borderRadius.error;
  }

  try {
    const stats = await fetchWakatimeStats({ username, api_domain });

    return {
      status: "success",
      content: renderWakatimeCard(stats, {
        ...colorParams,
        custom_title,
        hide_title: parseBoolean(hide_title),
        hide_border: parseBoolean(hide_border),
        card_width: parseInteger(card_width),
        hide: parseArray(hide),
        line_height,
        hide_progress: parseBoolean(hide_progress),
        border_radius: borderRadius.value,
        locale: locale?.toLowerCase(),
        layout: parseEnum(layout, LAYOUTS),
        langs_count: parseInteger(langs_count),
        display_format: parseEnum(display_format, DISPLAY_FORMATS),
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
