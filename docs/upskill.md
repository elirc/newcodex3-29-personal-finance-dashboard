# Personal Finance Dashboard Upskill Lab

This guide turns the finance dashboard into a training lab for messy-data ingestion: parsing money and dates, fingerprints and idempotent imports, rules engines, LLM boundaries, budgets, and reports. It is written for a junior engineer working toward mid-level ownership: every claim points at a line you can open, and every exercise has a **Check** you can run or grep.

## Contents

1. [Before You Start](#before-you-start)
2. [System Map](#system-map)
3. [The Request Lifecycle](#the-request-lifecycle)
4. [Endpoint Catalog](#endpoint-catalog)
5. [Feature Traces](#feature-traces)
6. [Concept Chapters](#concept-chapters)
7. [Senior Review Findings](#senior-review-findings)
8. [Debugging Scenarios](#debugging-scenarios)
9. [Exercise Ladder](#exercise-ladder)
10. [Compared With The .NET Twin](#compared-with-the-net-twin)
11. [Interview Prep From This Code](#interview-prep-from-this-code)
12. [Verification Notes](#verification-notes)

## Before You Start

This repo is a standalone copy of `apps/29-personal-finance-dashboard` from the monorepo [elirc/newcodex3](https://github.com/elirc/newcodex3). It needs:

- `@learning/shared` ([packages/shared](https://github.com/elirc/newcodex3/tree/main/packages/shared)): `asyncRoute`, `errorHandler` ([http.ts](https://github.com/elirc/newcodex3/blob/main/packages/shared/src/http.ts)), `requireAuth`, `SessionUser` ([rbac.ts](https://github.com/elirc/newcodex3/blob/main/packages/shared/src/rbac.ts)), `ValidationError` ([errors.ts](https://github.com/elirc/newcodex3/blob/main/packages/shared/src/errors.ts)).
- `../../../tsconfig.base.json` and the monorepo root `package.json`.
- PostgreSQL (`DATABASE_URL`); optional `LLM_API_URL` and `LLM_API_KEY` ([llm/categorize.ts L2-L5](../server/src/llm/categorize.ts#L2-L5)); `RESEND_API_KEY` and `EMAIL_FROM` for reports ([reports/service.ts L7](../server/src/reports/service.ts#L7), [L24](../server/src/reports/service.ts#L24)).

There are no tests and no migrations.

**Inferred commands (not run; from the newcodex3 root):**

| Goal | Command |
| --- | --- |
| Install | `npm install` |
| Run API (port 4029 unless `PORT`, [index.ts L22](../server/src/index.ts#L22)) | `npm run dev -w @learning/personal-finance-dashboard-server` |
| Run UI | `npm run dev -w @learning/personal-finance-dashboard-client` |
| Seed (destructive) | `npm run seed -w @learning/personal-finance-dashboard-server` |

`normalizeRow`, `centsFromDecimal`, and `categorizeByRules` are pure (they only need `node:crypto` and an error class), so most exercises run them directly. `csv-parse` is not installed, so exercises feed `normalizeRow` already-parsed row objects.

## System Map

```text
client/src/App.tsx             3 static transactions, income/spending/net cards, unwired AI checkbox

server/src/index.ts            helmet, cors, json(5mb), header-based demo user, errorHandler
  -> imports/routes.ts         POST /api/imports
     -> imports/service.ts     account check, parse all rows, load rules, per-row: dedupe -> rules -> (LLM) -> insert
        -> imports/normalizers.ts   csv-parse, normalizeRow, centsFromDecimal, fingerprint
        -> rules/engine.ts          categorizeByRules (substring, first match)
        -> llm/categorize.ts        fetch(LLM_API_URL), allowlisted answer
  -> budgets/routes.ts         PUT budget, GET alerts
     -> budgets/service.ts     upsertBudget, getBudgetAlerts (one aggregate per budget)
  -> reports/routes.ts         GET monthly, POST monthly/send
     -> reports/service.ts     getMonthlySummary (+ alerts), sendMonthlyReport (Resend)
```

File inventory (`wc -l`):

| File | Lines | Role |
| --- | --- | --- |
| [server/src/index.ts](../server/src/index.ts) | 22 | Wiring and demo identity |
| [server/src/imports/routes.ts](../server/src/imports/routes.ts) | 18 | Import route |
| [server/src/imports/service.ts](../server/src/imports/service.ts) | 43 | Import orchestration |
| [server/src/imports/normalizers.ts](../server/src/imports/normalizers.ts) | 49 | Parsing and normalization |
| [server/src/rules/engine.ts](../server/src/rules/engine.ts) | 10 | Rule matching |
| [server/src/llm/categorize.ts](../server/src/llm/categorize.ts) | 16 | LLM boundary |
| [server/src/budgets/routes.ts](../server/src/budgets/routes.ts) | 18 | Budget routes |
| [server/src/budgets/service.ts](../server/src/budgets/service.ts) | 28 | Budgets and alerts |
| [server/src/reports/routes.ts](../server/src/reports/routes.ts) | 18 | Report routes |
| [server/src/reports/service.ts](../server/src/reports/service.ts) | 29 | Summary and email |
| [server/prisma/schema.prisma](../server/prisma/schema.prisma) | 87 | 6 models |
| [server/prisma/seed.ts](../server/prisma/seed.ts) | 25 | User, account, 2 rules, 1 budget, 1 transaction |
| [client/src/App.tsx](../client/src/App.tsx) | 41 | Dashboard mock |

## The Request Lifecycle

[index.ts](../server/src/index.ts): `helmet()` ([L10](../server/src/index.ts#L10)), CORS ([L11](../server/src/index.ts#L11)), `express.json({ limit: "5mb" })` ([L12](../server/src/index.ts#L12)), which is the effective cap on CSV size because the file travels as a JSON string, the demo identity ([L13-L16](../server/src/index.ts#L13-L16)) with **both** `id` and `email` taken from headers, three routers ([L18-L20](../server/src/index.ts#L18-L20)), and `errorHandler` ([L21](../server/src/index.ts#L21)).

The email header matters here more than elsewhere: the monthly report is sent to `actor.email` (Finding 2).

### Error to status mapping

| Error | Thrown at | Status |
| --- | --- | --- |
| Row missing date, description, or amount | [normalizers.ts L35](../server/src/imports/normalizers.ts#L35) | 400 with the row in `meta` |
| Row date unparseable | [normalizers.ts L38](../server/src/imports/normalizers.ts#L38) | 400 |
| Account not found or not yours | [imports/service.ts L11](../server/src/imports/service.ts#L11) | **500** (plain `Error`) |
| Malformed CSV (for example an unclosed quote) | `csv-parse` | **500** |
| Amount that parses to `NaN` (for example `(12.34)`) | Prisma rejects `NaN` for an `Int` at insert | **500**, after earlier rows were inserted |
| Two concurrent imports of the same row | Prisma `P2002` on the fingerprint | **500** |
| zod failures (missing `month`, bad format name) | 5 `.parse` calls in the route files | **500** |
| Month string like `2026-7` | `new Date("2026-7-01T00:00:00Z")` is `Invalid Date`; the Prisma query fails | **500** |

## Endpoint Catalog

All `requireAuth` (always satisfied by the demo middleware).

| Method + path | Lines | Validation | Service |
| --- | --- | --- | --- |
| `POST /api/imports` | [imports/routes.ts L8-L16](../server/src/imports/routes.ts#L8-L16) | `accountId`, `format` enum, `csv` string, optional `useAiAssist` | `importTransactions` |
| `PUT /api/budgets` | [budgets/routes.ts L8-L11](../server/src/budgets/routes.ts#L8-L11) | `month`, `category` strings, positive int limit | `upsertBudget` |
| `GET /api/budgets/alerts?month=` | [L13-L16](../server/src/budgets/routes.ts#L13-L16) | string | `getBudgetAlerts` |
| `GET /api/reports/monthly?month=` | [reports/routes.ts L8-L11](../server/src/reports/routes.ts#L8-L11) | string | `getMonthlySummary` |
| `POST /api/reports/monthly/send` | [L13-L16](../server/src/reports/routes.ts#L13-L16) | string `month` in the body | `sendMonthlyReport` |

Not present: list transactions, re-categorize, CRUD for rules or accounts, net-worth snapshots.

## Feature Traces

### Trace 1: Import a CSV

`POST /api/imports` with `{ "accountId": "<checking>", "format": "chase", "csv": "Transaction Date,Description,Amount\n2026-07-03,BLUE BOTTLE,-4.50\n...", "useAiAssist": true }`:

1. zod ([imports/routes.ts L9-L14](../server/src/imports/routes.ts#L9-L14)).
2. Account must belong to the actor ([imports/service.ts L10](../server/src/imports/service.ts#L10)); otherwise a plain `Error` (500, [L11](../server/src/imports/service.ts#L11)).
3. **Parse every row first** ([L12](../server/src/imports/service.ts#L12)): `csv-parse` with `columns: true, skip_empty_lines: true, trim: true` ([normalizers.ts L27](../server/src/imports/normalizers.ts#L27)), then `normalizeRow` per row. A missing field or unparseable date anywhere aborts the import before any write, which is the right order.
4. Load the user's rules ordered by `priority` ascending ([L13](../server/src/imports/service.ts#L13)) and build the allowed category list: rule categories plus seven defaults ([L14](../server/src/imports/service.ts#L14)).
5. For each row, sequentially ([L18-L40](../server/src/imports/service.ts#L18-L40)):
   - look up `(userId, fingerprint)`; if present, `skipped += 1` ([L19-L23](../server/src/imports/service.ts#L19-L23));
   - try rules ([L24](../server/src/imports/service.ts#L24)); only if no rule matched **and** AI assist was requested, call the LLM ([L25](../server/src/imports/service.ts#L25));
   - insert with `category = rule ?? ai ?? "Other"` and the raw row as JSON ([L26-L38](../server/src/imports/service.ts#L26-L38)).
6. Return `{ inserted, skipped }`.

There is no transaction around the loop. If row 40 fails at insert, rows 1 to 39 stay; re-running the same file skips them by fingerprint and continues, so the import is **resumable**, a good property that comes from the fingerprint, not from a transaction.

### Trace 2: Normalizing one row

`normalizeRow(row, format)` ([normalizers.ts L31-L49](../server/src/imports/normalizers.ts#L31-L49)):

| Field | `chase` | `amex` | `generic` |
| --- | --- | --- | --- |
| Date | `Transaction Date`, else `Date` | `Date` | `Transaction Date`, else `Date` |
| Description | `Description` only | `Description`, else `Merchant` | `Description`, else `Merchant` |
| Amount | `Amount` only | `Amount`, else `Transaction Amount` | `Amount`, else `Transaction Amount` |

Then: `new Date(date)` ([L37](../server/src/imports/normalizers.ts#L37)); `centsFromDecimal(amount)` ([L39](../server/src/imports/normalizers.ts#L39), [L15-L20](../server/src/imports/normalizers.ts#L15-L20)); `normalizedName` = upper case, drop everything except `A-Z`, `0-9`, and space, collapse spaces, trim ([L40](../server/src/imports/normalizers.ts#L40)); fingerprint = SHA-256 of `YYYY-MM-DD|normalizedName|amountCents` ([L46](../server/src/imports/normalizers.ts#L46), [L22-L24](../server/src/imports/normalizers.ts#L22-L24)).

Note what the normalizer does **not** do: flip signs per bank. Every format is assumed to use "negative means money out". Some card issuers export charges as positive numbers **(verify against a current export from each bank you support)**; for such a file, spending would be recorded as income.

### Trace 3: Budget alerts

`GET /api/budgets/alerts?month=2026-07` ([budgets/service.ts L14-L28](../server/src/budgets/service.ts#L14-L28)): load the month's budgets, compute `[2026-07-01T00:00Z, 2026-08-01T00:00Z)` with `setUTCMonth` ([L16-L18](../server/src/budgets/service.ts#L16-L18)), then for each budget **in parallel** run an `aggregate` summing negative amounts in that category and window ([L20-L24](../server/src/budgets/service.ts#L20-L24)). `overBudget` is `spent > limit` ([L26](../server/src/budgets/service.ts#L26)). With the seed (Netflix -22.99 in Entertainment, budget 75.00), the alert is `{ category: "Entertainment", limitCents: 7500, spentCents: 2299, overBudget: false }`.

Refunds (positive amounts in a spending category) are excluded by `amountCents: { lt: 0 }`, so a returned purchase still counts fully against the budget.

### Trace 4: Monthly report

`GET /api/reports/monthly?month=2026-07` ([reports/service.ts L9-L19](../server/src/reports/service.ts#L9-L19)) loads all of the month's transactions, sums positives as income and negatives as spending, groups spending by category, and embeds the budget alerts. `POST /monthly/send` ([L21-L29](../server/src/reports/service.ts#L21-L29)) emails `<pre>` + the JSON summary to `actor.email` and returns Resend's response object to the client.

### Trace 5: The LLM boundary

`suggestCategoryWithLlm` ([llm/categorize.ts L1-L16](../server/src/llm/categorize.ts#L1-L16)) returns `null` when no URL is configured ([L2](../server/src/llm/categorize.ts#L2)), when the HTTP status is not OK ([L13](../server/src/llm/categorize.ts#L13)), or when the model answers with a category outside `allowedCategories` ([L15](../server/src/llm/categorize.ts#L15)). That last check is the important design choice: the model can only choose from a closed list, so a hallucinated or injected answer cannot create new categories. What it lacks: a timeout (a hung endpoint hangs the import), error handling for network failures or invalid JSON (both throw and fail the import with a 500), and any record of which categories came from the model.

## Concept Chapters

### 1. Parsing money from strings

`centsFromDecimal` ([normalizers.ts L15-L20](../server/src/imports/normalizers.ts#L15-L20)) avoids floating point by splitting on `.` and combining integers, which is the right instinct (`0.1 + 0.2` problems never appear). Its behaviour on real-world inputs, all verified with `node --test`:

| Input | Result | Comment |
| --- | --- | --- |
| `-22.99` | -2299 | |
| `$1,234.5` | 123450 | `$` and `,` stripped, one-digit cents padded |
| `12.` | 1200 | empty cents padded |
| `.5` | 50 | `Number("")` is 0 |
| `$-5.00` | -500 | |
| `1.239` | 123 | third decimal **truncated**, not rounded |
| `1e3` | 100000 | exponent accepted by `Number` |
| `(12.34)` | `NaN` | accounting-style negatives not supported |
| `−12.00` (Unicode minus) | `NaN` | |
| `12-` | 1200 | trailing minus ignored, sign lost |

A robust parser validates the whole string with a regular expression first (for example `^-?\$?\d{1,3}(,\d{3})*(\.\d{1,2})?$` plus a parenthesized variant) and rejects everything else with a row-level `ValidationError`, instead of letting `NaN` reach the database.

### 2. Fingerprints: what makes two rows "the same"?

Idempotent import needs a key that is identical when the *same* bank row is imported twice and different for *different* rows. This app uses `date|normalizedName|amountCents` ([normalizers.ts L46](../server/src/imports/normalizers.ts#L46)), unique per user ([schema.prisma L49](../server/prisma/schema.prisma#L49)). Consequences:

- **Good:** re-importing an overlapping statement skips the overlap; differences in case and punctuation (`Blue Bottle` vs `BLUE BOTTLE`) do not create duplicates.
- **Bad:** two genuine identical purchases on the same day (two $4.50 coffees) share a fingerprint, so the second is silently skipped (verified). The fingerprint also ignores `accountId`, so the same charge on two different cards on the same day collides too.
- **Fragile:** any change to normalization (say, keeping `.` in names) changes every future fingerprint, and old rows no longer match.

Better keys, in order of preference: the bank's own transaction id if the export has one; otherwise the tuple plus `accountId` plus an **occurrence index** (the nth identical tuple within the file), so re-importing the same file reproduces the same indexes.

### 3. Dates without zones

`new Date("2026-07-01")` is parsed as **UTC midnight**, but `new Date("07/01/2026")` is parsed in the **server's local time zone** (verified by switching `process.env.TZ` inside Node). With the server in `Asia/Tokyo`, the slash format becomes `2026-06-30T15:00:00.000Z`: the fingerprint date ([L46](../server/src/imports/normalizers.ts#L46)) says June 30, and the budget window, which is computed in UTC ([budgets/service.ts L16-L18](../server/src/budgets/service.ts#L16-L18)), counts the purchase in June. Bank exports commonly use slash dates. Parse each format explicitly into a calendar date (`YYYY-MM-DD`) and store it as a date, not an instant.

### 4. Rules engines: order and matching

`categorizeByRules` ([rules/engine.ts L6-L10](../server/src/rules/engine.ts#L6-L10)) returns the first rule, in the order given, whose upper-cased pattern is a substring of the normalized name. The order comes from `orderBy: { priority: "asc" }` ([imports/service.ts L13](../server/src/imports/service.ts#L13)); equal priorities have no defined order (both seed rules are priority 10, [seed.ts L16-L17](../server/prisma/seed.ts#L16-L17)). Two matching pitfalls, verified:

- **Patterns are matched against the normalized name**, which has punctuation removed. A rule `NETFLIX.COM` can never match, because the normalizer turns `NETFLIX.COM` into `NETFLIXCOM` (the dot is removed without inserting a space).
- **Substring matching over-matches**: `PAY` matches `PAYPAL INST XFER` as well as `PAYROLL`.

Rules run only at import; there is no way to re-run them on existing transactions after adding a rule.

### 5. Putting an LLM behind a hard boundary

The LLM call ([llm/categorize.ts](../server/src/llm/categorize.ts)) shows three good patterns: server-side only (the key never reaches the browser), rules first so the model is the fallback, and a closed output vocabulary. A production version would add a timeout with `AbortSignal.timeout(ms)`, batch rows into one request instead of one call per uncategorized row ([imports/service.ts L25](../server/src/imports/service.ts#L25)), store `categorySource: "rule" | "ai" | "default"` and a confidence so users can review AI choices, and consider what transaction descriptions reveal before sending them to a third party.

## Senior Review Findings

**1. Identical genuine transactions are silently dropped.** Concept 2. Two $4.50 purchases at the same merchant on the same day produce one row and `skipped: 1`. Verified. *Fix:* bank transaction ids, or account id plus an occurrence index in the fingerprint.

**2. The monthly report goes to a header-supplied address.** [reports/service.ts L25](../server/src/reports/service.ts#L25) sends to `actor.email`, which is `x-user-email` ([index.ts L14](../server/src/index.ts#L14)). Combined with `x-user-id`, any caller can email any user's financial summary to any address. *Fix:* load the recipient from the `User` row; authenticate properly.

**3. `NaN` amounts cause partial imports.** `centsFromDecimal("(12.34)")` is `NaN` (verified); validation does not catch it, and the insert fails mid-loop with earlier rows already written. *Fix:* validate amounts in `normalizeRow` and throw `ValidationError` during the parse-everything phase.

**4. Slash dates shift with the server's time zone.** Concept 3. Verified by setting `process.env.TZ = "Asia/Tokyo"`. *Fix:* explicit per-format date parsing to calendar dates.

**5. No per-bank sign convention.** Trace 2: all formats assume negative means spending. *Fix:* a per-format `sign` (and column) mapping, validated with a sample file per bank.

**6. Rule patterns can be unmatchable or too broad.** Concept 4: `NETFLIX.COM` never matches; `PAY` matches `PAYPAL`. *Fix:* normalize patterns with the same function as names; offer word-boundary or "starts with" matching; show which rule matched.

**7. "Account not found" is a 500.** [imports/service.ts L11](../server/src/imports/service.ts#L11) throws a plain `Error`. *Fix:* `NotFoundError("Account")`.

**8. Unvalidated month strings become 500s.** `month` is `z.string()` ([budgets/routes.ts L9](../server/src/budgets/routes.ts#L9), [L14](../server/src/budgets/routes.ts#L14), [reports/routes.ts L9](../server/src/reports/routes.ts#L9), [L14](../server/src/reports/routes.ts#L14)); `2026-7` and `2026-13` produce `Invalid Date` (verified), and budgets can be stored for months that do not exist. *Fix:* `z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)`.

**9. The LLM call has no timeout and no failure isolation.** [llm/categorize.ts L3-L12](../server/src/llm/categorize.ts#L3-L12). A slow endpoint stalls the import; a network error or non-JSON body fails it. *Fix:* `AbortSignal.timeout`, try/catch returning `null`, batching.

**10. Concurrent imports race on the fingerprint.** Check-then-insert ([imports/service.ts L19-L26](../server/src/imports/service.ts#L19-L26)): two concurrent imports of the same file both see "not existing" and one fails on the unique constraint with a 500. *Fix:* `createMany({ skipDuplicates: true })` (PostgreSQL `ON CONFLICT DO NOTHING`) and count inserted rows from its result.

**11. Refunds do not reduce budget spending, and currencies are mixed.** Alerts and summaries only sum negatives per category ([budgets/service.ts L22](../server/src/budgets/service.ts#L22)); `Account.currency` ([schema.prisma L28](../server/prisma/schema.prisma#L28)) is never read. Transfers between the user's own accounts count as both income and spending. *Fix:* net refunds within a category; group by currency; a transfer category excluded from totals.

**12. Net-worth snapshots are modelled but unused.** `grep -rni networth server/src` prints nothing. The README's net-worth feature exists only in the schema.

**13. The seed disagrees with the normalizer.** The seeded Netflix row has `normalizedName: "NETFLIX COM"` and `sourceFingerprint: "seed-netflix"` ([seed.ts L21](../server/prisma/seed.ts#L21)), while importing the same transaction produces `NETFLIXCOM` and a SHA-256 fingerprint, so a re-import would duplicate it. Verified the normalizer output. *Fix:* build seed rows by calling `normalizeRow`.

**14. Raw rows are stored indefinitely.** `raw: row` ([imports/service.ts L36](../server/src/imports/service.ts#L36)) keeps every original CSV column, which for some banks includes account or card number fragments. *Fix:* store an allowlist of columns or a hash of the raw row.

**15. Validation failures are 500s.** Five zod `.parse` calls in the route files. *Fix:* map `ZodError` to 400.

## Debugging Scenarios

**"I bought two coffees but only one shows up."** Same date, merchant, and amount produce the same fingerprint (Finding 1). The import response's `skipped` count includes it.

**"Re-importing last month's file duplicated a Netflix charge."** The seeded row's fingerprint is not a hash (Finding 13), or normalization changed since the first import (Concept 2).

**"July's budget shows a charge from August 1st."** Or the reverse: slash-format dates parsed in the server's zone, compared with UTC month windows (Finding 4).

**"My rule for NETFLIX.COM never fires."** Patterns are matched against normalized names without punctuation (Finding 6).

**"Imports sometimes take minutes."** AI assist is on and the LLM endpoint is slow; one request per uncategorized row, no timeout (Finding 9).

**"The import failed with 500 but half the rows are there."** A row produced `NaN` cents and failed at insert (Finding 3). Fix the row and re-run; fingerprints skip what already exists.

**"Card spending shows up as income."** The bank exports charges as positive numbers (Finding 5).

## Exercise Ladder

### Level 1: Read and locate

**Exercise 1: Every thrown error.**
**Check:** `grep -rn "throw new" server/src` prints 3 lines: two `ValidationError`s in `normalizers.ts` (35, 38) and the plain `Error` in `imports/service.ts:11`.

**Exercise 2: The unused model.**
**Check:** `grep -rni "networth" server/src` prints nothing.

**Exercise 3: Where the recipient comes from.**
**Check:** `grep -n "to:" server/src/reports/service.ts` prints line 25 (`actor.email`); `grep -n "x-user-email" server/src/index.ts` prints line 14.

### Level 2: Run the pure logic

Create `finance.test.mjs` with the normalizer (types removed):

```js
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
class ValidationError extends Error { constructor(m, meta) { super(m); this.meta = meta; } }

// imports/normalizers.ts L15-L49
function centsFromDecimal(value) {
  const cleaned = value.replace(/[$,]/g, "").trim();
  const sign = cleaned.startsWith("-") ? -1 : 1;
  const [dollars, cents = "00"] = cleaned.replace("-", "").split(".");
  return sign * (Number(dollars) * 100 + Number(cents.padEnd(2, "0").slice(0, 2)));
}
const fingerprint = (parts) => crypto.createHash("sha256").update(parts.join("|")).digest("hex");
function normalizeRow(row, format) {
  const date = format === "amex" ? row.Date : row["Transaction Date"] ?? row.Date;
  const description = format === "chase" ? row.Description : row.Description ?? row.Merchant;
  const amount = format === "chase" ? row.Amount : row.Amount ?? row["Transaction Amount"];
  if (!date || !description || !amount) throw new ValidationError("CSV row is missing required fields", { row });
  const postedAt = new Date(date);
  if (Number.isNaN(postedAt.getTime())) throw new ValidationError("CSV row has invalid date", { date });
  const amountCents = centsFromDecimal(amount);
  const normalizedName = description.toUpperCase().replace(/[^A-Z0-9 ]/g, "").replace(/\s+/g, " ").trim();
  return { postedAt, description, normalizedName, amountCents,
    fingerprint: fingerprint([postedAt.toISOString().slice(0, 10), normalizedName, String(amountCents)]), raw: row };
}
// rules/engine.ts L6-L10
function categorizeByRules(normalizedName, rules) {
  const upper = normalizedName.toUpperCase();
  const match = rules.find((rule) => upper.includes(rule.pattern.toUpperCase()));
  return match?.category ?? null;
}
```

**Exercise 4: The money table.** Goal: reproduce Concept 1.
**Check:** assert every row of the table: `-22.99` gives -2299, `$1,234.5` gives 123450, `1.239` gives 123, `1e3` gives 100000, and `Number.isNaN(centsFromDecimal("(12.34)"))`.

**Exercise 5: Column mapping per format.**
**Check:** `normalizeRow({ "Transaction Date": "2026-07-01", Merchant: "X", Amount: "-1" }, "chase")` throws `/missing/` (chase never falls back to `Merchant`), while `normalizeRow({ Date: "2026-07-01", Merchant: "X", "Transaction Amount": "-1" }, "generic").amountCents === -100`.

**Exercise 6: Normalized names vs rules.**
**Check:** `normalizeRow({ "Transaction Date": "2026-07-01", Description: "NETFLIX.COM", Amount: "-22.99" }, "chase").normalizedName === "NETFLIXCOM"`; `categorizeByRules("NETFLIXCOM", [{ pattern: "NETFLIX.COM", category: "E" }]) === null`; `categorizeByRules("PAYPAL INST XFER", [{ pattern: "PAY", category: "Income" }]) === "Income"`.

### Level 3: Reproduce and fix findings

**Exercise 7: Two coffees.** Goal: reproduce Finding 1.
**Check:** rows `{ "Transaction Date": "2026-07-03", Description: "BLUE BOTTLE", Amount: "-4.50" }` and the same with `Description: "Blue Bottle"` produce equal fingerprints. Then write `fingerprintsForFile(rows, accountId)` that appends an occurrence index per identical tuple and assert two identical rows get different fingerprints, while running it twice on the same file gives the same list.

**Exercise 8: Time-zone drift.** Goal: reproduce Finding 4.
**Check:** in a script that sets `process.env.TZ = "Asia/Tokyo"` before creating any `Date`, `new Date("07/01/2026").toISOString()` is `"2026-06-30T15:00:00.000Z"` and `new Date("2026-07-01").toISOString()` is `"2026-07-01T00:00:00.000Z"`. Write `parseUsDate("07/01/2026")` returning the string `"2026-07-01"` without using `Date` at all.

**Exercise 9: A strict money parser.** **Check:** your `parseCents` returns -1234 for `(12.34)`, -2299 for `-22.99`, 123450 for `$1,234.50`, and throws for `1.239`, `1e3`, `12-`, and `abc`.

**Exercise 10: Month validation.** **Check:** `Number.isNaN(new Date("2026-7-01T00:00:00Z").getTime())` is `true` (the bug), and your regex `^\d{4}-(0[1-9]|1[0-2])$` accepts `2026-07` and `2026-12` and rejects `2026-7`, `2026-13`, and `2026-00`. Also confirm December rolls over: setting `setUTCMonth(+1)` on `2026-12-01T00:00:00Z` gives `2027-01-01T00:00:00.000Z`.

**Exercise 11: LLM with a timeout.** **Check:** your wrapper passes `signal: AbortSignal.timeout(2000)` to `fetch`, catches any thrown error and returns `null`, and still enforces the allowlist; test it against a local `http.createServer` that never responds, asserting it resolves to `null` within about 2 seconds.

### Level 4: Design on paper (no source edits)

**Exercise 12: Bulk insert.** **Check:** your rewrite of the loop computes categories for all rows, calls `createMany({ data, skipDuplicates: true })` once, reports `inserted` from the returned `count` and `skipped = rows.length - count`, and is safe under concurrent imports.

**Exercise 13: Re-categorize.** **Check:** your endpoint re-runs rules on the user's transactions where `categorySource` is not `"manual"`, records which rule matched, and never overwrites a manual choice.

**Exercise 14: Net-worth snapshots.** **Check:** your design adds `PUT /api/net-worth/:date` with `@@unique([userId, capturedOn])` upsert semantics ([schema.prisma L86](../server/prisma/schema.prisma#L86)), validates `capturedOn` as `YYYY-MM-DD`, and returns a series of `assetsCents - debtsCents` ordered by date.

## Compared With The .NET Twin

The twin ([elirc/newcodex3-29-personal-finance-dashboard-net](https://github.com/elirc/newcodex3-29-personal-finance-dashboard-net)) is one `Program.cs` with in-memory data. Read from source; not run.

| Concern | This TypeScript app | .NET twin |
| --- | --- | --- |
| CSV parsing | `csv-parse` with header columns (handles quoted commas) | `Split('\n')` and `Split(',')` (quoted commas break rows) |
| Formats | `chase`, `amex`, `generic` | `BankA` (`Date`/`Description`/`Amount`), `BankB` (`Posted`/`Merchant`/`Debit`) |
| Money | String splitting into cents (truncates) | `decimal.Parse` then `Math.Round(..., AwayFromZero)` |
| Dates | `new Date` (zone-dependent for slash formats) | `DateOnly.Parse` (culture-dependent) |
| Fingerprint | `date|normalizedName|cents`, unique per user | `userId|date|lower(description)|cents`; first 8 hex chars also used as the transaction id |
| Rules | Per user, priority-ordered substring on normalized names | Three global rules, case-insensitive substring |
| Unmatched category | AI (if enabled and configured) else `Other` | `Needs Review`; separate `categorize-ai` endpoint with a hard-coded "uber" stub |
| Budgets | Per category per month, UTC month windows | Per category with no month; compared against all-time spending |
| Net worth | Schema only | Seeded snapshot and a read endpoint |
| Monthly report | Real Resend send to a header-supplied address | Returns a fake job id |

## Interview Prep From This Code

- **"How do you make CSV imports idempotent?"** Fingerprints plus a unique constraint, parse-everything-first validation, resumable loops; then the false-duplicate problem and occurrence indexes (Concept 2).
- **"Why integers for money, and what can still go wrong?"** Concept 1's table.
- **"Two banks use opposite debit signs. Now what?"** Per-format sign mapping and sample-file tests (Finding 5).
- **"Where should an LLM sit in this pipeline?"** After rules, server-side, closed vocabulary, timeout, provenance (Concept 5).
- **"Find the security bug in the report sender."** Finding 2.

## Verification Notes

Refined on 2026-10-06 against the code at this commit; line references were read from source. Concept 1's table, Concepts 2 to 4, Findings 1, 3, 4, 6, 8, 13, and Exercises 4 to 8 and 10 were reproduced by running ported `centsFromDecimal`, `normalizeRow`, and `categorizeByRules` with `node --test` on Node 22 (7 tests, all passing), plus a separate run with `process.env.TZ = "Asia/Tokyo"` for the date drift. Level 1 greps were run. Nothing was installed; `csv-parse`, Postgres, Prisma, the LLM endpoint, and Resend were not run, so their failure statuses come from reading the shared `errorHandler`, and the bank sign-convention remark is marked **(verify)**.
