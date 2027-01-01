# <seconds> <label>: the three densities of the walls in the real config, each time in three fresh browsers.
end=$(( $(date +%s) + $1 )); n=0; dead=0; mkdir -p reports
while [ "$(date +%s)" -lt "$end" ]; do
  n=$((n + 1))
  DEBUG=pw:browser pnpm exec playwright test -c tests/e2e/playwright.config.ts --project=webkit repeat.webkit -g "at a density of" > reports/last.log 2>&1
  if grep -qE "has been closed|signal=SIG(SEGV|BUS|ABRT|ILL|TRAP)|Page crashed" reports/last.log; then
    dead=$((dead + 1)); cp reports/last.log "reports/dead-$n.log"; echo "$(date +%T) $2 turn $n: closed"
  fi
done
grep -E "[0-9]+ (passed|failed)" reports/last.log || true
echo "RESULT $2 turns $n (3 browsers each) closed $dead"
