export interface EnrichedTestCase {
  id: string;
  name: string;
  status: string;
  category: string;
  error: string | null;
  description: string | null;
  visualizationUrl: string | null;
  assertions: string[];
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

interface MarkdownTestInfo {
  id: string;
  visualizationUrl: string | null;
  assertions: string[];
  status: string | null;
}

function parseMarkdownForTestInfo(markdown: string): Map<string, MarkdownTestInfo> {
  const map = new Map<string, MarkdownTestInfo>();
  if (!markdown) return map;

  // Split by "Test TC" or "### TC" to get each test block
  const blocks = markdown.split(/(?=(?:Test\s+TC|#{1,4}\s*TC)\d+)/gi).filter(b => b.trim().length > 20);

  for (const block of blocks) {
    const idMatch = block.match(/(?:Test\s+|#{1,4}\s*)(TC\d+)/i);
    if (!idMatch) continue;

    const id = idMatch[1].toUpperCase();

    // Extract visualization URL
    const vizMatch = block.match(/https:\/\/www\.testsprite\.com\/dashboard\/[^\s\n)>"']+/);

    // Extract status
    const statusMatch = block.match(/\*\*?Status:?\*\*?\s*(❌\s*Failed|✅\s*Passed|⚠️\s*Partial)/i);
    let status: string | null = null;
    if (statusMatch) {
      status = statusMatch[1].includes("Passed") ? "passed" : statusMatch[1].includes("Partial") ? "partial" : "failed";
    }

    // Extract assertions / bullet points
    const assertions: string[] = [];
    const bulletMatches = block.matchAll(/^[•\-\*]\s*(.+)$/gm);
    for (const m of bulletMatches) {
      const text = m[1].trim();
      if (text.length > 5 && !text.startsWith("http")) assertions.push(text);
    }
    const assertionMatches = block.matchAll(/ASSERTION[S]?:\s*(.+)/g);
    for (const m of assertionMatches) assertions.push(m[1].trim());

    const vizUrl = vizMatch ? vizMatch[0] : null;

    // The viz URL ends with the test case UUID: .../tests/PROJECT_UUID/TEST_CASE_UUID
    // This is the BEST way to match with testCases array (which uses UUIDs as IDs)
    let uuidFromUrl: string | null = null;
    if (vizUrl) {
      const uuidMatch = vizUrl.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
      if (uuidMatch) uuidFromUrl = uuidMatch[1];
    }

    const info = { id, visualizationUrl: vizUrl, assertions: assertions.slice(0, 3), status };
    map.set(id, info);  // Index by TC-style ID (TC025)
    if (uuidFromUrl) map.set(uuidFromUrl, info);  // ALSO index by UUID for direct match
  }

  console.log(`[SCORE] Parsed ${map.size} test blocks from markdown`);
  if (map.size > 0) {
    const sample = [...map.entries()][0];
    console.log(`[SCORE] Sample: ${sample[0]} → vizUrl=${sample[1].visualizationUrl?.substring(0, 60)} assertions=${sample[1].assertions.length}`);
  }
  return map;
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

  // Parse markdown for visualization URLs and assertion details
  const mdInfo = parseMarkdownForTestInfo(reportMarkdown || "");

  // Build enriched test cases for frontend display, merging markdown data
  const enrichedTestCases: EnrichedTestCase[] = testCases.map((t: any) => {
    const rawId = t.testId || t.id || String(t.title || "").split("-")[0].trim();
    // Extract TC-style ID from title for markdown matching (e.g. "TC001")
    const tcMatch = String(t.title || t.name || "").match(/TC(\d+)/i);
    const tcId = tcMatch ? `TC${tcMatch[1].padStart(3, "0")}` : rawId;
    const mdData = mdInfo.get(tcId) || mdInfo.get(rawId) || null;

    const rawStatus = String(t.status || t.result || t.executionStatus || t.testStatus || "").toLowerCase();
    const statusFromMd = mdData?.status;
    const statusFromBool = typeof t.passed === "boolean" ? (t.passed ? "passed" : "failed") : null;
    const finalStatus = rawStatus || statusFromMd || statusFromBool || "not_executed";

    return {
      id: rawId,
      name: (t.title || t.name || t.testName || "Unknown Test").replace(/^TC\d+\s*[-–:]\s*/i, ""),
      status: finalStatus,
      category: t.category || t.type || extractCategory(t.title || t.name || ""),
      error: t.errorMessage || t.error || t.failureReason || t.message || null,
      description: t.description || null,
      visualizationUrl: mdData?.visualizationUrl || null,
      assertions: mdData?.assertions || [],
    };
  });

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
