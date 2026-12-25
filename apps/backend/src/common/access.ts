import {
  getConfig,
  renderError,
} from "@stats-organization/github-readme-stats-core";

import { blacklist } from "./blacklist.ts";

const NOT_WHITELISTED_USERNAME_MESSAGE = "This username is not whitelisted";
const NOT_WHITELISTED_GIST_MESSAGE = "This gist ID is not whitelisted";
const BLACKLISTED_MESSAGE = "This username is blacklisted";

const IDENTIFIER_TYPES = ["username", "gist", "wakatime"] as const;

type IdentifierType = (typeof IDENTIFIER_TYPES)[number];

/** Color options for the error card. */
interface CardColors {
  title_color?: string | undefined;
  text_color?: string | undefined;
  bg_color?: string | undefined;
  border_color?: string | undefined;
  theme?: string | undefined;
}

type GuardResult = { isPassed: true } | { isPassed: false; result: string };

/**
 * Guards access using whitelist/blacklist.
 *
 * @param args The parameters object.
 * @param args.id Resource identifier (username or gist id).
 * @param args.type The type of identifier.
 * @param args.colors Color options for the error card.
 * @returns The result object indicating success, or failure with the rendered error card.
 */
const guardAccess = ({
  id,
  type,
  colors,
}: {
  id: string;
  type: IdentifierType;
  colors: CardColors;
}): GuardResult => {
  // Callers are still JS, so the type is not guaranteed at runtime.
  if (!(IDENTIFIER_TYPES as ReadonlyArray<string>).includes(type)) {
    throw new Error(
      'Invalid type. Expected "username", "gist", or "wakatime".',
    );
  }

  const config = getConfig();
  const currentWhitelist =
    type === "gist" ? config.gistWhitelist : config.whitelist;
  const notWhitelistedMsg =
    type === "gist"
      ? NOT_WHITELISTED_GIST_MESSAGE
      : NOT_WHITELISTED_USERNAME_MESSAGE;

  if (Array.isArray(currentWhitelist) && !currentWhitelist.includes(id)) {
    const result = renderError({
      message: notWhitelistedMsg,
      secondaryMessage: "Please deploy your own instance",
      renderOptions: {
        ...colors,
        show_repo_link: false,
      },
    });
    return { isPassed: false, result };
  }

  if (
    type === "username" &&
    currentWhitelist === undefined &&
    blacklist.includes(id)
  ) {
    const result = renderError({
      message: BLACKLISTED_MESSAGE,
      secondaryMessage: "Please deploy your own instance",
      renderOptions: {
        ...colors,
        show_repo_link: false,
      },
    });
    return { isPassed: false, result };
  }

  return { isPassed: true };
};

export { guardAccess };
