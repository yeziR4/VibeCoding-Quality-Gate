import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Mail, CheckCircle2, Key, Loader2, ChevronDown, ChevronUp } from "lucide-react";
import { Socket } from "socket.io-client";

interface EmailSummaryItem {
  id: string;
  from: string;
  subject: string;
  timestamp: string;
  hasVerificationCode: boolean;
  hasVerificationLink: boolean;
  verificationCode: string | null;
  autoClicked: boolean;
}

interface EmailData {
  email: string | null;
  emailCount: number;
  emails: EmailSummaryItem[];
}

interface LiveEmailMonitorProps {
  sessionId: string;
  socket: Socket | null;
}

export function LiveEmailMonitor({ sessionId, socket }: LiveEmailMonitorProps) {
  const [emailData, setEmailData] = useState<EmailData | null>(null);
  const [expanded, setExpanded] = useState(true);

  const fetchEmailData = async () => {
    try {
      const res = await fetch(`/api/gate/temp-email/${sessionId}`);
      if (res.ok) setEmailData(await res.json());
    } catch {}
  };

  useEffect(() => {
    if (!socket || !sessionId) return;

    socket.on("email_received", (data: { email: EmailData }) => {
      setEmailData(data.email);
    });

    socket.on("email_verified", () => {
      fetchEmailData();
    });

    return () => {
      socket.off("email_received");
      socket.off("email_verified");
    };
  }, [socket, sessionId]);

  useEffect(() => {
    if (!sessionId) return;
    fetchEmailData();
    const interval = setInterval(fetchEmailData, 5000);
    return () => clearInterval(interval);
  }, [sessionId]);

  if (!emailData?.email) return null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="glass-panel rounded-2xl overflow-hidden"
    >
      <button
        onClick={() => setExpanded((e) => !e)}
        className="w-full flex items-center justify-between p-4 hover:bg-white/5 transition-colors"
      >
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
            <Mail className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-left">
            <p className="text-sm font-semibold text-white">TestSprite Test Identity</p>
            <p className="text-xs text-emerald-400 font-mono">{emailData.email}</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground">
            Auto-generated · No credentials needed
          </span>
          <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-medium">
            {emailData.emailCount} email{emailData.emailCount !== 1 ? "s" : ""}
          </span>
          {expanded ? (
            <ChevronUp className="w-4 h-4 text-muted-foreground" />
          ) : (
            <ChevronDown className="w-4 h-4 text-muted-foreground" />
          )}
        </div>
      </button>

      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4 border-t border-white/10 space-y-3 pt-3">
              {emailData.emailCount === 0 ? (
                <div className="flex items-center justify-center gap-2 text-muted-foreground py-3">
                  <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="text-sm">Monitoring inbox · Waiting for emails...</span>
                </div>
              ) : (
                <div className="space-y-2">
                  {emailData.emails.map((email) => (
                    <div
                      key={email.id}
                      className="bg-white/5 border border-white/10 rounded-xl p-3 flex items-start gap-3"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-white truncate">{email.subject || "(no subject)"}</p>
                        <p className="text-xs text-muted-foreground truncate">from {email.from}</p>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        {email.hasVerificationCode && (
                          <span className="flex items-center gap-1 px-2 py-0.5 bg-yellow-500/10 border border-yellow-500/20 text-yellow-300 text-xs rounded-full">
                            <Key className="w-3 h-3" />
                            Code: {email.verificationCode}
                          </span>
                        )}
                        {email.hasVerificationLink && (
                          <span className={`flex items-center gap-1 px-2 py-0.5 text-xs rounded-full border ${
                            email.autoClicked
                              ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-300"
                              : "bg-blue-500/10 border-blue-500/20 text-blue-300"
                          }`}>
                            {email.autoClicked ? (
                              <><CheckCircle2 className="w-3 h-3" /> Auto-verified</>
                            ) : (
                              <><Loader2 className="w-3 h-3 animate-spin" /> Verifying...</>
                            )}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
