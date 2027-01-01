import { DATABASE_URL } from "./shared/config";
import type { Variant } from "./variants";

const freePort = async () => {
  const probe = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response() });
  const port = probe.port!;
  await probe.stop(true);
  return port;
};
/** Starts a variant and waits until it answers. `startMs` runs from the spawn to the first 200. */
export async function start(variant: Variant) {
  const port = await freePort();
  const cwd = `${import.meta.dir}/apps/${variant.app}`;
  const cmd = variant.mode === "aot" ? [`${import.meta.dir}/.build/${variant.app}`] : [process.execPath, "app.ts"];
  const from = performance.now();
  const child = Bun.spawn(cmd, {
    cwd, stdout: "ignore", stderr: Bun.file(`${import.meta.dir}/.build/${variant.id}.log`),
    env: { ...process.env, ...variant.env, NODE_ENV: "production", PORT: String(port), DATABASE_URL },
  });
  process.on("exit", () => child.kill());
  const url = `http://127.0.0.1:${port}`;
  for (;;) {
    const up = await fetch(`${url}/echo/ada?times=1`).catch(() => null);
    if (up?.ok) break;
    if (child.exitCode !== null || performance.now() - from > 10_000) {
      child.kill();
      throw new Error(`${variant.id} did not start, see .build/${variant.id}.log`);
    }
    await Bun.sleep(1);
  }
  const startMs = performance.now() - from;
  return { variant, url, pid: child.pid, startMs, stop: async () => { child.kill("SIGKILL"); await child.exited; } };
}
export type Server = Awaited<ReturnType<typeof start>>;
