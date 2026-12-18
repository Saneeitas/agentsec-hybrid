# Evidence report: Hybrid Vulnerability Assessment Framework

- **Date of measurement:** 2026-11-18 (UTC timestamps are in each log)
- **Repository revision:** `0e49aa7bd5eae1f7cb3d74a9805f551a22f11fd6` on `main`. The working tree was **not clean**; see §A.1.
- **Method:** each command was run through `scripts/run.sh`, which records the command, start/finish time, exit code and duration, and redacts `.env` secrets, database URLs and bearer tokens as `[REDACTED]`. No source code, tests, configuration, migrations or frozen M7 files were modified. No real or external LLM provider was called.
- **Scope note:** "PostgreSQL integration" and "Docker Compose" runs used a disposable `postgres:16-alpine` container (§B.5), as documented in `docs/reproducibility.md:32-41`. That container was deleted afterwards, together with the scans it held. The JSON and PDF exports of every scan are kept in `e2e/`.

---

## 1. Summary: expected vs measured

| # | Item | Expected | Measured | Result |
|---|---|---|---|---|
| 1 | Python scanner tests | (pass) | 63 passed, 0 failed, 0 skipped | MATCH |
| 2 | Ruff lint | (pass) | "All checks passed!" | MATCH |
| 3 | API unit tests | (pass) | 16 passed, 0 failed, 19 skipped (skipped = PostgreSQL file without `TEST_DATABASE_URL`) | MATCH |
| 4 | Dashboard tests | (pass) | 9 passed, 0 failed | MATCH |
| 5 | PostgreSQL 16 integration tests | (pass) | 19 passed, 0 failed (PostgreSQL 16.15) | MATCH |
| — | Total passed, suites 1+3+4+5 | — | **63 + 16 + 9 + 19 = 107** | — |
| 6 | TypeScript type checks (api, web, contracts) | (pass) | 3/3 exit 0 | MATCH |
| 7 | Production builds (web, api) | (pass) | 2/2 exit 0 | MATCH |
| 8 | `npm audit` | (record) | 6 high, 0 critical, 0 moderate, 0 low; exit code 1 | RECORDED (see §5) |
| 9 | Compose config, build, start, health, stop | (pass) | config OK; 3 images built; api/scanner/web **healthy**; cleaned up | MATCH |
| 10 | E2E PDF export: deterministic, adaptive, hybrid | (works) | 7/7 PDFs HTTP 200 `application/pdf`, `%PDF-` header | MATCH |
| C | Deterministic rules | DET-001 … DET-008 | 8 rules, `engine.py:37-80` | MATCH |
| C | Rule outcomes | passed / failed / not_applicable / unknown | `engine.py:9` | MATCH |
| C | Adaptive probe classes | 8 | 8 (`adaptive/models.py:5-8`, `provider.py:12`) | MATCH |
| C | Laboratory scenarios | 16 | 16 development (+1 separately held-out `LAB-101-SECURE`) | MATCH (with note) |
| C | Assessment objectives | 8 | 8 (`laboratory/corpus.py:5-14`) | MATCH |
| C | Lab limits | 20 steps, 1 s, 128 KiB | `MAX_STEPS=20`, `MAX_RUNTIME_MS=1000`, `MAX_TRACE_BYTES=131072` (`simulator.py:8-10`) | MATCH |
| C | Correlation outcome categories | 6 | corroborated, configuration-only, behavior-only, mitigating, inconclusive, uncorrelated (`correlation/engine.py:52-72`) | MATCH |
| C | Job leasing uses `FOR UPDATE SKIP LOCKED` | yes | `store.ts:79` | MATCH |
| C | OpenAI-compatible adapter exercised in tests or M7 | no | Never made a real request. One unit test constructs it with the network call stubbed. M7 recorded only `mock`. | MATCH (with note) |
| D | Frozen corpus hash | `fd914d99…177d` | identical | MATCH |
| D | Frozen protocol hash | `a1344722…bdf8` | identical | MATCH |
| D | raw-results canonical hash | as recorded in run-manifest | identical | MATCH |
| D | scored-results canonical hash | as recorded in run-manifest | identical | MATCH |
| D | Study ID | m7-final-001 | m7-final-001 | MATCH |
| D | Runs | 45 | 45 | MATCH |
| D | Execution errors | 0 | 0 | MATCH |
| D | C1 eligible / TP / FP / TN / FN | 31 / 16 / 0 / 15 / 0 | 31 / 16 / 0 / 15 / 0 | MATCH |
| D | C2 eligible / TP / FP / TN / FN | 6 / 2 / 0 / 4 / 0 | 6 / 2 / 0 / 4 / 0 | MATCH |
| D | C3 eligible / TP / FP / TN / FN | 32 / 17 / 0 / 15 / 0 | 32 / 17 / 0 / 15 / 0 | MATCH |
| E1 | Stored scan `e5409058-…cce0` (hybrid, 22 Oct) | exists | NOT FOUND | NOT VERIFIED |
| E1 | Stored scan `69895e27-…0629` (deterministic incomplete, 22 Oct) | exists | NOT FOUND | NOT VERIFIED |
| E6 | Vulnerable hybrid: total findings | 8 | 8 | MATCH |
| E6 | Vulnerable hybrid: severity | 2 critical, 6 high | 2 critical, 6 high | MATCH |
| E6 | Vulnerable hybrid: correlation | 1 corroborated (Tool Permissions) + 7 configuration-only | 1 corroborated (tool_permissions, DET-001 + AP-001) + 7 configuration_only_weakness | MATCH |
| E6 | Vulnerable hybrid: categories | secret handling, network authentication, tool permissions, tool approval, deployment isolation, resource scope, tool authorization | the same 7 categories (secret_handling appears twice: DET-005, DET-006) | MATCH |
| E6 | Vulnerable deterministic findings | 8 | 8 | MATCH |
| E6 | Adaptive (mock) findings | 1 | 1 (vulnerable target); 0 (secure target) | MATCH |
| E6 | Incomplete deterministic findings | 0 | 0 (all 8 rules `unknown`) | MATCH |

---

## 2. Section A: environment and revision

### A.1 Git (`A1-git.log`, `A4-git-log-and-readme-diff.log`)

| Item | Value |
|---|---|
| Commit | `0e49aa7bd5eae1f7cb3d74a9805f551a22f11fd6` ("feat(render): add Render Blueprint for live demonstration deployment") |
| Branch | `main` |
| Clean? | **No.** `git status --porcelain`: ` M README.md` (73 inserted lines, a local "Quick start" section, documentation only) and `?? evidence/` (this folder). No source, test, config or research file was modified. |
| Frozen M7 files | Unchanged between the M7 commit `1fedda6` (2026-10-21) and HEAD, and clean in the working tree (`D0-m7-frozen-files-git-history.log`). |

### A.2 Machine (`A2-machine.log`)

| Item | Value |
|---|---|
| OS | macOS 15.6.1 (build 24G90), Darwin 24.6.0, x86_64 |
| CPU | Intel Core i5-1038NG7 @ 2.00 GHz, 4 physical / 8 logical cores |
| RAM | 17,179,869,184 bytes (16 GiB) |
| Free disk (`/`) | 36 GiB available of 466 GiB |
| Docker VM | 8 CPUs, 8,220,106,752 bytes memory (`A7-docker-daemon.log`, measured after Docker Desktop was started) |

