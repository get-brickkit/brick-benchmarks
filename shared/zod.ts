import { z } from "zod";
export const EchoParams = z.object({ name: z.string().min(1).max(50) });
export const EchoQuery = z.object({ times: z.coerce.number().int().min(1).max(10) });
export const Echo = z.object({ name: z.string(), times: z.number().int() });
export const PostParams = z.object({ id: z.coerce.number().int().min(1) });
export const ListQuery = z.object({ after: z.coerce.number().int().min(0), limit: z.coerce.number().int().min(1).max(100) });
export const Post = z.object({
  id: z.number().int(), title: z.string(), body: z.string(), createdAt: z.string(),
  author: z.object({ id: z.number().int(), name: z.string() }),
});
export const PostList = z.object({ items: z.array(Post) });
export const NewPost = z.object({ title: z.string().min(1).max(200), body: z.string().min(1).max(10_000) });
export const CreatedPost = z.object({ id: z.number().int(), title: z.string() });
export const Me = z.object({ id: z.number().int(), name: z.string(), email: z.string() });
export const Problem = z.object({ message: z.string() });
