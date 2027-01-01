import { Client } from "pg";
import { DATABASE_URL, POSTS, USERS } from "./config";
const client = new Client({ connectionString: DATABASE_URL });
await client.connect();
await client.query(`
  drop table if exists post_events, sessions, posts, users;
  create table users (id integer primary key generated always as identity, name text not null, email text not null);
  create table sessions (token text primary key, user_id integer not null references users(id));
  create table posts (id integer primary key generated always as identity, author_id integer not null references users(id), title text not null, body text not null, moderation_note text not null default 'internal', created_at timestamptz not null default now());
  create table post_events (id integer primary key generated always as identity, post_id integer not null references posts(id), kind text not null);
  create index on posts (author_id);
  insert into users (name, email) select 'User ' || n, 'user' || n || '@example.com' from generate_series(1, ${USERS}) n;
  insert into sessions select 'token-' || id, id from users;
  insert into posts (author_id, title, body) select 1 + n % ${USERS}, 'Post ' || n, repeat('lorem ipsum ', 20) from generate_series(1, ${POSTS}) n;`);
await client.query("vacuum analyze");
await client.end();