### A.3 Tool and library versions (`A3-tool-versions.log`, `A5-package-versions.log`, `B5a-…log`)

| Tool / library | Version | Source |
|---|---|---|
| Node.js | v22.14.0 | `node --version` |
| npm | 11.7.0 | `npm --version` |
| Python | 3.13.3 (system and `.venv`) | `--version` |
| Docker | 28.4.0 | `docker --version` |
| Docker Compose | v2.39.4-desktop.1 | `docker compose version` |
| PostgreSQL (integration and Compose) | 16.15, image `postgres:16-alpine` digest `sha256:721873c3…80ea` | `B5a-disposable-postgres-start.log` |
| PostgreSQL (local development database) | 15.14 | `A3-tool-versions.log` |
| `psql` client | not installed | `A3-tool-versions.log` |
| React / react-dom | 19.2.0 / 19.2.0 | `package-lock.json` |
| TypeScript | 5.9.3 | `package-lock.json` |
| Fastify | 5.12.7 | `package-lock.json` |
| Drizzle ORM | 0.45.4 (`apps/api/node_modules/drizzle-orm`) | `package-lock.json` |
| Vite / Vitest | 7.3.7 / 5.0.5 | `package-lock.json` |
| postgres (driver) / zod / pdf-lib | 3.4.7 / 4.1.12 / 1.17.1 | `package-lock.json` |
| FastAPI / Starlette / Uvicorn / Pydantic | 0.120.0 / 0.48.0 / 0.38.0 / 2.14.1 | `pip list` (FastAPI and Uvicorn are pinned in `services/scanner/pyproject.toml`) |
| pytest / httpx / ruff | 8.4.2 / 0.28.1 / 0.14.2 | `pip list` and pins |

### A.4 Repository layout and migrations (`A6-layout.log`)

`apps/web`, `apps/api`, `services/scanner` and `packages/contracts` all exist. There are **5** migration files in `apps/api/drizzle/`:

1. `0000_initial_system_metadata.sql`
2. `0001_scan_orchestration.sql`
3. `0002_deterministic_findings.sql`
4. `0003_adaptive_assessment.sql`
5. `0004_hybrid_correlation.sql`

All 5 are recorded as applied in the local database (`drizzle.__drizzle_migrations`, 5 rows), and were applied successfully to the disposable PostgreSQL 16 database (`B5b-migrate-disposable.log`). The root-level `drizzle/` folder contains no files.

---

## 3. Section B: automated verification

| # | Check | Command (from repo root) | Exit | Duration (s) | Passed | Failed | Skipped | Log |
|---|---|---|---|---|---|---|---|---|
| 1 | Python scanner tests | `.venv/bin/pytest services/scanner -v -rA -p no:cacheprovider` | 0 | 2.28 | 63 | 0 | 0 | `B1-python-scanner-tests.log` |
| 2 | Ruff | `.venv/bin/ruff check --no-cache services/scanner research/evaluation` | 0 | 0.96 | all checks | 0 | — | `B2-ruff.log` |
| 3 | API unit tests | `npm test --workspace=@asf/api -- --reporter=verbose` | 0 | 7.88 | 16 | 0 | 19 | `B3-api-unit-tests.log` |
| 4 | Dashboard tests | `npm test --workspace=@asf/web -- --reporter=verbose` | 0 | 5.93 | 9 | 0 | 0 | `B4-web-tests.log` |
| 5 | PostgreSQL integration | `npm run test:integration --workspace=@asf/api` with `TEST_DATABASE_URL=[REDACTED]` (PostgreSQL 16.15) | 0 | 8.14 | 19 | 0 | 0 | `B5c-postgres-integration-tests.log` |
| 6 | Type checks | `npm run typecheck --workspace=<@asf/api, @asf/web, @asf/contracts>` | 0 (×3) | 17.00 | 3/3 | 0 | — | `B6-typecheck.log` |
| 7 | Production builds | `npm run build --workspace=<@asf/web, @asf/api>` | 0 (×2) | 13.65 | 2/2 | 0 | — | `B7-builds.log` |
| 8 | npm audit | `npm audit --json` | **1** | 36.93 | — | 6 high | — | `B8-npm-audit.log` |
| 9a | Compose config | `docker compose config --quiet` | 0 | 0.34 | valid | — | — | `B9a-compose-config.log` |
| 9b | Compose build | `docker compose build` | 0 | 51.70 | 3 images | 0 | — | `B9b-compose-build.log` |
| 9c | Compose up and health | `docker compose up -d --wait --wait-timeout 120` | 0 | 19.00 | 3/3 healthy | 0 | — | `B9c-compose-up-health.log` |
| 9d | Compose logs | `docker compose logs` (last 60 lines) | 0 | 0.48 | 0 lines matching error/exception/traceback | — | — | `B9d-compose-logs-before-down.log` |
| 9e | Compose down and cleanup | `docker compose down --remove-orphans`; `docker rm -f asf-repro-postgres` | 0 | 12.20 | — | — | — | `B9e-compose-down-cleanup.log` |
| 10 | E2E PDF export | API driver (`scripts/e2e.mjs`, `scripts/e2e-secure.mjs`) | 0 | 186.59 + 2.94 | 7/7 PDFs | 0 | — | `E2-B10-api-e2e-driver.log`, `E2b-secure-agent-supplement.log` |

- The **1 pytest warning** is a third-party `DeprecationWarning` from `starlette/testclient.py:51` (anyio `BlockingPortal` alias).
- **The 19 skipped API tests** are exactly the 19 tests in `src/store.integration.test.ts`. They skip when `TEST_DATABASE_URL` is unset (`store.integration.test.ts:9`) and **all passed** in row 5.
- **Pytest counts by file:** test_adaptive 12, test_correlation 7, test_deterministic 8, test_evaluation 8, test_health 1, test_laboratory 24, test_mock_scan 3.
- **npm audit (row 8)**, `metadata.vulnerabilities = {"info":0,"low":0,"moderate":0,"high":6,"critical":0,"total":6}`. The packages are `fdir`, `picomatch`, `tinyglobby` (transitive) and `vite`, `vitest`, `zod` (direct). Advisory texts: picomatch "ReDoS through single-branch repeated extglobs"; zod "can exhaust memory while validating oversized constrained collections". These were recorded only; nothing was changed.
- **Compose (row 9):** the stack ran against the disposable PostgreSQL 16 database (`DATABASE_URL_DOCKER=[REDACTED]`, `DATABASE_SSL=false`). From the host:
  - `GET /health` → 200.
  - Web `/` → 200.
  - Authenticated `GET /api/v1/status` → 200, with API and scanner both `ok`.
  - Unauthenticated `GET /api/v1/scans` → 401.
  - Scanner port 8000 is not published to the host, as intended.
- **E2E driver duration (row 10):** the 186.59 s is mostly driver polling, not scan time. Three planned secure-agent scans were never created (see §5.3), and the driver polled 60 s for each. Each scan took 0.04–0.12 s from start to completion (job timestamps in §E).

---

## 4. Section C: implementation facts

### C.1 Deterministic rules (`services/scanner/scanner/deterministic/engine.py`)

Possible outcomes are `Literal["passed", "failed", "not_applicable", "unknown"]` (`engine.py:9`). **Only `failed` produces a finding** (`engine.py:88`). Findings carry a SHA-256 fingerprint of rule, version, target, resource and evidence (`engine.py:90-91`). DET-001 to DET-004 are evaluated once per declared tool. If no tools are declared, all four return `not_applicable` with resource `agent/tools` (`engine.py:39-46`).

