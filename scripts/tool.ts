// Call the MCP's tools from a shell, exactly as a model sees them (names, descriptions, schemas,
// answers). Used for task evals: an agent that may only use this command works like Claude with the MCP.
//   HERO_API_KEY=... npm run -s tool -- --list            # tools with descriptions and input schemas
//   HERO_API_KEY=... npm run -s tool -- <name> '<json>'   # call one (role from HERO_ROLE, default admin)
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { buildServer, type Role } from "../src/tools";

const key = process.env.HERO_API_KEY?.trim();
if (!key) throw new Error("Set HERO_API_KEY.");
const store = new Map<string, string>();
const kv = { get: async (k: string, t?: string) => (store.has(k) ? (t === "json" ? JSON.parse(store.get(k)!) : store.get(k)) : null), put: async (k: string, v: string) => void store.set(k, v), list: async () => ({ keys: [], list_complete: true }) } as unknown as KVNamespace;
const server = buildServer(process.env.HERO_URL ?? "https://login.hero-software.de/api/external/v7/graphql", key, { user: "eval", codeHash: "-" }, (process.env.HERO_ROLE ?? "admin") as Role, kv, { uploadHosts: (process.env.UPLOAD_HOSTS ?? "").split(",").filter(Boolean), employee: process.env.HERO_EMPLOYEE });
const [client, srv] = InMemoryTransport.createLinkedPair();
await server.connect(srv);
let id = 0;
const pending = new Map<number, (m: any) => void>();
client.onmessage = (m: any) => pending.get(m.id)?.(m);
await client.start();
const rpc = (method: string, params: object) => new Promise<any>((r) => (pending.set(++id, r), void client.send({ jsonrpc: "2.0", id, method, params } as any)));
const init = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "tool-cli", version: "1" } });
await client.send({ jsonrpc: "2.0", method: "notifications/initialized" } as any);

console.log = () => {}; // the server's own write log is not part of what a model sees
console.error = () => {};
const out = (s: string) => process.stdout.write(`${s}\n`);
const [name, json] = process.argv.slice(2);
if (!name || name === "--list") {
  const { tools } = (await rpc("tools/list", {})).result;
  out(`# Instructions from the server\n${init.result?.instructions ?? ""}\n`);
  for (const t of tools) out(`## ${t.name}${t.annotations?.readOnlyHint ? "" : t.annotations?.destructiveHint ? "  [destructive]" : "  [writes]"}\n${t.description}\ninput: ${JSON.stringify(t.inputSchema.properties ?? {})}\nrequired: ${JSON.stringify(t.inputSchema.required ?? [])}\n`);
} else {
  const res = await rpc("tools/call", { name, arguments: JSON.parse(json || "{}") });
  const r = res.result;
  out(r ? `${r.isError ? "ERROR: " : ""}${r.content?.[0]?.text ?? ""}` : `ERROR: ${res.error?.message}`);
}
process.exit(0);
