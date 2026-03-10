import { useQuery, useMutation } from "@tanstack/react-query";
import { api, buildUrl, type GateRunInput } from "@shared/routes";
import { z } from "zod";

function parseWithLogging<T>(schema: z.ZodSchema<T>, data: unknown, label: string): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    console.error(`[Zod] ${label} validation failed:`, result.error.format());
    throw result.error;
  }
  return result.data;
}

export function useRunGate() {
  return useMutation({
    mutationFn: async (data: GateRunInput) => {
      const validated = api.gate.run.input.parse(data);
      
      const res = await fetch(api.gate.run.path, {
        method: api.gate.run.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validated),
      });
      
      if (!res.ok) {
        if (res.status === 400) {
          const errData = await res.json();
          const parsedErr = api.gate.run.responses[400].parse(errData);
          throw new Error(parsedErr.message);
        }
        throw new Error("Failed to start analysis session.");
      }
      
      const responseData = await res.json();
      return parseWithLogging(api.gate.run.responses[202], responseData, "gate.run");
    },
  });
}

export function useGateReport(sessionId: string) {
  const url = buildUrl(api.gate.report.path, { id: sessionId });
  
  return useQuery({
    queryKey: [api.gate.report.path, sessionId],
    queryFn: async () => {
      const res = await fetch(url);
      
      if (res.status === 404) {
        throw new Error("Report not found");
      }
      
      if (!res.ok) {
        throw new Error("Failed to fetch report");
      }
      
      const data = await res.json();
      return parseWithLogging(api.gate.report.responses[200], data, "gate.report");
    },
    retry: false,
    refetchInterval: (query) => {
      // If the report isn't completely finished, we could theoretically poll here
      // But we mostly rely on socket for progress and only fetch this when done.
      const data = query.state.data;
      if (data && data.status !== 'complete' && data.status !== 'error') {
        return 5000;
      }
      return false;
    }
  });
}
