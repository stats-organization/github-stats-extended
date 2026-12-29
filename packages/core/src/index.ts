/**
 * We need this file to be in ts to allow custom conditions to work
 * The package will be converted
 *
 * @todo https://github.com/stats-organization/github-stats-extended/issues/140
 */
export { fetchWakatimeStats } from "./fetchers/wakatime.js";
export { retryer } from "./common/retryer.js";

export { renderError } from "./common/render.js";

export { clampValue } from "./common/ops.js";
export { dateDiff } from "./common/date.js";

export { logger } from "./common/log.js";
export { rateLimitFetcher } from "./fetchers/rate-limit.js";

export type { ApiResult } from "./api/api-result.js";

export { default as gist } from "./api/gist.js";
export { default as api } from "./api/index.js";
export { default as pin } from "./api/pin.js";
export { default as topLangs } from "./api/top-langs.js";
export { default as wakatime } from "./api/wakatime.js";

export { getConfig, loadConfigFromEnv } from "./common/config.js";
export type { Config } from "./common/config.js";

export { themes } from "./themes/index.js";
export type { ThemeName } from "./themes/index.js";
