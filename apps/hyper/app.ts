import { created, Hyper, notFound, ok, unauthorized, validateResponses } from "@hyper/core";
import { openapiHandlers } from "@hyper/openapi";
import type { z } from "zod";
import { PORT } from "../../shared/config";
import { createPost, findSession, getPost, listPosts } from "../../shared/db";
import * as S from "../../shared/zod";

/**
 * Hyper checks no response unless `validateResponses()` is on. It advises against that plugin in production.
 * HYPER_OUTPUT=plugin uses it. Otherwise each handler parses its own result, as in the Hono app.
 */
const plugin = process.env.HYPER_OUTPUT === "plugin";
const out = <T extends z.ZodType>(schema: T, value: unknown) => (plugin ? value : schema.parse(value)) as z.output<T>;

const base = new Hyper();
if (plugin) base.use(validateResponses());
const api = base
  .get("/echo/:name", { params: S.EchoParams, query: S.EchoQuery, responses: { 200: S.Echo } },
    ({ params, query }) => ok(out(S.Echo, { name: params.name, times: query.times })))
  .get("/posts/:id", { params: S.PostParams, responses: { 200: S.Post } }, async ({ params }) => {
    const post = await getPost(params.id);
    return post ? ok(out(S.Post, post)) : notFound({ code: "no_such_post" });
  })
  .get("/posts", { query: S.ListQuery, responses: { 200: S.PostList } },
    async ({ query }) => ok(out(S.PostList, { items: await listPosts(query.after, query.limit) })))
  .post("/posts", { body: S.NewPost, responses: { 201: S.CreatedPost } }, async ({ body, req }) => {
    const user = await findSession(req.headers.get("authorization"));
    return user ? created(out(S.CreatedPost, await createPost(user.id, body))) : unauthorized({ code: "sign_in" });
  })
  .get("/me", { responses: { 200: S.Me } }, async ({ req }) => {
    const user = await findSession(req.headers.get("authorization"));
    return user ? ok(out(S.Me, user)) : unauthorized({ code: "sign_in" });
  })
  .get("/broken", { responses: { 200: S.CreatedPost } }, () => ok(out(S.CreatedPost, { id: "wrong", title: "x" })));

const oa = openapiHandlers(api.build(), { title: "Bench", version: "1" });
api.get("/openapi.json", ({ req }) => oa.spec(req));
export type App = typeof api;
api.listen({ port: PORT, hostname: "127.0.0.1" });
