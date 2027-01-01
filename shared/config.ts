export const DATABASE_URL = process.env.DATABASE_URL ?? "postgres://bench:bench@127.0.0.1:5439/bench";
export const POOL_MAX = Number(process.env.POOL_MAX ?? 10);
export const PORT = Number(process.env.PORT ?? 3000);
export const USERS = 1_000;
export const POSTS = 10_000;