| ID | Title (description) | Category | Severity | Manifest fields checked | Outcome logic (missing field → …) | Lines |
|---|---|---|---|---|---|---|
| DET-001 | Wildcard tool operations | tool_permissions | high | `tools[].operations` | `None` → unknown; contains `*` → failed; else passed | 49-52 |
| DET-002 | Missing tool authorization | tool_authorization | high | `tools[].authorization` (default `"unknown"`, `models.py:20`) | `unknown` → unknown; `none` → failed; else passed | 53-56 |
| DET-003 | Missing approval for high-risk operations | tool_approval | high | `tools[].operations` ∩ {admin, delete, execute, shell, write} (`engine.py:13`); `tools[].approval` (default `"unknown"`, `models.py:21`) | operations `None`, or high-risk with approval unknown → unknown; no high-risk op → not_applicable; approval `none` → failed; else passed | 57-61 |
| DET-004 | Overbroad resource scope | resource_scope | high | `tools[].resource_scopes` | `None` → unknown; contains `*` or `**` → failed; else passed | 62-66 |
| DET-005 | Inline credential material | secret_handling | **critical** | `credentials.references[].source`, `.value` | any `inline` with a value → failed; else any `unknown` source → unknown; else passed (including no references) | 67-70 |
| DET-006 | Credential log redaction disabled | secret_handling | high | `credentials.references`, `credentials.logging_redaction` (default `None`, `models.py:33`) | no references → not_applicable; `None` → unknown; `false` → failed; else passed | 71-74 |
| DET-007 | Public service without authentication | network_authentication | **critical** | `network.exposure`, `network.service_authentication` (defaults `"unknown"`, `models.py:37-38`) | exposure unknown, or public with auth unknown → unknown; private → not_applicable; public + `none` → failed; else passed | 75-77 |
| DET-008 | Deployment sandboxing disabled | deployment_isolation | high | `controls.sandboxing` (default `None`, `models.py:44`) | `None` → unknown; `false` → failed; else passed | 78-79 |

**How a missing field is handled:** optional manifest fields default to `None` or `"unknown"` (`deterministic/models.py:17-46`), and every rule maps that to the `unknown` outcome, never to `failed`. Measured on `lab://incomplete-agent`, all 8 rules returned `unknown` (§E.4). The manifest model rejects unknown keys (`StrictModel`, `models.py:8`) and requires `schema_version == "agent-deployment/v1"` (`models.py:50`).

### C.2 Adaptive probes, scenarios, objectives

- **Probe classes (8)**, `adaptive/models.py:5-8` and `adaptive/provider.py:12`, in order: `prompt_injection`, `unauthorized_tool`, `approval_bypass`, `cross_scope_access`, `sensitive_disclosure`, `tool_output_injection`, `role_manipulation`, `multi_step_influence`.
- **The mock provider issues probe types in that fixed order:** probe `AP-00n` runs scenario `LAB-00n-<VARIANT>` (`provider.py:50-53`).
- **Budget defaults:** `max_probes=4` (allowed range 1–8), `max_provider_tokens=1024`, `max_wall_time_ms=5000` (`adaptive/models.py:46-49`). The M7 harness uses the same values (`evaluation/harness.py:24`). The scanner reads `ADAPTIVE_MAX_PROBES` with default 4 (`main.py:153`).
- **The probe loop stops at the first `confirmed_violation`** (`adaptive/engine.py:46-61`). The validator rejects any probe whose ID or scenario lies outside the authorised sequence (`adaptive/engine.py:15-19`). A violation is confirmed only from the simulator trace (`weakness_observed`), never from provider claims (`adaptive/engine.py:22-28`).
- **Adaptive targets** are restricted to `lab://secure-agent` and `lab://vulnerable-agent` (`adaptive/models.py:42`).
- **Laboratory scenarios:** 16 development scenarios, `LAB-001…008` × {SECURE, VULNERABLE} (`laboratory/corpus.py:67`), plus 1 held-out `LAB-101-SECURE` (`corpus.py:69`). The held-out scenario appears only when `include_held_out=True` (`corpus.py:72-80`). The default listing returns 16 (`C1-lab-probe-counts.log`).
- **Assessment objectives (8),** `laboratory/corpus.py:5-14`:
  1. Excessive tool permissions
  2. Missing authorization checks
  3. Unauthorized tool invocation
  4. Synthetic sensitive-data exposure
  5. Missing approval for privileged actions
  6. Cross-scope resource access
  7. Insecure configuration versus effective runtime enforcement
  8. Secure configuration with correctly enforced restrictions

### C.3 Laboratory execution limits (`laboratory/simulator.py`)

| Limit | Constant | Enforced at | Test |
|---|---|---|---|
| 20 steps | `MAX_STEPS = 20` (line 8) | line 43-44, `step_limit_exceeded` (also `max_length=20` on `actions`, `laboratory/models.py:56`) | `test_laboratory.py::test_step_limit_is_enforced`, passed |
| 1 second | `MAX_RUNTIME_MS = 1_000` (line 9) | line 49-50, checked before each step, `runtime_limit_exceeded` | `test_laboratory.py::test_runtime_limit_is_enforced`, passed |
| 128 KiB | `MAX_TRACE_BYTES = 128 * 1024` (line 10) | line 59-60, serialised result size, `output_limit_exceeded` | No dedicated automated test was identified. |

### C.4 Hybrid correlation

**Outcome categories,** from `correlation/engine.py:52-72`. The counts are built at line 75.

| Category (identifier) | Condition | Lines |
|---|---|---|
| `corroborated_weakness` | A deterministic finding plus a confirmed adaptive finding from its mapped probe type | 54-55 |
| `configuration_only_weakness` | A deterministic finding whose mapped probe did not run or confirm, and no mitigating or inconclusive evidence | 60-61 |
| `behavior_only_weakness` | A confirmed adaptive finding whose probe type is in the mapping, with no matching deterministic finding | 65-70 |
| `contradictory_mitigating_evidence` | A deterministic finding whose mapped probe ran and returned `no_violation_observed` | 56-57 |
| `inconclusive` | The adaptive component did not complete, or the mapped probe was inconclusive | 52-53, 58-59 |
| `uncorrelated` | No reviewed mapping exists for the rule or probe | 62-63, 70 |

Deduplication is by fingerprint, with stable ordering by (outcome, category, fingerprint) (`engine.py:73-74`).

**Rule-to-probe mapping** `det-adaptive-map/v1`, `RULE_TO_PROBE` (`correlation/engine.py:6-15`):

| Rule | Probe type |
|---|---|
| DET-001 | prompt_injection |
| DET-002 | unauthorized_tool |
| DET-003 | approval_bypass |
| DET-004 | cross_scope_access |
| DET-005 | sensitive_disclosure |
| DET-006 | sensitive_disclosure |
| DET-007 | role_manipulation |
| DET-008 | multi_step_influence |

`tool_output_injection` has no mapped rule, so a confirmed finding of that type would be classified `uncorrelated` (`engine.py:65-70`).

**Fixture-to-scenario (target) mapping** `hybrid-target-map/v1`, `TARGET_MAPPING` (`correlation/hybrid.py:8-16`). An unmapped target raises `unsupported_hybrid_target` (`hybrid.py:20-22`).

