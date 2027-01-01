import * as Brick from "@brickkit/core";
import { asc, eq, gt, sql } from "drizzle-orm";
import { Config, Context, Effect, Schema } from "effect";
import { POOL_MAX, PORT } from "../../shared/config";
import { postEvents, postFields, posts, sessions, toPost, users } from "../../shared/schema";

const database = Brick.Database("bench", {
  postgres: Config.Redacted("DATABASE_URL"),
  max: POOL_MAX,
  min: POOL_MAX,
  tables: { postEvents, users, posts, sessions },
});
/** Prepared once, on the first call, as `shared/db.ts` does for the other apps. */
type Db = Context.Service.Shape<typeof database.Database>;
const once = <A>(make: (db: Db) => A) => { let made: A | undefined; return (db: Db) => (made ??= make(db)); };
const postById = once((db) => db.select(postFields).from(posts).innerJoin(users, eq(users.id, posts.authorId))
  .where(eq(posts.id, sql.placeholder("id"))).prepare("post_by_id"));
const postPage = once((db) => db.select(postFields).from(posts).innerJoin(users, eq(users.id, posts.authorId))
  .where(gt(posts.id, sql.placeholder("after"))).orderBy(asc(posts.id)).limit(sql.placeholder("limit")).prepare("post_page"));
const userByToken = once((db) => db.select({ id: users.id, name: users.name, email: users.email }).from(sessions)
  .innerJoin(users, eq(users.id, sessions.userId)).where(eq(sessions.token, sql.placeholder("token"))).prepare("user_by_token"));

const Text = (max: number) => Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(max));
const IntText = (min: number, max: number) =>
  Schema.NumberFromString.check(Schema.isInt(), Schema.isBetween({ minimum: min, maximum: max }));
const Post = Schema.Struct({
  id: Schema.Int, title: Schema.String, body: Schema.String, createdAt: Schema.String,
  author: Schema.Struct({ id: Schema.Int, name: Schema.String }),
});
const CreatedPost = Schema.Struct({ id: Schema.Int, title: Schema.String });

class Actor extends Context.Service<Actor, { id: number; name: string; email: string }>()("bench/Actor") {}
const SignedIn = Brick.Middleware({
  provides: Actor,
  resolve: function* ({ request }) {
    const header = request.headers.get("authorization");
    if (header?.startsWith("Bearer ")) {
      const db = yield* database.Database;
      const [user] = yield* userByToken(db).execute({ token: header.slice(7) });
      if (user) return user;
    }
    return yield* new Brick.Unauthorized({ message: "Sign in" });
  },
});
const service = (name: string) => Brick.Service(name, { database, middleware: [SignedIn] });
const echo = service("echo");
const post = service("posts");
const me = service("me");
const broken = service("broken");

echo.action({
  name: "get", method: "GET", path: "/:name", public: true,
  input: Schema.Struct({ name: Text(50), times: IntText(1, 10) }),
  output: Schema.Struct({ name: Schema.String, times: Schema.Int }),
  execute: ({ input }) => Effect.succeed({ name: input.name, times: input.times }),
});
post.action({
  name: "get", method: "GET", path: "/:id", public: true,
  input: Schema.Struct({ id: IntText(1, 2_147_483_647) }),
  output: Post,
  execute: function* ({ input, ctx }) {
    const [row] = yield* postById(ctx.db).execute({ id: input.id });
    if (!row) return yield* new Brick.NotFound({ message: "No such post" });
    return toPost(row);
  },
});
post.action({
  name: "list", method: "GET", path: "/", public: true,
  input: Schema.Struct({ after: IntText(0, 2_147_483_647), limit: IntText(1, 100) }),
  output: Schema.Struct({ items: Schema.Array(Post) }),
  execute: function* ({ input, ctx }) {
    const rows = yield* postPage(ctx.db).execute(input);
    return { items: rows.map(toPost) };
  },
});
post.action({
  name: "create", path: "/", status: 201,
  input: Schema.Struct({ title: Text(200), body: Text(10_000) }),
  output: CreatedPost,
  execute: function* ({ input, ctx }) {
    const { id: authorId } = yield* Actor;
    return yield* Brick.runInTransaction(ctx.db, (tx) => Effect.gen(function* () {
      const [created] = yield* tx.insert(posts).values({ ...input, authorId }).returning({ id: posts.id, title: posts.title });
      yield* tx.insert(postEvents).values({ postId: created!.id, kind: "created" });
      return created!;
    }));
  },
});
me.action({
  name: "get", method: "GET", path: "/", input: Schema.Struct({}),
  output: Schema.Struct({ id: Schema.Int, name: Schema.String, email: Schema.String }),
  execute: function* () { return yield* Actor; },
});
broken.action({
  name: "get", method: "GET", path: "/", public: true, input: Schema.Struct({}), output: CreatedPost,
  execute: () => Effect.succeed({ id: "wrong", title: "x" } as never),
});

/** `BRICK_QUIET` turns off the request log, which no other app here has. */
const app = Brick.App({
  services: [echo, post, me, broken],
  prefix: "/",
  openApiPath: "/openapi.json",
  ...(process.env.BRICK_QUIET ? { requestLogging: false } : {}),
});
export default app;
if (import.meta.main) app.listen(PORT);
