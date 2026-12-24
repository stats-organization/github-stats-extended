import { describe, expect, it } from "vitest";

import gistApi from "../src/api/gist.js";
import statsApi from "../src/api/index.js";
import pinApi from "../src/api/pin.js";
import topLangsApi from "../src/api/top-langs.js";
import wakatimeApi from "../src/api/wakatime.js";
import { parseBorderRadius } from "../src/common/ops.js";

// Values containing characters outside the safe set /^[-\w/.,]+$/. These must be
// rejected before any network request is made.
const unsafeValues = ["user name", "user@evil.com", "a<b", "a?b", "a:b", "a&b"];

describe("API input validation", () => {
  describe("border radius parsing", () => {
    it.each([
      [undefined, undefined],
      ["0", 0],
      ["4.5", 4.5],
      ["-2", -2],
      ["3.5px", 3.5],
      [" 2e1 ", 20],
    ])("parses %j as %j", (value, expected) => {
      expect(parseBorderRadius(value, {})).toEqual({
        ok: true,
        value: expected,
      });
    });
  });

  describe.each([
    ["stats", statsApi],
    ["top-langs", topLangsApi],
    ["pin", pinApi],
    ["gist", gistApi],
    ["wakatime", wakatimeApi],
  ])("%s: border_radius", (_endpoint, api) => {
    it.each(["", " ", "abc", "NaN", "Infinity", "-Infinity", "1e309"])(
      "rejects %j with a styled permanent error",
      async (border_radius) => {
        const result = await api({
          border_radius,
          title_color: "ff0000",
          text_color: "00ff00",
          bg_color: "0000ff",
          border_color: "abcdef",
        });

        expect(result.status).toBe("error - permanent");
        expect(result.content).toContain(
          "Invalid number input for parameter &#34;border_radius&#34;",
        );
        expect(result.content).toContain("fill: #ff0000");
        expect(result.content).toContain("fill: #00ff00");
        expect(result.content).toContain('fill="#0000ff"');
        expect(result.content).toContain('stroke="#abcdef"');
      },
    );
  });

  describe.each([
    ["top-langs", "username", topLangsApi],
    ["wakatime", "username", wakatimeApi],
    ["gist", "id", gistApi],
    ["stats", "username", statsApi],
    ["stats", "repo", statsApi],
    ["stats", "owner", statsApi],
    ["pin", "username", pinApi],
    ["pin", "repo", pinApi],
  ])("%s: %s", (_endpoint, param, api) => {
    it.each(unsafeValues)(`rejects unsafe ${param} %j`, async (value) => {
      const result = await api({ [param]: value });
      expect(result.status).toBe("error - permanent");
      expect(result.content).toContain("unsafe characters");
    });
  });

  describe("stats: commits_year", () => {
    // "" and "12" used to parse to NaN and be silently ignored; "1" reached
    // GitHub as an unparsable DateTime and surfaced as a temporary error.
    it.each(["", "abc", "1", "12", "20244", "2024.5", "-2024"])(
      "rejects %j",
      async (value) => {
        const result = await statsApi({
          username: "user",
          commits_year: value,
        });
        expect(result.status).toBe("error - permanent");
        // the error card html-escapes the quotes around the parameter name
        expect(result.content).toContain(
          "Invalid number input for parameter &#34;commits_year&#34;",
        );
      },
    );
  });
});
