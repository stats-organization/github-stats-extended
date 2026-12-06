import project from "../../worker/project.json" with { type: "json" };

export const PERSONAL_MODE =
  import.meta.env.PUBLIC_STATS_DISPLAY_WORKER === "true";
export const PERSONAL_USERNAME = project.username;
export const PUBLIC_PIN_REPOSITORIES = project.pinnedRepositories;
