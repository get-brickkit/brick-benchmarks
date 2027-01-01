import { sql } from "drizzle-orm";
import { index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  name: text().notNull(),
  email: text().notNull(),
});
export const sessions = pgTable("sessions", {
  token: text().primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id),
});
export const posts = pgTable(
  "posts",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    authorId: integer("author_id").notNull().references(() => users.id),
    title: text().notNull(),
    body: text().notNull(),
    /** Private. Handlers return it on purpose, and the framework's output schema must remove it. */
    moderationNote: text("moderation_note").notNull().default("internal"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  },
  (table) => [index().on(table.authorId)],
);
export const postEvents = pgTable("post_events", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  postId: integer("post_id").notNull().references(() => posts.id),
  kind: text().notNull(),
});
/** What every app selects for a post. */
export const postFields = {
  id: posts.id,
  title: posts.title,
  body: posts.body,
  moderationNote: posts.moderationNote,
  createdAt: posts.createdAt,
  author: { id: users.id, name: users.name },
};
export type PostRow = {
  id: number; title: string; body: string; moderationNote: string; createdAt: Date;
  author: { id: number; name: string };
};
export const toPost = (row: PostRow) => ({ ...row, createdAt: row.createdAt.toISOString() });
