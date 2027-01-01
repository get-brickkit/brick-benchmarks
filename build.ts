import { mkdir } from "node:fs/promises";
import { APPS } from "./variants";
await mkdir(".build", { recursive: true });
const failed = await Promise.all(APPS.map(async (app) => {
  const outfile = `${import.meta.dir}/.build/${app}`;
  // Shortened identifiers make Elysia 1 skip its range checks (`times=99` answers 200), so it keeps its names.
  const minify = app === "elysia1" ? ["--minify-whitespace", "--minify-syntax"] : ["--production"];
  const brick = app === "brick"; // Its own command, which also compiles the schemas.
  const cmd = brick ? ["bunx", "brick", "build", "app.ts", "--compile", "--outdir", `${outfile}-dist`] : app === "elysia2" ? ["bun", "build.ts", outfile] : ["bun", "compile", "--trim", ...minify, `--outfile=${outfile}`, "app.ts"];
  const child = Bun.spawn(cmd, { cwd: `apps/${app}`, stdout: "pipe", stderr: "pipe" });
  const [out, err] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
  const ok = (await child.exited) === 0;
  if (ok && brick) await Bun.$`cp ${outfile}-dist/server ${outfile}`;
  console.log(`${ok ? "built" : "FAILED"} ${app}`, ok ? "" : out + err);
  return !ok;
}));
process.exit(failed.some(Boolean) ? 1 : 0);
