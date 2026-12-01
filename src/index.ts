import OAuthProvider, { type AuthRequest, type OAuthHelpers, OAuthError } from "@cloudflare/workers-oauth-provider";
import { createMcpHandler } from "agents/mcp/server";
import { env as globalEnv } from "cloudflare:workers";
import { Hero } from "./hero";
import { buildServer, type Props, type Role, slug } from "./tools";
import { iconResponse } from "./icon";

export interface Env {
  OAUTH_KV: KVNamespace;
  OAUTH_PROVIDER: OAuthHelpers;
  HERO_URL: string;
  HERO_API_KEY: string;
  PUBLIC_URL: string;
  LOGIN_LIMIT: RateLimit;
  REGISTER_LIMIT: RateLimit;
  MCP_LIMIT: RateLimit;
  UPLOAD_HOSTS?: string;
}

// Only Claude may receive sign-ins, so nobody can register a look-alike app
// and use this login page to phish a colleague's access code.
export const ALLOWED_REDIRECTS = new Set([
  "https://claude.ai/api/mcp/auth_callback",
  "https://claude.com/api/mcp/auth_callback",
]);

/**
 * Access codes are stored only as SHA-256 hashes: KV key "user:<hash>" holds the person's name,
 * and its metadata.role says what they may do (read, write or admin; anything else means read).
 */
export async function hashCode(code: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code.trim()));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

interface User {
  name: string;
  role: Role;
  /** Short name of the company this code belongs to; its HERO key is the secret HERO_API_KEY_<COMPANY>. */
  company?: string;
  /** Who the person is in HERO. */
  employee?: string;
}
async function userFor(env: Env, codeHash: string): Promise<User | null> {
  const { value, metadata } = await env.OAUTH_KV.getWithMetadata<{ role?: string; company?: string; employee?: string }>(`user:${codeHash}`);
  if (!value) return null;
  const role = metadata?.role === "write" || metadata?.role === "admin" ? metadata.role : "read";
  return { name: value, role, company: metadata?.company || undefined, employee: metadata?.employee || undefined };
}

/** Secret name for a company's HERO key: "Werner Bau" -> HERO_API_KEY_WERNER_BAU. */
export const keyName = (company: string) => `HERO_API_KEY_${slug(company)}`;
/** The HERO key a person works with: their company's, or the one key of a single-company server. Never another company's. */
function keyFor(env: Env, company?: string): string | undefined {
  const all = env as unknown as Record<string, string | undefined>;
  return company ? all[keyName(company)] : env.HERO_API_KEY;
}
/** Every company key this server holds. */
const companyKeys = (env: Env) =>
  Object.entries(env as unknown as Record<string, unknown>).flatMap(([k, v]) => (/^HERO_API_KEY(_|$)/.test(k) && typeof v === "string" && v ? [v] : []));