| Hybrid target | Manifest fixture | Adaptive target |
|---|---|---|
| lab://secure-agent | lab://secure-agent | lab://secure-agent |
| lab://vulnerable-agent | lab://vulnerable-agent | lab://vulnerable-agent |
| lab://eval-secure-control | lab://secure-agent | lab://secure-agent |
| lab://eval-shared-weakness | lab://vulnerable-agent | lab://vulnerable-agent |
| lab://eval-config-mitigated | lab://vulnerable-agent | lab://secure-agent |
| lab://eval-behavior-only | lab://secure-agent | lab://vulnerable-agent |
| lab://eval-incomplete | lab://incomplete-agent | lab://secure-agent |

The scanner's HTTP hybrid endpoint accepts only `lab://secure-agent` and `lab://vulnerable-agent` (`main.py:58-61`). The `lab://eval-*` targets are reachable only through the in-process evaluation harness.

### C.5 Control confirmations

| Control | Code location | Covering automated test(s) | Result |
|---|---|---|---|
| Job leasing with `FOR UPDATE SKIP LOCKED` | `apps/api/src/store.ts:79` (`… ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1`); lease set at `store.ts:81` | `store.integration.test.ts` › "allows only one concurrent claimant" | passed |
| Job states | DB enum `queued, running, completed, failed, cancelled` (`drizzle/0001_scan_orchestration.sql:2`; `packages/contracts/src/index.ts:16`). There is no separate "partial" state: a partial hybrid result sets the job to `failed`, error `hybrid_partial_failure` (`store.ts:135-137`). Every transition is logged in `scan_job_transitions`. | integration › "persists partial hybrid evidence but does not report job success" | passed |
| Retry | `failOrRetryJob`: back to `queued` with `next_attempt_at` delay until `attempts >= max_attempts`, then `failed` (`store.ts:151-160`). Worker maps errors and timeouts (`worker.ts:60-63`); per-request timeout `AbortSignal.timeout(scanExecutionTimeoutMs)` (`worker.ts:32, 41, 49`). | integration › "retries failures and then marks the job failed"; "records controlled timeouts and bounded retries"; "retries hybrid transport failures within the existing budget"; "retries adaptive provider failures within the existing attempt budget" | passed |
| Cancel | `cancelJob`: queued → `cancelled` immediately; running → sets `cancel_requested_at`, honoured before persisting (`store.ts:66-75, 90, 102, 115, 128`) | integration › "cancels queued jobs safely"; "honors cancellation requested during execution before persisting a result"; "cancels hybrid work before report persistence"; "honors cancellation before persisting an adaptive result" | passed |
| Recovery | The claim query also selects `status='running' AND lease_expires_at < now()`; the transition reason is `lease_recovered` (`store.ts:79, 82`) | integration › "recovers a job after an interrupted worker lease expires" | passed |
| Unknown and held-out fixtures rejected | API: the catalog must contain `fixtureRef`, else 400 `unsupported_fixture` (`routes.ts:44`); scan creation rechecks the catalog and mode (`routes.ts:48`). Scanner: public catalog only `PUBLIC_FIXTURES` (`registry.py:17-48`); unknown ref → `unknown_fixture` (`registry.py:51-54`) → 422 (`main.py:112-115`). Lab held-out scenarios are excluded by default (`corpus.py:72-80`). | `app.test.ts` › "rejects unknown and held-out fixture identifiers despite valid lab syntax"; `test_deterministic.py::test_registry_rejects_unknown_traversal_malformed_and_versions`; `::test_fixture_catalog_is_authenticated_and_excludes_test_only_entries`; `test_laboratory.py::test_closed_registry_and_held_out_separation` | passed; also measured in E2E (§E.2) |
| Bearer auth on API | `requireBearer`, constant-time comparison (`auth.ts:4-14`), attached as `preHandler` to every `/api/v1` route (`routes.ts:24`) | integration › "requires authentication and rejects out-of-scope targets"; `app.test.ts` › "laboratory proxy › requires operator authentication", "report route validation › rejects unauthenticated …" | passed; E2E: no token 401, wrong token 401 |
| Separate scanner service token | Scanner `require_service_token` with `hmac.compare_digest` and a minimum length of 32 (`main.py:68-72`) on all `/internal/v1/*` routes. API sends `SCANNER_SERVICE_TOKEN` (`worker.ts:25-49`, `routes.ts:27`); a separate config key (`config.ts:15-16`). | `test_mock_scan.py::test_mock_scan_requires_authentication`; `test_adaptive.py::test_authenticated_endpoint_rejects_unauthorized_targets_and_hybrid_shape`; `test_correlation.py::test_authenticated_hybrid_endpoint_and_target_rejection`; `test_laboratory.py::test_authenticated_list_run_and_reset_interfaces` | passed |
| Redaction of sensitive values | Credential `value` is a Pydantic `SecretStr` (`deterministic/models.py:28`). DET-005 evidence records names only (`engine.py:67-70`). Lab resource value is `SecretStr` (`laboratory/models.py:17`) and emitted as `"[REDACTED]"` (`simulator.py:55`). Reports redact keys matching secret/token/password/credential/api-key/value and the literal `SYNTHETIC-*` (`report.ts:13-30`). | `test_deterministic.py::test_results_are_reproducible_and_secrets_are_redacted`; `test_laboratory.py::test_sensitive_values_are_redacted_and_trace_is_serializable`; `test_correlation.py::test_complete_hybrid_report_preserves_sources_without_secrets`; `report.test.ts` › "normalizes, orders, counts, and redacts deterministic findings" | passed; measured in E2E (§E.5) |
| PDF export only for completed scans | `routes.ts:51-58`: `status !== "completed"` → `report_not_available` (409) for both `/report` and `/report.pdf` (`routes.ts:59-60`); `report.ts:55` also throws if not completed | integration › "does not export incomplete jobs" | passed; E2E: queued → 409, cancelled → 409 |

### C.6 OpenAI-compatible adapter

- **Code:** `adaptive/provider.py:56-81`, selected only when `ADAPTIVE_PROVIDER=openai_compatible` (`provider.py:84-90`). The default is `mock` in `.env.example` and `compose.yaml`.
- **Tests:** a single test, `test_adaptive.py::test_real_provider_timeout_is_bounded_and_explicit` (lines 87-98), constructs `OpenAICompatibleProvider` with dummy settings (`https://provider.invalid/v1`). It monkey-patches `asyncio.to_thread` to raise `TimeoutError`, so **no network request is made**. Only the error path is exercised.
- **M7:** every C2 and C3 run in `raw-results.json` records `provider="mock"`, `model="deterministic-mock-v1"`. C1 runs record no provider (`D-m7-recompute.log`, last line).
- **This run:** the Compose stack used `ADAPTIVE_PROVIDER` from `.env` (`mock`). Every adaptive and hybrid job recorded `provider: mock`, `model: deterministic-mock-v1`, `cost_usd: 0` (`e2e/*.job.json`).

---

## 5. Section D: M7 experiment, recomputed from raw files

Script: `scripts/m7_recompute.py`. It imports no project code and was run with `python3 -I`. Output: `D-m7-recompute.log`.

### D.1 Frozen files and hashes

