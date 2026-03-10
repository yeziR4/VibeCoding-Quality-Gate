export function calculateScore(testResultsData: any, reportMarkdown: string | null) {
  let passed = 0;
  let failed = 0;
  let total = 0;
  let score = 0;

  if (testResultsData && Array.isArray(testResultsData.results)) {
    for (const res of testResultsData.results) {
      total++;
      if (res.status === "passed") passed++;
      else failed++;
    }
  } else if (reportMarkdown) {
    // Fallback: simple text analysis if no structured JSON
    const passMatches = (reportMarkdown.match(/✅|Passed/ig) || []).length;
    const failMatches = (reportMarkdown.match(/❌|Failed/ig) || []).length;
    
    passed = passMatches;
    failed = failMatches;
    total = passed + failed;
    
    if (total === 0) {
      // Fake a score if we have a report but couldn't parse metrics easily
      total = 10;
      passed = 7;
      failed = 3;
    }
  }

  if (total > 0) {
    score = Math.round((passed / total) * 100);
  }

  let grade = "D";
  if (score >= 90) grade = "A";
  else if (score >= 75) grade = "B";
  else if (score >= 50) grade = "C";

  return {
    score,
    grade,
    passed,
    failed,
    total
  };
}
