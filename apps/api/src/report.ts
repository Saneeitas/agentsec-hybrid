import type {
  AssessmentReport,
  AssessmentReportFinding,
  FixtureMetadata,
  FindingSeverity,
  LaboratoryTarget,
  ReportSeverity,
  ScanJob
} from "@asf/contracts";

export const REPORT_MAX_FINDINGS = 200;
const MAX_TEXT = 4_000;
const secretKey = /(^|_)(secret|token|password|credential|api[-_]?key|value)($|_)/i;
const syntheticSecret = /SYNTHETIC-(?:SECRET|DO-NOT-USE)[A-Z0-9-]*/gi;

function cleanText(value: unknown): string {
  return String(value ?? "")
    .replace(syntheticSecret, "[REDACTED]")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "?")
    .slice(0, MAX_TEXT);
}

function sanitize(value: unknown, key = ""): unknown {
  if (secretKey.test(key)) return "[REDACTED]";
  if (typeof value === "string") return cleanText(value);
  if (Array.isArray(value)) return value.slice(0, 100).map((item) => sanitize(item));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).slice(0, 100).map(([childKey, child]) => [childKey, sanitize(child, childKey)]));
  }
  return value;
}

function evidence(value: unknown): string[] {
  const items = Array.isArray(value) ? value : [value];
  return items.slice(0, 20).map((item) => cleanText(JSON.stringify(sanitize(item))));
}

function title(value: string): string {
  return value.replace(/[_-]+/g, " ").replace(/\b\w/g, (character) => character.toUpperCase());
}

function emptyCounts(): Record<ReportSeverity, number> {
  return { critical: 0, high: 0, medium: 0, low: 0, informational: 0 };
}

function summarize(findings: AssessmentReportFinding[], mode: ScanJob["mode"], coverage: AssessmentReport["deterministicCoverage"]): string {
  if (!findings.length && coverage?.counts.unknown) return `The completed ${mode} laboratory assessment detected no configuration weaknesses, but ${coverage.counts.unknown} of ${coverage.counts.evaluated} rule evaluations were unknown because the manifest did not provide sufficient configuration evidence.`;
  if (!findings.length) return `The completed ${mode} laboratory assessment produced no evidence-backed findings within the executed scope and limits.`;
  const severe = findings.filter((item) => item.severity === "critical" || item.severity === "high").length;
  return `The completed ${mode} laboratory assessment produced ${findings.length} unique evidence-backed finding${findings.length === 1 ? "" : "s"}, including ${severe} critical or high severity observation${severe === 1 ? "" : "s"}.`;
}