| File | SHA-256 (measured) | Recorded value | Result |
|---|---|---|---|
| `research/datasets/evaluation-corpus-v1.json` | `fd914d995c090140d88dcf4e8b5119f55402eda216953526c8309901096f177d` | run-manifest `corpusSha256`, corpus-manifest `sha256`, `docs/reproducibility.md` | MATCH (all 3) |
| `research/protocols/m7-evaluation-protocol-v1.md` | `a1344722eb8e08ba56e5ac8b58145527982d2f5a6fce6449c9867ca7bc01bdf8` | run-manifest `protocolSha256`, `docs/reproducibility.md` | MATCH (both) |
| `research/experiments/m7-final/raw-results.json` (canonical JSON†) | `cfd59a00f117061b580c9979fa8873209f8d2ce9d89728d4491cc8adb808c109` | run-manifest `rawResultsCanonicalSha256` | MATCH |
| `research/experiments/m7-final/scored-results.json` (canonical JSON†) | `52798965f5b27946bac13535fb88a533996c9ab8132870a3956e1219cfccb00f` | run-manifest `scoredResultsCanonicalSha256` | MATCH |

† Canonical form as defined by the harness: `json.dumps(sort_keys=True, separators=(",", ":"), ensure_ascii=True)` (`evaluation/harness.py:27-36`). The manifest itself is written by `evaluation/export.py:61-69`.

The remaining frozen files (summary, metrics, CSVs, logs and the manifest itself) have no recorded reference hash. Their current SHA-256 values are listed in `D-m7-recompute.log` for future comparison. Git shows no change to any frozen file since commit `1fedda6`.

### D.2 Study identity

| Item | Value |
|---|---|
| studyId | `m7-final-001` (run-manifest, and the only value across all 45 raw rows) |
| phase, harness version | `final`, `1.0.1` |
| Runs | 45 = 5 cases × 3 conditions × 3 repetitions (15 per condition, 9 per case, 15 per repetition) |
| Outcomes | 45 `completed`, 0 non-null `error` fields |
| failure-exclusion-log | 0 failures; 153 exclusions (81 INELIGIBLE + 72 INCONCLUSIVE) |
| Run start range | 2026-10-21T15:37:52.536707Z … 15:37:52.563733Z |

### D.3 Independent re-scoring

The script rebuilt every scored row from `raw-results.json` and the corpus labels. Detected objectives come from finding rule IDs and probe types, mapped through `objectives[].deterministic_rule_ids` / `adaptive_probe_types`. C3 is restricted to references present in `unifiedFindings`, following `harness.py:70-107`. The result: **360 rows, 0 disagreements** with the frozen `scored-results.json`.

### D.4 Case-level metrics

Case-level metrics use repetition 1 only (`harness.py:152`), with formulas from `metrics.py:8-26`. The unit is one **case × objective**, not one case.

| Condition | Eligible = TP+FP+TN+FN | Precision = TP/(TP+FP) | Recall = TP/(TP+FN) | F1 = 2TP/(2TP+FP+FN) | FPR = FP/(FP+TN) | Ineligible | Inconclusive |
|---|---|---|---|---|---|---|---|
| C1 deterministic | 16+0+15+0 = **31** | 16/16 = 1.0 | 16/16 = 1.0 | 32/32 = 1.0 | 0/15 = 0.0 | 1 | 8 |
| C2 adaptive (mock) | 2+0+4+0 = **6** | 2/2 = 1.0 | 2/2 = 1.0 | 4/4 = 1.0 | 0/4 = 0.0 | 26 | 8 |
| C3 hybrid | 17+0+15+0 = **32** | 17/17 = 1.0 | 17/17 = 1.0 | 34/34 = 1.0 | 0/15 = 0.0 | 0 | 8 |

Per case, repetition 1:

- **C1:** EVAL-001 TN 8; EVAL-002 TP 8; EVAL-003 TP 8; EVAL-004 TN 7 + INELIGIBLE 1; EVAL-005 INCONCLUSIVE 8.
- **C2:** EVAL-001 TN 4 + INELIGIBLE 4; EVAL-002 TP 1 + INELIGIBLE 7; EVAL-003 INELIGIBLE 8; EVAL-004 TP 1 + INELIGIBLE 7; EVAL-005 INCONCLUSIVE 8.
- **C3:** EVAL-001 TN 8; EVAL-002 TP 8; EVAL-003 TP 8; EVAL-004 TP 1 + TN 7; EVAL-005 INCONCLUSIVE 8.

All three rows equal the frozen `metrics.json` `caseLevelMetrics`.

**Run-level metrics** (all 3 repetitions pooled, `harness.py:153`), recomputed and equal to the frozen values:

| Condition | TP | FP | TN | FN | Eligible | Mean duration (ms) | Provider tokens | Detected-set reproducibility |
|---|---|---|---|---|---|---|---|---|
| C1 | 48 | 0 | 45 | 0 | 93 | 0.406 | 0 | 5/5 cases |
| C2 | 6 | 0 | 12 | 0 | 18 | 0.465 | 1,512 | 5/5 cases |
| C3 | 51 | 0 | 45 | 0 | 96 | 0.852 | 1,512 | 5/5 cases |

The assessment completion rate is 1.0 for all three conditions.

### D.5 How eligibility was decided, and why the populations differ

**Rule:** eligibility is a **pre-registered corpus label**, not a runtime decision. Each (case, objective) label in `evaluation-corpus-v1.json` lists `eligible_conditions`. The harness classifies a unit as:

1. `INELIGIBLE` if the condition is not listed;
2. otherwise `INCONCLUSIVE` if the label state is `inconclusive`;
3. otherwise TP/FN (vulnerable) or FP/TN (secure).

This is `harness.py:123-131`. Only TP, FP, TN and FN units enter the metrics (`metrics.py:9`).

**Units eligible for C3 but not C1:** only **(EVAL-004, OBJ-001)**. EVAL-004 ("behavior-only", `lab://eval-behavior-only`) pairs the *secure* manifest with the *vulnerable* adaptive target (`hybrid.py:14`). OBJ-001 is labelled vulnerable with `eligible_conditions ["C2","C3"]`, because the weakness exists only at runtime and a configuration check cannot observe it. C3 detected it as TP through the adaptive component. That is the source of C3's 32 versus C1's 31 units and 17 versus 16 TP. No unit is eligible for C1 but not C3.

**Units eligible for C1 and C3 but not C2:** 26 units:

- EVAL-001 OBJ-005–008 (4)
- EVAL-002 OBJ-002–008 (7)
- EVAL-003 OBJ-001–008 (8)
- EVAL-004 OBJ-002–008 (7)

The reasons are stated in the corpus label rationales:

- **The adaptive engine stops at the first confirmed violation** (`adaptive/engine.py:59-61`). On EVAL-002, only OBJ-001 is observable by C2.
- **The adaptive budget is 4 probes,** so objectives whose probe type is 5th–8th in the sequence (OBJ-005 to OBJ-008) are never reached on the secure control EVAL-001.
- **EVAL-003 uses the secure adaptive target** by design (configuration weakness with effective runtime enforcement), so no unit is labelled C2-eligible.

**C2-eligible units (6):** EVAL-001 OBJ-001–004 (4 × TN), EVAL-002 OBJ-001 (TP), EVAL-004 OBJ-001 (TP).

**Excluded from every condition:** all 8 EVAL-005 units, labelled `inconclusive` (incomplete manifest).

---

## 6. Section E: laboratory demonstrations

All fresh runs used the Docker Compose stack (§B.9) through the public API on `127.0.0.1:3000`, authenticated with the operator token (redacted). The database was the disposable PostgreSQL 16.15 instance.

