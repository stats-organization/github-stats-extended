import { describe, expect, it } from "vitest";

import { encodeHTML } from "../src/common/html.js";

describe("Test html.js", () => {
  it("should encode HTML entities", () => {
    expect(encodeHTML(`<html>"'\`\\hello world<,.#4^&^@%!🛜©))`)).toBe(
      "&#60;html&#62;&#34;&#39;`\\hello world&#60;,.#4^&#38;^@%!🛜&#169;))",
    );
  });

  it("should handle empty strings", () => {
    expect(encodeHTML("")).toBe("");
  });

  it("should securely encode tags and quotes followed by hash to prevent XSS bypass", () => {
    expect(encodeHTML("<#script>alert(1)</#script>")).toBe(
      "&#60;#script&#62;alert(1)&#60;/#script&#62;",
    );
  });
});
