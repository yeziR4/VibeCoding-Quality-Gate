import { db } from "./db";
import { testSessions, type TestSession, type InsertTestSession } from "@shared/schema";
import { eq } from "drizzle-orm";

export interface IStorage {
  createSession(session: InsertTestSession): Promise<TestSession>;
  getSession(id: string): Promise<TestSession | undefined>;
  updateSession(id: string, updates: Partial<TestSession>): Promise<TestSession>;
}

export class DatabaseStorage implements IStorage {
  async createSession(session: InsertTestSession): Promise<TestSession> {
    const [created] = await db.insert(testSessions).values({
      ...session,
      status: "queued"
    }).returning();
    return created;
  }

  async getSession(id: string): Promise<TestSession | undefined> {
    const [session] = await db.select().from(testSessions).where(eq(testSessions.id, id));
    return session;
  }

  async updateSession(id: string, updates: Partial<TestSession>): Promise<TestSession> {
    const [updated] = await db.update(testSessions)
      .set(updates)
      .where(eq(testSessions.id, id))
      .returning();
    return updated;
  }
}

export const storage = new DatabaseStorage();
