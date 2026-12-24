import toEmoji from "emoji-name-map";

import type { ApiResult } from "../api/api-result.js";
import type { RepositoryAffiliation } from "../graphql/generated/common.js";

import type { ColorParams } from "./color.js";
import { OWNER_AFFILIATIONS } from "./constants.js";
import { CustomError } from "./error.js";
import { renderError } from "./render.js";

/**
 * Returns boolean if value is either "true" or "false" else the value as it is.
 *
 * @param value The value to parse; `undefined` when the param was not sent.
 * @returns The parsed value.
 */
const parseBoolean = (
  value: string | boolean | undefined,
): boolean | undefined => {
  if (typeof value === "boolean") {
    return value;
  }

  if (typeof value === "string") {
    if (value.toLowerCase() === "true") {
      return true;
    } else if (value.toLowerCase() === "false") {
      return false;
    }
  }
  return undefined;
};

/**
 * Parse string to array of strings.
 *
 * @param str The string to parse; or `undefined`.
 * @returns The array of strings.
 */
const parseArray = (str: string | undefined): Array<string> => {
  if (!str) {
    return [];
  }
  return str.split(",");
};

/**
 * Narrow a query param to one of the allowed values.
 *
 * @param value The value to check; possibly `undefined`.
 * @param allowed The allowed values.
 * @returns The value if it is allowed, else `undefined`.
 */
const parseEnum = <T extends string>(
  value: string | undefined,
  allowed: ReadonlyArray<T>,
): T | undefined => allowed.find((candidate) => candidate === value);

/**
 * Parse an integer, or accept and return `undefined`.
 *
 * @param value The value to parse; possibly `undefined`.
 * @returns The parsed integer (possibly `NaN`), or `undefined`.
 */
const parseInteger = (value: string | undefined): number | undefined =>
  value === undefined ? undefined : parseInt(value, 10);

type BorderRadiusResult =
  { ok: true; value: number | undefined } | { ok: false; error: ApiResult };

/**
 * Parse an optional border radius, or render an error for non-finite input.
 *
 * @param value the value to parse; possibly `undefined`.
 * @param colorParams Color options for the error card.
 * @returns The parsed value or a rendered error response.
 */
const parseBorderRadius = (
  value: string | undefined,
  colorParams: ColorParams,
): BorderRadiusResult => {
  const parsed = value === undefined ? undefined : parseFloat(value);
  if (parsed !== undefined && !Number.isFinite(parsed)) {
    return {
      ok: false,
      error: {
        status: "error - permanent",
        content: renderError({
          message: "Something went wrong",
          secondaryMessage:
            'Invalid number input for parameter "border_radius"',
          renderOptions: colorParams,
        }),
      },
    };
  }

  return { ok: true, value: parsed };
};

/**
 * Clamp the given number between the given range.
 *
 * @param number The number to clamp.
 * @param min The minimum value.
 * @param max The maximum value.
 * @returns The clamped number.
 */
const clampValue = (
  number: string | number,
  min: number,
  max: number,
): number => {
  if (Number.isNaN(parseInt(String(number), 10))) {
    return min;
  }
  return Math.max(min, Math.min(Number(number), max));
};

/**
 * Lowercase and trim string.
 *
 * @param name String to lowercase and trim.
 * @returns Lowercased and trimmed string.
 */
const lowercaseTrim = (name: string): string => name.toLowerCase().trim();

/**
 * Split array of languages in two columns.
 *
 * @template T Language object.
 * @param arr Array of languages.
 * @param perChunk Number of languages per column.
 * @returns Array of languages split in two columns.
 */
const chunkArray = <T>(arr: Array<T>, perChunk: number): Array<Array<T>> => {
  return arr.reduce<Array<Array<T>>>((resultArray, item, index) => {
    const chunkIndex = Math.floor(index / perChunk);
    const chunk = resultArray[chunkIndex] ?? [];
    chunk.push(item);
    resultArray[chunkIndex] = chunk;
    return resultArray;
  }, []);
};

/**
 * Parse emoji from string.
 *
 * @param str String to parse emoji from.
 * @returns String with emoji parsed.
 */
const parseEmojis = (str: string): string => {
  if (!str) {
    throw new Error("[parseEmoji]: str argument not provided");
  }
  return str.replace(/:\w+:/gm, (emoji) => {
    return toEmoji.get(emoji) || "";
  });
};

const isOwnerAffiliation = (value: string): value is RepositoryAffiliation =>
  OWNER_AFFILIATIONS.some((affiliation) => affiliation === value);

/**
 * Parse owner affiliations.
 *
 * @param affiliations input affiliations to be parsed.
 * @returns Parsed affiliations.
 *
 * @throws {CustomError} If affiliations contains invalid values.
 */
const parseOwnerAffiliations = (
  affiliations: Array<string>,
): Array<RepositoryAffiliation> => {
  // Set default value for ownerAffiliations.
  // NOTE: Done here since parseArray() will always return an empty array even nothing
  //was specified.
  const normalized =
    affiliations.length > 0
      ? affiliations.map((affiliation) => affiliation.toUpperCase())
      : ["OWNER"];

  // Check if ownerAffiliations contains valid values.
  if (!normalized.every(isOwnerAffiliation)) {
    throw new CustomError(
      "Invalid query parameter",
      CustomError.INVALID_AFFILIATION,
    );
  }
  return normalized;
};

const buildSearchFilter = (
  repos: Array<string> | string = [],
  owners: Array<string> | string = [],
): string => {
  const repoFilter =
    Array.isArray(repos) && repos.length > 0
      ? repos.map((r) => `repo:${r} `).join("")
      : "";
  const orgFilter =
    Array.isArray(owners) && owners.length > 0
      ? owners.map((o) => `owner:${o} `).join("")
      : "";
  return repoFilter + orgFilter;
};

export {
  parseBoolean,
  parseArray,
  parseInteger,
  parseBorderRadius,
  parseEnum,
  clampValue,
  lowercaseTrim,
  chunkArray,
  parseEmojis,
  parseOwnerAffiliations,
  buildSearchFilter,
};
