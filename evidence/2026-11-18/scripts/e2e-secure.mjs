import { writeFileSync } from "node:fs";
import { join } from "node:path";
const base = "http://127.0.0.1:3000", out = process.argv[2], auth = { authorization: `Bearer ${process.env.API_AUTH_TOKEN}` };
const get = async (p) => { const r = await fetch(base + p, { headers: auth }); return { status: r.status, json: await r.json() }; };
const targets = (await get("/api/v1/targets")).json;
writeFileSync(join(out, "targets-list-before-secure-scans.json"), JSON.stringify(targets, null, 2));
const secure = targets.filter((t) => t.fixtureRef === "lab://secure-agent");
console.log(`existing lab://secure-agent targets: ${secure.length} (id=${secure[0]?.id}, name="${secure[0]?.name}", createdAt=${secure[0]?.createdAt})`);
const index = [];
for (const mode of ["deterministic", "adaptive", "hybrid"]) {
  const r = await fetch(base + "/api/v1/scans", { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify({ targetId: secure[0].id, mode }) });
  const created = await r.json();
  console.log(`POST /api/v1/scans lab://secure-agent ${mode} -> ${r.status} id=${created.id}`);
  let job; for (let i = 0; i < 120; i++) { job = await get(`/api/v1/scans/${created.id}`); if (["completed", "failed", "cancelled", "partial"].includes(job.json.status)) break; await new Promise((s) => setTimeout(s, 500)); }
  const slug = `secure-agent-${mode}`;
  writeFileSync(join(out, `scan-${slug}.job.json`), JSON.stringify(job.json, null, 2));
  const report = await get(`/api/v1/scans/${created.id}/report`);
  writeFileSync(join(out, `scan-${slug}.report.json`), JSON.stringify(report.json, null, 2));
  const pdf = await fetch(base + `/api/v1/scans/${created.id}/report.pdf`, { headers: auth });
  const bytes = Buffer.from(await pdf.arrayBuffer());
  if (pdf.status === 200) writeFileSync(join(out, `scan-${slug}.report.pdf`), bytes);
  console.log(`${slug}: id=${created.id} job=${job.json.status} report=${report.status} pdf=${pdf.status} ${pdf.headers.get("content-type")} ${bytes.length}B magic=${bytes.subarray(0, 5)}`);
  index.push({ ref: "lab://secure-agent", mode, id: created.id, slug, status: job.json.status, reportStatus: report.status, pdfStatus: pdf.status, pdfBytes: bytes.length });
}
writeFileSync(join(out, "scan-index-secure-supplement.json"), JSON.stringify(index, null, 2));
