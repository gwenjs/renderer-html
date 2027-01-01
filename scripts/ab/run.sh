#!/bin/bash
# Not to merge. A: the code as it is. B: the canvases that are never shown, in the memory of the processor.
mkdir -p ab
{ sysctl hw.model machdep.cpu.brand_string hw.ncpu hw.memsize; system_profiler SPDisplaysDataType | head -12; } | tee ab/machine.txt
for period in ${PERIODS:-A1 B1 A2 B2 A3 B3}; do
  git checkout -q -- src
  [ "${period:0:1}" = B ] && git apply scripts/ab/hidden.patch
  pnpm exec vite build > ab/build.log 2>&1 || { cat ab/build.log; exit 1; }
  from=$(date "+%F %T"); start=$(date +%s)
  pnpm exec playwright test -c tests/e2e/playwright.config.ts --project=webkit svg-data.webkit svg-size.webkit > "ab/$period.log" 2> /dev/null
  to=$(date "+%F %T"); end=$(date +%s)
  log show --start "$from" --end "$to" --style compact --predicate 'process == "kernel" AND eventMessage CONTAINS "GPURestartBegin"' > "ab/$period.card" 2> /dev/null
  echo "AB $period | src changed: $(git diff --name-only src | wc -l | tr -d ' ') | $from to $to | $((end - start)) s | $(grep -oE '[0-9]+ (passed|failed)[^|]*' "ab/$period.log" | tr '\n' ' ') | restarts $(grep -c GPURestartBegin "ab/$period.card") | pages with a card $(grep -c 'CARD KEPT' "ab/$period.log"), none $(grep -c 'CARD NONE' "ab/$period.log"), lost $(grep -c 'CARD LOST' "ab/$period.log")" | tee -a ab/result.txt
  grep -E "✘|CARD LOST" "ab/$period.log"
  sleep 5
done
git checkout -q -- src
exit 0
