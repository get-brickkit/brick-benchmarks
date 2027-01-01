/** The queries of every app that is not Brick: plain Drizzle on `pg`, with named prepared statements. */
import { asc, eq, gt, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { DATABASE_URL, POOL_MAX } from "./config";
import { postEvents, postFields, posts, sessions, toPost, users } from "./schema";

const db = drizzle({ client: new Pool({ connectionString: DATABASE_URL, max: POOL_MAX, min: POOL_MAX }) });

const postById = db.select(postFields).from(posts).innerJoin(users, eq(users.id, posts.authorId))
  .where(eq(posts.id, sql.placeholder("id"))).prepare("post_by_id");
const postPage = db.select(postFields).from(posts).innerJoin(users, eq(users.id, posts.authorId))
  .where(gt(posts.id, sql.placeholder("after"))).orderBy(asc(posts.id)).limit(sql.placeholder("limit")).prepare("post_page");
const userByToken = db.select({ id: users.id, name: users.name, email: users.email }).from(sessions)
  .innerJoin(users, eq(users.id, sessions.userId)).where(eq(sessions.token, sql.placeholder("token"))).prepare("user_by_token");

export const getPost = async (id: number) => {
  const [row] = await postById.execute({ id });
  return row && toPost(row);
};
export const listPosts = async (after: number, limit: number) => (await postPage.execute({ after, limit })).map(toPost);
export const findSession = async (header: string | null | undefined) =>
  header?.startsWith("Bearer ") ? (await userByToken.execute({ token: header.slice(7) }))[0] : undefined;
export const createPost = (authorId: number, input: { title: string; body: string }) =>
  db.transaction(async (tx) => {
    const [post] = await tx.insert(posts).values({ ...input, authorId }).returning({ id: posts.id, title: posts.title });
    await tx.insert(postEvents).values({ postId: post!.id, kind: "created" });
    return post!;
  });
