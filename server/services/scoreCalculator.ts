export function calculateScore(testResultsData: any, reportMarkdown: string | null) {
  let passed = 0;
  let failed = 0;
  let total = 0;
  let testCases: any[] = [];

  if (testResultsData) {
    try {
      const data = typeof testResultsData === "string"
        ? JSON.parse(testResultsData)
        : testResultsData;

      console.log(`[SCORE] Data structure keys: ${Object.keys(data || {}).join(", ")}`);

      // TestSprite format 1: { "results": [...] }
      if (data.results && Array.isArray(data.results)) {
        testCases = data.results;
      }
      // TestSprite format 2: { "test_cases": [...] }
      else if (data.test_cases && Array.isArray(data.test_cases)) {
        testCases = data.test_cases;
      }
      // TestSprite format 3: { "testResults": [...] }
      else if (data.testResults && Array.isArray(data.testResults)) {
        testCases = data.testResults;
      }
      // TestSprite format 4: { "tests": [...] }
      else if (data.tests && Array.isArray(data.tests)) {
        testCases = data.tests;
      }
      // TestSprite format 5: direct array [{ id, status }, ...]
      else if (Array.isArray(data)) {
        testCases = data;
      }
      // TestSprite format 6: { "summary": { "passed": N, "failed": N } }
      else if (data.summary) {
        passed = data.summary.passed || data.summary.pass || 0;
        failed = data.summary.failed || data.summary.fail || 0;
        total = passed + failed || data.summary.total || 0;
      }
      // TestSprite format 7: { "passed": N, "failed": N }
      else if (typeof data.passed === "number") {
        passed = data.passed;
        failed = data.failed || 0;
        total = data.total || passed + failed;
      }
      // TestSprite format 8: nested { "data": { "results": [...] } }
      else if (data.data) {
        const inner = data.data;
        testCases = inner.results || inner.test_cases || inner.tests || (Array.isArray(inner) ? inner : []);
      }

      // Count pass/fail from test cases array
      if (testCases.length > 0) {
        total = testCases.length;
        passed = testCases.filter((t: any) => {
          const s = String(t.status || t.result || t.state || t.outcome || "").toLowerCase();
          return s === "passed" || s === "pass" || s === "success" || s === "true" || t.passed === true;
        }).length;
        failed = testCases.filter((t: any) => {
          const s = String(t.status || t.result || t.state || t.outcome || "").toLowerCase();
          return s === "failed" || s === "fail" || s === "error" || s === "false" || t.passed === false;
        }).length;
        // If neither passed nor failed was counted, treat all as failed
        if (passed === 0 && failed === 0) failed = total;
      }

      console.log(`[SCORE] Counted: passed=${passed}, failed=${failed}, total=${total}`);
      if (testCases[0]) console.log(`[SCORE] Sample case: ${JSON.stringify(testCases[0]).substring(0, 200)}`);

    } catch (e: any) {
      console.error(`[SCORE] Parse error: ${e.message}`);
    }
  }

  // Fallback: parse markdown report for test counts
  if (total === 0 && reportMarkdown) {
    // Pattern: "**Status:** ✅ Passed" / "**Status:** ❌ Failed"
    const passedTests = reportMarkdown.match(/\*\*Status:\*\*\s*✅\s*Passed/g);
    const failedTests = reportMarkdown.match(/\*\*Status:\*\*\s*❌\s*Failed/g);
    const partialTests = reportMarkdown.match(/\*\*Status:\*\*\s*⚠️\s*Partial/g);

    if (passedTests || failedTests || partialTests) {
      passed = (passedTests?.length || 0) + Math.floor((partialTests?.length || 0) * 0.5);
      failed = (failedTests?.length || 0) + Math.ceil((partialTests?.length || 0) * 0.5);
      total = (passedTests?.length || 0) + (failedTests?.length || 0) + (partialTests?.length || 0);
      console.log(`[SCORE] Parsed from Status: markers: passed=${passed}, failed=${failed}, total=${total}`);
    }

    // Pattern: "X of Y tests passed" or "X/Y tests passed"
    if (total === 0) {
      const pct = reportMarkdown.match(/(\d+(?:\.\d+)?)\s*(?:of|\/)\s*(\d+)\s*(?:tests?\s*)?passed/i);
      if (pct) {
        passed = parseFloat(pct[1]);
        total = parseFloat(pct[2]);
        failed = total - passed;
        console.log(`[SCORE] Parsed from fraction: passed=${passed}, total=${total}`);
      }
    }

    // Pattern: "passed: N" / "failed: N" on their own lines
    if (total === 0) {
      const pm = reportMarkdown.match(/(?:^|\n)\s*passed[:\s]+(\d+)/im);
      const fm = reportMarkdown.match(/(?:^|\n)\s*failed[:\s]+(\d+)/im);
      if (pm && fm) {
        passed = parseInt(pm[1], 10);
        failed = parseInt(fm[1], 10);
        total = passed + failed;
        console.log(`[SCORE] Parsed from passed/failed labels: passed=${passed}, total=${total}`);
      }
    }

    // Last resort: count ✅ and ❌ emojis
    if (total === 0) {
      const p = (reportMarkdown.match(/✅/g) || []).length;
      const f = (reportMarkdown.match(/❌/g) || []).length;
      if (p + f > 0) {
        passed = p;
        failed = f;
        total = p + f;
        console.log(`[SCORE] Parsed from emojis: passed=${passed}, failed=${failed}`);
      }
    }
  }

  const score = total > 0 ? Math.round((passed / total) * 100) : 0;

  let grade = "F";
  let verdict = "Not Ready ❌";
  if (score >= 90) { grade = "A"; verdict = "Ship It! ✅"; }
  else if (score >= 75) { grade = "B"; verdict = "Almost There 🟡"; }
  else if (score >= 50) { grade = "C"; verdict = "Needs Work ⚠️"; }
  else if (score >= 25) { grade = "D"; verdict = "Significant Issues 🔴"; }

  console.log(`[SCORE] Final result: score=${score}, grade=${grade}, passed=${passed}, failed=${failed}, total=${total}`);

  return { score, grade, passed, failed, total, verdict };
}
