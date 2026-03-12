import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { v4 as uuidv4 } from "uuid";
import { motion, AnimatePresence } from "framer-motion";
import {
  Terminal, Github, Link as LinkIcon, Loader2, Zap,
  KeyRound, ChevronDown, ChevronUp, UserRound, LockKeyhole,
  LogIn, Globe, Brain, Target, CheckCircle2, ChevronRight,
} from "lucide-react";
import { api, type GateRunInput } from "@shared/routes";
import { useRunGate } from "@/hooks/use-gate";
import { useToast } from "@/hooks/use-toast";

type FormValues = Omit<GateRunInput, "sessionId">;

const FOCUS_AREAS = [
  { value: "full-app",       label: "Full App — test everything" },
  { value: "core-features",  label: "Core Features — main user flows" },
  { value: "authentication", label: "Authentication — login/signup flows" },
  { value: "ui-ux",          label: "UI/UX — layout, responsiveness, interactions" },
  { value: "forms",          label: "Forms — inputs, validation, submission" },
  { value: "navigation",     label: "Navigation — routing, links, menus" },
];

const HOW_IT_WORKS = [
  { icon: Globe,        step: "Crawl",     desc: "We visit your URL and extract every button, input, and route" },
  { icon: Brain,        step: "Classify",  desc: "AI identifies your app type: resume builder, e-commerce, chat, etc." },
  { icon: Target,       step: "Configure", desc: "TestSprite gets a precise test plan matched to your actual UI" },
  { icon: CheckCircle2, step: "Test",      desc: "Real automated tests run against your live app" },
];

interface RunFormProps {
  onSessionStarted: (sessionId: string) => void;
}

