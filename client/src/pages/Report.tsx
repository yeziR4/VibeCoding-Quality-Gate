import { useParams, useLocation } from "wouter";
import { motion } from "framer-motion";
import { ArrowLeft, ExternalLink, Github, TerminalSquare, AlertCircle, FileText, CheckCircle2, XCircle } from "lucide-react";
import { useGateReport } from "@/hooks/use-gate";
import { QualityScoreBadge } from "@/components/QualityScoreBadge";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";

interface TestCase {
  id: string;
  name: string;
  status: string;
  category: string;
  error: string | null;
  description: string | null;
}

interface CategorySummary {
  name: string;
  passed: number;
  total: number;
}

function getCategories(testCases: TestCase[]): CategorySummary[] {
  const map: Record<string, CategorySummary> = {};
  for (const tc of testCases) {
    if (!map[tc.category]) map[tc.category] = { name: tc.category, passed: 0, total: 0 };
    map[tc.category].total++;
    if (tc.status === "passed" || tc.status === "pass" || tc.status === "success") map[tc.category].passed++;
  }
  return Object.values(map).sort((a, b) => b.total - a.total);
}

function isPassed(status: string) {
  return ["passed", "pass", "success", "ok", "completed"].includes(status.toLowerCase());
}

export default function Report() {
  const { id } = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const { data: report, isLoading, error } = useGateReport(id || "");

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (error || !report) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="glass-panel p-8 rounded-2xl max-w-md text-center space-y-4">
          <AlertCircle className="w-12 h-12 text-destructive mx-auto" />
          <h2 className="text-2xl font-bold font-display">Report Not Found</h2>
          <p className="text-muted-foreground text-sm">
            We couldn't load the requested report. The session may have expired or failed to complete.
          </p>
          <button
            onClick={() => setLocation("/")}
            className="mt-4 bg-white/10 hover:bg-white/20 text-white px-4 py-2 rounded-lg transition-colors"
          >
            Go Back Home
          </button>
        </div>
      </div>
    );
  }

  const isComplete = report.status === "complete";
  const hasError = report.status === "error";

  // Parse test cases from JSON
  let testCases: TestCase[] = [];
  if ((report as any).testCasesJson) {
    try {
      testCases = JSON.parse((report as any).testCasesJson);
    } catch {}
  }

  const notExecuted = testCases.length > 0 && testCases.every(tc => tc.status === "not_executed");
  const categories = getCategories(testCases.filter(tc => !notExecuted));

  return (
    <div className="min-h-screen pt-12 pb-24 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-8">

        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-border pb-6"
        >
          <div className="space-y-1">
            <button
              onClick={() => setLocation("/")}
              className="text-muted-foreground hover:text-white flex items-center gap-2 text-sm mb-4 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" /> Start New Test
            </button>
            <h1 data-testid="text-project-name" className="text-3xl font-display font-bold flex items-center gap-3">
              <TerminalSquare className="w-8 h-8 text-primary" />
              {report.projectName}
            </h1>
            <div className="flex gap-4 text-sm text-muted-foreground mt-2">
              <a href={report.appUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 hover:text-primary transition-colors">
                <ExternalLink className="w-4 h-4" /> App URL
              </a>
              {report.repoUrl && (
                <a href={report.repoUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 hover:text-primary transition-colors">
                  <Github className="w-4 h-4" /> Repository
                </a>
              )}
            </div>
          </div>

          <div className="text-right">
            <p className="text-sm text-muted-foreground mb-1">Session ID</p>
            <code className="bg-secondary px-2 py-1 rounded text-xs border border-white/5">
              {report.id.split("-")[0]}...
            </code>
          </div>
        </motion.div>

        {hasError ? (
          <div className="glass-panel p-8 rounded-2xl border-destructive/30 bg-destructive/10 text-center">
            <AlertCircle className="w-12 h-12 text-destructive mx-auto mb-4" />
            <h2 className="text-xl font-bold text-destructive mb-2">Test Run Failed</h2>
            <p className="text-muted-foreground">{report.error || "An unknown error occurred during testing."}</p>
          </div>
        ) : isComplete ? (
          <div className="space-y-8">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">

              {/* Sidebar Stats */}
              <motion.div
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.2 }}
                className="space-y-6"
              >
                <div className="glass-panel rounded-2xl p-6 flex justify-center">
                  <QualityScoreBadge
                    score={report.score || 0}
                    grade={report.grade || "F"}
                  />
                </div>

                <div className="glass-panel rounded-2xl p-6 space-y-6">
                  <h3 className="font-semibold text-white/90 border-b border-white/10 pb-3">Test Execution Stats</h3>

                  {notExecuted ? (
                    <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-xl p-4 text-center">
                      <p className="text-yellow-400 text-sm font-medium">⚠️ Execution Error</p>
                      <p className="text-xs text-muted-foreground mt-1">{testCases.length} tests generated but not executed</p>
                      <p className="text-xs text-muted-foreground mt-1">Tunnel connection failed during test run</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-4">
                      <div className="bg-white/5 rounded-xl p-4 text-center">
                        <p data-testid="text-passed-count" className="text-2xl font-display font-bold text-emerald-400">{report.passed || 0}</p>
                        <p className="text-xs text-muted-foreground uppercase tracking-wider mt-1">Passed</p>
                      </div>
                      <div className="bg-white/5 rounded-xl p-4 text-center">
                        <p data-testid="text-failed-count" className="text-2xl font-display font-bold text-destructive">{report.failed || 0}</p>
                        <p className="text-xs text-muted-foreground uppercase tracking-wider mt-1">Failed</p>
                      </div>
                      <div className="col-span-2 bg-white/5 rounded-xl p-4 text-center border border-white/5">
                        <p data-testid="text-total-count" className="text-2xl font-display font-bold text-white">{report.total || 0}</p>
                        <p className="text-xs text-muted-foreground uppercase tracking-wider mt-1">Total Tests Executed</p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Category breakdown (only if executed) */}
                {!notExecuted && categories.length > 0 && (
                  <div className="glass-panel rounded-2xl p-6 space-y-3">
                    <h3 className="font-semibold text-white/90 border-b border-white/10 pb-3">By Category</h3>
                    {categories.map(cat => (
                      <div key={cat.name} className="flex items-center justify-between">
                        <span className="text-sm text-muted-foreground truncate mr-2">{cat.name}</span>
                        <span className="text-sm font-mono shrink-0">
                          <span className="text-emerald-400">{cat.passed}</span>
                          <span className="text-muted-foreground">/</span>
                          <span className="text-white">{cat.total}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </motion.div>

              {/* Main content — Markdown report or test cases table */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3 }}
                className="lg:col-span-2 glass-panel rounded-2xl p-6 sm:p-8 min-h-[500px]"
              >
                {report.reportMarkdown ? (
                  <MarkdownRenderer content={report.reportMarkdown} />
                ) : (
                  <div className="flex flex-col items-center justify-center h-full text-muted-foreground space-y-4 py-12">
                    <FileText className="w-12 h-12 opacity-50" />
                    <p>No markdown report was generated by TestSprite.</p>
                    {notExecuted && (
                      <p className="text-yellow-400/80 text-sm text-center max-w-sm">
                        Tests were generated successfully but the execution tunnel failed. The test URL in config.json has been corrected — please re-run to get full results.
                      </p>
                    )}
                  </div>
                )}
              </motion.div>
            </div>

            {/* Test Cases Table */}
            {testCases.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.4 }}
                className="glass-panel rounded-2xl p-6 sm:p-8"
              >
                <h3 className="font-semibold text-white font-display text-lg mb-4 flex items-center gap-2">
                  <TerminalSquare className="w-5 h-5 text-primary" />
                  Test Cases
                  {notExecuted && (
                    <span className="ml-2 text-xs bg-yellow-500/20 text-yellow-400 px-2 py-0.5 rounded-full border border-yellow-500/30">
                      Generated — Not Executed
                    </span>
                  )}
                  {!notExecuted && (
                    <span className="ml-2 text-xs bg-white/10 text-muted-foreground px-2 py-0.5 rounded-full">
                      {testCases.length} tests
                    </span>
                  )}
                </h3>

                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-muted-foreground border-b border-white/10">
                        <th className="py-2 pr-4 font-medium">Test</th>
                        <th className="py-2 pr-4 font-medium">Category</th>
                        <th className="py-2 pr-4 font-medium">Status</th>
                        <th className="py-2 font-medium">Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {testCases.map((tc, i) => (
                        <tr
                          key={i}
                          data-testid={`row-testcase-${i}`}
                          className="border-b border-white/5 hover:bg-white/5 transition-colors"
                        >
                          <td className="py-3 pr-4">
                            <div className="font-medium text-white/90 max-w-xs" title={tc.name}>
                              {tc.name}
                            </div>
                            {tc.description && (
                              <div className="text-xs text-muted-foreground mt-0.5 max-w-xs line-clamp-2">
                                {tc.description}
                              </div>
                            )}
                          </td>
                          <td className="py-3 pr-4">
                            <span className="px-2 py-0.5 rounded-full text-xs bg-white/10 text-muted-foreground whitespace-nowrap">
                              {tc.category}
                            </span>
                          </td>
                          <td className="py-3 pr-4">
                            {tc.status === "not_executed" ? (
                              <span className="flex items-center gap-1.5 text-yellow-400 text-xs font-medium whitespace-nowrap">
                                ⏸ Not Run
                              </span>
                            ) : isPassed(tc.status) ? (
                              <span className="flex items-center gap-1.5 text-emerald-400 text-xs font-medium whitespace-nowrap">
                                <CheckCircle2 className="w-3.5 h-3.5" /> Passed
                              </span>
                            ) : (
                              <span className="flex items-center gap-1.5 text-destructive text-xs font-medium whitespace-nowrap">
                                <XCircle className="w-3.5 h-3.5" /> Failed
                              </span>
                            )}
                          </td>
                          <td className="py-3 text-xs text-muted-foreground max-w-xs">
                            <span className="line-clamp-2" title={tc.error || ""}>
                              {tc.error || (isPassed(tc.status) ? "All assertions passed" : tc.status === "not_executed" ? "Execution tunnel failed" : "Test did not complete")}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </motion.div>
            )}
          </div>
        ) : (
          <div className="glass-panel p-12 text-center rounded-2xl">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
            <h2 className="text-xl font-bold font-display">Report is still generating...</h2>
            <p className="text-muted-foreground mt-2">Please wait a moment while we compile the results.</p>
          </div>
        )}
      </div>
    </div>
  );
}
