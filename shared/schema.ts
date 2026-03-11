import { pgTable, text, timestamp, integer, varchar } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const testSessions = pgTable("test_sessions", {
  id: varchar("id").primaryKey(),
  status: text("status").notNull(), // 'queued' | 'running' | 'complete' | 'error'
  projectName: text("project_name").notNull(),
  appUrl: text("app_url").notNull(),
  repoUrl: text("repo_url"),
  additionalInstructions: text("additional_instructions"),
  score: integer("score"),
  grade: text("grade"),
  passed: integer("passed").default(0),
  failed: integer("failed").default(0),
  total: integer("total").default(0),
  reportMarkdown: text("report_markdown"),
  testCasesJson: text("test_cases_json"),
  error: text("error"),
  createdAt: timestamp("created_at").defaultNow(),
  completedAt: timestamp("completed_at"),
});

export const insertTestSessionSchema = createInsertSchema(testSessions).pick({
  id: true,
  projectName: true,
  appUrl: true,
  repoUrl: true,
  additionalInstructions: true,
});

export type TestSession = typeof testSessions.$inferSelect;
export type InsertTestSession = z.infer<typeof insertTestSessionSchema>;
