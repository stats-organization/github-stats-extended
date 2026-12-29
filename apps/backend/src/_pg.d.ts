/**
 * `pg` ships no type definitions and `@types/pg` is not installed.
 * Declare the minimal surface used here.
 */
declare module "pg" {
  export interface QueryResult<R> {
    rows: Array<R>;
    rowCount: number | null;
  }

  export class Pool {
    constructor(config?: { connectionString?: string | undefined });
    query<R = Record<string, unknown>>(
      text: string,
      values?: ReadonlyArray<unknown>,
    ): Promise<QueryResult<R>>;
    end(): Promise<void>;
  }
}
