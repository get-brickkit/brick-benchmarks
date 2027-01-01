import { treaty } from "@elysia/eden";
import type { App } from "./app";
export const title = async (url: string): Promise<string> => {
  const { data, error } = await treaty<App>(url).posts({ id: 7 }).get();
  if (error) throw error;
  return data.title;
};
