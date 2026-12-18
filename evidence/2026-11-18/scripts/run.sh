#!/bin/zsh
# usage: run.sh <logname> <command string>
# Runs command from repo root, logs command, start/end time, duration, exit code; redacts secrets.
ROOT="/Users/macbookpro/Documents/External App/Agentic-security-framework"
EV="$ROOT/evidence/2026-11-18"
name=$1; shift; cmd="$*"
cd "$ROOT"
redact() {
  python3 -c '
import sys,re,os
vals=[]
for line in open(os.path.join(sys.argv[1],".env")):
    line=line.strip()
    if "=" in line and not line.startswith("#"):
        k,v=line.split("=",1)
        if k in ("API_AUTH_TOKEN","SCANNER_SERVICE_TOKEN","DATABASE_URL","DATABASE_URL_DOCKER","ADAPTIVE_LLM_API_KEY") and len(v)>=6: vals.append(v)
for k in ("ASF_TEST_TOKEN","ASF_TEST_SCANNER_TOKEN","TEST_DATABASE_URL","ASF_DB_PASSWORD"):
    v=os.environ.get(k,"")
    if len(v)>=6: vals.append(v)
vals.sort(key=len,reverse=True)
for l in sys.stdin:
    for v in vals: l=l.replace(v,"[REDACTED]")
    l=re.sub(r"(postgres(?:ql)?://)[^@\s]+@",r"\1[REDACTED]@",l)
    l=re.sub(r"(Bearer\s+)[A-Za-z0-9._\-]{16,}",r"\1[REDACTED]",l)
    sys.stdout.write(l)
' "$ROOT"
}
start=$(python3 -c 'import time;print(time.time())')
{
  echo "# command: $cmd"
  echo "# cwd: $ROOT"
  echo "# started: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "----"
  zsh -c "$cmd" 2>&1
  rc=$?
  end=$(python3 -c 'import time;print(time.time())')
  echo "----"
  echo "# finished: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "# exit_code: $rc"
  echo "# duration_seconds: $(python3 -c "print(round($end-$start,2))")"
} | redact > "$EV/$name.log"
tail -3 "$EV/$name.log"
