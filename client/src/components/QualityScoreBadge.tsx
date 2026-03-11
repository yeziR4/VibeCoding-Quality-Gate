import { motion } from "framer-motion";

interface QualityScoreBadgeProps {
  score: number;
  grade: string;
  passed?: number;
  failed?: number;
  total?: number;
}

export function QualityScoreBadge({ score, grade, passed = 0, failed = 0, total = 0 }: QualityScoreBadgeProps) {
  const normalizedScore = Math.max(0, Math.min(100, score));
  const circumference = 2 * Math.PI * 54;
  const dashOffset = circumference * (1 - normalizedScore / 100);

  const color = normalizedScore >= 90 ? "#22c55e"
    : normalizedScore >= 75 ? "#eab308"
    : normalizedScore >= 50 ? "#f97316"
    : "#ef4444";

  const verdict = normalizedScore >= 90 ? "✅ Ship It! Production Ready"
    : normalizedScore >= 75 ? "🟡 Almost Ready — Fix Minor Issues"
    : normalizedScore >= 50 ? "⚠️ Needs Fixes Before Shipping"
    : normalizedScore >= 11 ? "❌ Not Ready to Ship"
    : "🚨 Critical Issues Detected";

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative">
        <svg width="160" height="160" className="-rotate-90">
          <circle cx="80" cy="80" r="54" fill="none" stroke="#1e1e2e" strokeWidth="12" />
          <motion.circle
            cx="80" cy="80" r="54"
            fill="none"
            stroke={color}
            strokeWidth="12"
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: dashOffset }}
            transition={{ duration: 1.5, ease: "easeOut", delay: 0.2 }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <motion.span
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.5, delay: 0.5 }}
            className="text-4xl font-black leading-none"
            style={{ color }}
          >
            {normalizedScore}
          </motion.span>
          <span className="text-xs text-muted-foreground font-medium mt-0.5">/ 100</span>
        </div>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.8 }}
        className="px-4 py-1 rounded-full text-sm font-bold"
        style={{ background: color + "20", color, border: `1px solid ${color}40` }}
      >
        Grade {grade}
      </motion.div>

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1 }}
        className="text-center"
      >
        <p className="text-white font-semibold text-base leading-snug">{verdict}</p>
        {total > 0 && (
          <p className="text-muted-foreground text-sm mt-1">
            {failed} issue{failed !== 1 ? "s" : ""} found across {total} test flows
          </p>
        )}
      </motion.div>
    </div>
  );
}
