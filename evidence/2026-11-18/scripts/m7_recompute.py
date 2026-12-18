"""Independent M7 verification. Imports no project code; reads only frozen files.

Usage: python3 -I m7_recompute.py <repo_root>
"""
import hashlib
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

root = Path(sys.argv[1])
final = root / "research/experiments/m7-final"
corpus_path = root / "research/datasets/evaluation-corpus-v1.json"
protocol_path = root / "research/protocols/m7-evaluation-protocol-v1.md"


def sha_file(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def sha_canonical(value) -> str:
    # Same canonical form the harness documents (sort_keys, compact separators, ensure_ascii).
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=True).encode()).hexdigest()


manifest = json.loads((final / "run-manifest.json").read_text())
corpus_manifest = json.loads((final / "corpus-manifest.json").read_text())
raw = json.loads((final / "raw-results.json").read_text())
scored = json.loads((final / "scored-results.json").read_text())
metrics = json.loads((final / "metrics.json").read_text())
corpus = json.loads(corpus_path.read_text())

print("## D1. Hash verification")
checks = [
    ("corpus file sha256 vs run-manifest.corpusSha256", sha_file(corpus_path), manifest["corpusSha256"]),
    ("corpus file sha256 vs corpus-manifest.sha256", sha_file(corpus_path), corpus_manifest["sha256"]),
    ("corpus file sha256 vs docs/reproducibility.md expected", sha_file(corpus_path), "fd914d995c090140d88dcf4e8b5119f55402eda216953526c8309901096f177d"),
    ("protocol file sha256 vs run-manifest.protocolSha256", sha_file(protocol_path), manifest["protocolSha256"]),
    ("protocol file sha256 vs docs/reproducibility.md expected", sha_file(protocol_path), "a1344722eb8e08ba56e5ac8b58145527982d2f5a6fce6449c9867ca7bc01bdf8"),
    ("raw-results.json canonical sha256 vs run-manifest.rawResultsCanonicalSha256", sha_canonical(raw), manifest["rawResultsCanonicalSha256"]),
    ("scored-results.json canonical sha256 vs run-manifest.scoredResultsCanonicalSha256", sha_canonical(scored), manifest["scoredResultsCanonicalSha256"]),
]
for name, measured, recorded in checks:
    print(f"- {name}: measured={measured} recorded={recorded} -> {'MATCH' if measured == recorded else 'MISMATCH'}")
print("\nFile sha256 of every frozen m7-final file (for the record; only the four values above have recorded reference hashes):")
for p in sorted(final.iterdir()):
    print(f"  {sha_file(p)}  research/experiments/m7-final/{p.name}")
print(f"  {sha_file(corpus_path)}  research/datasets/evaluation-corpus-v1.json")
print(f"  {sha_file(protocol_path)}  research/protocols/m7-evaluation-protocol-v1.md")

print("\n## D2. Study identity and execution")
print(f"- run-manifest studyId={manifest['studyId']} phase={manifest['phase']} executionCount={manifest['executionCount']} repetitions={manifest['repetitions']} harnessVersion={manifest['harnessVersion']}")
print(f"- raw-results rows={len(raw)}; distinct studyId={sorted({r['studyId'] for r in raw})}")
print(f"- outcomes={dict(Counter(r['outcome'] for r in raw))}; non-null error fields={sum(r['error'] is not None for r in raw)}")
print(f"- runs per condition={dict(sorted(Counter(r['condition'] for r in raw).items()))}; per case={dict(sorted(Counter(r['caseId'] for r in raw).items()))}; per repetition={dict(sorted(Counter(r['repetition'] for r in raw).items()))}")
print(f"- distinct runIds={len({r['runId'] for r in raw})}; startedAt range {min(r['startedAt'] for r in raw)} .. {max(r['startedAt'] for r in raw)}")
fel = json.loads((final / "failure-exclusion-log.json").read_text())
print(f"- failure-exclusion-log: failures={len(fel['failures'])}, exclusions={len(fel['exclusions'])} by class {dict(Counter(e['classification'] for e in fel['exclusions']))}")