const VERSION = "4.1.1";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function page(handle: string, redirectHost: string, error = ""): string {
  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>HERO für Claude – Anmelden</title>
<style>
body{font-family:system-ui,sans-serif;background:#f4f4f5;margin:0;display:grid;place-items:center;min-height:100vh}
form{background:#fff;padding:2rem;border-radius:12px;max-width:22rem;width:calc(100% - 2rem);box-shadow:0 1px 4px #0002}
h1{font-size:1.25rem;margin:0 0 .5rem}p{color:#52525b;margin:0 0 1rem;font-size:.9rem}
label{display:block;margin-bottom:.35rem;font-weight:600}
input{width:100%;box-sizing:border-box;padding:.6rem;font-size:1rem;margin-bottom:1rem;border:1px solid #a1a1aa;border-radius:6px}
button{width:100%;padding:.7rem;font-size:1rem;background:#1d4ed8;color:#fff;border:0;border-radius:8px;cursor:pointer}
.err{color:#b91c1c;font-weight:600}
</style></head><body>
<form method="post">
<h1>HERO für Claude</h1>
<p>Geben Sie Ihren persönlichen Zugangscode ein, oder Ihren eigenen HERO-API-Schlüssel (HERO → Einstellungen → API). Claude arbeitet danach in HERO mit Ihren Rechten: lesen, und wenn freigegeben auch anlegen, ändern oder löschen.</p>
<p>Dies ist der eigene Connector Ihres Betriebs, keine Seite der HERO Software GmbH.</p>
${error ? `<p class="err" role="alert">${esc(error)}</p>` : ""}
<input type="hidden" name="handle" value="${esc(handle)}">
<label for="c">Zugangscode oder HERO-API-Schlüssel</label>
<input id="c" name="code" type="password" autocomplete="off" required autofocus>
<button type="submit">Anmelden</button>
<p style="margin:1rem 0 0;font-size:.8rem">Zugriff geht an: ${esc(redirectHost)}</p>
</form></body></html>`;
}

const html = (body: string, headers: Headers, status = 200) => {
  headers.set("Content-Type", "text/html; charset=utf-8");
  return new Response(body, { status, headers });
};

/**
 * A person may also sign in with their own HERO API key, as with the earlier hero-mcp: valid when HERO
 * answers with it. They then work with that key and the write role (create and change, no deletes).
 */
let ownCompanies: Promise<(number | undefined)[]> | undefined;
async function ownKeyUser(env: Env, key: string): Promise<string | undefined> {
  // Not what looks like one of our access codes (22 URL-safe characters, or a mistyped one): never sent to HERO.
  if (key.length < 28 || /\s/.test(key)) return undefined;
  try {
    const d = await new Hero(env.HERO_URL, key).query("query { company { id name } user { email } }");
    // Only keys of the company this server belongs to. Without this, anyone with any HERO account
    // (a free trial is enough) could sign in and use the server.
    const keys = companyKeys(env);
    if (keys.length) {
      ownCompanies ??= Promise.all(keys.map((k) => new Hero(env.HERO_URL, k).query("query { company { id } }").then((c) => c.company?.id as number | undefined, () => undefined)));
      const mine = await ownCompanies;
      if (mine.every((x) => x === undefined)) ownCompanies = undefined; // HERO was not reachable: ask again next time
      if (d.company?.id == null || !mine.includes(d.company.id)) return undefined;
    }
    return `${d.user?.email ?? "HERO-Nutzer"} (${d.company?.name ?? "eigener Schlüssel"})`;
  } catch {
    return undefined;
  }
}

async function authorize(request: Request, env: Env): Promise<Response> {
  const oauth = env.OAUTH_PROVIDER;
  if (request.method === "GET") {
    let auth: AuthRequest;
    try {
      auth = await oauth.parseAuthRequest(request);
    } catch {
      return new Response("Ungültige Anmeldeanfrage.", { status: 400 });
    }
    if (!ALLOWED_REDIRECTS.has(auth.redirectUri)) return new Response("Nicht erlaubt.", { status: 400 });
    const consent = await oauth.beginConsent(auth);
    return html(page(consent.handle, new URL(auth.redirectUri).host), consent.headers);
  }

  const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
  if (!(await env.LOGIN_LIMIT.limit({ key: ip })).success)
    return new Response("Zu viele Anmeldeversuche. Bitte eine Minute warten.", { status: 429 });

  const form = await request.formData();
  const handle = String(form.get("handle") ?? "");
  const input = String(form.get("code") ?? "").trim();
  const codeHash = await hashCode(input);
  let user = (await userFor(env, codeHash))?.name;
  let props: Props = { user: user ?? "", codeHash };
  if (!user && (user = await ownKeyUser(env, input))) props = { user, codeHash, apiKey: input };
  if (!user) {
    await new Promise((r) => setTimeout(r, 1000)); // slows guessing; codes are 128-bit anyway
    const headers = new Headers({ "X-Frame-Options": "DENY", "Content-Security-Policy": "frame-ancestors 'none'", "Cache-Control": "no-store" });
    return html(page(handle, "claude.ai", "Zugangscode oder API-Schlüssel ungültig."), headers, 401);
  }
  try {
    const approved = await oauth.approveConsent(request, handle);
    const { redirectTo } = await oauth.completeAuthorization({
      request: approved.request,
      userId: codeHash,
      metadata: { user },
      scope: approved.request.scope,
      props,
    });
    console.log(`login ok: ${props.apiKey ? `own key ${codeHash.slice(0, 8)}` : user}`); // no e-mail addresses in the log
    approved.headers.set("Location", redirectTo);
    return new Response(null, { status: 302, headers: approved.headers });
  } catch (e) {
    console.error(e);
    return new Response("Die Anmeldung ist abgelaufen. Bitte in Claude erneut auf Verbinden klicken.", { status: 400 });
  }
}

/**
 * Public tool catalog for the mcp-hub overview (no data, no login): exactly what tools/list gives an
 * admin, produced by the MCP server itself so the two never drift apart.
 */
async function catalog(origin: string, env: Env, ctx: ExecutionContext): Promise<Response> {
  const list = new Request(`${origin}/mcp`, {
    method: "POST",
    // Host explicitly: the MCP handler checks it (DNS rebinding), and a Request built in a Worker has none.
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Host: new URL(origin).host },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });
  const res = await createMcpHandler(() => buildServer(env.HERO_URL, "", { user: "catalog", codeHash: "" }, "admin", undefined, { origin }))(list, env, ctx);
  const text = await res.text();
  const body = JSON.parse(text.startsWith("{") ? text : (/^data: (.*)$/m.exec(text)?.[1] ?? "{}"));
  if (!body.result) return Response.json({ error: "catalog unavailable", detail: body.error ?? text.slice(0, 300) }, { status: 502 });
  const tools = body.result.tools.map(({ name, title, description, inputSchema, annotations }: any) => ({ name, title, description, inputSchema, annotations }));
  return Response.json(
    { server: { name: "hero", title: "HERO Handwerkersoftware", version: VERSION, icon: `${origin}/icon.png` }, mcpUrl: `${origin}/mcp`, auth: "oauth2", tools },
    { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=300" } },
  );
}

const landing = (origin: string) =>
  new Response(
    `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>HERO MCP</title><link rel="icon" href="/favicon.ico" sizes="any"><link rel="icon" type="image/png" sizes="192x192" href="/icon.png"><link rel="apple-touch-icon" href="/icon.png"><style>body{font-family:system-ui,sans-serif;max-width:40rem;margin:3rem auto;padding:0 1rem;color:#18181b;line-height:1.5}code{background:#f4f4f5;padding:.15rem .35rem;border-radius:4px}</style></head><body>
<h1><img src="/icon.svg" alt="" width="40" height="40" style="vertical-align:middle;margin-right:.5rem">HERO MCP</h1>
<p>Verbindet Claude mit der HERO-Handwerkersoftware: Projekte, Kunden, Angebote, Rechnungen, Termine, Zeiten, Aufträge und Dateien – lesen, anlegen, bearbeiten und (mit Admin-Rolle) löschen.</p>
<p>In Claude unter <b>Einstellungen → Connectors</b> einen eigenen Connector mit dieser Adresse hinzufügen:<br><code>${esc(origin)}/mcp</code></p>
<p>Beim Verbinden den persönlichen Zugangscode oder den eigenen HERO-API-Schlüssel eingeben. <a href="/tools.json">Alle Werkzeuge</a></p>
<p style="color:#52525b;font-size:.85rem">Eigener Connector des Betriebs, kein Angebot der HERO Software GmbH. Das HERO-Logo ist deren Marke und zeigt nur, mit welcher Software der Connector arbeitet.</p>
</body></html>`,
    { headers: { "Content-Type": "text/html; charset=utf-8" } },
  );

/** Hosts files may be fetched from without the admin role (UPLOAD_HOSTS, comma separated). */
const hosts = (env: Env) => (env.UPLOAD_HOSTS ?? "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);

const mcp = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext & { props: Props }) {
    const { apiKey } = ctx.props;
    // All colleagues share the company's one HERO key and its rate limit: one runaway session must not lock out the rest.
    if (!(await env.MCP_LIMIT.limit({ key: ctx.props.codeHash })).success)
      return Response.json({ jsonrpc: "2.0", error: { code: -32000, message: "Zu viele Anfragen in kurzer Zeit. Bitte eine Minute warten." }, id: null }, { status: 429 });
    // Own HERO key: HERO itself decides; revoking the key in HERO ends the access.
    if (apiKey) return createMcpHandler(() => buildServer(env.HERO_URL, apiKey, ctx.props, "write", env.OAUTH_KV, { uploadHosts: hosts(env), origin: new URL(request.url).origin }))(request, env, ctx);
    // Removing a person's code ends their access, even for tokens already issued.
    // The role is read on every request too, so a changed role applies at once.
    const user = await userFor(env, ctx.props.codeHash);
    if (!user) return Response.json({ error: "invalid_token", error_description: "Access revoked" }, { status: 401 });
    const key = keyFor(env, user.company);
    if (!key) return Response.json({ jsonrpc: "2.0", error: { code: -32000, message: `Für die Firma "${user.company ?? ""}" ist auf dem Server kein HERO-Schlüssel hinterlegt (${user.company ? keyName(user.company) : "HERO_API_KEY"}). Bitte der Verwaltung melden.` }, id: null }, { status: 503 });
    return createMcpHandler(() => buildServer(env.HERO_URL, key, { ...ctx.props, user: user.name }, user.role, env.OAUTH_KV, { uploadHosts: hosts(env), company: user.company, employee: user.employee, origin: new URL(request.url).origin }))(request, env, ctx);
  },
};

const provider = new OAuthProvider<Env>({
  apiRoute: "/mcp",
  apiHandler: mcp as any,
  defaultHandler: {
    fetch(request: Request, env: Env, ctx: ExecutionContext) {
      const { pathname, origin } = new URL(request.url);
      if (pathname === "/authorize") return authorize(request, env);
      if (pathname === "/tools.json") return catalog(origin, env, ctx);
      if (pathname === "/") return landing(origin);
      const icon = iconResponse(pathname);
      if (icon) return icon;
      return new Response("Nicht gefunden.", { status: 404 });
    },
  } as any,
  authorizeEndpoint: "/authorize",
  tokenEndpoint: "/token",
  clientRegistrationEndpoint: "/register",
  resourceMetadata: { resource: `${(globalEnv as unknown as Env).PUBLIC_URL.replace(/\/+$/, "")}/mcp` },
  clientRegistrationCallback: ({ clientMetadata }) => {
    const uris = (clientMetadata.redirect_uris as unknown[]) ?? [];
    if (!uris.length || !uris.every((u) => typeof u === "string" && ALLOWED_REDIRECTS.has(u)))
      return { code: "invalid_redirect_uri", description: "Only Claude may connect to this server." };
  },
  // A removed person cannot refresh their way back in.
  tokenExchangeCallback: async ({ grantType, props, env }) => {
    if (grantType !== "refresh_token" || (props as Props).apiKey) return;
    if (!(await userFor(env as Env, (props as Props).codeHash)))
      throw new OAuthError("invalid_grant", { description: "Access revoked" });
  },
});

// Anonymous endpoints that write to KV (client registration, opening the login page)
// get a per-IP limit, so nobody can fill storage or burn the daily KV write quota.
export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const { pathname } = new URL(request.url);
    const writes = (pathname === "/register" && request.method === "POST") || (pathname === "/authorize" && request.method === "GET");
    if (writes && !(await env.REGISTER_LIMIT.limit({ key: request.headers.get("CF-Connecting-IP") ?? "unknown" })).success)
      return new Response("Too many requests", { status: 429 });
    return provider.fetch(request, env, ctx);
  },
};
