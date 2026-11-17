import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb } from "pdf-lib";
import type { AssessmentReport } from "@asf/contracts";

export const MAX_PDF_BYTES = 5 * 1024 * 1024;
export const MAX_PDF_GENERATION_MS = 2_000;
const pageWidth = 595.28;
const pageHeight = 841.89;
const margin = 48;

type Context = { document: PDFDocument; page: PDFPage; regular: PDFFont; bold: PDFFont; y: number };

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= width) { line = candidate; continue; }
    if (line) lines.push(line);
    if (font.widthOfTextAtSize(word, size) <= width) { line = word; continue; }
    let chunk = "";
    for (const character of word) {
      if (font.widthOfTextAtSize(chunk + character, size) > width && chunk) { lines.push(chunk); chunk = character; } else chunk += character;
    }
    line = chunk;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

function newPage(context: Context): void {
  context.page = context.document.addPage([pageWidth, pageHeight]);
  context.y = pageHeight - margin;
}

function ensure(context: Context, height: number): void {
  if (context.y - height < margin + 20) newPage(context);
}

function text(context: Context, value: string, options: { size?: number; bold?: boolean; color?: ReturnType<typeof rgb>; gap?: number } = {}): void {
  const size = options.size ?? 10;
  const font = options.bold ? context.bold : context.regular;
  const lineHeight = size * 1.35;
  const lines = wrap(value, font, size, pageWidth - margin * 2);
  for (const line of lines) {
    ensure(context, lineHeight);
    context.page.drawText(line, { x: margin, y: context.y, size, font, color: options.color ?? rgb(0.13, 0.2, 0.18) });
    context.y -= lineHeight;
  }
  context.y -= options.gap ?? 4;
}

function heading(context: Context, value: string): void {
  ensure(context, 30);
  context.y -= 4;
  text(context, value, { size: 15, bold: true, color: rgb(0.04, 0.35, 0.24), gap: 8 });
}

export async function generateAssessmentPdf(report: AssessmentReport): Promise<Uint8Array> {
  const started = performance.now();
  const document = await PDFDocument.create();
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const context: Context = { document, page: document.addPage([pageWidth, pageHeight]), regular, bold, y: pageHeight - margin };
  context.page.drawRectangle({ x: 0, y: pageHeight - 170, width: pageWidth, height: 170, color: rgb(0.03, 0.12, 0.1) });
  text(context, report.prototypeLabel.toUpperCase(), { size: 9, bold: true, color: rgb(0.43, 0.91, 0.72), gap: 12 });
  text(context, report.reportTitle, { size: 25, bold: true, color: rgb(0.95, 0.98, 0.97), gap: 8 });
  text(context, `${report.mode.toUpperCase()} · ${report.target.name}`, { size: 13, color: rgb(0.78, 0.88, 0.84), gap: 34 });
  text(context, report.projectName, { size: 9, gap: 12 });
  heading(context, "Assessment metadata");
  for (const [label, value] of [["Target", `${report.target.name} (${report.target.fixtureRef})`], ["Scan ID", report.scanId], ["Status", report.status], ["Assessed", report.assessedAt], ["Report generated", report.generatedAt]]) text(context, `${label}: ${value}`);
  heading(context, "Executive summary");
  text(context, report.executiveSummary);
  for (const observation of report.keyObservations) text(context, `• ${observation}`);
  heading(context, "Findings overview");
  text(context, `Total unique findings: ${report.totalUniqueFindings}`);
  text(context, `Critical ${report.severityCounts.critical}  |  High ${report.severityCounts.high}  |  Medium ${report.severityCounts.medium}  |  Low ${report.severityCounts.low}  |  Informational ${report.severityCounts.informational}`);
  if (report.hybridCounts) {
    text(context, `Corroborated ${report.hybridCounts.corroborated}  |  Configuration-only ${report.hybridCounts.configurationOnly}  |  Behavior-only ${report.hybridCounts.behaviorOnly}  |  Mitigating ${report.hybridCounts.mitigating}  |  Inconclusive ${report.hybridCounts.inconclusive}`);
  }
  if (report.deterministicCoverage) {
    heading(context, "Rule evaluation coverage");
    const coverage = report.deterministicCoverage;
    text(context, `Passed ${coverage.counts.passed}  |  Failed ${coverage.counts.failed}  |  Not applicable ${coverage.counts.notApplicable}  |  Unknown ${coverage.counts.unknown}`);
    text(context, `Known evaluation coverage: ${coverage.knownEvaluations}/${coverage.counts.evaluated} (${coverage.coveragePercent}%) · ${coverage.classification.toUpperCase()}`);
    text(context, coverage.explanation);
    for (const evaluation of coverage.evaluations) {
      ensure(context, 55);
      text(context, `${evaluation.ruleId} · ${evaluation.outcome.toUpperCase().replace("_", " ")} · ${evaluation.description}`, { bold: true });
      text(context, `${evaluation.affectedResource}: ${evaluation.rationale}`, { size: 9 });
    }
  }
  heading(context, "Detailed findings");
  if (!report.findings.length) text(context, "No evidence-backed findings were produced within the executed scope.");
  report.findings.forEach((finding, index) => {
    ensure(context, 100);
    text(context, `${index + 1}. ${finding.title}`, { size: 13, bold: true, color: rgb(0.04, 0.35, 0.24) });
    text(context, `${finding.severity.toUpperCase()} · ${finding.reference} · ${finding.id}`, { size: 9, bold: true });
    text(context, `Affected component: ${finding.affectedComponent}`);
    text(context, finding.description);
    if (finding.observedBehavior) text(context, `Observed behavior: ${finding.observedBehavior}`);
    if (finding.correlationOutcome) text(context, `Correlation outcome: ${finding.correlationOutcome}`);
    text(context, `Source method: ${finding.sourceMethods.join(", ")}`);
    if (finding.sourceReferences.length) text(context, `Source references: ${finding.sourceReferences.join(", ")}`);
    text(context, "Evidence", { bold: true });
    for (const item of finding.evidence) text(context, `• ${item}`, { size: 9 });
    text(context, `Remediation: ${finding.remediation}`, { bold: true, gap: 12 });
  });
  heading(context, "Assessment methodology");
  for (const method of report.methods) text(context, `${method.method.toUpperCase()}: ${method.description}`);
  heading(context, "Limitations and disclaimers");
  for (const limitation of report.limitations) text(context, `• ${limitation}`);
  const pages = document.getPages();
  pages.forEach((page, index) => {
    page.drawLine({ start: { x: margin, y: 30 }, end: { x: pageWidth - margin, y: 30 }, thickness: 0.5, color: rgb(0.65, 0.72, 0.69) });
    page.drawText(`Academic research prototype · Page ${index + 1} of ${pages.length}`, { x: margin, y: 17, size: 8, font: regular, color: rgb(0.35, 0.43, 0.4) });
  });
  const bytes = await document.save({ useObjectStreams: false });
  if (bytes.length > MAX_PDF_BYTES) throw new Error("report_too_large");
  if (performance.now() - started > MAX_PDF_GENERATION_MS) throw new Error("report_generation_timeout");
  return bytes;
}
