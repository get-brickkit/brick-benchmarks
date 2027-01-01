import { createRpcClient, fetchTransport } from "@hyper/client";
import type { App } from "./app";
export const title = async (url: string): Promise<string> =>
  (await createRpcClient<App>(fetchTransport({ baseUrl: url })).posts({ id: "7" }).get()).title;
