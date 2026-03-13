import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { CheckCircle2, Circle, Code2, Cpu, FileText, Globe, Loader2, Mail, PlayCircle, Search, Settings, Sparkles } from "lucide-react";
import { useLocation } from "wouter";
import { useSocket, StatusEvent } from "@/hooks/use-socket";
import { LiveEmailMonitor } from "@/components/LiveEmailMonitor";

interface ProgressTrackerProps {
  sessionId: string;
}

const STAGES = [
  { id: "queued",          label: "Queued",                icon: Circle },
  { id: "creating_email",  label: "📧 Creating Test Identity", icon: Mail },
  { id: "email_ready",     label: "✅ Test Email Ready",    icon: Mail },
  { id: "analyzing_site",  label: "🔍 Analyzing App",       icon: Globe },
  { id: "site_analyzed",   label: "✅ App Understood",      icon: Sparkles },
  { id: "bootstrapping",   label: "Setting Up TestSprite",  icon: Settings },
  { id: "analyzing",       label: "Code Analysis",          icon: Search },
  { id: "generating_prd",  label: "Generating Test Specs",  icon: FileText },
  { id: "planning",        label: "Planning Execution",     icon: Code2 },
  { id: "executing",       label: "Running Tests",          icon: PlayCircle },
  { id: "reporting",       label: "Generating Report",      icon: Cpu },
  { id: "complete",        label: "Complete",               icon: CheckCircle2 },
];

export function ProgressTracker({ sessionId }: ProgressTrackerProps) {
  const [, setLocation] = useLocation();
  const { connected, error, onStatus, socket } = useSocket(sessionId);
  const [currentStage, setCurrentStage] = useState<string>("queued");
  const [logs, setLogs] = useState<{ id: string; time: string; msg: string; stage: string }[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Scroll to bottom when logs update
    if (scrollRef.current) {
      scrollRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [logs]);

  useEffect(() => {
    onStatus((data: StatusEvent) => {
      setCurrentStage(data.stage);
      setLogs((prev) => [
        ...prev,
        {
          id: Math.random().toString(36).substring(7),
          time: new Date().toLocaleTimeString([], { hour12: false }),
          msg: data.message,
          stage: data.stage
        }
      ]);

      if (data.stage === "complete" || data.stage === "error") {
        setTimeout(() => {
          setLocation(`/report/${sessionId}`);
        }, 1500);
      }
    });
  }, [onStatus, sessionId, setLocation]);

  const currentStageIndex = STAGES.findIndex(s => s.id === currentStage);

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className="w-full max-w-4xl mx-auto space-y-6"
    >
      <div className="text-center space-y-2">
        <h2 className="text-3xl font-display font-bold">Agents at Work</h2>
        <p className="text-muted-foreground flex items-center justify-center gap-2">
          {connected ? (
            <><span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" /> Connected to live stream</>
          ) : (
            <><span className="w-2 h-2 rounded-full bg-yellow-500" /> Connecting to stream...</>
          )}
        </p>
        {error && <p className="text-destructive text-sm mt-2">Connection error: {error}</p>}
      </div>

      <div className="glass-panel rounded-2xl p-6 sm:p-8">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          
          {/* Stepper */}
          <div className="space-y-6">
            <h3 className="font-semibold text-white/90 uppercase tracking-wider text-sm mb-4">Pipeline Status</h3>
            <div className="space-y-4">
              {STAGES.map((stage, idx) => {
                const isActive = stage.id === currentStage;
                const isPast = STAGES.findIndex(s => s.id === currentStage) > idx;
                const Icon = isActive ? Loader2 : (isPast ? CheckCircle2 : stage.icon);
                
                return (
                  <div key={stage.id} className="flex items-center gap-4 relative">
                    {/* Line connecting nodes */}
                    {idx < STAGES.length - 1 && (
                      <div className={`absolute left-[11px] top-8 bottom-[-16px] w-[2px] transition-colors duration-500 ${isPast ? 'bg-primary' : 'bg-white/10'}`} />
                    )}
                    
                    <div className={`relative z-10 flex items-center justify-center w-6 h-6 rounded-full transition-all duration-300 ${
                      isActive ? 'text-primary ring-4 ring-primary/20 bg-background' : 
                      isPast ? 'text-primary bg-background' : 'text-muted-foreground bg-background'
                    }`}>
                      <Icon className={`w-5 h-5 ${isActive ? 'animate-spin' : ''}`} />
                    </div>
                    
                    <span className={`font-medium transition-colors duration-300 ${
                      isActive ? 'text-foreground' : 
                      isPast ? 'text-foreground/80' : 'text-muted-foreground'
                    }`}>
                      {stage.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Terminal */}
          <div className="bg-[#050505] rounded-xl border border-white/10 overflow-hidden flex flex-col h-[400px]">
            <div className="bg-white/5 px-4 py-2 border-b border-white/10 flex items-center gap-2">
              <div className="w-3 h-3 rounded-full bg-red-500/50" />
              <div className="w-3 h-3 rounded-full bg-yellow-500/50" />
              <div className="w-3 h-3 rounded-full bg-emerald-500/50" />
              <span className="text-xs text-muted-foreground ml-2 font-mono">vibe-term</span>
            </div>
            
            <div className="flex-1 p-4 overflow-y-auto font-mono text-sm scrollbar-hide space-y-2">
              <AnimatePresence initial={false}>
                {logs.length === 0 && (
                  <div className="text-muted-foreground/50">Waiting for stream to begin...</div>
                )}
                {logs.map((log) => (
                  <motion.div 
                    key={log.id}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    className="flex gap-3 leading-relaxed break-all"
                  >
                    <span className="text-white/30 shrink-0">[{log.time}]</span>
                    <span className="text-white/70">
                      <span className="text-primary/70 mr-2">[{log.stage}]</span>
                      {log.msg}
                    </span>
                  </motion.div>
                ))}
              </AnimatePresence>
              <div ref={scrollRef} className="h-1" />
            </div>
          </div>

        </div>
      </div>

      {/* Live Email Monitor — shows as soon as email is ready */}
      <LiveEmailMonitor sessionId={sessionId} socket={socket.current} />
    </motion.div>
  );
}
