export function calculateScore(testResultsData: any, reportMarkdown: string | null) {
  let passed = 0;
  let failed = 0;
  let total = 0;
  let score = 0;

  if (testResultsData) {
    if (Array.isArray(testResultsData.results)) {
      for (const res of testResultsData.results) {
        total++;
        if (res.status === "passed" || res.status === "pass" || res.passed === true) passed++;
        else failed++;
      }
    } else if (Array.isArray(testResultsData.testResults)) {
      for (const res of testResultsData.testResults) {
        total++;
        if (res.status === "passed" || res.status === "pass" || res.passed === true) passed++;
        else failed++;
      }
    } else if (Array.isArray(testResultsData.tests)) {
      for (const res of testResultsData.tests) {
        total++;
        if (res.status === "passed" || res.status === "pass" || res.result === "pass") passed++;
        else failed++;
      }
    } else if (testResultsData.summary) {
      passed = testResultsData.summary.passed || 0;
      failed = testResultsData.summary.failed || 0;
      total = testResultsData.summary.total || passed + failed;
    } else if (typeof testResultsData.passed === "number") {
      passed = testResultsData.passed;
      failed = testResultsData.failed || 0;
      total = testResultsData.total || passed + failed;
    }
  }

  if (total === 0 && reportMarkdown) {
    // Parse TestSprite report format - count individual test case statuses
    const passedTests = reportMarkdown.match(/\*\*Status:\*\*\s*✅\s*Passed/g);
    const failedTests = reportMarkdown.match(/\*\*Status:\*\*\s*❌\s*Failed/g);
    const partialTests = reportMarkdown.match(/\*\*Status:\*\*\s*⚠️\s*Partial/g);

    if (passedTests || failedTests || partialTests) {
      passed = (passedTests?.length || 0) + Math.floor((partialTests?.length || 0) * 0.5);
      failed = (failedTests?.length || 0) + Math.ceil((partialTests?.length || 0) * 0.5);
      total = (passedTests?.length || 0) + (failedTests?.length || 0) + (partialTests?.length || 0);
    }

    // Try Coverage & Matching Metrics table
    if (total === 0) {
      const metricsMatch = reportMarkdown.match(/(\d+)%\s*of\s*tests?\s*passed/i);
      if (metricsMatch) {
        score = parseInt(metricsMatch[1], 10);
      }

      // Parse table rows: | Requirement | Total | Passed | Failed |
      const tableRows = reportMarkdown.match(/\|\s*[^|]+\|\s*(\d+)\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\|/g);
      if (tableRows) {
        for (const row of tableRows) {
          const nums = row.match(/(\d+)/g);
          if (nums && nums.length >= 3) {
            const rowTotal = parseInt(nums[0], 10);
            const rowPassed = parseInt(nums[1], 10);
            const rowFailed = parseInt(nums[2], 10);
            if (rowTotal === rowPassed + rowFailed) {
              total += rowTotal;
              passed += rowPassed;
              failed += rowFailed;
            }
          }
        }
      }
    }

    // Fallback: count emoji indicators
    if (total === 0) {
      const passCount = (reportMarkdown.match(/✅/g) || []).length;
      const failCount = (reportMarkdown.match(/❌/g) || []).length;
      const warnCount = (reportMarkdown.match(/⚠️/g) || []).length;

      if (passCount + failCount + warnCount > 0) {
        passed = passCount;
        failed = failCount + warnCount;
        total = passed + failed;
      }
    }

    // Try numeric patterns as last resort
    if (total === 0) {
      const summaryMatch = reportMarkdown.match(/(\d+)\s*(?:out of|\/)\s*(\d+)\s*(?:tests?\s*)?(?:passed|pass)/i);
      if (summaryMatch) {
        passed = parseInt(summaryMatch[1], 10);
        total = parseInt(summaryMatch[2], 10);
        failed = total - passed;
      }
    }

    if (total === 0) {
      const passedMatch = reportMarkdown.match(/(?:passed|pass)[:\s]*(\d+)/i);
      const failedMatch = reportMarkdown.match(/(?:failed|fail)[:\s]*(\d+)/i);
      if (passedMatch && failedMatch) {
        passed = parseInt(passedMatch[1], 10);
        failed = parseInt(failedMatch[1], 10);
        total = passed + failed;
      }
    }
  }

  if (total > 0 && score === 0) {
    score = Math.round((passed / total) * 100);
  }

  let grade = "F";
  let verdict = "Not Ready ❌";
  if (score >= 90) {
    grade = "A";
    verdict = "Ship It! ✅";
  } else if (score >= 75) {
    grade = "B";
    verdict = "Almost There 🟡";
  } else if (score >= 50) {
    grade = "C";
    verdict = "Needs Work ⚠️";
  } else if (score >= 25) {
    grade = "D";
    verdict = "Significant Issues 🔴";
  }

  return { score, grade, passed, failed, total, verdict };
}
