import fs from "fs";

import axios from "axios";
import * as jsYaml from "js-yaml";
import * as prettier from "prettier";

/** The part of a linguist `languages.yml` entry this script reads. */
interface LinguistLanguage {
  color?: string;
}

const LANGS_FILEPATH = "./src/common/languageColors.json";

// Retrieve languages from GitHub linguist repository yaml file
const response = await axios.get<string>(
  "https://raw.githubusercontent.com/github/linguist/master/lib/linguist/languages.yml",
);

// and convert them to a JS Object
const languages = jsYaml.load(response.data) as Record<
  string,
  LinguistLanguage
>;

const languageColors: Record<string, string | undefined> = {};

// Filter only language colors from the whole file
for (const [lang, { color }] of Object.entries(languages)) {
  languageColors[lang] = color;
}

// Check for case-insensitive duplicates
const seen = new Map<string, string>();
for (const name of Object.keys(languageColors)) {
  const lower = name.toLowerCase();
  const existing = seen.get(lower);
  if (existing !== undefined) {
    throw new Error(
      `Case-insensitive duplicate language: "${existing}" vs "${name}"`,
    );
  }
  seen.set(lower, name);
}

const jsonString = JSON.stringify(languageColors);
fs.writeFileSync(
  LANGS_FILEPATH,
  await prettier.format(jsonString, { parser: "json" }),
);
