import { createBrickClient } from "@brickkit/core/client";
import { contract } from "./_brick/contract";
export const title = async (url: string): Promise<string> =>
  (await createBrickClient({ baseUrl: url, contract }).posts.get({ id: "7" })).title;
