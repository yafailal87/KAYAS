# KAYAS project brief

KAYAS is an internal operations and finance application for a ready-mix concrete business with plants in Tétouan and Chefchaouen. Office staff record orders, purchases and payments. Plant teams manage loads, delivery notes and material stock. Drivers and pump operators use phone workflows, and owners track cash, receivables, costs and operational exceptions.

A concrete order can produce several truck loads. The delivery note ties a load to the order and triggers stock consumption based on the plant's recipe. The ledger tracks payment instruments, balances and due dates. Financial calculations use integer centimes, and corrections use reversing entries. Role permissions, PostgreSQL row-level security, audit logging and encryption protect these workflows.

This overview covers commit `f266d55` from 17 November 2026. The code includes office workflows, stock and margin views, and a fictitious twin seed. The handoff lists historical posting, bank reconciliation and monthly close as pending office work. Real-data rollout still depends on the final audit and deployment gates. [Lead handoff](LEAD-HANDOFF.md) · [Real-data gates](REAL-DATA-GATES.md)

## Where to work

| Task | Files |
| --- | --- |
| Follow an app screen or endpoint | [Localized routes](../src/app/%5Blocale%5D), [API routes](../src/app/api), [navigation and shell](../src/app/shell) |
| Change orders, dispatch, stock or field workflows | [Operations](../src/modules/operations), [field](../src/modules/field), [master data](../src/modules/master-data) |
| Change payments, margins, forecasts or alerts | [Ledger](../src/modules/ledger), [finance](../src/modules/finance), [owner dashboard](../src/modules/owner-dashboard), [rules engine](../src/modules/rules-engine) |
| Follow auth, imports, jobs or the assistant | [Platform security](../src/modules/platform-security), [importer](../src/modules/importer), [clock](../src/modules/clock), [assistant](../src/modules/assistant) |
| Change schema or inspect database policies | [SQL migrations](../db/migrations), [database access](../src/lib/db), [seed inputs](../db/seed) |
| Change language or shared assets | [Locale messages](../messages), [public assets](../public) |
| Run or operate an environment | [Root setup guide](../README.md), [CLI scripts](../scripts), [training](training/README.md), [staging](STAGING-VPS.md), [production runbook](RUNBOOK.md) |
| Locate tests | [Vitest config](../vitest.config.ts), colocated `*.test.*` files, [shared tests and fixtures](../tests), [app E2E](../e2e), [staging E2E](../e2e-staging), [twin E2E](../e2e-twin) |

The app uses Next.js App Router, React, TypeScript, Drizzle and PostgreSQL. Business modules generally keep rules in `domain/`, application workflows in `service/` and components in `ui/`. Check the allowed imports before crossing a module boundary. [Module map](../module-map.mjs) · [Capability and specification index](../CAPABILITY-MAP.md)

For product background, terminology and design rationale, start with the [original pilot brief](BRIEF.md), [domain glossary](DOMAIN.md) and [decisions](DECISIONS.md). The [lead handoff](LEAD-HANDOFF.md) records implementation status and sequencing.
