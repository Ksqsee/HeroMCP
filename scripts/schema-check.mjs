// HERO publishes no API changelog. This compares HERO's live schema with schema/hero-schema.txt and
// prints what was added, removed or deprecated. Exit code 1 when something changed.
//   HERO_API_KEY=... npm run schema-check            # compare
//   HERO_API_KEY=... npm run schema-check -- --update # accept the live schema as the new snapshot
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const URL_ = process.env.HERO_URL ?? "https://login.hero-software.de/api/external/v7/graphql";
const SNAPSHOT = fileURLToPath(new URL("../schema/hero-schema.txt", import.meta.url));
const key = process.env.HERO_API_KEY?.trim();
if (!key) {
  console.error("Set HERO_API_KEY.");
  process.exit(2);
}

const T = "kind name ofType { kind name ofType { kind name ofType { kind name ofType { kind name } } } }";
const query = `query { __schema { queryType { name } mutationType { name } types {
  name kind
  fields(includeDeprecated: true) { name isDeprecated args { name type { ${T} } } type { ${T} } }
  inputFields { name type { ${T} } }
  enumValues(includeDeprecated: true) { name isDeprecated }
} } }`;

// Introspection only: this script never reads or changes business data.
const resp = await fetch(URL_, {
  method: "POST",
  redirect: "manual",
  headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
  body: JSON.stringify({ query }),
  signal: AbortSignal.timeout(60_000),
});
if (!resp.ok) {
  console.error(`HERO HTTP ${resp.status}`);
  process.exit(2);
}
const { data, errors } = await resp.json();
if (errors?.length) {
  console.error(errors.map((e) => e.message).join("; "));
  process.exit(2);
}

const str = (r) => (r.kind === "NON_NULL" ? `${str(r.ofType)}!` : r.kind === "LIST" ? `[${str(r.ofType)}]` : r.name);
const s = data.__schema;
// One line per field, argument list included, so a git diff shows exactly what HERO changed.
const label = (name) => (name === s.queryType.name ? "Query" : name === s.mutationType?.name ? "Mutation" : name);
const lines = [];
for (const t of s.types) {
  if (t.name.startsWith("__")) continue;
  const n = label(t.name);
  for (const f of t.fields ?? []) {
    const args = f.args.length ? `(${f.args.map((a) => `${a.name}: ${str(a.type)}`).join(", ")})` : "";
    lines.push(`${n}.${f.name}${args}: ${str(f.type)}${f.isDeprecated ? "  @deprecated" : ""}`);
  }
  for (const f of t.inputFields ?? []) lines.push(`${n}.${f.name}: ${str(f.type)}  (input)`);
  for (const v of t.enumValues ?? []) lines.push(`${n}.${v.name}  (enum)${v.isDeprecated ? "  @deprecated" : ""}`);
}
const live = `${[...new Set(lines)].sort().join("\n")}\n`;

if (process.argv.includes("--update")) {
  writeFileSync(SNAPSHOT, live);
  console.log(`Snapshot updated: ${lines.length} lines.`);
  process.exit(0);
}

const old = new Set(readFileSync(SNAPSHOT, "utf8").split("\n").filter(Boolean));
const now = new Set(live.split("\n").filter(Boolean));
const added = [...now].filter((l) => !old.has(l));
const removed = [...old].filter((l) => !now.has(l));
if (!added.length && !removed.length) {
  console.log("HERO schema unchanged.");
  process.exit(0);
}
const section = (title, list) => list.length && console.log(`\n${title} (${list.length}):\n${list.map((l) => `  ${l}`).join("\n")}`);
const newQueries = added.filter((l) => l.startsWith("Query."));
console.log("HERO schema changed.");
section("New read queries (candidates for MCP tools)", newQueries);
section("Added", added.filter((l) => !l.startsWith("Query.")));
section("Removed or changed (check the MCP still works)", removed);
console.log("\nAfter reviewing: npm run schema-check -- --update, then commit schema/hero-schema.txt.");
process.exit(1);