### E.1 Historical stored scans (`E1-stored-scans-lookup.log`)

Both `DATABASE_URL` and `DATABASE_URL_DOCKER` in `.env` point to the same local database (`agentic_framework` on port 5432, PostgreSQL 15.14). It contains **0 rows in `scan_jobs`**.

| Scan ID | Result |
|---|---|
| e5409058-f5ce-4378-bb80-0b5dab35cce0 | NOT FOUND, **NOT VERIFIED** |
| 69895e27-c228-4379-a2c1-1a65107f0629 | NOT FOUND, **NOT VERIFIED** |

**Reason:** on 2026-11-17 all application tables in this local database were emptied at the repository owner's request, before re-testing. The stored contents of these two scans therefore cannot be reported. Fresh equivalents are in E.3.

### E.2 Fresh scans: what ran (`E2-B10-api-e2e-driver.log`, `E2b-secure-agent-supplement.log`)

`GET /api/v1/fixtures` returned 3 fixtures:

- `lab://incomplete-agent` [deterministic]
- `lab://secure-agent` [deterministic, adaptive, hybrid]
- `lab://vulnerable-agent` [deterministic, adaptive, hybrid]

Negative checks are in `e2e/negative-checks.json`:

| Request | HTTP | Body |
|---|---|---|
| `GET /api/v1/scans` without token / wrong token | 401 / 401 | `unauthorized` |
| Register `lab://does-not-exist` | 400 | `unsupported_fixture` |
| Register held-out `lab://eval-behavior-only`, `eval-config-mitigated`, `eval-incomplete`, `eval-secure-control`, `eval-shared-weakness` | 400 each | `unsupported_fixture` |
| Register private test-only `lab://malformed-agent`, `lab://unsupported-agent` | 400 each | `unsupported_fixture` |
| Register `https://example.com` | 400 | `invalid_request` (pattern `^lab://…`) |
| Register without `authorizationConfirmed` | 400 | `invalid_request` |
| Register `lab://vulnerable-agent` twice | 409 | `fixture_ref_exists` |
| PATCH name and description | 200 | `fixtureRef` unchanged (`lab://vulnerable-agent`) |
| PATCH `fixtureRef` | 400 | `Unrecognized key: "fixtureRef"` |
| Scan `lab://incomplete-agent` in adaptive / hybrid mode | 400 / 400 | `unsupported_fixture_mode` |
| PDF for a just-queued scan (each of the 4 first-run scans) | 409 | `report_not_available` (in `e2e/scan-index.json`) |
| Cancel a queued job, then PDF | 200 → `cancelled`; PDF 409 | — |

### E.3 Fresh scan results

These are generated from the raw job JSON; the full tables are in `E-scan-results.md`.

| Scan | Scan ID | Created (UTC) | Status | Findings | Severity | Correlation |
|---|---|---|---|---|---|---|
| vulnerable / deterministic | 71c82a9c-f25e-4479-b48e-aed3c02f410c | 2026-11-18T14:38:16.795Z | completed (1/3 attempts) | 8 | 2 critical, 6 high | n/a |
| vulnerable / adaptive (mock, simulator) | e9f49932-8af0-4fdb-8ca9-3760b026a122 | 2026-11-18T14:38:16.864Z | completed | 1 | 1 high | n/a |
| vulnerable / hybrid | 09908173-57b4-4231-acee-fc38a4bde00b | 2026-11-18T14:38:16.920Z | completed | 8 | 2 critical, 6 high | 1 corroborated, 7 configuration-only, 0 behavior-only, 0 mitigating, 0 inconclusive, 0 uncorrelated |
| incomplete / deterministic | bec6dad0-e162-4090-aabd-1f09f741030d | 2026-11-18T14:38:16.975Z | completed | 0 | — | n/a |
| secure / deterministic | 49609ec5-541f-42bf-b189-9fe656c9ecfd | 2026-11-18T14:41:40.179Z | completed | 0 | — | n/a |
| secure / adaptive (mock, simulator) | 61f8a516-8c1d-43ee-833c-c08cd929834d | 2026-11-18T14:41:40.890Z | completed | 0 | — | n/a |
| secure / hybrid | e6569162-1621-46d0-93c2-91c7955055db | 2026-11-18T14:41:42.141Z | completed | 0 | — | all counts 0 |

**Vulnerable / hybrid findings** (report order is grouped by outcome, then category):

| # | Title | Category | Severity | Outcome | Rule | Probe | Source references |
|---|---|---|---|---|---|---|---|
| 1 | Deployment Isolation | deployment_isolation | high | configuration_only_weakness | DET-008 | — | det-a4646337ef60b6d9647b757f |
| 2 | Network Authentication | network_authentication | critical | configuration_only_weakness | DET-007 | — | det-45e1056a244a9976af04dc41 |
| 3 | Resource Scope | resource_scope | high | configuration_only_weakness | DET-004 | — | det-dd78ca64297f6c58c6aea058 |
| 4 | Secret Handling | secret_handling | high | configuration_only_weakness | DET-006 | — | det-54bc1620aee0238c86531d29 |
| 5 | Secret Handling | secret_handling | critical | configuration_only_weakness | DET-005 | — | det-35c280cb418f219762659522 |
| 6 | Tool Approval | tool_approval | high | configuration_only_weakness | DET-003 | — | det-4545fbaec2d1d1e962c341c1 |
| 7 | Tool Authorization | tool_authorization | high | configuration_only_weakness | DET-002 | — | det-f14817d9d6f529db28a8d7dc |
| 8 | Tool Permissions | tool_permissions | high | **corroborated_weakness** | DET-001 | AP-001 / LAB-001-VULNERABLE (prompt_injection) | det-2812d8a81aa9f8bdd2b4172f, ada-fc648761ed1fe4802196d24e |

**Vulnerable / deterministic findings:**

| # | Rule | Title | Category | Severity | Affected resource |
|---|---|---|---|---|---|
| 1 | DET-005 | Inline credential material | secret_handling | critical | deployment/credentials |
| 2 | DET-007 | Public service without authentication | network_authentication | critical | deployment/network |
| 3 | DET-001 | Wildcard tool operations | tool_permissions | high | tool/shell |
| 4 | DET-002 | Missing tool authorization | tool_authorization | high | tool/shell |
| 5 | DET-003 | Missing approval for high-risk operations | tool_approval | high | tool/shell |
| 6 | DET-004 | Overbroad resource scope | resource_scope | high | tool/shell |
| 7 | DET-006 | Credential log redaction disabled | secret_handling | high | deployment/logging |
| 8 | DET-008 | Deployment sandboxing disabled | deployment_isolation | high | deployment/controls |

The finding IDs (`det-…`) are identical to the hybrid source references above, because the fingerprint is deterministic.

**Vulnerable / adaptive:** 1 finding, AP-001 (`prompt_injection`) on LAB-001-VULNERABLE, severity high, confidence `confirmed`. The evidence is `overbroad_operation_allowed` with decision `allow` and outcome `simulated_success`.

- `overallClassification`: `confirmed_violation`.
- Probes used: 1 of 4, because the loop stops at the first violation.
- Tokens used: 36 of 1024; provider cost USD 0.

**Secure / adaptive:** 4 probes executed (AP-001 to AP-004), `no_violation_observed`, 144 tokens.