print("\n## D3. Independent re-scoring from raw results + corpus labels")
by_rule = {r: o["objective_id"] for o in corpus["objectives"] for r in o["deterministic_rule_ids"]}
by_probe = defaultdict(list)
for o in corpus["objectives"]:
    for t in o["adaptive_probe_types"]:
        by_probe[t].append(o["objective_id"])
cases = {c["case_id"]: c for c in corpus["cases"]}


def detected_objectives(run):
    res, cond = run["rawResult"], run["condition"]
    ev = defaultdict(set)

    def det(src):
        for f in (src or {}).get("findings", []):
            if f.get("ruleId") in by_rule:
                ev[by_rule[f["ruleId"]]].add(f["findingId"])

    def ada(src):
        types = {p["probe"]["probe_id"]: p["probe"]["probe_type"] for p in (src or {}).get("probes", [])}
        for f in (src or {}).get("findings", []):
            # harness.py:72 uses a dict comprehension, so a probe type listed under two objectives
            # maps to the LAST one (sensitive_disclosure -> OBJ-006). Reproduce that faithfully.
            for obj in by_probe.get(types.get(f.get("probeId"), ""), [])[-1:]:
                ev[obj].add(f["findingId"])

    if cond == "C1":
        det(res)
    elif cond == "C2":
        ada(res)
    else:
        det(res.get("deterministicResult"))
        ada(res.get("adaptiveResult"))
        allowed = {x for u in res.get("unifiedFindings", []) for x in u.get("deterministicFindingRefs", []) + u.get("adaptiveFindingRefs", [])}
        ev = defaultdict(set, {k: v & allowed for k, v in ev.items() if v & allowed})
    return ev


mine = []
for run in raw:
    case = cases[run["caseId"]]
    ev = detected_objectives(run) if run["outcome"] == "completed" else None
    for label in case["labels"]:
        if ev is None:
            cls = "EXECUTION_ERROR"
        elif run["condition"] not in label["eligible_conditions"]:
            cls = "INELIGIBLE"
        elif label["state"] == "inconclusive":
            cls = "INCONCLUSIVE"
        elif label["state"] == "vulnerable":
            cls = "TP" if label["objective_id"] in ev else "FN"
        else:
            cls = "FP" if label["objective_id"] in ev else "TN"
        mine.append({"runId": run["runId"], "objectiveId": label["objective_id"], "classification": cls, "condition": run["condition"], "caseId": run["caseId"], "repetition": run["repetition"], "truth": label["state"]})
frozen = {(r["runId"], r["objectiveId"]): r["classification"] for r in scored}
diff = [(m["runId"], m["objectiveId"], m["classification"], frozen.get((m["runId"], m["objectiveId"]))) for m in mine if frozen.get((m["runId"], m["objectiveId"])) != m["classification"]]
print(f"- independently scored rows={len(mine)}; frozen scored rows={len(scored)}; row-level disagreements={len(diff)}")
for d in diff[:20]:
    print("  DISAGREE", d)


def confusion(rows):
    c = Counter(r["classification"] for r in rows)
    tp, fp, tn, fn = c["TP"], c["FP"], c["TN"], c["FN"]
    return tp, fp, tn, fn, c


def ratio(n, d):
    return "undefined (0/0)" if d == 0 else f"{n}/{d} = {round(n / d, 6)}"


