import type { ApiResult } from "@stats-organization/github-readme-stats-core";
import {
  api,
  gist,
  pin,
  topLangs,
  wakatime,
} from "@stats-organization/github-readme-stats-core";

import { default as authenticate } from "./api/authenticate.ts";
import { default as deleteUser } from "./api/delete-user.ts";
import { default as downgrade } from "./api/downgrade.ts";
import { default as repeatRecent } from "./api/repeat-recent.ts";
import { default as patInfo } from "./api/status/pat-info.ts";
import { default as statusUp } from "./api/status/up.ts";
import { default as userAccess } from "./api/user-access.ts";
import { default as wakatimeProxy } from "./api/wakatime-proxy.ts";
import { guardAccess } from "./src/common/access.ts";
import {
  CACHE_TTL,
  resolveCacheSeconds,
  setCacheHeaders,
  setErrorCacheHeaders,
} from "./src/common/cache.ts";
import { getUserAccessByName, storeRequest } from "./src/common/database.ts";
import type { Query, Request, Response } from "./src/common/http.ts";

const getGuardResult = (
  query: Query,
  type: "username" | "gist" | "wakatime",
  id: string | undefined,
): ApiResult | null => {
  const access = guardAccess({
    id,
    type,
    colors: {
      title_color: query["title_color"],
      text_color: query["text_color"],
      bg_color: query["bg_color"],
      border_color: query["border_color"],
      theme: query["theme"],
    },
  });

  if (access.isPassed) {
    return null;
  }

  return {
    status: "error - permanent",
    content: access.result,
  };
};

const getUserPat = async (
  username: string | undefined,
): Promise<string | null> => {
  if (!username) {
    return null;
  }

  const userAccess = await getUserAccessByName(username);
  if (!userAccess?.token) {
    return null;
  }

  return userAccess.token;
};

export default async (req: Request, res: Response): Promise<void> => {
  const url = new URL(req.url, "https://localhost");

  let result: ApiResult | null;

  switch (url.pathname) {
    case "/api": {
      result = getGuardResult(req.query, "username", req.query["username"]);
      if (!result) {
        const userPat = await getUserPat(req.query["username"]);
        result = await api(req.query, userPat);
      }
      if (result.status === "error - temporary") {
        setErrorCacheHeaders(res);
      } else {
        const cacheSeconds = resolveCacheSeconds({
          requested: parseInt(req.query["cache_seconds"] ?? "", 10),
          def: CACHE_TTL.STATS_CARD.DEFAULT,
          min: CACHE_TTL.STATS_CARD.MIN,
          max: CACHE_TTL.STATS_CARD.MAX,
        });
        setCacheHeaders(res, cacheSeconds);
      }
      res.setHeader("Content-Type", "image/svg+xml");
      res.end(result.content);
      if (result.status !== "error - permanent") {
        await storeRequest(req);
      }
      break;
    }
    case "/api/gist":
      result = getGuardResult(req.query, "gist", req.query["id"]);
      if (!result) {
        result = await gist(req.query);
      }
      if (result.status === "error - temporary") {
        setErrorCacheHeaders(res);
      } else {
        const cacheSeconds = resolveCacheSeconds({
          requested: parseInt(req.query["cache_seconds"] ?? "", 10),
          def: CACHE_TTL.GIST_CARD.DEFAULT,
          min: CACHE_TTL.GIST_CARD.MIN,
          max: CACHE_TTL.GIST_CARD.MAX,
        });
        setCacheHeaders(res, cacheSeconds);
      }
      res.setHeader("Content-Type", "image/svg+xml");
      res.end(result.content);
      if (result.status !== "error - permanent") {
        await storeRequest(req);
      }
      break;
    case "/api/pin": {
      result = getGuardResult(req.query, "username", req.query["username"]);
      if (!result) {
        const userPat = await getUserPat(req.query["username"]);
        result = await pin(req.query, userPat);
      }
      if (result.status === "error - temporary") {
        setErrorCacheHeaders(res);
      } else {
        const cacheSeconds = resolveCacheSeconds({
          requested: parseInt(req.query["cache_seconds"] ?? "", 10),
          def: CACHE_TTL.PIN_CARD.DEFAULT,
          min: CACHE_TTL.PIN_CARD.MIN,
          max: CACHE_TTL.PIN_CARD.MAX,
        });
        setCacheHeaders(res, cacheSeconds);
      }
      res.setHeader("Content-Type", "image/svg+xml");
      res.end(result.content);
      if (result.status !== "error - permanent") {
        await storeRequest(req);
      }
      break;
    }
    case "/api/top-langs": {
      result = getGuardResult(req.query, "username", req.query["username"]);
      if (!result) {
        const userPat = await getUserPat(req.query["username"]);
        result = await topLangs(req.query, userPat);
      }
      if (result.status === "error - temporary") {
        setErrorCacheHeaders(res);
      } else {
        const cacheSeconds = resolveCacheSeconds({
          requested: parseInt(req.query["cache_seconds"] ?? "", 10),
          def: CACHE_TTL.TOP_LANGS_CARD.DEFAULT,
          min: CACHE_TTL.TOP_LANGS_CARD.MIN,
          max: CACHE_TTL.TOP_LANGS_CARD.MAX,
        });
        setCacheHeaders(res, cacheSeconds);
      }
      res.setHeader("Content-Type", "image/svg+xml");
      res.end(result.content);
      if (result.status !== "error - permanent") {
        await storeRequest(req);
      }
      break;
    }
    case "/api/wakatime":
      result = getGuardResult(req.query, "wakatime", req.query["username"]);
      if (!result) {
        result = await wakatime(req.query);
      }
      if (result.status === "error - temporary") {
        setErrorCacheHeaders(res);
      } else {
        const cacheSeconds = resolveCacheSeconds({
          requested: parseInt(req.query["cache_seconds"] ?? "", 10),
          def: CACHE_TTL.WAKATIME_CARD.DEFAULT,
          min: CACHE_TTL.WAKATIME_CARD.MIN,
          max: CACHE_TTL.WAKATIME_CARD.MAX,
        });
        setCacheHeaders(res, cacheSeconds);
      }
      res.setHeader("Content-Type", "image/svg+xml");
      res.end(result.content);
      if (result.status !== "error - permanent") {
        await storeRequest(req);
      }
      break;
    case "/api/wakatime-proxy":
      await wakatimeProxy(req, res);
      break;
    case "/api/repeat-recent":
      await repeatRecent(req, res);
      break;
    case "/api/status/pat-info":
      await patInfo(req, res);
      break;
    case "/api/status/up":
      await statusUp(req, res);
      break;
    case "/api/authenticate":
      await authenticate(req, res);
      break;
    case "/api/delete-user":
      await deleteUser(req, res);
      break;
    case "/api/user-access":
      await userAccess(req, res);
      break;
    case "/api/downgrade":
      await downgrade(req, res);
      break;
    default:
      res.statusCode = 404;
      res.end("Not Found");
      break;
  }
};