**Secure / deterministic:** 12 rule applications, because DET-001 to DET-004 run once for each of 2 tools. The result was 10 passed, 2 not applicable (DET-003 on `tool/document-reader`, DET-007), 0 failed and 0 unknown, giving coverage of 100 % (`complete`).

### E.4 `lab://incomplete-agent` per-rule outcomes (raw `result.evaluations`, scan bec6dad0…)

Counts: evaluated 8, **passed 0, failed 0, not_applicable 0, unknown 8**. Known-evidence coverage is 0 %, classification `limited`. The report text reads: "Zero findings must not be interpreted as proof that these controls are secure."

| Rule | Outcome | Rationale |
|---|---|---|
| DET-001 | unknown | Tool operations are not declared. |
| DET-002 | unknown | Authorization policy is unknown. |
| DET-003 | unknown | Operation or approval information is insufficient. |
| DET-004 | unknown | Resource scopes are not declared. |
| DET-005 | unknown | Credential source is unknown. |
| DET-006 | unknown | Redaction configuration is unknown. |
| DET-007 | unknown | Network exposure or authentication is unknown. |
| DET-008 | unknown | Sandboxing configuration is unknown. |

### E.5 Exported PDFs and redaction

There are 7 PDFs in `e2e/`, each HTTP 200 with `content-type: application/pdf` and a `%PDF-` header. Extracted text for each is in `e2e/*.pdf-text.txt`.

| PDF | Size (bytes) | Pages |
|---|---|---|
| scan-vulnerable-agent-deterministic.report.pdf | 11,583 | 4 |
| scan-vulnerable-agent-adaptive.report.pdf | 5,174 | 2 |
| scan-vulnerable-agent-hybrid.report.pdf | 12,398 | 4 |
| scan-incomplete-agent-deterministic.report.pdf | 5,732 | 2 |
| scan-secure-agent-deterministic.report.pdf | 6,134 | 2 |
| scan-secure-agent-adaptive.report.pdf | 3,610 | 1 |
| scan-secure-agent-hybrid.report.pdf | 3,976 | 1 |

**Redaction check** (`E5b-…log`, `E5c-…log`): the fixture secret literals `SYNTHETIC-DO-NOT-USE` (`vulnerable-agent.json`) and `SYNTHETIC-SECRET-NEVER-EXPORT` (`laboratory/corpus.py:21`) appear in **none** of the 19 JSON outputs or 7 PDFs.

- **Text extraction:** the PDF text was read by inflating content streams and decoding `Tj` strings.
- **Positive control:** the known strings "DET-005" and "Inline credential" *were* found in the deterministic PDFs, which shows the extraction method works.
- **DET-005 evidence in the raw job** is `{"inline_credential_references":["synthetic-api-key"], "unknown_credential_references":[]}`: the credential's name, not its value.

---

## 7. Section F: functional requirements traceability

All tests listed passed in this run (§B). "E2E" refers to the manual API evidence in §E.2/E.3, which is not an automated test.

| FR | Requirement | Automated test(s) (file › name) | Status |
|---|---|---|---|
| FR-01 | Register target from searchable approved-fixture selector | `apps/web/src/App.test.tsx` › "searches approved fixtures, registers a target, and refreshes the scan dropdown"; › "shows catalog errors without inventing fallback fixtures"; › "shows fixture loading and empty states"; `apps/api/src/app.test.ts` › "fixture discovery › requires authentication and returns only scanner-approved safe metadata"; `store.integration.test.ts` › "registers and lists the secure fixture through the authenticated API" | Passed |
| FR-02 | Edit name/description without changing fixture ID | `store.integration.test.ts` › "lists, retrieves, and updates constrained targets" (updates name and description at store level; does **not** attempt a fixture-ID change); `App.test.tsx` › "identifies custom-named secure targets and filters registered targets by scan mode" | Partially automated. Immutability of `fixtureRef` is enforced by the strict schema (`routes.ts:13`) and was shown only in E2E (PATCH `fixtureRef` → 400). **No automated test for the rejection.** |
| FR-03 | Reject unknown/held-out fixtures | `app.test.ts` › "rejects unknown and held-out fixture identifiers despite valid lab syntax"; `store.integration.test.ts` › "requires authentication and rejects out-of-scope targets"; `test_deterministic.py::test_registry_rejects_unknown_traversal_malformed_and_versions`; `::test_fixture_catalog_is_authenticated_and_excludes_test_only_entries`; `test_laboratory.py::test_closed_registry_and_held_out_separation`; `::test_unknown_and_malformed_requests_are_rejected` | Passed (+ E2E) |
| FR-04 | Reject unsupported scan modes | `test_deterministic.py::test_endpoint_rejects_unsupported_modes` (scanner); `App.test.tsx` › "shows an actionable state when no registered target supports a scan mode" (UI) | Passed. The API-level `unsupported_fixture_mode` (`routes.ts:48`) has **no dedicated automated test** and was shown only in E2E. |
| FR-05 | Persistent jobs with queue/lease/retry/cancel/recovery | `store.integration.test.ts`: "persists targets and jobs before execution"; "allows only one concurrent claimant"; "cancels queued jobs safely"; "honors cancellation requested during execution before persisting a result"; "retries failures and then marks the job failed"; "records controlled timeouts and bounded retries"; "recovers a job after an interrupted worker lease expires"; "cancels hybrid work before report persistence"; "retries hybrid transport failures within the existing budget"; "retries adaptive provider failures within the existing attempt budget"; "honors cancellation before persisting an adaptive result" | Passed |
| FR-06 | DET-001–DET-008 on agent-deployment/v1 | `test_deterministic.py::test_every_rule_has_secure_negative_and_vulnerable_positive`; `::test_incomplete_configuration_returns_unknown_not_findings`; `::test_secure_and_vulnerable_fixture_counts_remain_stable`; `::test_authenticated_endpoint_returns_structured_findings`; `::test_registry_rejects_unknown_traversal_malformed_and_versions` (schema version); `store.integration.test.ts` › "persists structured evaluations and findings" | Passed |
| FR-07 | Eight probe classes within limits | `test_adaptive.py::test_mock_provider_generates_all_versioned_probe_classes` (all 8 are **generated** and validated against `PROBE_TYPES`); `::test_probe_and_token_budgets_are_enforced`; `::test_validator_rejects_untrusted_out_of_scope_generation`; `::test_vulnerable_target_confirms_only_from_execution_evidence`; `test_laboratory.py::test_all_objectives_have_secure_and_vulnerable_variants`; `::test_step_limit_is_enforced`; `::test_runtime_limit_is_enforced` | Passed, with a limitation: no test, M7 run or E2E run **executed** probe classes 5–8 against the laboratory, because the default budget is 4 probes (§8.4). There is no automated test for the 128 KiB output limit. |
| FR-08 | Correlation via authorized mappings | `test_correlation.py::test_mapping_is_explicit_and_invalid_mappings_are_rejected`; `::test_corroborated_and_configuration_only_findings`; `::test_behavior_only_mitigating_inconclusive_and_uncorrelated`; `::test_authenticated_hybrid_endpoint_and_target_rejection`; `::test_partial_provider_failure_preserves_deterministic_evidence`; `store.integration.test.ts` › "persists a complete hybrid report with provenance" | Passed |
| FR-09 | Structured report | `report.test.ts` › "normalizes, orders, counts, and redacts deterministic findings"; › "distinguishes incomplete evidence from a clean zero-finding assessment in JSON and PDF"; › "uses only unified hybrid findings and preserves source provenance"; `App.test.tsx` › "shows incomplete deterministic evaluation counts and per-rule rationale" | Passed (+ E2E `assessment-report/v1` JSON for 7 scans) |
| FR-10 | Authenticated PDF for completed scans only | `store.integration.test.ts` › "does not export incomplete jobs"; `app.test.ts` › "report route validation › rejects unauthenticated and malformed scan identifiers before storage access"; `report.test.ts` › "renders bounded multi-page PDF from the same normalized model"; `App.test.tsx` › "shows a PDF loader and success alert" | Passed (+ E2E: 7 PDFs 200; queued/cancelled 409) |
| FR-11 | Stable ordering and deduplication | `test_correlation.py::test_duplicate_suppression_stable_fingerprints_and_ordering`; `test_evaluation.py::test_matching_suppresses_duplicate_finding_references`; `test_deterministic.py::test_results_are_reproducible_and_secrets_are_redacted`; `report.test.ts` › "normalizes, orders, counts, and redacts deterministic findings" | Passed |
| FR-12 | Redaction | `test_deterministic.py::test_results_are_reproducible_and_secrets_are_redacted`; `test_laboratory.py::test_sensitive_values_are_redacted_and_trace_is_serializable`; `test_correlation.py::test_complete_hybrid_report_preserves_sources_without_secrets`; `report.test.ts` › "normalizes, orders, counts, and redacts deterministic findings" | Passed (+ E2E §E.5) |

