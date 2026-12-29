import { createGraphQLFetcher } from "../common/http.js";
import { RateLimitDocument } from "../graphql/generated/rate-limit.js";

/**
 * Fetches the GraphQL rate limit status of a PAT.
 */
const rateLimitFetcher = createGraphQLFetcher(RateLimitDocument, "bearer");

export { rateLimitFetcher };
