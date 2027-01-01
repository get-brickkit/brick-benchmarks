/**
 * bun run.ts [variant...]     Env: ROUNDS (5), SECONDS (1), CONNS (64), RATE (1000)
 *
 * Every variant passes the contract first. All servers stay up, and the rounds go through them in a new
 * order each time, one load at a time, so a busy machine slows every variant alike.
 */
import { mkdir } from "node:fs/promises";
import { arch, cpus, loadavg, platform, release } from "node:os";
import { contract } from "./contract";
import { POOL_MAX } from "./shared/config";
import { start, type Server } from "./server";
import { pick } from "./variants";

const env = (name: string, fallback: number) => Number(process.env[name] ?? fallback);
const ROUNDS = env("ROUNDS", 5), SECONDS = env("SECONDS", 1), CONNS = env("CONNS", 64), RATE = env("RATE", 1000);
const AUTH = ["-H", "authorization: Bearer token-5"];
const ROUTES = {
  echo: { path: "/echo/ada?times=2", args: [], status: 200 },
  invalid: { path: "/echo/ada?times=99", args: [], status: 0 }, // 400 or 422, and nothing else
  me: { path: "/me", args: AUTH, status: 200 },
  post: { path: "/posts/[1-9][0-9]{0,3}", args: ["--rand-regex-url"], status: 200 },
  list: { path: "/posts\\?after=[1-9][0-9]{0,2}&limit=50", args: ["--rand-regex-url"], status: 200 },
  create: { path: "/posts", args: [...AUTH, "-m", "POST", "-T", "application/json", "-d", '{"title":"New","body":"Text"}'], status: 201 },
} as const;
type Route = keyof typeof ROUTES;
/** Routes that also run at a fixed rate, for a latency that queueing does not decide. */
const PACED: Route[] = ["post", "create"];

const psOf = async (pid: number) => {
  if (platform() === "linux") {
    // `ps` gives whole seconds there. User and system time are the 14th and 15th field, in 10 ms; the 2nd is a name in brackets.
    const [stat, status] = await Promise.all(["stat", "status"].map((file) => Bun.file(`/proc/${pid}/${file}`).text()));
    const fields = stat!.slice(stat!.lastIndexOf(")") + 2).split(" ");
    return { cpu: (Number(fields[11]) + Number(fields[12])) / 100, rssMb: Number(/VmRSS:\s+(\d+)/.exec(status!)![1]) / 1024 };
  }
  const [time, rss] = (await Bun.$`ps -o time=,rss= -p ${pid}`.text()).trim().split(/\s+/);
  return { cpu: time!.split(/[:-]/).reduce((sum, part) => sum * 60 + Number(part), 0), rssMb: Number(rss) / 1024 };
};
async function load(server: Server, route: Route, seconds: number, rate?: number) {
  const { path, args, status } = ROUTES[route];
  const cmd = ["oha", "--no-tui", "--output-format", "json", "-z", `${seconds}s`, "-c", String(CONNS), "-w",
    ...(rate ? ["-q", String(rate), "--latency-correction"] : []), ...args, server.url + path];
  const before = await psOf(server.pid);
  const from = performance.now();
  const child = Bun.spawn(cmd, { stdout: "pipe", stderr: "inherit" });
  const result = (await new Response(child.stdout).json()) as any;
  await child.exited; // Its CPU time is known only then.
  const wall = (performance.now() - from) / 1000;
  const after = await psOf(server.pid);
  const statuses = result.statusCodeDistribution as Record<string, number>;
  const requests = Object.values(statuses).reduce((sum, count) => sum + count, 0);
  const good = Object.entries(statuses).filter(([code]) => (status ? Number(code) === status : code === "400" || code === "422"))
    .reduce((sum, [, count]) => sum + count, 0);
  const lost = Object.values(result.errorDistribution as Record<string, number>).reduce((sum, count) => sum + count, 0);
  const cpu = after.cpu - before.cpu;
  return {
    rps: requests / result.summary.total, cpuUs: (cpu / requests) * 1e6, busy: cpu / wall, loadBusy: (child.resourceUsage()?.cpuTime.total ? Number(child.resourceUsage()!.cpuTime.total) / 1e6 : 0) / wall,
    p50: result.latencyPercentiles.p50 * 1000, p99: result.latencyPercentiles.p99 * 1000, rssMb: after.rssMb, requests, errors: requests - good + lost,
  };
}
type Sample = Awaited<ReturnType<typeof load>>;
const shuffled = <T>(list: T[]) => list.map((it) => [Math.random(), it] as const).sort((a, b) => a[0] - b[0]).map(([, it]) => it);
const sorted = (list: number[]) => list.toSorted((a, b) => a - b);
const median = (list: number[]) => {
  const values = sorted(list), mid = values.length >> 1;
  return values.length % 2 ? values[mid]! : (values[mid - 1]! + values[mid]!) / 2;
};

