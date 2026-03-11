export interface EnrichedTestCase {
  id: string;
  name: string;
  status: string;
  category: string;
  error: string | null;
  description: string | null;
}

export interface ScoreResult {
  score: number;
  grade: string;
  passed: number;
  failed: number;
  total: number;
  verdict: string;
  testCases: EnrichedTestCase[];
  testsExecuted: boolean;
}

function extractCategory(title: string): string {
  const t = title.toLowerCase();
  if (t.includes("clean") || t.includes("fill") || t.includes("duplicate")) return "Data Cleaning";
  if (t.includes("chart") || t.includes("visual") || t.includes("bar") || t.includes("area") || t.includes("png")) return "Visualization";
  if (t.includes("eda") || t.includes("histogram") || t.includes("correlation") || t.includes("summary")) return "Analytics";
  if (t.includes("login") || t.includes("auth") || t.includes("sign")) return "Authentication";
  if (t.includes("profile")) return "User Profile";
  if (t.includes("project")) return "Project Management";
  if (t.includes("pdf") || t.includes("report") || t.includes("export")) return "Reports";
  if (t.includes("ai") || t.includes("insight") || t.includes("bot")) return "AI Features";
  if (t.includes("navigation") || t.includes("route") || t.includes("tab") || t.includes("switch")) return "Navigation";
  if (t.includes("form") || t.includes("validation") || t.includes("required") || t.includes("error")) return "Forms";
  return "General";
}

const PASS_VALUES = ["passed", "pass", "success", "ok", "true", "completed", "done"];
const FAIL_VALUES = ["failed", "fail", "error", "timeout", "false", "crash", "skipped", "pending", "aborted"];

