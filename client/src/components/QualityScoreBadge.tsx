import { motion } from "framer-motion";
import { Trophy } from "lucide-react";

interface QualityScoreBadgeProps {
  score: number;
  grade: string;
}

export function QualityScoreBadge({ score, grade }: QualityScoreBadgeProps) {
  const normalizedScore = Math.max(0, Math.min(100, score));
  const circumference = 2 * Math.PI * 45; // r=45
  const strokeDashoffset = circumference - (normalizedScore / 100) * circumference;

  let colorClass = "text-red-500";
  let strokeClass = "stroke-red-500";
  let glowClass = "shadow-[0_0_30px_rgba(239,68,68,0.2)]";

  if (normalizedScore >= 90) {
    colorClass = "text-emerald-400";
    strokeClass = "stroke-emerald-400";
    glowClass = "shadow-[0_0_40px_rgba(52,211,153,0.25)]";
  } else if (normalizedScore >= 80) {
    colorClass = "text-yellow-400";
    strokeClass = "stroke-yellow-400";
    glowClass = "shadow-[0_0_30px_rgba(250,204,21,0.2)]";
  } else if (normalizedScore >= 70) {
    colorClass = "text-orange-400";
    strokeClass = "stroke-orange-400";
    glowClass = "shadow-[0_0_30px_rgba(251,146,60,0.2)]";
  }

  return (
    <div className="relative flex flex-col items-center justify-center">
      <div className={`relative flex items-center justify-center w-48 h-48 rounded-full bg-background ${glowClass}`}>
        {/* Background Circle */}
        <svg className="absolute inset-0 w-full h-full transform -rotate-90">
          <circle
            cx="96"
            cy="96"
            r="45"
            className="stroke-white/5"
            strokeWidth="8"
            fill="none"
          />
          {/* Animated Foreground Circle */}
          <motion.circle
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset }}
            transition={{ duration: 1.5, ease: "easeOut", delay: 0.2 }}
            cx="96"
            cy="96"
            r="45"
            className={strokeClass}
            strokeWidth="8"
            fill="none"
            strokeLinecap="round"
            style={{ strokeDasharray: circumference }}
          />
        </svg>
        
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <motion.span 
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.5, delay: 0.5 }}
            className={`text-5xl font-display font-bold ${colorClass}`}
          >
            {grade}
          </motion.span>
          <motion.span 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 1 }}
            className="text-sm font-medium text-muted-foreground mt-1"
          >
            {score}/100
          </motion.span>
        </div>
      </div>
      
      <motion.div 
        initial={{ y: 10, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 1.2 }}
        className={`mt-4 px-4 py-1.5 rounded-full border border-white/10 bg-white/5 flex items-center gap-2 ${colorClass}`}
      >
        <Trophy className="w-4 h-4" />
        <span className="text-sm font-semibold tracking-wide uppercase">AI Quality Score</span>
      </motion.div>
    </div>
  );
}
