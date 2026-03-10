import { useParams, useLocation } from "wouter";
import { motion } from "framer-motion";
import { ArrowLeft, ExternalLink, Github, TerminalSquare, AlertCircle, FileText } from "lucide-react";
import { useGateReport } from "@/hooks/use-gate";
import { QualityScoreBadge } from "@/components/QualityScoreBadge";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";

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

  const isComplete = report.status === 'complete';
  const hasError = report.status === 'error';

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
              {report.id.split('-')[0]}...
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
              </div>
            </motion.div>

            {/* Markdown Report content */}
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
              className="lg:col-span-2 glass-panel rounded-2xl p-6 sm:p-10 min-h-[500px]"
            >
              {report.reportMarkdown ? (
                <MarkdownRenderer content={report.reportMarkdown} />
              ) : (
                <div className="flex flex-col items-center justify-center h-full text-muted-foreground space-y-4">
                  <FileText className="w-12 h-12 opacity-50" />
                  <p>Detailed analysis report is not available.</p>
                </div>
              )}
            </motion.div>
            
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