export function RunForm({ onSessionStarted }: RunFormProps) {
  const { toast } = useToast();
  const runGate = useRunGate();
  const [showCredentials, setShowCredentials] = useState(false);

  const form = useForm<FormValues>({
    resolver: zodResolver(api.gate.run.input.omit({ sessionId: true })),
    defaultValues: {
      projectName: "",
      appUrl: "",
      repoUrl: "",
      additionalInstructions: "full-app",
      testEmail: null,
      testPassword: null,
      needLogin: false,
    },
  });

  // URL pre-fill from ?prefill= query param
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const prefillUrl = params.get("prefill");
    if (prefillUrl) {
      form.setValue("appUrl", prefillUrl);
      try {
        const urlObj = new URL(prefillUrl);
        form.setValue("projectName", urlObj.hostname.replace(/^www\./, "").split(".")[0]);
      } catch {}
    }
  }, []);

  const needLoginWatched = form.watch("needLogin");

  const onSubmit = async (data: FormValues) => {
    try {
      const sessionId = uuidv4();
      await runGate.mutateAsync({
        ...data,
        sessionId,
        testEmail: data.needLogin && data.testEmail ? data.testEmail : null,
        testPassword: data.needLogin && data.testPassword ? data.testPassword : null,
      });
      onSessionStarted(sessionId);
    } catch (err) {
      toast({
        title: "Initialization Failed",
        description: err instanceof Error ? err.message : "Something went wrong",
        variant: "destructive",
      });
    }
  };

  return (
    <div className="w-full max-w-xl mx-auto space-y-6">
      <motion.form
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: "easeOut" }}
        onSubmit={form.handleSubmit(onSubmit)}
        className="glass-panel rounded-2xl p-6 sm:p-8 space-y-6 relative overflow-hidden"
      >
        <div className="absolute top-0 right-0 -mr-20 -mt-20 w-40 h-40 bg-primary/20 blur-[80px] rounded-full pointer-events-none" />

        <div className="space-y-2">
          <h2 className="text-2xl font-display font-bold flex items-center gap-2">
            <Terminal className="w-6 h-6 text-primary" />
            Initialize Test Run
          </h2>
          <p className="text-muted-foreground text-sm">
            Drop your URL and we'll crawl, classify, and test your app automatically.
          </p>
        </div>

        <div className="space-y-4">
          {/* Project Name */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-white/80 flex items-center gap-1.5">
              Project Name <span className="text-primary">*</span>
            </label>
            <div className="relative">
              <input
                {...form.register("projectName")}
                data-testid="input-project-name"
                className="glass-input w-full rounded-xl py-3 px-4 pl-10"
                placeholder="e.g. Acme Dashboard"
              />
              <Terminal className="w-4 h-4 text-muted-foreground absolute left-3.5 top-3.5" />
            </div>
            {form.formState.errors.projectName && (
              <p className="text-xs text-destructive mt-1">{form.formState.errors.projectName.message}</p>
            )}
          </div>

          {/* App URL */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-white/80 flex items-center gap-1.5">
              Application URL <span className="text-primary">*</span>
            </label>
            <div className="relative">
              <input
                {...form.register("appUrl")}
                data-testid="input-app-url"
                className="glass-input w-full rounded-xl py-3 px-4 pl-10"
                placeholder="https://your-app.com"
              />
              <LinkIcon className="w-4 h-4 text-muted-foreground absolute left-3.5 top-3.5" />
            </div>
            {form.formState.errors.appUrl && (
              <p className="text-xs text-destructive mt-1">{form.formState.errors.appUrl.message}</p>
            )}
          </div>

          {/* Repo URL */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-white/80 flex items-center gap-1.5">
              GitHub Repo URL <span className="text-muted-foreground font-normal">(Optional)</span>
            </label>
            <div className="relative">
              <input
                {...form.register("repoUrl")}
                data-testid="input-repo-url"
                className="glass-input w-full rounded-xl py-3 px-4 pl-10"
                placeholder="https://github.com/username/repo"
              />
              <Github className="w-4 h-4 text-muted-foreground absolute left-3.5 top-3.5" />
            </div>
            {form.formState.errors.repoUrl && (
              <p className="text-xs text-destructive mt-1">{form.formState.errors.repoUrl.message}</p>
            )}
          </div>

          {/* Focus Area dropdown */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-white/80">
              Focus Area <span className="text-muted-foreground font-normal">(Optional)</span>
            </label>
            <div className="relative">
              <select
                {...form.register("additionalInstructions")}
                data-testid="select-focus-area"
                className="glass-input w-full rounded-xl py-3 px-4 appearance-none cursor-pointer"
              >
                {FOCUS_AREAS.map((opt) => (
                  <option key={opt.value} value={opt.value} className="bg-[#12121a] text-white">
                    {opt.label}
                  </option>
                ))}
              </select>
              <ChevronRight className="w-4 h-4 text-muted-foreground absolute right-3.5 top-3.5 rotate-90 pointer-events-none" />
            </div>
          </div>

          {/* Credentials Accordion */}
          <div className="rounded-xl border border-white/10 overflow-hidden">
            <button
              type="button"
              data-testid="button-toggle-credentials"
              onClick={() => setShowCredentials((s) => !s)}
              className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium text-white/70 hover:text-white hover:bg-white/5 transition-colors"
            >
              <span className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-primary/70" />
                Test Credentials
                <span className="text-xs text-muted-foreground font-normal">(if your app requires login)</span>
              </span>
              {showCredentials ? (
                <ChevronUp className="w-4 h-4 text-muted-foreground" />
              ) : (
                <ChevronDown className="w-4 h-4 text-muted-foreground" />
              )}
            </button>

            <AnimatePresence>
              {showCredentials && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.25, ease: "easeInOut" }}
                  className="overflow-hidden"
                >
                  <div className="px-4 pb-4 pt-1 space-y-3 border-t border-white/10 bg-white/[0.02]">
                    <p className="text-xs text-muted-foreground">
                      The app auto-detects whether login is needed. If tests keep failing on a login gate, provide credentials here.
                    </p>

                    <label className="flex items-center gap-3 cursor-pointer group" data-testid="label-need-login">
                      <div className="relative">
                        <input type="checkbox" {...form.register("needLogin")} data-testid="checkbox-need-login" className="sr-only" />
                        <div
                          className={`w-10 h-5 rounded-full transition-colors ${needLoginWatched ? "bg-primary" : "bg-white/20"}`}
                          onClick={() => form.setValue("needLogin", !needLoginWatched)}
                        >
                          <div className={`w-4 h-4 bg-white rounded-full shadow transition-transform mt-0.5 ml-0.5 ${needLoginWatched ? "translate-x-5" : "translate-x-0"}`} />
                        </div>
                      </div>
                      <span className="text-sm text-white/80 group-hover:text-white flex items-center gap-1.5">
                        <LogIn className="w-3.5 h-3.5 text-primary/70" />
                        App requires login to access features
                      </span>
                    </label>

                    <div className="space-y-1">
                      <label className="text-xs font-medium text-white/60">Test Account Email</label>
                      <div className="relative">
                        <input
                          {...form.register("testEmail")}
                          data-testid="input-test-email"
                          type="email"
                          className="glass-input w-full rounded-lg py-2.5 px-4 pl-9 text-sm"
                          placeholder="testuser@example.com"
                        />
                        <UserRound className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-3" />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-medium text-white/60">Test Account Password</label>
                      <div className="relative">
                        <input
                          {...form.register("testPassword")}
                          data-testid="input-test-password"
                          type="password"
                          className="glass-input w-full rounded-lg py-2.5 px-4 pl-9 text-sm"
                          placeholder="••••••••"
                        />
                        <LockKeyhole className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-3" />
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        <button
          type="submit"
          disabled={runGate.isPending}
          data-testid="button-submit"
          className="w-full bg-primary hover:bg-primary/90 text-primary-foreground py-3.5 px-6 rounded-xl font-semibold flex items-center justify-center gap-2 transition-all duration-300 shadow-[0_0_20px_rgba(124,58,237,0.3)] hover:shadow-[0_0_30px_rgba(124,58,237,0.5)] active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none"
        >
          {runGate.isPending ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              Bootstrapping Agents...
            </>
          ) : (
            <>
              <Zap className="w-5 h-5 fill-current" />
              Analyze Quality
            </>
          )}
        </button>
      </motion.form>

      {/* How It Works */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.3 }}
        className="glass-panel rounded-2xl p-5 sm:p-6"
      >
        <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-4">How It Works</p>
        <div className="grid grid-cols-2 gap-4">
          {HOW_IT_WORKS.map(({ icon: Icon, step, desc }, i) => (
            <div key={step} className="flex gap-3 items-start">
              <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0 mt-0.5">
                <Icon className="w-4 h-4 text-primary" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white/90">
                  <span className="text-primary/60 text-xs mr-1">{i + 1}.</span>
                  {step}
                </p>
                <p className="text-xs text-muted-foreground leading-relaxed mt-0.5">{desc}</p>
              </div>
            </div>
          ))}
        </div>
      </motion.div>
    </div>
  );
}
