import axios from "axios";
import type { AxiosResponse } from "axios";

import type { GraphQLDocument } from "../graphql/graphqlDocument.js";

const GITHUB_GRAPHQL_API = "https://api.github.com/graphql";

/**
 * Body of a GraphQL response, following the GraphQL spec:
 * `data` is guaranteed when there are no `errors`; with `errors` it may be partial, null or absent.
 * Checking `errors` first narrows `data` to the query result.
 */
type GraphQLBody<TResult> =
  | { data: TResult; errors?: never }
  | {
      data?: TResult | null;
      errors: Array<{ type?: string; message?: string }>;
    };

/** Response of a GraphQL call: the envelope the GitHub API wraps results in. */
type GraphQLResponse<TResult> = AxiosResponse<GraphQLBody<TResult>>;

/**
 * @param document Generated query document.
 * @param scheme `Authorization` scheme for the token.
 * @returns A fetcher `retryer` can drive.
 */
const createGraphQLFetcher = <TResult, TVariables>(
  document: GraphQLDocument<TResult, TVariables>,
  scheme: "bearer" | "token",
) => {
  return (
    variables: TVariables,
    token: string,
  ): Promise<GraphQLResponse<TResult>> => {
    return axios({
      url: GITHUB_GRAPHQL_API,
      method: "post",
      headers: { Authorization: `${scheme} ${token}` },
      data: { query: document.text, variables },
    });
  };
};

export { createGraphQLFetcher };
export type { GraphQLResponse };
