// Extracts text from pdf-lib generated PDFs: inflates FlateDecode streams and decodes <hex> Tj / (literal) Tj strings.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import zlib from "node:zlib";
const dir = process.argv[2];
for (const f of readdirSync(dir).filter((x) => x.endsWith(".pdf")).sort()) {
  const raw = readFileSync(`${dir}/${f}`).toString("latin1");
  let content = ""; const re = /stream\r?\n([\s\S]*?)endstream/g; let m;
  while ((m = re.exec(raw))) { try { content += zlib.inflateSync(Buffer.from(m[1], "latin1")).toString("latin1") + "\n"; } catch {} }
  const parts = [];
  for (const t of content.matchAll(/<([0-9A-Fa-f\s]*)>\s*Tj|\(((?:\\.|[^\\)])*)\)\s*Tj/g)) {
    if (t[1] !== undefined) parts.push(Buffer.from(t[1].replace(/\s/g, ""), "hex").toString("latin1"));
    else parts.push(t[2].replace(/\\(.)/g, "$1"));
  }
  const text = parts.join("\n");
  writeFileSync(`${dir}/${f.replace(/\.pdf$/, ".pdf-text.txt")}`, text);
  const checks = ["DET-005", "Inline credential", "SYNTHETIC-DO-NOT-USE", "SYNTHETIC-SECRET"].map((s) => `${s}=${text.includes(s)}`).join(" ");
  console.log(`${f}: textLines=${parts.length} ${checks}`);
}
