# Brick benchmarks

These benchmarks compare [Brick](https://www.brickkit.dev), Hono, Elysia 1.4, Elysia 2, and Hyper. Every app does the same work. It validates the input, queries Postgres with Drizzle, checks the output, describes the API in OpenAPI, and has a typed client.

We make Brick, so check our work. If an app here could be faster and still pass the contract, open an issue or a pull request.

The newest results are in [`results/`](./results), and as charts on [beta.brickkit.dev/benchmarks](https://beta.brickkit.dev/benchmarks).

A framework gets a number only after it passes `contract.ts`. The contract sends bad input, makes a handler return a wrong value, returns a private column that must not reach the caller, reads the OpenAPI document and calls the API with the framework's own client.

## Run it

You need Bun 1.5, Docker and [oha](https://github.com/hatoo/oha).

```sh
bun install
bun run db         # Postgres 19 on port 5439
bun run seed       # drops and creates the tables
bun run build      # the AOT executables
bun run contract
bun run bench      # about 10 minutes, or name variants: bun run bench brick-quiet hono
```

`seed` drops its tables in `DATABASE_URL`. Never point that at a database you keep.

`ROUNDS`, `SECONDS`, `CONNS`, `RATE` and `POOL_MAX` change a run. Each run writes its report and its raw samples to `results/`.

## What runs

| Route | Work |
|---|---|
| `echo` | Validate a path and a query parameter, answer JSON. No database. |
| `invalid` | Refuse a query parameter. |
| `me` | Look up a session, answer the user. |
| `post` | Read one post and its author, for a random id. |
| `list` | Read 50 posts and their authors, from a random place. |
| `create` | Look up a session, then insert two rows in a transaction. |

`variants.ts` lists the variants. A name that ends in `-aot` is an executable that Bun compiles ahead of time. `build.ts` has the command for each one.

## What is not equal

- **Database driver.** Brick queries through Drizzle's Effect driver and `@effect/sql-pg`. The others use Drizzle's `node-postgres` driver and `pg`. All use Drizzle 1.0.0-rc.6, a pool of 10 and prepared queries. The database routes therefore compare framework and driver together.
- **Request log.** Brick logs each request unless told not to. `brick` keeps the log, and `brick-quiet` turns it off to match the others. Output goes to `/dev/null`.
- **Request ids.** Brick makes a request id for each call. The others do not.
- **Output checks.** Brick and Elysia check the output themselves. Hono does not, so its handlers parse their results. Hyper has a `validateResponses()` plugin that it advises against in production. `hyper` parses in the handler, and `hyper-plugin` uses the plugin.
- **Unknown input keys.** Brick refuses them. The others drop them. No measured request has one.
- **AOT builds.** `brick-quiet-aot` comes from `brick build --compile`, and `elysia2-aot` uses Elysia's AOT plugin. Both prepare their schemas during the build. The other apps use `bun compile`. In the run of 2026-12-29, Brick 0.21 used `bun compile` too.
- **Elysia 2** is a release candidate.
- **Elysia 1 with AOT** keeps its identifiers. With `--production`, which shortens them, it accepted `times=99` where the maximum is 10.

## How to read a run

- Compare variants inside one run, not between runs.
- When two ranges overlap, call it no difference.
- CPU per request is the steadier number. The load tool, Postgres and the server share one machine, so requests per second also depends on the other two.
- The "Limits" table shows what was busy. If the server is well below 100%, something else limited that row.

## License

MIT. The code in `apps/hyper/src/hyper` is a copy of [Hyper](https://github.com/pontusab/hyper), which its installer puts into each app. `apps/hyper/hyper.lock.json` has the versions. It is MIT too, and its license is in that folder.
