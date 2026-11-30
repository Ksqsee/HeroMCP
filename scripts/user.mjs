// Manage access codes:
//   npm run user -- add "Anna Muster" [--role read|write|admin] [--company "Werner Bau"] [--employee "Anna Muster"]
//   npm run user -- remove "Anna Muster" [--company "Werner Bau"] | list
// --company: which company's HERO account the code is for. Its HERO key is the Worker secret
//   HERO_API_KEY_<COMPANY> (e.g. HERO_API_KEY_WERNER_BAU); without --company the code uses HERO_API_KEY.
// --employee: the person's name in HERO ("Vorname Nachname"), so that "ich" and "meine Termine" mean them
//   and new appointments and time entries go to their name. Defaults to the name itself.
// read (default): look things up. write: also create and change. admin: also delete, send mail, webhooks.
// Talks to the deployed KV namespace; set HERO_MCP_LOCAL=1 to use local dev storage instead,
// and HERO_MCP_CONFIG=<file> to use another wrangler config than wrangler.jsonc.
// Each code is one KV key "user:<sha256 of code>" holding the name (also as metadata, so a list shows it).
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";

const wrangler = fileURLToPath(new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url));
const where = process.env.HERO_MCP_LOCAL ? "--local" : "--remote";

// Runs wrangler through node itself: works on Windows too, and any wrangler error stops the script.
const kv = (...args) =>
  execFileSync(process.execPath, [wrangler, "kv", "key", ...args, "--binding=OAUTH_KV", where, ...(process.env.HERO_MCP_CONFIG ? ["-c", process.env.HERO_MCP_CONFIG] : [])], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });

function users() {
  return JSON.parse(kv("list", "--prefix=user:")).map((k) => ({
    key: k.name,
    name: k.metadata?.name ?? kv("get", k.name, "--text").trim(),
    role: k.metadata?.role ?? "read",
    company: k.metadata?.company ?? "",
    employee: k.metadata?.employee ?? "",
  }));
}

// Every key of this person, so an old code can never survive an add or a remove.
// The same name in two companies is two people.
const keysOf = (name, company) => users().filter((u) => u.name.toLowerCase() === name.toLowerCase() && u.company.toLowerCase() === company.toLowerCase());
const secretName = (company) => `HERO_API_KEY_${company.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`;

const ROLES = ["read", "write", "admin"];
const args = process.argv.slice(2);
const option = (flag, fallback) => {
  const i = args.indexOf(flag);
  return i >= 0 ? (args.splice(i, 2)[1] ?? "").trim() : fallback;
};
const role = option("--role", "read");
const company = option("--company", "");
const employeeArg = option("--employee", null);
if (!ROLES.includes(role)) {
  console.log(`--role must be one of: ${ROLES.join(", ")}`);
  process.exit(2);
}
const [cmd, ...rest] = args;
const name = rest.join(" ").trim();

if (cmd === "list") {
  console.log(users().map((u) => `${u.company ? `${u.company}: ` : ""}${u.name} (${u.role}${u.employee && u.employee !== u.name ? `, in HERO: ${u.employee}` : ""})`).sort().join("\n") || "(no users)");
} else if (cmd === "add" && name) {
  const old = keysOf(name, company);
  const code = randomBytes(16).toString("base64url");
  const hash = createHash("sha256").update(code).digest("hex");
  const employee = employeeArg ?? name;
  kv("put", `user:${hash}`, name, `--metadata=${JSON.stringify({ name, role, ...(company ? { company } : {}), ...(employee ? { employee } : {}) })}`);
  for (const u of old) kv("delete", u.key);
  console.log(`Access code for ${name}${company ? ` at ${company}` : ""}, role ${role} (shown once, send it privately):\n\n    ${code}\n`);
  if (company) console.log(`The company's HERO key must be on the server as the secret ${secretName(company)}:\n    npx wrangler secret put ${secretName(company)}\n`);
  if (employee) console.log(`In HERO this person is "${employee}" (the status tool says so if no employee of that name exists).`);
  if (old.length) console.log("Their previous code no longer works.");
} else if (cmd === "remove" && name) {
  const old = keysOf(name, company);
  if (!old.length) {
    console.log(`No such user: ${name}`);
    process.exit(1);
  }
  for (const u of old) kv("delete", u.key);
  console.log(`Removed ${name}; their access stops within a minute.`);
} else {
  console.log('usage: npm run user -- add "NAME" [--role read|write|admin] [--company "COMPANY"] [--employee "NAME IN HERO"] | remove "NAME" [--company "COMPANY"] | list');
  process.exit(2);
}
