import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import type { z } from "zod";
import { PORT } from "../../shared/config";
import { createPost, findSession, getPost, listPosts } from "../../shared/db";
import * as S from "../../shared/zod";

const json = <T extends z.ZodType>(schema: T, description = "OK") => ({ description, content: { "application/json": { schema } } });
const body = <T extends z.ZodType>(schema: T) => ({ required: true, content: { "application/json": { schema } } });
type User = z.infer<typeof S.Me>;
const signedIn = createMiddleware<{ Variables: { user: User } }>(async (c, next) => {
  const user = await findSession(c.req.header("authorization"));
  if (!user) return c.json({ message: "Sign in" }, 401);
  c.set("user", user);
  await next();
});

// Hono checks no response at runtime, so each handler parses its own.
const app = new OpenAPIHono()
  .openapi(createRoute({ method: "get", path: "/echo/{name}", request: { params: S.EchoParams, query: S.EchoQuery }, responses: { 200: json(S.Echo) } }),
    (c) => c.json(S.Echo.parse({ name: c.req.valid("param").name, times: c.req.valid("query").times }), 200))
  .openapi(createRoute({ method: "get", path: "/posts/{id}", request: { params: S.PostParams }, responses: { 200: json(S.Post), 404: json(S.Problem, "Not found") } }),
    async (c) => {
      const post = await getPost(c.req.valid("param").id);
      return post ? c.json(S.Post.parse(post), 200) : c.json({ message: "No such post" }, 404);
    })
  .openapi(createRoute({ method: "get", path: "/posts", request: { query: S.ListQuery }, responses: { 200: json(S.PostList) } }),
    async (c) => {
      const { after, limit } = c.req.valid("query");
      return c.json(S.PostList.parse({ items: await listPosts(after, limit) }), 200);
    })
  .openapi(createRoute({ method: "post", path: "/posts", middleware: [signedIn] as const, request: { body: body(S.NewPost) }, responses: { 201: json(S.CreatedPost, "Created"), 401: json(S.Problem, "Signed out") } }),
    async (c) => c.json(S.CreatedPost.parse(await createPost(c.var.user.id, c.req.valid("json"))), 201))
  .openapi(createRoute({ method: "get", path: "/me", middleware: [signedIn] as const, responses: { 200: json(S.Me), 401: json(S.Problem, "Signed out") } }),
    (c) => c.json(S.Me.parse(c.var.user), 200))
  .openapi(createRoute({ method: "get", path: "/broken", responses: { 200: json(S.CreatedPost) } }),
    (c) => c.json(S.CreatedPost.parse({ id: "wrong", title: "x" }), 200));
app.doc31("/openapi.json", { openapi: "3.1.0", info: { title: "Bench", version: "1" } });
app.onError((error, c) => (error instanceof HTTPException ? error.getResponse() : c.json({ message: "Internal error" }, 500)));

export type App = typeof app;
Bun.serve({ port: PORT, hostname: "127.0.0.1", fetch: app.fetch });