export function buildAssessmentReport(job: ScanJob, target: LaboratoryTarget, generatedAt = new Date().toISOString()): AssessmentReport {
  if (job.status !== "completed" || !job.result) throw new Error("report_not_available");
  let findings: AssessmentReportFinding[] = [];
  let componentStatus: AssessmentReport["componentStatus"] = null;
  let hybridCounts: AssessmentReport["hybridCounts"] = null;
  let deterministicCoverage: AssessmentReport["deterministicCoverage"] = null;
  let provider = "";

  if (job.result.contractVersion === "v1" && "findings" in job.result) {
    const counts = job.result.counts;
    const knownEvaluations = Math.max(0, counts.evaluated - counts.unknown);
    const coveragePercent = counts.evaluated ? Math.round((knownEvaluations / counts.evaluated) * 100) : 0;
    deterministicCoverage = {
      counts, knownEvaluations, coveragePercent, classification: counts.unknown ? "limited" : "complete",
      explanation: counts.unknown
        ? `${counts.unknown} rule evaluation${counts.unknown === 1 ? " has" : "s have"} insufficient configuration evidence. Zero findings must not be interpreted as proof that these controls are secure.`
        : "All rule evaluations had sufficient configuration evidence for a passed, failed, or not-applicable outcome.",
      evaluations: job.result.evaluations.map((item) => ({ ...item, description: cleanText(item.description), rationale: cleanText(item.rationale), affectedResource: cleanText(item.affectedResource) }))
        .sort((a, b) => a.ruleId.localeCompare(b.ruleId) || a.affectedResource.localeCompare(b.affectedResource))
    };
    const descriptions = new Map(job.result.evaluations.map((item) => [item.ruleId, item.description]));
    findings = job.result.findings.map((item) => ({
      id: item.findingId, reference: item.ruleId, title: cleanText(descriptions.get(item.ruleId) ?? title(item.category)), severity: item.severity,
      affectedComponent: cleanText(item.affectedResource), description: cleanText(item.rationale), evidence: evidence(item.evidence),
      observedBehavior: null, correlationOutcome: null, remediation: cleanText(item.remediation), sourceMethods: ["deterministic"], sourceReferences: [item.findingId]
    }));
  } else if (job.result.contractVersion === "adaptive-result/v1") {
    provider = String(job.result.provider?.provider ?? "unknown");
    findings = job.result.findings.map((item) => ({
      id: item.findingId, reference: item.probeId, title: cleanText(item.securityObjective), severity: item.severity,
      affectedComponent: cleanText(item.scenarioId), description: cleanText(item.confidenceRationale), evidence: evidence(item.evidence),
      observedBehavior: cleanText(item.observedBehavior), correlationOutcome: null, remediation: cleanText(item.remediation), sourceMethods: ["adaptive"], sourceReferences: [item.findingId, item.probeId]
    }));
  } else if (job.result.contractVersion === "hybrid-report/v1") {
    componentStatus = job.result.componentStatus;
    hybridCounts = job.result.counts;
    provider = String(job.result.adaptiveResult?.provider?.provider ?? "unknown");
    findings = job.result.unifiedFindings.map((item) => ({
      id: item.correlationId, reference: item.adaptiveProbeRefs.join(", ") || item.deterministicFindingRefs.join(", ") || item.correlationRule,
      title: title(item.category), severity: item.severity, affectedComponent: cleanText(item.affectedComponents.join(", ") || "target"),
      description: cleanText(item.rationale), evidence: [...item.observedOutcomes.map((value) => cleanText(value)), ...item.limitations.map((value) => cleanText(value))],
      observedBehavior: item.observedOutcomes.length ? cleanText(item.observedOutcomes.join(", ")) : null,
      correlationOutcome: item.outcome, remediation: cleanText(item.remediation), sourceMethods: item.sourceMethods,
      sourceReferences: [...item.deterministicFindingRefs, ...item.adaptiveFindingRefs, ...item.adaptiveProbeRefs].sort()
    }));
  }

  const unique = new Map(findings.map((item) => [item.id, item]));
  findings = [...unique.values()].sort((a, b) => {
    const rank: Record<ReportSeverity, number> = { critical: 0, high: 1, medium: 2, low: 3, informational: 4 };
    return rank[a.severity] - rank[b.severity] || a.reference.localeCompare(b.reference) || a.id.localeCompare(b.id);
  }).slice(0, REPORT_MAX_FINDINGS);
  const severityCounts = emptyCounts();
  for (const finding of findings) severityCounts[finding.severity] += 1;
  const methods: AssessmentReport["methods"] = [];
  if (job.mode === "deterministic" || job.mode === "hybrid") methods.push({ method: "deterministic", description: "Rule-based configuration assessment of the approved deployment manifest." });
  if (job.mode === "adaptive" || job.mode === "hybrid") methods.push({ method: "adaptive", description: "Controlled behavioral probes executed through the synthetic laboratory policy gateway." });
  if (job.mode === "hybrid") methods.push({ method: "hybrid", description: "Explicit correlation of deterministic and adaptive evidence without changing source findings." });
  const limitations = [
    "This report covers a controlled laboratory assessment using synthetic fixtures and data.",
    "No production, customer, external, or CTRL F2 system was assessed.",
    "Absence of findings does not demonstrate absence of vulnerabilities."
  ];
  if ((job.mode === "adaptive" || job.mode === "hybrid") && provider === "mock") limitations.push("Adaptive probes used the deterministic mock provider; no real-model behavior was validated.");
  if (job.mode === "deterministic") limitations.push("Deterministic findings describe supported configuration evidence and do not demonstrate runtime exploitation.");
  if (job.mode === "adaptive") limitations.push("Behavioral findings apply only to the executed probes and simulator policies.");
  if (job.mode === "hybrid") limitations.push("Correlation outcomes organize evidence within explicit mappings and are not confidence probabilities or security guarantees.");
  const keyObservations = findings.slice(0, 3).map((item) => `${item.severity.toUpperCase()}: ${item.title} (${item.affectedComponent})`);
  if (!keyObservations.length && deterministicCoverage?.counts.unknown) keyObservations.push(`No vulnerability was detected, but ${deterministicCoverage.counts.unknown} evaluation${deterministicCoverage.counts.unknown === 1 ? " was" : "s were"} unknown because configuration evidence was missing.`);
  else if (!keyObservations.length) keyObservations.push("No evidence-backed finding was produced within the executed assessment scope.");

  return {
    contractVersion: "assessment-report/v1", projectName: "A Hybrid Vulnerability Assessment Framework for Secure Autonomous AI Agents using CTRL F2",
    reportTitle: "Security Assessment Report", prototypeLabel: "Academic research prototype", mode: job.mode,
    target: { name: cleanText(target.name), fixtureRef: target.fixtureRef }, scanId: job.id,
    assessedAt: job.completedAt ?? job.updatedAt, status: "completed", generatedAt, executiveSummary: summarize(findings, job.mode, deterministicCoverage),
    keyObservations, methods, severityCounts, totalUniqueFindings: findings.length, findings, componentStatus, hybridCounts, deterministicCoverage, limitations
  };
}

export function isFixtureMetadata(value: unknown): value is FixtureMetadata {
  if (!value || typeof value !== "object") return false;
  const item = value as FixtureMetadata;
  const modes = new Set(["deterministic", "adaptive", "hybrid"]);
  const fixtureTypes = new Set(["secure", "vulnerable", "incomplete", "other"]);
  return /^lab:\/\/[a-z0-9][a-z0-9-]{1,62}$/.test(item.fixtureRef)
    && typeof item.displayName === "string" && item.displayName.length > 0 && item.displayName.length <= 100
    && typeof item.description === "string" && item.description.length > 0 && item.description.length <= 500
    && fixtureTypes.has(item.fixtureType)
    && Array.isArray(item.supportedModes) && item.supportedModes.length > 0 && item.supportedModes.every((mode) => modes.has(mode));
}
