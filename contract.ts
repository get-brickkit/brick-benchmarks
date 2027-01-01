/** Every variant must pass this before it gets a number: `bun contract.ts [variant...]`. */
import { start, type Server } from "./server";
import { pick } from "./variants";

const auth = { authorization: "Bearer token-5" };
const send = (body: string): RequestInit => ({ method: "POST", body, headers: { ...auth, "content-type": "application/json" } });

export async function contract({ url, variant }: Server): Promise<string[]> {
  const problems: string[] = [];
  const check = (name: string, ok: boolean, got: unknown) => { if (!ok) problems.push(`${name}: got ${JSON.stringify(got)?.slice(0, 300)}`); };
  const call = async (path: string, init?: RequestInit) => {
    const response = await fetch(url + path, init);
    const text = await response.text();
    let body: any = text;
    try { body = JSON.parse(text); } catch {}
    return { status: response.status, body };
  };
  const is = async (name: string, path: string, init: RequestInit | undefined, status: number[], body?: (value: any) => boolean) => {
    const got = await call(path, init);
    let ok = status.includes(got.status);
    try { ok &&= !body || body(got.body); } catch { ok = false; }
    check(name, ok, got);
    return got.body;
  };
  const keys = (value: object, expected: string) => Object.keys(value).sort().join() === expected;
  const isPost = (it: any, id: number) =>
    keys(it, "author,body,createdAt,id,title") && keys(it.author, "id,name") && it.id === id && it.title === `Post ${id}` &&
    it.author.id === 1 + (id % 1000) && new Date(it.createdAt).toISOString() === it.createdAt;

  await is("converts and answers", "/echo/ada?times=2", undefined, [200], (it) => Bun.deepEquals(it, { name: "ada", times: 2 }));
  for (const query of ["times=99", "times=x", "times=1.5", ""]) await is(`refuses the query "${query}"`, `/echo/ada?${query}`, undefined, [400, 422]);
  await is("reads a post without its private field", "/posts/7", undefined, [200], (it) => isPost(it, 7));
  await is("refuses a path parameter", "/posts/abc", undefined, [400, 422]);
  await is("answers 404", "/posts/99999999", undefined, [404]);
  await is("lists 50 posts", "/posts?after=5&limit=50", undefined, [200], (it) => it.items.length === 50 && it.items.every((post: any, at: number) => isPost(post, 6 + at)));
  await is("refuses a limit", "/posts?after=5&limit=1000", undefined, [400, 422]);
  await is("needs a session to read", "/me", undefined, [401]);
  await is("refuses an unknown session", "/me", { headers: { authorization: "Bearer nope" } }, [401]);
  await is("reads the session", "/me", { headers: auth }, [200], (it) => Bun.deepEquals(it, { id: 5, name: "User 5", email: "user5@example.com" }));
  await is("needs a session to write", "/posts", { ...send('{"title":"a","body":"b"}'), headers: { "content-type": "application/json" } }, [401]);
  for (const body of ['{"title":"a"}', '{"title":"","body":"b"}', '{"title":1,"body":"b"}', "{"]) await is(`refuses the body ${body}`, "/posts", send(body), [400, 422]);
  const created = await is("creates a post", "/posts", send('{"title":"New","body":"Text"}'), [201], (it) => keys(it, "id,title") && it.title === "New");
  await is("stored the post", `/posts/${created?.id}`, undefined, [200], (it) => it.title === "New" && it.body === "Text" && it.author.id === 5);
  // Elysia 1 answers 422 for its own bad output. The wrong value must not get out as a success.
  await is("refuses a wrong output", "/broken", undefined, [500, 422]);
  await is("describes itself", "/openapi.json", undefined, [200], (spec) => {
    const at = (path: string, method: string) => spec.paths[path]?.[method];
    const response = JSON.stringify(at("/posts/{id}", "get")?.responses?.["200"] ?? {});
    return spec.openapi.startsWith("3.") && !!at("/posts", "post")?.requestBody && !!at("/echo/{name}", "get") && (response.includes("createdAt") || response.includes("$ref"));
  });
  const { title } = (await import(`./apps/${variant.app}/client.ts`)) as { title: (url: string) => Promise<string> };
  const got = await title(url).catch(String);
  check("the typed client reads a post", got === "Post 7", got);
  return problems;
}

if (import.meta.main) {
  const failed = await Promise.all(pick(process.argv.slice(2)).map(async (variant) => {
    let problems: string[];
    try {
      const server = await start(variant);
      problems = await contract(server);
      await server.stop();
    } catch (error) { problems = [String(error)]; }
    console.log(problems.length ? `FAIL ${variant.id}\n  ${problems.join("\n  ")}` : `pass ${variant.id}`);
    return problems.length > 0;
  }));
  process.exit(failed.some(Boolean) ? 1 : 0);
}