const variants = pick(process.argv.slice(2));
const loadBefore = loadavg()[0]!;
const cold: Record<string, number[]> = {};
for (let round = 0; round <= ROUNDS; round++)
  for (const variant of shuffled(variants)) {
    const server = await start(variant);
    if (round > 0) (cold[variant.id] ??= []).push(server.startMs); // The first round fills the disk cache.
    await server.stop();
  }
const servers = await Promise.all(variants.map(start));
for (const server of servers) {
  const problems = await contract(server);
  if (problems.length) throw new Error(`${server.variant.id} breaks the contract:\n${problems.join("\n")}`);
}
const samples: Record<string, Sample[]> = {};
const routes = Object.keys(ROUTES) as Route[];
for (const server of servers) for (const route of routes) await load(server, route, 1);
for (let round = 0; round < ROUNDS; round++) {
  for (const route of routes)
    for (const server of shuffled(servers)) {
      (samples[`${server.variant.id} ${route}`] ??= []).push(await load(server, route, SECONDS));
      if (PACED.includes(route)) (samples[`${server.variant.id} ${route} paced`] ??= []).push(await load(server, route, SECONDS, RATE));
    }
  console.error(`round ${round + 1}/${ROUNDS}`);
}
for (const server of servers) {
  const problems = await contract(server);
  if (problems.length) throw new Error(`${server.variant.id} broke under load:\n${problems.join("\n")}`);
  await server.stop();
}

const meta = { date: new Date().toISOString(), cpu: cpus()[0]!.model, cores: cpus().length, os: `${platform()} ${release()} ${arch()}`, bun: Bun.version,
  brick: (await Bun.file("apps/brick/package.json").json()).dependencies["@brickkit/core"] as string,
  rounds: ROUNDS, seconds: SECONDS, connections: CONNS, rate: RATE, pool: POOL_MAX, loadBefore, loadAfter: loadavg()[0] };
await mkdir("results", { recursive: true });
const file = `results/${meta.date.slice(0, 19).replaceAll(":", "")}`;
await Bun.write(`${file}.json`, JSON.stringify({ meta, cold, samples }, null, 1));

const cell = (list: Sample[], pickOf: (it: Sample) => number, digits = 0) => {
  const values = sorted(list.map(pickOf));
  return `${median(values).toFixed(digits)} (${values[0]!.toFixed(digits)}-${values.at(-1)!.toFixed(digits)})`;
};
const table = (title: string, columns: string[], row: (id: string) => string[]) =>
  [`\n### ${title}\n`, `| variant | ${columns.join(" | ")} |`, `|---|${columns.map(() => "---:|").join("")}`, ...variants.map(({ id }) => `| ${id} | ${row(id).join(" | ")} |`)].join("\n");
const errors = Object.values(samples).flat().reduce((sum, it) => sum + it.errors, 0);
const total = Object.values(samples).flat().reduce((sum, it) => sum + it.requests, 0);
const report = [
  `Median (min-max) of ${ROUNDS} rounds of ${SECONDS} s. ${CONNS} connections, pool of ${POOL_MAX}, one server process. ${meta.cpu}, Bun ${Bun.version}. ${total} requests, ${errors} errors.`,
  table("Server CPU per request, µs", routes, (id) => routes.map((route) => cell(samples[`${id} ${route}`]!, (it) => it.cpuUs))),
  table("Requests per second", routes, (id) => routes.map((route) => cell(samples[`${id} ${route}`]!, (it) => it.rps))),
  table(`Latency at ${RATE} requests per second, ms`, PACED.flatMap((route) => [`${route} p50`, `${route} p99`]), (id) =>
    PACED.flatMap((route) => [cell(samples[`${id} ${route} paced`]!, (it) => it.p50, 2), cell(samples[`${id} ${route} paced`]!, (it) => it.p99, 2)])),
  table("Limits: CPU of the server / of the load tool, % of one core", routes, (id) => routes.map((route) => {
    const list = samples[`${id} ${route}`]!;
    return `${Math.round(median(list.map((it) => it.busy)) * 100)} / ${Math.round(median(list.map((it) => it.loadBusy)) * 100)}`;
  })),
  table("Start and memory", ["start to first 200, ms", "memory after load, MB"], (id) => [
    `${median(cold[id]!).toFixed(0)} (${sorted(cold[id]!)[0]!.toFixed(0)}-${sorted(cold[id]!).at(-1)!.toFixed(0)})`,
    String(Math.round(samples[`${id} create paced`]!.at(-1)!.rssMb))]),
].join("\n");
await Bun.write(`${file}.md`, `${report}\n`);
console.log(`${report}\n\nRaw samples: ${file}.json`);
process.exit(errors ? 1 : 0);
