import { describe, expect, it, vi } from "vitest";

import wakatimeApi from "../src/api/wakatime.js";

vi.mock("../src/fetchers/wakatime.js", async () => {
  const { wakaTimeData } = await import("./fixtures/wakatime.js");
  return {
    fetchWakatimeStats: vi.fn().mockResolvedValue(wakaTimeData.data),
  };
});

describe("wakatime API", () => {
  it.each([
    [undefined, "4.5"],
    ["0", "0"],
    ["3.5px", "3.5"],
  ])(
    "should render border_radius %j as %s",
    async (border_radius, expected) => {
      const result = await wakatimeApi({
        username: "user",
        ...(border_radius === undefined ? {} : { border_radius }),
      });

      expect(result.status).toBe("success");
      document.body.innerHTML = result.content;
      expect(document.querySelector('[data-testid="card-bg"]')).toHaveAttribute(
        "rx",
        expected,
      );
    },
  );

  it("should parse hide_progress string 'false' as boolean false", async () => {
    const result = await wakatimeApi({
      username: "user",
      hide_progress: "false",
    });

    expect(result).toMatchSnapshot();
  });

  it("should parse hide_progress string 'true' as boolean true", async () => {
    const result = await wakatimeApi({
      username: "user",
      hide_progress: "true",
    });

    expect(result).toMatchSnapshot();
  });
});
