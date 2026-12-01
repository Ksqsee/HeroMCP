# hero-mcp

An MCP server that lets Claude work in [HERO Software](https://hero-software.de)
(Handwerkersoftware): look things up, write offers and invoices, book time and
payments, upload files, and, for people allowed to, change and delete anything
HERO's API offers. It runs as a Cloudflare Worker (`hero-mcp`, listed in the
mcp-hub), and people connect it in Claude as a connector.

The server (version 4) grew out of two: the domain tools of the earlier hub `hero-mcp`
(`src/domain.ts`, taken over with fixes, see below) and this repository's roles,
generic writes and safeguards.

## Signing in and roles

People connect with **either**

- a **personal access code** (`npm run user -- add …`): Claude then uses the
  company's HERO API key (a Worker secret nobody sees), with the person's role; or
- their **own HERO API key** of the same company (HERO → Einstellungen → API; keys of other
  HERO accounts are refused), as with the earlier
  server: Claude uses that key, with the `write` role. It is kept only inside the
  encrypted grant; regenerating the key in HERO ends the access.

| Role | May |
| --- | --- |
| `read` (default for codes) | look everything up; nothing can be changed |
| `write` | also create and change (the domain write tools and `hero_write`) |
| `admin` | also delete and everything that cannot be undone or leaves HERO (`hero_delete`) |

Reading tools reject any GraphQL that is not a `query` before it leaves the Worker;
`graphql_query` also refuses fields that hand out public file links or tokens, and (below
admin) absences and wages. Fetching files from a URL is admin only, except from the hosts in `UPLOAD_HOSTS` (photos of
web-form requests). Each person is limited to
120 requests a minute.
The generic write tools run exactly one HERO operation per call (the everyday tools combine several). Two operations are blocked for
everyone: `delete_company_account` (deletes the whole HERO account) and
`set_user_password`.

```
Claude (claude.ai / Desktop)  ──HTTPS + OAuth──▶  hero-mcp Worker (login + tools by role)
                                                     │  company key, or the person's own key
                                                     ▼
                                     login.hero-software.de/api/external/v7/graphql
```

## Tools

**Everyday work** (`src/domain.ts`), by area. *Read* tools are for every role, *write* tools for
`write` and `admin`; tools marked *admin* only for `admin`.

| Area | Read | Write |
| --- | --- | --- |
| Start | `status` (role, employees, categories, document types, stages), `dashboard`, `search` | |
| Contacts | `list_customers`, `get_customer` (file: data, projects, open items, files) | `create_customer` (customer or supplier, checked for duplicates), `update_customer` (data, note, address), `create_lead` (customer, project, request text, photos) |
| Projects | `list_projects`, `get_project` (file: documents, open invoices, tasks, appointments, hours, logbook) | `create_project`, `update_project` (name, note, people), `set_project_stage`, `add_logbook_note` |
| Documents | `list_documents` (project, customer, with sums), `get_document` (positions), `list_offers` (follow-up), `download_document` | `create_offer` (catalogue positions by number, or free; net or gross), `copy_offer`, `set_offer_status`, `create_order_confirmation` (or delivery note from an offer), `create_document` (invoice, §13b, delivery note …), `create_partial_invoice`, `create_invoice_from_offer` (full, or final with partials deducted), `create_reminder`, `create_timesheet`, `upload_file` (to project, contact, job; or as document) |
| Jobs | `list_jobs` (status, period, employee), `get_job`, `get_checklists` | `create_job`, `update_job` (status, time, people), `create_checklist` |
| Catalogue | `list_articles`, `list_services` | `create_article`, `update_article`, `create_service`, `update_service` (numbers checked for duplicates) |
| Planning | `get_schedule` (appointments, jobs, absences, holidays, due tasks per day), `find_free_slots`, `list_calendar`, `list_tasks`, `list_time` | `schedule_appointment` (people, resources), `update_appointment` (move, cancel), `add_task`, `update_task`, `log_time` |
| Accounting | `list_open_invoices` (with reminders sent), `get_payment_status`, `list_payments`, `revenue_report` (by month, customer, project), `list_receipts` (by status, with open sum) | `record_payment` (rest, part, Skonto), `create_receipt` |
| *admin* | `list_changes` (who changed what through Claude) | `delete_record` (customer, project, document, article, file, time entry, receipt, appointment, task; with checks), `cancel_invoice`, `approve_receipt` |

Documents get the company's own standard texts for their type (salutation, introduction, closing
text with payment terms), as when created in HERO itself. Offers and documents take
`prices_are_gross` (the gross total is then exact to the cent, or the answer says why it cannot
be). Appointments, jobs, times and tasks take an employee by name, or `ich` when the access code
names the person's HERO employee. All times in answers are German local time. The server tells
every model the house rules for its role (`INSTRUCTIONS` in `src/tools.ts`); the guide for
colleagues is [`docs/ANLEITUNG.md`](docs/ANLEITUNG.md).

