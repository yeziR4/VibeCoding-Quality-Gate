import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { v4 as uuidv4 } from "uuid";
import { motion } from "framer-motion";
import { Terminal, Github, Link as LinkIcon, Target, Loader2, Zap } from "lucide-react";
import { api, type GateRunInput } from "@shared/routes";
import { useRunGate } from "@/hooks/use-gate";
import { useToast } from "@/hooks/use-toast";

type FormValues = Omit<GateRunInput, "sessionId">;

interface RunFormProps {
  onSessionStarted: (sessionId: string) => void;
}

export function RunForm({ onSessionStarted }: RunFormProps) {
  const { toast } = useToast();
  const runGate = useRunGate();
  
  const form = useForm<FormValues>({
    resolver: zodResolver(api.gate.run.input.omit({ sessionId: true })),
    defaultValues: {
      projectName: "",
      appUrl: "",
      repoUrl: "",
      additionalInstructions: "",
    },
  });

  const onSubmit = async (data: FormValues) => {
    try {
      const sessionId = uuidv4();
      
      await runGate.mutateAsync({
        ...data,
        sessionId,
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
    <motion.form 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, ease: "easeOut" }}
      onSubmit={form.handleSubmit(onSubmit)}
      className="glass-panel rounded-2xl p-6 sm:p-8 w-full max-w-xl mx-auto space-y-6 relative overflow-hidden"
    >
      <div className="absolute top-0 right-0 -mr-20 -mt-20 w-40 h-40 bg-primary/20 blur-[80px] rounded-full pointer-events-none" />
      
      <div className="space-y-2">
        <h2 className="text-2xl font-display font-bold flex items-center gap-2">
          <Terminal className="w-6 h-6 text-primary" />
          Initialize Test Run
        </h2>
        <p className="text-muted-foreground text-sm">
          Provide your app details and our AI agents will begin generating and executing a comprehensive test suite.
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

        {/* Additional Instructions */}
        <div className="space-y-1.5">
          <label className="text-sm font-medium text-white/80 flex items-center gap-1.5">
            Focus Areas <span className="text-muted-foreground font-normal">(Optional)</span>
          </label>
          <div className="relative">
            <textarea 
              {...form.register("additionalInstructions")}
              data-testid="input-additional-instructions"
              className="glass-input w-full rounded-xl py-3 px-4 pl-10 min-h-[100px] resize-none"
              placeholder="e.g. Focus on testing the authentication flow and checkout process..."
            />
            <Target className="w-4 h-4 text-muted-foreground absolute left-3.5 top-3.5" />
          </div>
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
  );
}
