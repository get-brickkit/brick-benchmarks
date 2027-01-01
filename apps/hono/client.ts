import { hc } from "hono/client";
import type { App } from "./app";
export const title = async (url: string): Promise<string> => {
  const response = await hc<App>(url).posts[":id"].$get({ param: { id: "7" } });
  if (!response.ok) throw new Error("failed");
  return (await response.json()).title;
};
