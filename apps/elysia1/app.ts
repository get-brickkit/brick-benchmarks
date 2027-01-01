import { openapi } from "@elysia/openapi";
import { Elysia, t } from "elysia";
import { PORT } from "../../shared/config";
import { createPost, findSession, getPost, listPosts } from "../../shared/db";

const Post = t.Object({ id: t.Integer(), title: t.String(), body: t.String(), createdAt: t.String(), author: t.Object({ id: t.Integer(), name: t.String() }) });
const CreatedPost = t.Object({ id: t.Integer(), title: t.String() });
const Me = t.Object({ id: t.Integer(), name: t.String(), email: t.String() });
const Problem = t.Object({ message: t.String() });

const signedIn = new Elysia({ name: "signed-in" }).macro({
  signedIn: {
    async resolve({ headers, status }) {
      const user = await findSession(headers.authorization);
      return user ? { user } : status(401, { message: "Sign in" });
    },
  },
});
export const app = new Elysia()
  .use(openapi({ path: "/docs", specPath: "/openapi.json" }))
  .use(signedIn)
  .get("/echo/:name", ({ params, query }) => ({ name: params.name, times: query.times }), {
    params: t.Object({ name: t.String({ minLength: 1, maxLength: 50 }) }),
    query: t.Object({ times: t.Integer({ minimum: 1, maximum: 10 }) }),
    response: t.Object({ name: t.String(), times: t.Integer() }),
  })
  .get("/posts/:id", async ({ params, status }) => (await getPost(params.id)) ?? status(404, { message: "No such post" }), {
    params: t.Object({ id: t.Integer({ minimum: 1 }) }),
    response: { 200: Post, 404: Problem },
  })
  .get("/posts", async ({ query }) => ({ items: await listPosts(query.after, query.limit) }), {
    query: t.Object({ after: t.Integer({ minimum: 0 }), limit: t.Integer({ minimum: 1, maximum: 100 }) }),
    response: t.Object({ items: t.Array(Post) }),
  })
  .post("/posts", async ({ body, user, status }) => status(201, await createPost(user.id, body)), {
    signedIn: true,
    body: t.Object({ title: t.String({ minLength: 1, maxLength: 200 }), body: t.String({ minLength: 1, maxLength: 10_000 }) }),
    response: { 201: CreatedPost, 401: Problem },
  })
  .get("/me", ({ user }) => user, { signedIn: true, response: { 200: Me, 401: Problem } })
  .get("/broken", () => ({ id: "wrong", title: "x" }) as never, { response: CreatedPost });

export type App = typeof app;
if (import.meta.main) app.listen({ port: PORT, hostname: "127.0.0.1" });
