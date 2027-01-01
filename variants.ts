export type Variant = { id: string; app: string; mode: "bun" | "aot"; env?: Record<string, string>; note?: string };
/** `aot` is `bun compile --production --trim`. Elysia 2 adds its own AOT plugin to it, and Elysia 1 keeps its identifiers. */
export const VARIANTS: Variant[] = [
  { id: "brick", app: "brick", mode: "bun", note: "defaults, with the request log" },
  { id: "brick-quiet", app: "brick", mode: "bun", env: { BRICK_QUIET: "1" }, note: "no request log, like the others" },
  { id: "brick-quiet-aot", app: "brick", mode: "aot", env: { BRICK_QUIET: "1" } },
  { id: "hono", app: "hono", mode: "bun", note: "output parsed in each handler" },
  { id: "hono-aot", app: "hono", mode: "aot" },
  { id: "elysia1", app: "elysia1", mode: "bun" },
  { id: "elysia1-aot", app: "elysia1", mode: "aot" },
  { id: "elysia2", app: "elysia2", mode: "bun", note: "release candidate" },
  { id: "elysia2-aot", app: "elysia2", mode: "aot", note: "release candidate, with its AOT plugin" },
  { id: "hyper", app: "hyper", mode: "bun", note: "output parsed in each handler" },
  { id: "hyper-aot", app: "hyper", mode: "aot" },
  { id: "hyper-plugin", app: "hyper", mode: "bun", env: { HYPER_OUTPUT: "plugin" }, note: "validateResponses()" },
];
export const APPS = [...new Set(VARIANTS.map((it) => it.app))];
export const pick = (ids: string[]) => {
  const unknown = ids.filter((id) => !VARIANTS.some((it) => it.id === id));
  if (unknown.length) throw new Error(`Unknown variant: ${unknown.join(", ")}`);
  return ids.length ? VARIANTS.filter((it) => ids.includes(it.id)) : VARIANTS;
};