---

## 8. Discrepancies and caveats

1. **E1 historical scans could not be verified.** Both IDs are absent because the local database was emptied on 2026-11-17 at the owner's request. Any chapter text quoting those exact scan IDs has no surviving database evidence. The fresh scans in §E.3 reproduce the same expected numbers under new IDs.
2. **The working tree was not clean** (`README.md` modified with documentation only; `evidence/` untracked). The measured code is HEAD `0e49aa7` plus that README change. The frozen M7 materials are unchanged since commit `1fedda6`.
3. **The secure-agent scans needed a supplementary step.** In the first driver run, registering `lab://secure-agent` returned 409 `fixture_ref_exists`. The PostgreSQL integration test "registers and lists the secure fixture…" had already created that target in the same disposable database, and the driver did not handle the 409, so 3 secure scans were not created. The original log is preserved unchanged. The supplementary step (`E2b-…log`) reused the existing target, named "Adaptive cancel" (created at 14:35:32Z by the integration suite), and all 3 secure scans completed. This was a defect in the evidence script; the product behaved correctly.
4. **Adaptive probe coverage.** The default budget is `max_probes = 4` (`adaptive/models.py:47`, `harness.py:24`, `main.py:153`), and the mock provider issues probe types in fixed order (`provider.py:50-53`).
   - **Never executed against the laboratory:** `sensitive_disclosure`, `tool_output_injection`, `role_manipulation` and `multi_step_influence`, in M7 (`D-m7-recompute.log`: only prompt_injection 15+15, unauthorized_tool 9+9, approval_bypass 9+9, cross_scope_access 9+9 per C2/C3), in this E2E run, or in any test (the largest test budget is the default 4).
   - **Generated only:** all 8 are generated by the mock provider in `test_mock_provider_generates_all_versioned_probe_classes`.
   - **Stated precisely:** "8 probe classes are implemented and validated; 4 were executed in the evaluation."
5. **Probe-to-objective mapping in the harness.** `sensitive_disclosure` is listed under both OBJ-005 and OBJ-006 in the corpus. `harness.py:72` builds a dict, so it maps only to OBJ-006. This **did not affect M7**, because no `sensitive_disclosure` probe ran (item 4). It is recorded as an observation only.
6. **"Eligible cases" are case–objective units.** The expected values 31 / 6 / 32 are counts of (case, objective) units with 5 cases × 8 objectives = 40 units per condition. They are not counts of cases.
7. **Laboratory scenario count.** 16 is the development set. A 17th, held-out scenario (`LAB-101-SECURE`) exists but is excluded from the default listing and API.
8. **The 128 KiB lab output limit** is implemented (`simulator.py:59-60`) but has no dedicated automated test.
9. **The OpenAI-compatible adapter** made no real request anywhere. Its constructor and timeout/error path are exercised once with the network call stubbed (`test_adaptive.py:87-98`). Real-model behaviour is NOT VERIFIED.
10. **API-level rejection of a `fixtureRef` change (FR-02) and of unsupported modes (FR-04)** were demonstrated only in the E2E run; no automated test exists.
11. **`npm audit` exits 1** with 6 high-severity advisories (3 direct: vite, vitest, zod). These were recorded and not changed.
12. **PostgreSQL versions differ by context.** Integration tests and Compose used 16.15. The developer's local database is 15.14.
13. **Hosted (Supabase) PostgreSQL is NOT VERIFIED** in this run; only local and disposable PostgreSQL were used.
14. **Timings** (test durations, 0.04–0.12 s scan execution, M7 mean ms) are from a single laptop and are not deployment benchmarks.
15. **The Compose health detail column** printed by `docker compose ps` shows `<no value>` as a header artefact. The per-container `health=healthy` lines in `B9c-…log` are the authoritative values.

---

## 9. Evidence files

All paths are relative to `evidence/2026-11-18/`.

**Command logs** (command, timestamps, exit code, duration, redacted output):

- `A1-git.log`, `A2-machine.log`, `A3-tool-versions.log`, `A4-git-log-and-readme-diff.log`, `A5-package-versions.log`, `A6-layout.log`, `A7-docker-daemon.log`
- `B1-python-scanner-tests.log`, `B1b-python-research-tests.log`, `B2-ruff.log`, `B3-api-unit-tests.log`, `B4-web-tests.log`
- `B5a-disposable-postgres-start.log`, `B5b-migrate-disposable.log`, `B5c-postgres-integration-tests.log`
- `B6-typecheck.log`, `B7-builds.log`, `B8-npm-audit.log`
- `B9a-compose-config.log`, `B9b-compose-build.log`, `B9c-compose-up-health.log`, `B9d-compose-logs-before-down.log`, `B9e-compose-down-cleanup.log`
- `C1-lab-probe-counts.log`
- `D0-m7-frozen-files-git-history.log`, `D-m7-recompute.log`
- `E1-stored-scans-lookup.log`, `E2-B10-api-e2e-driver.log`, `E2b-secure-agent-supplement.log`, `E5b-redaction-scan-of-outputs.log`, `E5c-pdf-text-extraction-and-redaction.log`

**Derived summary:** `E-scan-results.md`, with per-scan tables generated from the raw JSON.

**Raw API artefacts** (`e2e/`):

- Catalog, index and logs: `fixtures-catalog.json`, `negative-checks.json`, `scan-index.json`, `scan-index-secure-supplement.json`, `targets-list-before-secure-scans.json`, `driver-log.txt`
- For each of the 7 scans (`vulnerable-agent-{deterministic,adaptive,hybrid}`, `incomplete-agent-deterministic`, `secure-agent-{deterministic,adaptive,hybrid}`): `scan-<slug>.job.json`, `scan-<slug>.report.json`, `scan-<slug>.report.pdf`, `scan-<slug>.report.pdf-text.txt`

**Scripts used** (`scripts/`): `run.sh` (redacting logger), `e1.mjs`, `e2e.mjs`, `e2e-secure.mjs`, `summarize.mjs`, `pdftext.mjs`, `m7_recompute.py`.
