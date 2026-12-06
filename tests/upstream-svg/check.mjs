import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";

import {
  cards,
  publicContributionTotal,
  renderStatsFixture,
  themes,
} from "./cards.mjs";

const snapshots = new URL("./expected/", import.meta.url);
const [mode, address] = process.argv.slice(2);
assert(
  mode === undefined || mode === "--write" || (mode === "--preview" && address),
  "Usage: node tests/upstream-svg/check.mjs [--write | --preview <local-url>]",
);
const preview = mode === "--preview" ? new URL(address) : null;
if (preview) {
  assert.equal(preview.protocol, "http:");
  assert.equal(preview.hostname, "127.0.0.1");
}
if (mode === "--write") {
  await mkdir(snapshots, { recursive: true });
}

function maskContributionValue(svg, total) {
  const value = `>${total}</text>`;
  const accessibilityLabel = `Total Contributions: ${total},`;
  const row = svg.match(
    /<text\b[^>]*\bdata-testid="contributions"[^>]*>[^<]*<\/text>/,
  )?.[0];
  const desc = svg.match(/<desc\b[^>]*>[^<]*<\/desc>/)?.[0];
  assert(
    row?.endsWith(value),
    "The Contributions row must show the supplied count",
  );
  assert(
    desc?.includes(accessibilityLabel),
    "The SVG description must show the supplied count",
  );
  return svg
    .replace(row, row.replace(value, ">COUNT</text>"))
    .replace(
      desc,
      desc.replace(accessibilityLabel, "Total Contributions: COUNT,"),
    );
}

for (const theme of themes) {
  const mixedContributionTotal = publicContributionTotal + 35;
  assert.equal(
    maskContributionValue(renderStatsFixture(theme), publicContributionTotal),
    maskContributionValue(
      renderStatsFixture(theme, mixedContributionTotal),
      mixedContributionTotal,
    ),
    `${theme} SVG changed outside the displayed and accessible contribution counts`,
  );

  for (const [name, render] of Object.entries(cards)) {
    const fixture = `${name}-${theme}.svg`;
    const file = new URL(fixture, snapshots);
    const svg = render(theme);
    if (mode === "--write") {
      await writeFile(file, svg);
    } else {
      assert(
        svg === (await readFile(file, "utf8")),
        `${fixture} differs from the upstream SVG`,
      );
    }
    if (preview) {
      const path = name === "stats" ? "/api" : `/api/${name}`;
      const response = await fetch(new URL(`${path}?theme=${theme}`, preview), {
        signal: AbortSignal.timeout(5000),
      });
      assert.equal(response.status, 200, path);
      assert.equal(
        response.headers.get("content-type"),
        "image/svg+xml; charset=utf-8",
      );
      assert(
        (await response.text()) === svg,
        `${fixture} differed in the local Worker`,
      );
    }
  }
}

console.log(
  `${themes.length * Object.keys(cards).length} upstream SVGs ${mode === "--write" ? "written" : "matched"}${preview ? " in Node and the local Worker" : ""}. Contribution counts passed in ${themes.length} themes.`,
);
