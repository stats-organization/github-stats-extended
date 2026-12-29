// Generated file — see .github/CONTRIBUTING.md

import { graphqlDocument } from "../graphqlDocument.js";
/** Internal type. DO NOT USE DIRECTLY. */
type Exact<T extends { [key: string]: unknown }> = { [K in keyof T]: T[K] };
export type RateLimitQueryVariables = Exact<{ [key: string]: never }>;

export type RateLimitQuery = {
  rateLimit: { remaining: number; resetAt: string } | null;
};

export const RateLimitDocument = graphqlDocument<
  RateLimitQuery,
  RateLimitQueryVariables
>(`
query rateLimit {
  rateLimit {
    remaining
    resetAt
  }
}`);
