import { z } from 'zod';
import { testSessions } from './schema';

export const errorSchemas = {
  validation: z.object({
    message: z.string(),
    field: z.string().optional(),
  }),
  notFound: z.object({
    message: z.string(),
  }),
  internal: z.object({
    message: z.string(),
  }),
};

export const api = {
  gate: {
    run: {
      method: 'POST' as const,
      path: '/api/gate/run' as const,
      input: z.object({
        sessionId: z.string(),
        appUrl: z.string().url(),
        repoUrl: z.string().url().optional().or(z.literal('')),
        projectName: z.string().min(1),
        additionalInstructions: z.string().optional(),
        testEmail: z.string().email().optional().nullable(),
        testPassword: z.string().optional().nullable(),
        needLogin: z.boolean().optional(),
      }),
      responses: {
        202: z.object({
          sessionId: z.string(),
          status: z.string(),
          reportUrl: z.string(),
        }),
        400: errorSchemas.validation,
      },
    },
    report: {
      method: 'GET' as const,
      path: '/api/gate/report/:id' as const,
      responses: {
        200: z.custom<typeof testSessions.$inferSelect>(),
        404: errorSchemas.notFound,
      },
    },
  },
};

export function buildUrl(path: string, params?: Record<string, string | number>): string {
  let url = path;
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (url.includes(`:${key}`)) {
        url = url.replace(`:${key}`, String(value));
      }
    });
  }
  return url;
}

export const ws = {
  receive: {
    status: z.object({
      stage: z.string(),
      message: z.string(),
      progress: z.number().optional()
    })
  }
};

export type GateRunInput = z.infer<typeof api.gate.run.input>;
