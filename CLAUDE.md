# KAYAS — project rules (formerly BELGOBETON)
- Read docs/BRIEF.md, docs/DECISIONS.md and docs/DOMAIN.md before any work.
- Principle #0: security and privacy first. Never weaken RBAC, 2FA, audit log or encryption.
- Money is computed by deterministic code only, stored as integer centimes. AI never computes amounts.
- No hard deletes of financial records; corrections are reversing entries.
- No AI action without human confirmation. Pseudonymize data before any AI call.
- Public previews, demos and rehearsals use fictitious records. The dedicated KAYAS installation may access approved real records after the production checklist and documented data gates pass. Use docs/VERCEL-SUPABASE.md for that hosting path. Never commit secrets or records; use private environment variables and the authorised database.
- Business vocabulary follows docs/DOMAIN.md (m³, recette, LCN, échéance...).
- Security debt: from now on every shortcut or deferred hardening gets one row in docs/SECURITY-DEBT.md (date, area, what, why, what the final audit must verify). No per-task independent review until the final audit. Existing controls (RLS, SECURITY DEFINER doors, audit chain, TOTP, origin check, rate limits) are never removed or weakened.
- Data scope (D249, lawyer's written confirmation): KAYAS is an internal tool for work organisation, finance and HR-support. It must NEVER store national ID numbers (CIN), health data, personal addresses, birth dates or other sensitive personal data, in a column, a seed, a fixture or a file. Business identifiers only (ICE, IF, RC, plates, company phone). `scripts/data-scope-scan.ts` and its CI test enforce it; extend the allow-list there with a reason, never bypass it.
