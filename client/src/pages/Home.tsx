import { useState } from "react";
import { motion } from "framer-motion";
import { RunForm } from "@/components/RunForm";
import { ProgressTracker } from "@/components/ProgressTracker";

export default function Home() {
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

  return (
    <div className="min-h-screen relative overflow-hidden pt-20 pb-16 px-4 sm:px-6 lg:px-8">
      {/* Background decorations */}
      <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-primary/20 blur-[120px] rounded-full mix-blend-screen pointer-events-none" />
      <div className="absolute bottom-[-10%] right-[-10%] w-[30%] h-[30%] bg-blue-600/10 blur-[100px] rounded-full mix-blend-screen pointer-events-none" />
      
      <div className="max-w-7xl mx-auto relative z-10">
        {!activeSessionId ? (
          <motion.div 
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: "easeOut" }}
            className="text-center space-y-6 mb-16"
          >
            <h1 className="text-5xl md:text-7xl font-display font-extrabold tracking-tight text-glow">
              Ship Clean Code. <br className="hidden md:block" />
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary to-blue-400">
                Or Don't Ship.
              </span>
            </h1>
            <p className="text-lg md:text-xl text-muted-foreground max-w-2xl mx-auto leading-relaxed">
              Paste your vibe-coded app URL below. Get an AI-driven quality score and deep-dive analysis in minutes. Powered by TestSprite MCP.
            </p>
          </motion.div>
        ) : null}

        {activeSessionId ? (
          <ProgressTracker sessionId={activeSessionId} />
        ) : (
          <RunForm onSessionStarted={setActiveSessionId} />
        )}
      </div>
    </div>
  );
}