**No duplicates.** The same request twice (a retry after a timeout, a second "mach die Rechnung")
does not create a second record: a second invoice for the same offer, the same payment on the same
day, an overlapping time entry of the same person, the same appointment, task, project, customer or
offer are refused with what already exists; `confirm_duplicate: true` overrides after the person
confirmed. A payment above the open amount, on a cancelled invoice or on something that is not an
invoice is refused. A copy (invoice from offer, Stornorechnung) carries the discount and is checked
against the source's amount.

**Everything else:**

| Tool | What it does |
| --- | --- |
| `status` | The HERO connection, company, who is signed in and what they may do, plus the names of employees, appointment categories and document types |
| `list_projects` | Projects with customer, address, trade and status (`search`, `customer_id`), newest first |
| `list_services` | Services (Leistungen) with description and price |
| `describe_schema` | HERO's data model; with an operation's name (e.g. `create_contact`) every input field |
| `graphql_query` | Any read-only GraphQL query |
| `hero_write` | *write:* the HERO create/change operations on an allowlist (`WRITE_OK` in `src/tools.ts`): contacts, projects, documents, appointments, tasks, times, jobs, articles, receipts |
| `hero_delete` | *admin:* everything else, including whatever HERO adds to its API later: deleting and soft deletes, e-mail, exports, webhooks, share links, status transitions, approvals, signatures, payments, bank data of contacts, e-mail templates, wages, logins, company data and the account's set-up (project types, custom fields, folders); also submitting a time entry (it can never be changed afterwards) and emptying a list of assigned people |

Writes through `hero_write`/`hero_delete` are checked against HERO's schema before
they are sent (misspelt field, missing required argument → clear message). Known
HERO pitfalls are explained before anything is sent: publishing a document without
`set_recipient`, a service price without `is_fixed_net_price`, job status codes HERO
would store as "unknown". Where HERO quietly ignores a delete (services),
the tool says so. When HERO fails on a single field of an answer, the write still
counts as done (it happened) and the answer carries a warning, so Claude does not
try again and create a duplicate. Lists hide deleted
entries unless an admin passes `arguments: { show_deleted: true }`. Every write is logged with the person's
name (`list_changes`), never the data. Numbers sent as text (`"7023369"`, `"19,90"`)
are accepted everywhere.

### Fixed when the domain tools were taken over

These were wrong in the earlier server, found by running every tool against HERO:

- `dashboard`, `list_open_invoices`, `list_calendar`, `list_jobs`, `list_receipts`
  failed: HERO no longer accepts `orderBy: "date desc"`; now `last: N, orderBy: "date"`.
- Open amounts were net minus gross payments: a paid invoice showed −19 %, open ones
  19 % too little. Now gross (`value + vat`), with `netto` alongside.
- `create_invoice_from_offer` / `create_document "rechnung"` could create a
  **Stornorechnung**, and offers could become **Wartungsangebote**: document types were
  picked by a name containing the word. Now by HERO's `base_type`.
- Invoices of deleted document types and invoices HERO marks as paid were counted
  wrongly in open items.
- `upload_file` / `attach_pdf` failed: HERO now files lead uploads as documents.
- `schedule_appointment` filed appointments without a category under whichever came
  first ("Schlechtwetter"); it now asks for one. `§13b` invoices default to 0 % VAT.

Answers stay small: empty fields are left out, HTML texts become plain text, and
an answer longer than 60,000 characters (what Claude accepts from a tool) loses
whole items from the end and says where to continue, so it is always valid
JSON. HERO's signed public file links (`temporary_url`, valid for about a year)
are left out; `download_document` hands out a link that opens without a login for a limited time (an hour at most for the read role). `graphql_query`
returns exactly what HERO sends.

## Access

HERO gives out **one API key per company**, and that key can do everything. The key
therefore only exists as a Worker secret, and colleagues never see it; what each
person may do is set by their role, which is checked on every request. Each
colleague signs in with a **personal access code** instead (or their own HERO key,
see above):

- Codes are stored only as SHA-256 hashes in Workers KV.
- Removing a person stops their access within about a minute, even for sessions
  that are already open.
- Only Claude's own callback addresses can complete a sign-in, so a look-alike app
  cannot phish a code.
- Sign-in attempts, client registrations and login-page opens are rate-limited
  per IP address, so nobody can guess codes or fill the Worker's storage.
- The API key is only ever sent to `HERO_URL`, never along a redirect, and logs
  hold only HTTP status codes, never HERO's answers.

## Deploy

You need Node 22 and a Cloudflare account. You also need a HERO API key, which you
can request from HERO support.

```bash
npm install
npx wrangler login
# wrangler.jsonc holds the deployed Worker's settings. For another Cloudflare account:
npx wrangler kv namespace create OAUTH_KV     # paste the id into wrangler.jsonc
# set PUBLIC_URL to where the Worker will run (without /mcp),
# and make the two ratelimits namespace_ids unique in that account
npx wrangler secret put HERO_API_KEY          # paste the HERO API key
npm run deploy
```

