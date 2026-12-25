// Checked by `tsconfig.json` together with `src`; `tests/tsconfig.json` excludes it because
// that program has Node's types. If Node's types reach the src program, the directive below
// is unused and the type check fails. To find what loaded them, run
// `tsc -p tsconfig.json --explainFiles`.

// @ts-expect-error -- `process` is declared by Node's types, which `src` must not see
export type NodeProcess = typeof process;
