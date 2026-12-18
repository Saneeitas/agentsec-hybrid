# ADR-0009: Registry-backed fixture discovery and server-normalized reports

**Status:** Accepted  
**Date:** 2026-10-22

## Context

The post-M8 dashboard required users to type a fixture identifier and rendered each scanner result contract independently. That made ordinary registration error-prone and risked inconsistent counts between an on-screen report and a future export. PDF creation also crosses an authorization and data-handling boundary.

## Decision

The packaged Python fixture registry remains authoritative. It exposes an authenticated internal catalog containing only reviewed normal-laboratory metadata; malformed, unsupported and held-out research entries are excluded. Fastify proxies this as authenticated `GET /api/v1/fixtures` and revalidates the exact reference for target registration and scan-mode compatibility. React never supplies an identifier outside a catalog selection.

Fastify maps persisted completed results to versioned `assessment-report/v1`. Both the React report and server-side PDF consume this normalized model. Hybrid reports use only M6 unified findings, avoiding double-counting source findings while preserving provenance. Stable severity/reference/identifier ordering, output bounds and redaction are applied once in the mapping layer.

PDF generation uses `pdf-lib`, embedded standard fonts and no remote assets. It is authenticated, accepts a UUID only, reads persisted results without rerunning a scanner, supports pagination, and is limited to completed jobs, 200 findings, 5 MiB output and a two-second generation budget. Failed, cancelled, queued and partial jobs return `409 report_not_available` rather than appearing complete.

## Consequences

- Registry availability is required to register a target or queue a supported scan; the UI reports a catalog error instead of fabricating fallback identifiers.
- Dashboard and PDF totals, finding selection and ordering have one source of truth.
- PDF rendering adds one maintained TypeScript dependency and remains an in-process operation suitable for the bounded academic prototype, not a general document-rendering service.
- JSON scan/result access is unchanged. M7 frozen artifacts and correlation semantics are untouched.
