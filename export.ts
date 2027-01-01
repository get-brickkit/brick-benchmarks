/** Turns a run into what brickkit.dev/benchmarks shows: `bun export.ts results/<run>.json <out.json>`. */
const [from, to] = process.argv.slice(2);
if (!from || !to) throw new Error("Usage: bun export.ts results/<run>.json <out.json>");
const { meta, cold, samples } = await Bun.file(from).json();
type Sample = Record<string, number>;
const range = (values: number[], digits: number) => {
  const list = values.toSorted((a, b) => a - b), mid = list.length >> 1;
  const median = list.length % 2 ? list[mid]! : (list[mid - 1]! + list[mid]!) / 2;
  return [median, list[0]!, list.at(-1)!].map((value) => Number(value.toFixed(digits)));
};
const of = (key: string, field: string, digits = 0) => range((samples[key] as Sample[]).map((it) => it[field]!), digits);
const variants = Object.fromEntries(Object.keys(cold).sort().map((id) => {
  const routes = Object.keys(samples).filter((key) => key.startsWith(`${id} `) && !key.endsWith("paced")).map((key) => key.split(" ")[1]!);
  const paced = Object.keys(samples).filter((key) => key.startsWith(`${id} `) && key.endsWith("paced")).map((key) => key.split(" ")[1]!);
  const each = (names: string[], get: (name: string) => number[]) => Object.fromEntries(names.map((name) => [name, get(name)]));
  return [id, {
    cpu: each(routes, (it) => of(`${id} ${it}`, "cpuUs", 2)), rps: each(routes, (it) => of(`${id} ${it}`, "rps")),
    p50: each(paced, (it) => of(`${id} ${it} paced`, "p50", 2)), p99: each(paced, (it) => of(`${id} ${it} paced`, "p99", 2)),
    // CPU of the server at the fixed rate, in % of one core.
    busy: each(paced, (it) => range((samples[`${id} ${it} paced`] as Sample[]).map((one) => one.busy! * 100), 1)),
    start: range(cold[id], 1), memory: Math.round(samples[`${id} create paced`].at(-1).rssMb),
  }];
}));
const all = (Object.values(samples) as Sample[][]).flat();
const sum = (field: string) => all.reduce((total, it) => total + it[field]!, 0);
await Bun.write(to, `${JSON.stringify({ ...meta, date: meta.date.slice(0, 10), requests: sum("requests"), errors: sum("errors"), variants }, null, 2)}\n`);
export {};
