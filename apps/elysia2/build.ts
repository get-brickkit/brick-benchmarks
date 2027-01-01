import { aot } from "elysia/plugin/aot/bun";
const result = await Bun.build({
  entrypoints: ["app.ts"],
  compile: { outfile: process.argv[2]!, aot: true, trim: true } as never,
  minify: true,
  target: "bun",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [aot("app.ts", { target: "bun" })],
});
if (!result.success) console.error(result.logs);
process.exit(result.success ? 0 : 1); // The plugin imports the app, whose pool would keep this alive.
