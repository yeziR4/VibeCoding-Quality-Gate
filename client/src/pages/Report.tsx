import { useState } from "react";
import { useParams, useLocation } from "wouter";
import { motion } from "framer-motion";
import { ArrowLeft, ExternalLink, Github, TerminalSquare, AlertCircle, FileText, Copy, Plus, RotateCcw, Play, Check, Info } from "lucide-react";
import { useGateReport } from "@/hooks/use-gate";
import { QualityScoreBadge } from "@/components/QualityScoreBadge";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";
import { useToast } from "@/hooks/use-toast";

function TestReplayButton({ url, testId }: { url: string; testId: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex items-center gap-1.5">
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        data-testid={`link-watch-${testId}`}
        title="Opens in TestSprite — requires your TestSprite login"
        className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
      >
        <Play className="w-3 h-3 fill-current" />
        Watch Replay
      </a>
      <button
        onClick={handleCopy}
        data-testid={`button-copy-url-${testId}`}
        title="Copy link"
        className="p-1.5 text-muted-foreground hover:text-white transition-colors rounded"
      >
        {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
      </button>
    </div>
  );
}

interface TestCase {
  id: string;
  name: string;
  status: string;
  category: string;
  error: string | null;
  description: string | null;
  visualizationUrl: string | null;
  assertions: string[];
}

interface CategoryGroup {
  name: string;
  tests: TestCase[];
  passed: number;
}

interface Issue {
  pattern: string;
  count: number;
  suggestion: string;
}

function isPassed(status: string) {
  return ["passed", "pass", "success", "ok", "completed"].includes(status.toLowerCase());
}

function groupByCategory(testCases: TestCase[]): Record<string, CategoryGroup> {
  const map: Record<string, CategoryGroup> = {};
  for (const tc of testCases) {
    if (!map[tc.category]) map[tc.category] = { name: tc.category, tests: [], passed: 0 };
    map[tc.category].tests.push(tc);
    if (isPassed(tc.status)) map[tc.category].passed++;
  }
  return map;
}

function getTopIssues(testCases: TestCase[]): Issue[] {
  if (!testCases?.length) return [];
  const issues: Issue[] = [];
  const failed = testCases.filter(t => !isPassed(t.status) && t.status !== "not_executed");

  const authIssues = failed.filter(t =>
    t.assertions?.some(a => /login|sign.?in|auth|credential/i.test(a))
  );
  if (authIssues.length >= 2) {
    issues.push({
      pattern: "Authentication blocks most test flows",
      count: authIssues.length,
      suggestion: "Provide test credentials in Additional Instructions, or test a page that does not require login",
    });
  }

  const navIssues = failed.filter(t =>
    t.assertions?.some(a => /not found|not present|not visible|not accessible/i.test(a))
  );
  if (navIssues.length >= 2) {
    issues.push({
      pattern: "UI elements not found by automated tests",
      count: navIssues.length,
      suggestion: "Add data-testid attributes to key elements to improve test reliability",
    });
  }

  const landingIssues = failed.filter(t =>
    t.assertions?.some(a => /marketing|landing|hero|not.*authenticated/i.test(a))
  );
  if (landingIssues.length > 0) {
    issues.push({
      pattern: "App shows marketing page instead of application shell",
      count: landingIssues.length,
      suggestion: "Direct URL should load the app directly, not a marketing landing page",
    });
  }

  // Generic: if a large % failed overall
  if (issues.length === 0 && failed.length > 3) {
    issues.push({
      pattern: `${failed.length} test flows did not pass`,
      count: failed.length,
      suggestion: "Review the individual test recordings to understand failure patterns",
    });
  }

  return issues.slice(0, 4);
}

export default function Report() {
  const { id } = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const { data: report, isLoading, error } = useGateReport(id || "");
  const { toast } = useToast();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary" />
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
            We couldn't load this report. The session may have expired or failed to complete.
          </p>
          <button onClick={() => setLocation("/")}
            className="mt-4 bg-white/10 hover:bg-white/20 text-white px-4 py-2 rounded-lg transition-colors">
            Go Back Home
          </button>
        </div>
      </div>
    );
  }

  const isComplete = report.status === "complete";
  const hasError = report.status === "error";

  let testCases: TestCase[] = [];
  if ((report as any).testCasesJson) {
    try { testCases = JSON.parse((report as any).testCasesJson); } catch {}
  }

  const notExecuted = testCases.length > 0 && testCases.every(tc => tc.status === "not_executed");
  const categories = groupByCategory(testCases.filter(tc => !notExecuted));
  const topIssues = getTopIssues(testCases);
  const score = report.score || 0;
  const passed = report.passed || 0;
  const failed = report.failed || 0;
  const total = report.total || 0;
  const passRate = total > 0 ? Math.round((passed / total) * 100) : 0;

  const handleShare = () => {
    navigator.clipboard.writeText(window.location.href);
    toast({ title: "Report link copied! 🔗", description: "Share it with your team." });
  };

  const handleRerun = () => {
    const appUrl = (report as any).appUrl;
    if (appUrl) {
      setLocation(`/?prefill=${encodeURIComponent(appUrl)}`);
    } else {
      setLocation("/");
    }
  };

  return (
    <div className="min-h-screen pt-10 pb-32 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-6">

        {/* Back nav */}
        <button onClick={() => setLocation("/")}
          className="text-muted-foreground hover:text-white flex items-center gap-2 text-sm transition-colors">
          <ArrowLeft className="w-4 h-4" /> Start New Test
        </button>

        {hasError ? (
          <div className="glass-panel p-8 rounded-2xl border-destructive/30 bg-destructive/10 text-center">
            <AlertCircle className="w-12 h-12 text-destructive mx-auto mb-4" />
            <h2 className="text-xl font-bold text-destructive mb-2">Test Run Failed</h2>
            <p className="text-muted-foreground">{report.error || "An unknown error occurred during testing."}</p>
          </div>
        ) : isComplete ? (
          <>
            {/* ── FIX 5 — Hero stats bar ── */}
            <motion.div
              initial={{ opacity: 0, y: -16 }}
              animate={{ opacity: 1, y: 0 }}
              className="w-full rounded-2xl p-6 sm:p-8"
              style={{ background: "linear-gradient(135deg, #0f0f1a 0%, #1a0a2e 100%)", border: "1px solid #2d1b4e" }}
            >
              <div className="flex flex-col sm:flex-row items-center sm:items-start gap-8 flex-wrap">
                {/* Score badge */}
                <QualityScoreBadge
                  score={score}
                  grade={report.grade || "F"}
                  passed={passed}
                  failed={failed}
                  total={total}
                />

                {/* Stats grid */}
                {!notExecuted && (
                  <div className="grid grid-cols-2 gap-3 flex-1 max-w-sm w-full">
                    {[
                      { label: "Tests Run", value: total, icon: "🧪", color: "#a78bfa" },
                      { label: "Passed", value: passed, icon: "✅", color: "#22c55e" },
                      { label: "Failed", value: failed, icon: "❌", color: "#ef4444" },
                      { label: "Pass Rate", value: `${passRate}%`, icon: "📊", color: "#f59e0b" },
                    ].map(stat => (
                      <div key={stat.label} className="bg-white/5 rounded-xl p-4 border border-white/10">
                        <div className="text-2xl mb-1">{stat.icon}</div>
                        <div className="text-2xl font-black" style={{ color: stat.color }}>{stat.value}</div>
                        <div className="text-xs text-muted-foreground mt-0.5">{stat.label}</div>
                      </div>
                    ))}
                  </div>
                )}

                {notExecuted && (
                  <div className="flex-1 flex items-center justify-center">
                    <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-2xl p-6 text-center max-w-sm">
                      <p className="text-yellow-400 font-semibold text-lg">⚠️ Execution Error</p>
                      <p className="text-sm text-muted-foreground mt-2">
                        {testCases.length} tests were generated but the execution tunnel failed. URL config has been corrected — please re-run.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Project info bar */}
              <div className="mt-6 pt-4 border-t border-white/10 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <ExternalLink className="w-3.5 h-3.5" />
                  <a href={report.appUrl} target="_blank" rel="noreferrer" className="text-white/80 hover:text-primary transition-colors truncate max-w-xs">
                    {report.appUrl}
                  </a>
                </span>
                {report.repoUrl && (
                  <span className="flex items-center gap-1.5">
                    <Github className="w-3.5 h-3.5" />
                    <a href={report.repoUrl} target="_blank" rel="noreferrer" className="text-purple-400 hover:text-purple-300 transition-colors">
                      {report.repoUrl.replace("https://github.com/", "")}
                    </a>
                  </span>
                )}
                {report.completedAt && (
                  <span>🕐 Tested {new Date(report.completedAt).toLocaleString()}</span>
                )}
                <span className="sm:ml-auto text-purple-400 font-medium">Powered by TestSprite MCP 🤖</span>
              </div>
            </motion.div>

            {/* ── FIX 2 — Bugs / Issues panel ── */}
            {topIssues.length > 0 && total > 0 && score < 75 && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.15 }}
                className="glass-panel rounded-2xl p-6"
              >
                <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2 font-display">
                  🔍 Key Issues Found
                </h3>
                <div className="space-y-3">
                  {topIssues.map((issue, i) => (
                    <div key={i} className="flex items-start gap-3 p-4 bg-red-950/30 border border-red-800/40 rounded-xl">
                      <span className="text-red-400 text-lg mt-0.5 flex-shrink-0">❌</span>
                      <div>
                        <div className="text-red-300 font-medium text-sm">{issue.pattern}</div>
                        <div className="text-red-200/60 text-xs mt-1">
                          Affects {issue.count} test{issue.count !== 1 ? "s" : ""} — {issue.suggestion}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}

            {/* ── Markdown report (if present) ── */}
            {report.reportMarkdown && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.2 }}
                className="glass-panel rounded-2xl p-6 sm:p-10"
              >
                <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2 font-display">
                  <FileText className="w-5 h-5 text-primary" /> Full Test Report
                </h3>
                <MarkdownRenderer content={report.reportMarkdown} />
              </motion.div>
            )}

            {/* ── FIX 4 — Grouped collapsible test table ── */}
            {testCases.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.25 }}
                className="glass-panel rounded-2xl p-6 sm:p-8"
              >
                <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2 font-display">
                  <TerminalSquare className="w-5 h-5 text-primary" />
                  Test Cases
                  <span className="ml-1 text-xs bg-white/10 text-muted-foreground px-2 py-0.5 rounded-full">
                    {testCases.length} {notExecuted ? "generated" : "executed"}
                  </span>
                  {notExecuted && (
                    <span className="text-xs bg-yellow-500/20 text-yellow-400 px-2 py-0.5 rounded-full border border-yellow-500/30">
                      Not Executed
                    </span>
                  )}
                </h3>

                {/* Replay info banner — shown only when videos exist */}
                {testCases.some(tc => tc.visualizationUrl) && (
                  <div className="flex items-start gap-2 px-4 py-3 mb-4 bg-blue-950/40 border border-blue-700/40 rounded-xl text-xs text-blue-200">
                    <Info className="w-3.5 h-3.5 mt-0.5 shrink-0 text-blue-400" />
                    <span>
                      <strong>Test replay videos</strong> open in TestSprite. Make sure you're logged in at{" "}
                      <a href="https://testsprite.com" target="_blank" rel="noreferrer" className="underline text-blue-300 hover:text-blue-200">testsprite.com</a>{" "}
                      before clicking Watch Replay.
                    </span>
                  </div>
                )}

                <div className="space-y-3">
                  {Object.values(categories).map(({ name: cat, tests, passed: catPassed }) => (
                    <details
                      key={cat}
                      open={tests.some(t => !isPassed(t.status))}
                      className="group"
                    >
                      <summary className="flex items-center justify-between cursor-pointer px-4 py-3 rounded-xl bg-white/5 hover:bg-white/8 transition-colors select-none list-none">
                        <div className="flex items-center gap-3">
                          <span className="font-semibold text-white/90 text-sm">{cat}</span>
                          <span className="text-xs text-muted-foreground">
                            {catPassed}/{tests.length} passed
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="w-20 h-1.5 bg-white/10 rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: `${(catPassed / tests.length) * 100}%`,
                                background: tests.every(t => isPassed(t.status)) ? "#22c55e" : "#ef4444",
                              }}
                            />
                          </div>
                          <span className="text-muted-foreground text-xs group-open:rotate-180 transition-transform">▼</span>
                        </div>
                      </summary>

                      <div className="mt-2 space-y-2 pl-2">
                        {tests.map((tc, i) => (
                          <div
                            key={i}
                            data-testid={`row-testcase-${tc.id}`}
                            className={`p-3 rounded-xl border transition-colors ${
                              tc.status === "not_executed"
                                ? "bg-yellow-950/20 border-yellow-800/30"
                                : isPassed(tc.status)
                                  ? "bg-emerald-950/20 border-emerald-900/30"
                                  : "bg-red-950/20 border-red-900/30"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-start gap-2 flex-1 min-w-0">
                                <span className="mt-0.5 flex-shrink-0 text-base">
                                  {tc.status === "not_executed" ? "⏸" : isPassed(tc.status) ? "✅" : "❌"}
                                </span>
                                <div className="min-w-0 flex-1">
                                  <p className="text-sm font-medium text-white/90 leading-snug">{tc.name}</p>
                                  {!isPassed(tc.status) && tc.assertions?.[0] && (
                                    <p className="text-xs text-red-300/70 mt-1 line-clamp-2">{tc.assertions[0]}</p>
                                  )}
                                  {tc.error && !tc.assertions?.[0] && (
                                    <p className="text-xs text-red-300/70 mt-1 line-clamp-2">{tc.error}</p>
                                  )}
                                </div>
                              </div>

                              {tc.visualizationUrl && (
                                <div className="flex-shrink-0">
                                  <TestReplayButton url={tc.visualizationUrl} testId={tc.id} />
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </details>
                  ))}

                  {/* Flat list for not-executed tests */}
                  {notExecuted && (
                    <div className="space-y-2">
                      {testCases.map((tc, i) => (
                        <div key={i} data-testid={`row-testcase-${i}`}
                          className="px-4 py-3 rounded-xl border border-yellow-800/30 bg-yellow-950/10 flex items-center gap-3">
                          <span className="text-yellow-400 flex-shrink-0">⏸</span>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm text-white/80 truncate">{tc.name}</p>
                            <p className="text-xs text-muted-foreground">{tc.category}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </motion.div>
            )}

            {/* No data fallback */}
            {!report.reportMarkdown && testCases.length === 0 && (
              <div className="glass-panel rounded-2xl p-12 flex flex-col items-center justify-center text-muted-foreground space-y-4">
                <FileText className="w-12 h-12 opacity-40" />
                <p>No report data available for this run.</p>
              </div>
            )}
          </>
        ) : (
          <div className="glass-panel p-12 text-center rounded-2xl">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4" />
            <h2 className="text-xl font-bold font-display">Report is still generating...</h2>
            <p className="text-muted-foreground mt-2">Please wait while we compile the results.</p>
          </div>
        )}
      </div>

      {/* Sticky action buttons */}
      {isComplete && (
        <div className="fixed bottom-6 right-6 flex flex-col gap-2 z-50">
          <button
            data-testid="button-share-report"
            onClick={handleShare}
            className="flex items-center gap-2 px-4 py-3 bg-purple-600 hover:bg-purple-500 text-white font-semibold rounded-xl shadow-lg shadow-purple-900/50 transition-all active:scale-95"
          >
            <Copy className="w-4 h-4" /> Share Report
          </button>
          <button
            data-testid="button-rerun"
            onClick={handleRerun}
            className="flex items-center justify-center gap-2 px-4 py-3 bg-purple-900/60 hover:bg-purple-800/70 text-purple-200 hover:text-white font-medium rounded-xl border border-purple-700/50 transition-all"
          >
            <RotateCcw className="w-4 h-4" /> Re-run
          </button>
          <button
            data-testid="button-new-check"
            onClick={() => setLocation("/")}
            className="flex items-center justify-center gap-2 px-4 py-3 bg-card hover:bg-secondary text-muted-foreground hover:text-white font-medium rounded-xl border border-border transition-all"
          >
            <Plus className="w-4 h-4" /> New Check
          </button>
        </div>
      )}
    </div>
  );
}