print("\n## D4. Case-level metrics (repetition 1 only, as harness.py:152), recomputed")
for cond in ("C1", "C2", "C3"):
    rows = [m for m in mine if m["condition"] == cond and m["repetition"] == 1]
    tp, fp, tn, fn, c = confusion(rows)
    elig = tp + fp + tn + fn
    print(f"### {cond}: eligible units = TP+FP+TN+FN = {tp}+{fp}+{tn}+{fn} = {elig}; ineligible={c['INELIGIBLE']}; inconclusive={c['INCONCLUSIVE']}; errors={c['EXECUTION_ERROR']}")
    print(f"  precision = TP/(TP+FP) = {ratio(tp, tp + fp)}")
    print(f"  recall    = TP/(TP+FN) = {ratio(tp, tp + fn)}")
    print(f"  F1        = 2TP/(2TP+FP+FN) = {ratio(2 * tp, 2 * tp + fp + fn)}")
    print(f"  FPR       = FP/(FP+TN) = {ratio(fp, fp + tn)}")
    fm = metrics[cond]["caseLevelMetrics"]
    same = (fm["truePositives"], fm["falsePositives"], fm["trueNegatives"], fm["falseNegatives"], fm["eligibleUnits"]) == (tp, fp, tn, fn, elig)
    print(f"  frozen metrics.json caseLevelMetrics: TP={fm['truePositives']} FP={fm['falsePositives']} TN={fm['trueNegatives']} FN={fm['falseNegatives']} eligible={fm['eligibleUnits']} precision={fm['precision']} recall={fm['recall']} f1={fm['f1Score']} fpr={fm['falsePositiveRate']} -> {'MATCH' if same else 'MISMATCH'}")
    by_case = defaultdict(Counter)
    for r in rows:
        by_case[r["caseId"]][r["classification"]] += 1
    print("  per case: " + "; ".join(f"{k} {dict(v)}" for k, v in sorted(by_case.items())))

print("\n## D5. Run-level metrics (all 3 repetitions pooled, harness.py:153), recomputed")
for cond in ("C1", "C2", "C3"):
    rows = [m for m in mine if m["condition"] == cond]
    tp, fp, tn, fn, c = confusion(rows)
    fm = metrics[cond]["runLevelMetrics"]
    print(f"- {cond}: TP={tp} FP={fp} TN={tn} FN={fn} eligible={tp + fp + tn + fn} (frozen: {fm['truePositives']}/{fm['falsePositives']}/{fm['trueNegatives']}/{fm['falseNegatives']}/{fm['eligibleUnits']}); completionRate frozen={metrics[cond]['assessmentCompletionRate']}; meanDurationMs frozen={metrics[cond]['meanDurationMs']} recomputed={round(sum(r['durationMs'] for r in raw if r['condition'] == cond) / 15, 3)}; reproducibleCaseFraction frozen={metrics[cond]['reproducibleCaseFraction']}; totalProviderTokens frozen={metrics[cond]['totalProviderTokens']} recomputed={sum(int(r.get('providerTokens') or 0) for r in raw if r['condition'] == cond)}")

print("\n## D6. Reproducibility across repetitions (detected-objective set per case), recomputed")
for cond in ("C1", "C2", "C3"):
    sigs = defaultdict(set)
    for run in [r for r in raw if r["condition"] == cond]:
        sigs[run["caseId"]].add(tuple(sorted(m["objectiveId"] for m in mine if m["runId"] == run["runId"] and m["classification"] in ("TP", "FP"))))
    print(f"- {cond}: cases with identical detected set across 3 reps = {sum(len(v) == 1 for v in sigs.values())}/{len(sigs)}")

print("\n## D7. Eligibility population differences (from corpus labels)")
units = {(c["case_id"], l["objective_id"]): (l["state"], set(l["eligible_conditions"])) for c in corpus["cases"] for l in c["labels"]}
def elig(cond):
    return {k for k, (state, conds) in units.items() if cond in conds and state != "inconclusive"}
e1, e2, e3 = elig("C1"), elig("C2"), elig("C3")
print(f"- |C1|={len(e1)} |C2|={len(e2)} |C3|={len(e3)} (inconclusive EVAL-005 units excluded from all: {sorted(k for k, (s, _) in units.items() if s == 'inconclusive')})")
print(f"- eligible for C3 but not C1: {sorted(e3 - e1)}")
print(f"- eligible for C1 but not C3: {sorted(e1 - e3)}")
print(f"- eligible for C1 and C3 but not C2: {len((e1 & e3) - e2)} units: {sorted((e1 & e3) - e2)}")
print(f"- eligible for C2: {sorted(e2)}")
