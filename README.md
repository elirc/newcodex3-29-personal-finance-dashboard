# 29. Personal Finance Dashboard

A learning scaffold for real-world data ingestion: users import bank CSVs in three formats, rows are normalized into canonical transactions with integer cents and a SHA-256 fingerprint for idempotent re-imports, categorized by user rules (with an optional server-side LLM fallback restricted to allowed categories), and summarized into monthly budgets, budget alerts, and an emailed monthly report.

## What is actually in the code

- **CSV import** for `chase`, `amex`, and `generic` header layouts using `csv-parse`: [imports/normalizers.ts](server/src/imports/normalizers.ts).
- **Normalization**: dates parsed with `new Date`, amounts converted to cents by string splitting, descriptions upper-cased and stripped to `A-Z0-9` and spaces.
- **Idempotent import**: a fingerprint of date, normalized name, and amount, enforced by `@@unique([userId, sourceFingerprint])` and checked before each insert: [imports/service.ts](server/src/imports/service.ts).
- **Rules engine**: first rule (by priority) whose pattern is a substring of the normalized name: [rules/engine.ts](server/src/rules/engine.ts). **AI assist**: an HTTP call to `LLM_API_URL` whose answer is accepted only if it is in the allowed category list: [llm/categorize.ts](server/src/llm/categorize.ts).
- **Budgets and alerts** per category and month, and a **monthly summary** emailed through Resend: [budgets/service.ts](server/src/budgets/service.ts), [reports/service.ts](server/src/reports/service.ts).
- **Dashboard mock** with three hard-coded transactions and an AI-assist checkbox that does nothing: [client/src/App.tsx](client/src/App.tsx).

The schema also has a `NetWorthSnapshot` model, but no code reads or writes it.

## Before you run anything

This repo is a standalone copy of `apps/29-personal-finance-dashboard` from the monorepo [elirc/newcodex3](https://github.com/elirc/newcodex3). Server files import `@learning/shared`, and both `tsconfig.json` files extend `../../../tsconfig.base.json`; those only resolve inside the monorepo. The server also needs PostgreSQL (`DATABASE_URL`), optionally `LLM_API_URL`/`LLM_API_KEY`, and `RESEND_API_KEY` for reports. There are no tests and no migrations.

## Where to go next

[docs/upskill.md](docs/upskill.md) traces the import, budget, and report flows with line references, teaches money parsing, fingerprinting, rules engines, and LLM boundaries from this code, lists 15 verified review findings (several reproduced by running the normalizer in plain Node), and gives an exercise ladder with Checks. The .NET twin is [elirc/newcodex3-29-personal-finance-dashboard-net](https://github.com/elirc/newcodex3-29-personal-finance-dashboard-net).
