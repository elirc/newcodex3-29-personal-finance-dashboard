# Personal Finance Dashboard Upskill Lab

This guide turns the finance dashboard into a training lab for messy CSV ingestion, normalization, idempotent imports, rules engines, optional AI categorization, budgets, net worth, and monthly report emails.

## Fast Track

**Inferred commands:** from [server/package.json](../server/package.json) and [client/package.json](../client/package.json).

| Goal | Command | Status |
| --- | --- | --- |
| Install | `npm install` from repo root | Inferred, not run |
| Run API | `npm run dev -w @learning/personal-finance-dashboard-server` | Inferred, not run |
| Run UI | `npm run dev -w @learning/personal-finance-dashboard-client` | Inferred, not run |
| Seed | `npm run seed -w @learning/personal-finance-dashboard-server` | Inferred, not run |

First files to open:

1. [schema.prisma](../server/prisma/schema.prisma) - accounts, transactions, rules, budgets, snapshots.
2. [normalizers.ts](../server/src/imports/normalizers.ts) - messy CSV normalization.
3. [imports/service.ts](../server/src/imports/service.ts) - idempotent ingestion and categorization.
4. [rules/engine.ts](../server/src/rules/engine.ts) - rules engine.
5. [llm/categorize.ts](../server/src/llm/categorize.ts) - server-side AI assist boundary.
6. [budgets/service.ts](../server/src/budgets/service.ts) - budget alerts.
7. [reports/service.ts](../server/src/reports/service.ts) - monthly summaries/emails.

## Key Flows

### Flow: Import Bank CSV

| Step | Owner | File | What happens | Risk |
| --- | --- | --- | --- | --- |
| Parse | Import | [normalizers.ts](../server/src/imports/normalizers.ts) | Reads bank-specific columns | Bad bank exports |
| Normalize | Import | [normalizers.ts](../server/src/imports/normalizers.ts) | Canonical date/name/cents | Float or date bugs |
| Fingerprint | Import | [normalizers.ts](../server/src/imports/normalizers.ts) | Creates idempotency hash | Duplicate collision |
| Persist | Service | [imports/service.ts](../server/src/imports/service.ts) | Skips existing fingerprints | Slow row-by-row import |

### Flow: Categorize Transaction

| Step | Owner | File | What happens | Risk |
| --- | --- | --- | --- | --- |
| Rules | Engine | [rules/engine.ts](../server/src/rules/engine.ts) | First matching pattern wins | Overbroad rules |
| AI assist | LLM adapter | [llm/categorize.ts](../server/src/llm/categorize.ts) | Calls server-side model endpoint | Privacy/cost |
| Store | Service | [imports/service.ts](../server/src/imports/service.ts) | Persists category | AI must be constrained to allowed categories |

## Stack Mastery

**Robust parsing:** [normalizers.ts](../server/src/imports/normalizers.ts) teaches that CSV imports are adversarial data even from trusted banks.

**Idempotent ingestion:** The unique fingerprint in [schema.prisma](../server/prisma/schema.prisma) lets repeated imports skip duplicates.

**Rules engines:** [rules/engine.ts](../server/src/rules/engine.ts) keeps deterministic categorization before AI assist.

**Server-side LLM calls:** [llm/categorize.ts](../server/src/llm/categorize.ts) avoids exposing API keys and constrains output to allowed categories.

## Pattern Cards

### Pattern: Normalize Before Persist

**Problem:** Bank formats differ.
**Real example:** [normalizers.ts](../server/src/imports/normalizers.ts).
**Failure modes:** storing raw dates/amounts and fixing later.

### Pattern: Fingerprint Idempotency

**Problem:** Users re-import same CSV.
**Real example:** [imports/service.ts](../server/src/imports/service.ts), [schema.prisma](../server/prisma/schema.prisma).
**Failure modes:** duplicate transactions.

### Pattern: Deterministic Rules Before AI

**Problem:** AI is expensive and probabilistic.
**Real example:** [imports/service.ts](../server/src/imports/service.ts).
**Failure modes:** sending every transaction to AI, leaking sensitive data.

## Code Reading Gym

Annotation drills:

1. Annotate [normalizers.ts](../server/src/imports/normalizers.ts): date parsing, amount cents, fingerprint.
2. Annotate [imports/service.ts](../server/src/imports/service.ts): dedupe and categorization order.
3. Annotate [budgets/service.ts](../server/src/budgets/service.ts): monthly window and negative spending.
4. Annotate [llm/categorize.ts](../server/src/llm/categorize.ts): privacy boundary.

Fake-code contrast:

```ts
// Illustrative fake code: not from this repo.
await prisma.transaction.createMany({ data: csvRows });
```

Better shape: normalize, fingerprint, dedupe, categorize, then persist through [imports/service.ts](../server/src/imports/service.ts).

## Quality Engineering

Testing recipes:

- Chase and Amex sample rows normalize to same canonical shape.
- Re-import skips duplicate fingerprint.
- Rule priority chooses the first match.
- AI category outside allowed list is ignored.
- Budget alert triggers when spending exceeds limit.
- Monthly report totals income and spending correctly.

Debug scenarios:

1. Duplicate transactions: inspect fingerprint fields.
2. Spending is positive: inspect sign conventions.
3. AI category strange: inspect allowed category validation.
4. Budget alert missing: inspect month boundaries.

Security checklist:

- Do not expose LLM API keys to browser.
- Avoid sending unnecessary raw financial data to AI.
- Validate CSV size and row count.
- Scope every account/import/report by user.
- Treat CSV cells as untrusted if exporting later.

## Contribution Practice

Good first tickets:

1. Add Wells Fargo normalizer.
2. Add CSV sample fixtures.
3. Add rule preview endpoint.
4. Add budget progress UI.
5. Add net-worth snapshot route.

Mid-level tickets:

1. Batch import with transaction and createMany.
2. Add import review screen before commit.
3. Add recurring transaction detection.
4. Add monthly report scheduling.

Senior projects:

1. Design privacy-preserving AI categorization.
2. Design scalable import pipeline for large CSVs.
3. Design multi-currency net worth.

## Interview Prep From This App

System design: Design Mint-lite. Junior: accounts/transactions. Mid-level: CSV import, rules, budgets. Senior: idempotency, messy data, privacy, AI boundary, reporting, multi-currency.

Code review: Block code that stores floats for money or trusts raw CSV rows.

Behavioral: Use idempotent imports as an example of preventing user-visible data corruption.

## Risk Register

| Risk | Evidence | Impact | Confidence | Suggested fix |
| --- | --- | --- | --- | --- |
| Row-by-row import | [imports/service.ts](../server/src/imports/service.ts) | Slow large imports | High | Batch with transaction |
| Fingerprint may collide on same day/name/amount | [normalizers.ts](../server/src/imports/normalizers.ts) | False duplicate | Medium | Include account/source row id when available |
| AI privacy risk | [llm/categorize.ts](../server/src/llm/categorize.ts) | Sensitive data exposure | High | Redaction and opt-in |

## Verification Notes

Created on 2026-07-04. Commands were limited to filesystem writes/reads; no imports, LLM calls, email, builds, or tests were run.