Then, in Claude (Team/Enterprise: organization settings → **Connectors**), add a
custom connector with the URL `https://<your-worker>/mcp`. Each colleague clicks
**Connect** and enters their access code or HERO key. `GET /tools.json` is the
public tool catalog the mcp-hub overview reads; `GET /` explains how to connect.

## Managing colleagues

```
npm run user -- add "Anna Muster" --role write --employee "Anna Muster"
npm run user -- add "Chef" --role admin
npm run user -- list
npm run user -- remove "Anna Muster"
```

`add` prints the access code once; send it privately. `--role` is `read` (default), `write` or
`admin`. `--employee` is the person's name in HERO (default: the name itself): "ich" and "meine
Termine" then mean them, and new appointments, jobs and time entries go to their name. Adding a
person again gives them a new code and ends the old one; `remove` ends the access within a minute.

**Several companies on one server (optional).** Usually each company runs its own Worker with its
own `HERO_API_KEY`. One Worker can also serve several: give a code a company
(`--company "Werner Bau"`) and put that company's HERO key on the Worker as the secret
`HERO_API_KEY_WERNER_BAU` (`npx wrangler secret put HERO_API_KEY_WERNER_BAU`). A code only ever
uses its own company's key, and the change log is kept per company.

## Development

```bash
npm run check   # typecheck
npm test        # Worker tests against an in-memory fake of HERO's GraphQL API
```

## What works: the capability check

[`docs/CAPABILITIES.md`](docs/CAPABILITIES.md) lists every HERO read query and write
operation and every MCP tool, each run against the HERO test account through the
MCP server itself: ✅ works, ⛔ HERO refuses (with HERO's own message as evidence),
🛑 blocked here on purpose, ⏭ not run (and why). What only HERO can answer is in
[`docs/HERO-SUPPORT.md`](docs/HERO-SUPPORT.md), ready to send.

```bash
HERO_API_KEY=... HERO_TEST_ACCOUNT="<company name>" npm run capabilities   # everything: creates, changes, deletes test data
HERO_API_KEY=... npm run capabilities -- --reads   # read side only, changes nothing
HERO_API_KEY=... npm run capabilities -- --with-mails  # also what sends e-mail (exports, send_mail)
```

Only ever run the full check against a **test account**. Every project a run creates
is deleted again at its end. The report contains only
the shape of each answer, and refuses to be written if anything in it looks like
personal data.

## When HERO changes its API

HERO publishes no API changelog, but changes the API often (for example the
receipts query is being replaced by `Receipt_Receipts`, and a new global search
is announced but not yet live). `schema/hero-schema.txt` holds the schema this
MCP was last checked against, one line per field.

```bash
HERO_API_KEY=... npm run schema-check              # lists new queries, additions, removals
HERO_API_KEY=... npm run schema-check -- --update  # after reviewing: accept and commit
```

The **HERO schema check** workflow runs this every Monday, together with the read side
of the capability check. Add the repository secret `HERO_API_KEY` of the test account
(Settings → Secrets and variables → Actions). When the schema changed or something
that worked no longer does, the run fails, GitHub e-mails you, and the run summary
lists what. Neither check changes anything in HERO.

## Good to know

- Projects are deleted the way HERO does it: `hero_delete` with `update_project_match`
  and `is_deleted: true` moves the project to its archiving status ("Archiviert"); it
  leaves the lists and can be restored with a normal status. Published invoices cannot
  be deleted, only cancelled (`cancel_invoice`). Services cannot be deleted via the API.
- Files go to HERO's REST upload (`/app/v8/FileUploads/upload`), which is not in HERO's
  public docs.
- HERO says what exactly is wrong in `extensions.validation` of an error; the tools pass
  that on (e.g. which field a receipt still needs before it can be approved).
- `send_mail` needs a working mail login in the HERO account (in the test account it
  fails with "Benutzername oder Passwort falsch").
- Everything Claude reads from HERO is sent to Anthropic. Whoever signs in sees
  everything the company's API key can read.
- The field names are taken from HERO's
  [GraphQL guide](https://hero-software.de/api-doku/graphql-guide). If HERO
  renames something, the list tools skip the missing fields instead of failing.
  `describe_schema` and `graphql_query` always show the live model.

## Abnahmetests

```bash
HERO_API_KEY=… HERO_EMPLOYEE="Vorname Nachname" npm run abnahme
```

Spielt 34 Fälle im HERO-Testbetrieb durch (falsches Geld, Sperren, Dubletten) und gibt Soll und Ist
aus. Legt eigene Daten "TEST-AUTO-…" an und räumt sie wieder weg; Rechnungen werden storniert.
Nur gegen einen Testbetrieb laufen lassen.
