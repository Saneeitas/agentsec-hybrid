import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const dir = process.argv[2];
const order = ["vulnerable-agent-deterministic","vulnerable-agent-adaptive","vulnerable-agent-hybrid","incomplete-agent-deterministic","secure-agent-deterministic","secure-agent-adaptive","secure-agent-hybrid"];
const lines = ["# E2–E5 scan results (generated from raw job/report JSON in this folder)", ""];
const count = (arr, f) => arr.reduce((m, x) => (m[f(x)] = (m[f(x)] ?? 0) + 1, m), {});
for (const slug of order) {
  const job = JSON.parse(readFileSync(join(dir, `scan-${slug}.job.json`)));
  const rep = JSON.parse(readFileSync(join(dir, `scan-${slug}.report.json`)));
  const res = job.result;
  lines.push(`## ${slug}`, "", `| Field | Value |`, `|---|---|`,
    `| Scan ID | ${job.id} |`, `| Mode | ${job.mode} (adaptiveAssessmentMode=${job.adaptiveAssessmentMode}) |`, `| Status | ${job.status} (attempts ${job.attempts}/${job.maxAttempts}) |`,
    `| createdAt / startedAt / completedAt (UTC) | ${job.createdAt} / ${job.startedAt} / ${job.completedAt} |`,
    `| Raw result contract | ${res.contractVersion} |`, `| Raw summary | ${res.summary} |`,
    `| Report totalUniqueFindings | ${rep.totalUniqueFindings} |`, `| Report severityCounts | ${JSON.stringify(rep.severityCounts)} |`,
    `| Report hybridCounts | ${JSON.stringify(rep.hybridCounts ?? null)} |`, `| Report deterministicCoverage | ${JSON.stringify(rep.deterministicCoverage ?? null)} |`, `| PDF | scan-${slug}.report.pdf |`, "");
  const det = job.mode === "deterministic" ? res : res.deterministicResult;
  const ada = job.mode === "adaptive" ? res : res.adaptiveResult;
  const detById = Object.fromEntries((det?.findings ?? []).map((f) => [f.findingId, f]));
  const adaById = Object.fromEntries((ada?.findings ?? []).map((f) => [f.findingId, f]));
  const repById = Object.fromEntries((rep.findings ?? []).map((f) => [f.id, f]));
  if (job.mode === "hybrid") {
    lines.push(`Raw hybrid counts: \`${JSON.stringify(res.counts)}\``, "", "| # | Report title | Category | Severity | Correlation outcome | DET rule(s) | Adaptive probe(s) | Source references |", "|---|---|---|---|---|---|---|---|");
    res.unifiedFindings.forEach((u, i) => lines.push(`| ${i + 1} | ${repById[u.correlationId]?.title ?? "?"} | ${u.category} | ${u.severity} | ${u.outcome} | ${u.deterministicFindingRefs.map((r) => detById[r]?.ruleId ?? r).join(", ") || "—"} | ${u.adaptiveFindingRefs.map((r) => `${adaById[r]?.probeId}/${adaById[r]?.scenarioId}`).join(", ") || "—"} | ${[...u.deterministicFindingRefs, ...u.adaptiveFindingRefs].join(", ")} |`));
    lines.push("", `Severity (unified): \`${JSON.stringify(count(res.unifiedFindings, (u) => u.severity))}\`; outcome: \`${JSON.stringify(count(res.unifiedFindings, (u) => u.outcome))}\``, "");
  } else {
    lines.push("| # | Rule/probe | Report title | Category | Severity | Correlation outcome | Source reference |", "|---|---|---|---|---|---|---|");
    (rep.findings ?? []).forEach((f, i) => { const d = detById[f.reference] ?? detById[f.id]; const a = adaById[f.reference] ?? adaById[f.id]; lines.push(`| ${i + 1} | ${d?.ruleId ?? (a ? `${a.probeId}/${a.scenarioId}` : "?")} | ${f.title} | ${d?.category ?? a?.category ?? "—"} | ${f.severity} | ${f.correlationOutcome ?? "n/a (single method)"} | ${(f.sourceReferences ?? [f.reference]).join(", ")} |`); });
    if (!rep.findings?.length) lines.push("| — | (no findings) | | | | | |");
    lines.push("");
  }
  if (det?.evaluations) {
    lines.push(`Per-rule deterministic evaluations (raw \`evaluations\`), counts \`${JSON.stringify(det.counts)}\`:`, "", "| Rule | Description | Category | Outcome | Affected resource | Rationale |", "|---|---|---|---|---|---|");
    for (const e of det.evaluations) lines.push(`| ${e.ruleId} | ${e.description} | ${e.category} | **${e.outcome}** | ${e.affectedResource} | ${e.rationale} |`);
    lines.push("");
  }
  if (ada?.probes) {
    lines.push(`Adaptive probes (raw): overallClassification=\`${ada.overallClassification}\`, provider=\`${JSON.stringify(ada.provider)}\`, budgets=\`${JSON.stringify(ada.budgets)}\``, "");
    lines.push("```json", JSON.stringify(ada.probes, null, 1).slice(0, 2500), "```", "");
  }
}
writeFileSync(join(dir, "..", "E-scan-results.md"), lines.join("\n"));
console.log(lines.join("\n"));