export function calculateScore(testResultsData: any, reportMarkdown: string | null): ScoreResult {
  let passed = 0;
  let failed = 0;
  let total = 0;
  let testCases: any[] = [];
  let testsExecuted = false;

  if (testResultsData) {
    try {
      const data = typeof testResultsData === "string"
        ? JSON.parse(testResultsData)
        : testResultsData;

      console.log(`[SCORE] Data structure keys: ${Object.keys(data || {}).join(", ")}`);

      // TestSprite format 1: direct array [{ ... }, ...]
      if (Array.isArray(data)) {
        testCases = data;
      }
      // TestSprite format 2: { "results": [...] }
      else if (data.results && Array.isArray(data.results)) {
        testCases = data.results;
      }
      // TestSprite format 3: { "test_cases": [...] }
      else if (data.test_cases && Array.isArray(data.test_cases)) {
        testCases = data.test_cases;
      }
      // TestSprite format 4: { "testResults": [...] }
      else if (data.testResults && Array.isArray(data.testResults)) {
        testCases = data.testResults;
      }
      // TestSprite format 5: { "tests": [...] }
      else if (data.tests && Array.isArray(data.tests)) {
        testCases = data.tests;
      }
      // TestSprite format 6: { "summary": { "passed": N, "failed": N } }
      else if (data.summary) {
        passed = data.summary.passed || data.summary.pass || 0;
        failed = data.summary.failed || data.summary.fail || 0;
        total = passed + failed || data.summary.total || 0;
        testsExecuted = total > 0;
      }
      // TestSprite format 7: { "passed": N, "failed": N }
      else if (typeof data.passed === "number") {
        passed = data.passed;
        failed = data.failed || 0;
        total = data.total || passed + failed;
        testsExecuted = total > 0;
      }
      // TestSprite format 8: nested { "data": { "results": [...] } }
      else if (data.data) {
        const inner = data.data;
        testCases = inner.results || inner.test_cases || inner.tests || (Array.isArray(inner) ? inner : []);
      }

      // FIX 2: Log the ACTUAL status values from the first 3 items before counting
      if (testCases.length > 0) {
        console.log(`[SCORE] Status field check on first 3 items:`);
        testCases.slice(0, 3).forEach((t: any, i: number) => {
          console.log(`[SCORE] Item ${i}: status="${t.status}" result="${t.result}" passed=${t.passed} executionStatus="${t.executionStatus}" testStatus="${t.testStatus}" errorMessage="${t.errorMessage || t.error || "none"}"`);
        });
      }

      // Count pass/fail from test cases array
      if (testCases.length > 0) {
        total = testCases.length;

        passed = testCases.filter((t: any) => {
          const statusStr = String(t.status || t.result || t.executionStatus || t.testStatus || "").toLowerCase();
          return PASS_VALUES.includes(statusStr) || t.passed === true;
        }).length;

        failed = testCases.filter((t: any) => {
          const statusStr = String(t.status || t.result || t.executionStatus || t.testStatus || "").toLowerCase();
          return FAIL_VALUES.some(v => statusStr.includes(v)) || t.passed === false;
        }).length;

        // KEY FIX: if NONE of the test cases have a status field, they are test
        // DEFINITIONS (generated but not executed). Don't count as failures.
        const hasAnyStatus = testCases.some((t: any) =>
          t.status || t.result || t.executionStatus || t.testStatus ||
          typeof t.passed === "boolean"
        );

        if (!hasAnyStatus) {
          console.log(`[SCORE] No status fields found — tests were generated but NOT executed (execution error occurred)`);
          testsExecuted = false;
          // Keep total so we can show "N tests were generated"
          passed = 0;
          failed = 0;
        } else {
          testsExecuted = true;
          // If neither passed nor failed was counted despite having status, treat remaining as failed
          if (passed === 0 && failed === 0) {
            failed = total;
          }
        }
      }

      console.log(`[SCORE] Counted: passed=${passed}, failed=${failed}, total=${total}, testsExecuted=${testsExecuted}`);
      if (testCases[0]) console.log(`[SCORE] Sample case: ${JSON.stringify(testCases[0]).substring(0, 300)}`);

    } catch (e: any) {
      console.error(`[SCORE] Parse error: ${e.message}`);
    }
  }

  // Fallback: parse markdown report for test counts
  if (total === 0 && reportMarkdown) {
    const passedTests = reportMarkdown.match(/\*\*Status:\*\*\s*✅\s*Passed/g);
    const failedTests = reportMarkdown.match(/\*\*Status:\*\*\s*❌\s*Failed/g);
    const partialTests = reportMarkdown.match(/\*\*Status:\*\*\s*⚠️\s*Partial/g);

    if (passedTests || failedTests || partialTests) {
      passed = (passedTests?.length || 0) + Math.floor((partialTests?.length || 0) * 0.5);
      failed = (failedTests?.length || 0) + Math.ceil((partialTests?.length || 0) * 0.5);
      total = (passedTests?.length || 0) + (failedTests?.length || 0) + (partialTests?.length || 0);
      testsExecuted = total > 0;
      console.log(`[SCORE] Parsed from Status: markers: passed=${passed}, failed=${failed}, total=${total}`);
    }

    if (total === 0) {
      const pct = reportMarkdown.match(/(\d+(?:\.\d+)?)\s*(?:of|\/)\s*(\d+)\s*(?:tests?\s*)?passed/i);
      if (pct) {
        passed = parseFloat(pct[1]);
        total = parseFloat(pct[2]);
        failed = total - passed;
        testsExecuted = true;
        console.log(`[SCORE] Parsed from fraction: passed=${passed}, total=${total}`);
      }
    }

    if (total === 0) {
      const pm = reportMarkdown.match(/(?:^|\n)\s*passed[:\s]+(\d+)/im);
      const fm = reportMarkdown.match(/(?:^|\n)\s*failed[:\s]+(\d+)/im);
      if (pm && fm) {
        passed = parseInt(pm[1], 10);
        failed = parseInt(fm[1], 10);
        total = passed + failed;
        testsExecuted = true;
        console.log(`[SCORE] Parsed from passed/failed labels: passed=${passed}, total=${total}`);
      }
    }

    if (total === 0) {
      const p = (reportMarkdown.match(/✅/g) || []).length;
      const f = (reportMarkdown.match(/❌/g) || []).length;
      if (p + f > 0) {
        passed = p;
        failed = f;
        total = p + f;
        testsExecuted = true;
        console.log(`[SCORE] Parsed from emojis: passed=${passed}, failed=${failed}`);
      }
    }
  }

  // Build enriched test cases for frontend display
  const enrichedTestCases: EnrichedTestCase[] = testCases.map((t: any) => ({
    id: t.testId || t.id || String(t.title || "").split("-")[0].trim(),
    name: t.title || t.name || t.testName || "Unknown Test",
    status: String(t.status || t.result || t.executionStatus || t.testStatus || (typeof t.passed === "boolean" ? (t.passed ? "passed" : "failed") : "not_executed")).toLowerCase(),
    category: t.category || t.type || extractCategory(t.title || t.name || ""),
    error: t.errorMessage || t.error || t.failureReason || t.message || null,
    description: t.description || null,
  }));

  const executedTotal = testsExecuted ? total : 0;
  const score = executedTotal > 0 ? Math.round((passed / executedTotal) * 100) : 0;

  let grade = "F";
  let verdict = "Not Ready ❌";
  if (!testsExecuted) {
    grade = "?";
    verdict = "Execution Error ⚠️";
  } else if (score >= 90) { grade = "A"; verdict = "Ship It! ✅"; }
  else if (score >= 75) { grade = "B"; verdict = "Almost There 🟡"; }
  else if (score >= 50) { grade = "C"; verdict = "Needs Work ⚠️"; }
  else if (score >= 25) { grade = "D"; verdict = "Significant Issues 🔴"; }

  console.log(`[SCORE] Final result: score=${score}, grade=${grade}, passed=${passed}, failed=${failed}, total=${total}, testsExecuted=${testsExecuted}`);

  return { score, grade, passed, failed, total: executedTotal, verdict, testCases: enrichedTestCases, testsExecuted };
}
