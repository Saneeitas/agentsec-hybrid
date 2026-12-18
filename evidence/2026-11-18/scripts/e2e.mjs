// E2E evidence driver: uses only the public API on 127.0.0.1:3000, as a dashboard user would.
// Writes JSON/PDF artefacts into the evidence folder. Never writes the token.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const base = "http://127.0.0.1:3000";
const token = process.env.API_AUTH_TOKEN;
const out = process.argv[2];
mkdirSync(out, { recursive: true });
const log = [];
const note = (line) => { log.push(line); console.log(line); };

async function call(method, path, body, { auth = true, raw = false } = {}) {
  const headers = {};
  if (auth) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  const response = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  if (raw) return { status: response.status, headers: Object.fromEntries(response.headers), bytes: Buffer.from(await response.arrayBuffer()) };
  const text = await response.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: response.status, json };
}
const save = (name, value) => writeFileSync(join(out, name), typeof value === "string" || Buffer.isBuffer(value) ? value : JSON.stringify(value, null, 2));

// 1. Fixture catalogue
const fixtures = await call("GET", "/api/v1/fixtures");
save("fixtures-catalog.json", fixtures);
note(`GET /api/v1/fixtures -> ${fixtures.status}; ${fixtures.json.length} fixtures: ${fixtures.json.map((f) => `${f.fixtureRef}[${f.supportedModes.join(",")}]`).join("; ")}`);

// 2. Negative checks
const negatives = {};
negatives.noToken = await call("GET", "/api/v1/scans", undefined, { auth: false });
negatives.wrongToken = await (async () => { const r = await fetch(base + "/api/v1/scans", { headers: { authorization: "Bearer " + "x".repeat(40) } }); return { status: r.status, json: await r.json().catch(() => null) }; })();
negatives.unknownFixture = await call("POST", "/api/v1/targets", { name: "Unknown", fixtureRef: "lab://does-not-exist", authorizationConfirmed: true });
for (const ref of (process.env.HELD_OUT_REFS || "").split(",").filter(Boolean)) {
  negatives[`heldOut:${ref}`] = await call("POST", "/api/v1/targets", { name: "Held out", fixtureRef: ref, authorizationConfirmed: true });
}
negatives.nonLabScheme = await call("POST", "/api/v1/targets", { name: "External", fixtureRef: "https://example.com", authorizationConfirmed: true });
negatives.missingAuthorizationConfirmation = await call("POST", "/api/v1/targets", { name: "No confirm", fixtureRef: "lab://vulnerable-agent" });

// 3. Register every catalogue fixture
const targets = {};
for (const fixture of fixtures.json) {
  const created = await call("POST", "/api/v1/targets", { name: `Evidence ${fixture.displayName ?? fixture.fixtureRef}`, fixtureRef: fixture.fixtureRef, description: "Evidence run 2026-11-18", authorizationConfirmed: true });
  note(`POST /api/v1/targets ${fixture.fixtureRef} -> ${created.status} id=${created.json.id}`);
  targets[fixture.fixtureRef] = created.json;
}
negatives.duplicateFixture = await call("POST", "/api/v1/targets", { name: "Dup", fixtureRef: "lab://vulnerable-agent", authorizationConfirmed: true });
// Edit name/description; fixtureRef must be unchangeable
const vulnId = targets["lab://vulnerable-agent"].id;
negatives.patchNameDescription = await call("PATCH", `/api/v1/targets/${vulnId}`, { name: "Evidence Vulnerable Agent (renamed)", description: "edited" });
negatives.patchFixtureRefRejected = await call("PATCH", `/api/v1/targets/${vulnId}`, { fixtureRef: "lab://secure-agent" });
negatives.targetAfterPatch = await call("GET", `/api/v1/targets/${vulnId}`);

// Unsupported mode for each fixture
for (const fixture of fixtures.json) {
  for (const mode of ["deterministic", "adaptive", "hybrid"]) {
    if (fixture.supportedModes.includes(mode)) continue;
    negatives[`unsupportedMode:${fixture.fixtureRef}:${mode}`] = await call("POST", "/api/v1/scans", { targetId: targets[fixture.fixtureRef].id, mode });
  }
}

// 4. Scan plan (E2)
const plan = [
  ["lab://vulnerable-agent", "deterministic"], ["lab://vulnerable-agent", "adaptive"], ["lab://vulnerable-agent", "hybrid"],
  ["lab://incomplete-agent", "deterministic"],
  ...(fixtures.json.find((f) => f.fixtureRef === "lab://secure-agent")?.supportedModes ?? []).map((mode) => ["lab://secure-agent", mode])
];
const scans = [];
for (const [ref, mode] of plan) {
  const created = await call("POST", "/api/v1/scans", { targetId: targets[ref].id, mode });
  note(`POST /api/v1/scans ${ref} ${mode} -> ${created.status} id=${created.json.id} status=${created.json.status}`);
  // PDF export before completion (should be refused)
  const early = await call("GET", `/api/v1/scans/${created.json.id}/report.pdf`);
  scans.push({ ref, mode, id: created.json.id, createStatus: created.status, earlyPdf: { status: early.status, body: early.json } });
}

// 5. Poll to terminal state
const terminal = new Set(["completed", "failed", "cancelled", "partial"]);
for (const scan of scans) {
  let job;
  for (let i = 0; i < 120; i++) {
    job = await call("GET", `/api/v1/scans/${scan.id}`);
    if (terminal.has(job.json.status)) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  const slug = `${scan.ref.replace("lab://", "")}-${scan.mode}`;
  save(`scan-${slug}.job.json`, job.json);
  const report = await call("GET", `/api/v1/scans/${scan.id}/report`);
  save(`scan-${slug}.report.json`, report.json);
  const pdf = await call("GET", `/api/v1/scans/${scan.id}/report.pdf`, undefined, { raw: true });
  if (pdf.status === 200) save(`scan-${slug}.report.pdf`, pdf.bytes);
  Object.assign(scan, { slug, status: job.json.status, reportStatus: report.status, pdfStatus: pdf.status, pdfContentType: pdf.headers["content-type"], pdfBytes: pdf.bytes.length, pdfMagic: pdf.bytes.subarray(0, 5).toString() });
  note(`${slug}: id=${scan.id} job=${job.json.status} report=${report.status} pdf=${pdf.status} ${pdf.headers["content-type"]} ${pdf.bytes.length}B magic=${scan.pdfMagic}`);
}

// Cancel flow on a fresh queued job (records state machine behaviour; does not affect the scans above)
const cancelProbe = await call("POST", "/api/v1/scans", { targetId: vulnId, mode: "deterministic" });
const cancelled = await call("POST", `/api/v1/scans/${cancelProbe.json.id}/cancel`);
await new Promise((r) => setTimeout(r, 1500));
const afterCancel = await call("GET", `/api/v1/scans/${cancelProbe.json.id}`);
negatives.cancelFlow = { createStatus: cancelProbe.status, cancelStatus: cancelled.status, statusImmediatelyAfterCancel: cancelled.json.status, statusAfter1500ms: afterCancel.json.status, pdfAfterCancel: (await call("GET", `/api/v1/scans/${cancelProbe.json.id}/report.pdf`)).status };

save("negative-checks.json", Object.fromEntries(Object.entries(negatives).map(([k, v]) => [k, v])));
save("scan-index.json", scans);
save("driver-log.txt", log.join("\n") + "\n");
for (const [k, v] of Object.entries(negatives)) note(`NEG ${k}: ${v.status ?? JSON.stringify(v)} ${v.json ? JSON.stringify(v.json).slice(0, 140) : ""}`);
