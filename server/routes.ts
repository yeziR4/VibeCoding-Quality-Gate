import type { Express } from "express";
import { type Server } from "http";
import { Server as SocketIOServer } from "socket.io";
import { storage } from "./storage";
import { api } from "@shared/routes";
import { z } from "zod";
import { startMCPRunner } from "./services/mcpRunner";
import { analyzeSite, generateCodeSummaryYaml, buildSmartInstruction } from "./services/siteAnalyzer";
import { getTempEmailSession } from "./services/tempEmailService";

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: "*",
    }
  });

  io.on("connection", (socket) => {
    socket.on("join", (sessionId) => {
      socket.join(sessionId);
    });
  });

  app.post(api.gate.run.path, async (req, res) => {
    try {
      const input = api.gate.run.input.parse(req.body);
      const { sessionId, appUrl, repoUrl, projectName, additionalInstructions, testEmail, testPassword, needLogin } = input;

      await storage.createSession({
        id: sessionId,
        appUrl,
        repoUrl: repoUrl || null,
        projectName,
        additionalInstructions: additionalInstructions || null,
      });

      io.to(sessionId).emit("status", { stage: "queued", message: "Added to queue" });

      // Run MCP runner asynchronously (fire and forget)
      startMCPRunner(sessionId, { appUrl, repoUrl, projectName, additionalInstructions, testEmail: testEmail || null, testPassword: testPassword || null, needLogin: needLogin || false }, io).catch(console.error);

      res.status(202).json({
        sessionId,
        status: "queued",
        reportUrl: `/report/${sessionId}`
      });
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({
          message: err.errors[0].message,
          field: err.errors[0].path.join('.'),
        });
      }
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.get(api.gate.report.path, async (req, res) => {
    const session = await storage.getSession(req.params.id);
    if (!session) {
      return res.status(404).json({ message: "Session not found" });
    }
    res.json(session);
  });

  // Temp email API
  app.get("/api/gate/temp-email/:sessionId", (req, res) => {
    const session = getTempEmailSession(req.params.sessionId);
    if (!session) return res.status(404).json({ error: "Session not found" });
    res.json(session.getSummary());
  });

  app.post("/api/gate/temp-email/:sessionId/refresh", async (req, res) => {
    const session = getTempEmailSession(req.params.sessionId);
    if (!session) return res.status(404).json({ error: "Session not found" });
    const newEmails = await session.checkInbox();
    res.json({ newEmails: newEmails.length, inbox: session.getSummary() });
  });

  app.post("/api/gate/temp-email/:sessionId/auto-verify", async (req, res) => {
    const session = getTempEmailSession(req.params.sessionId);
    if (!session) return res.status(404).json({ error: "Session not found" });
    const clicked = await session.autoClickVerificationLinks();
    res.json({ clicked, inbox: session.getSummary() });
  });

  // Preview crawl endpoint — lets the form show detected app type before submission
  app.get("/api/gate/analyze-preview", async (req, res) => {
    const { url } = req.query as { url?: string };
    if (!url) return res.status(400).json({ error: "url required" });

    try {
      const analysis = await analyzeSite(url);
      const yamlOutput = generateCodeSummaryYaml(analysis);
      const instruction = buildSmartInstruction(analysis);

      res.json({
        success: true,
        appType: analysis.appType,
        hasLogin: analysis.hasLogin,
        hasChat: analysis.hasChat,
        buttons: analysis.buttons,
        inputs: analysis.inputs,
        textareas: analysis.textareas,
        headings: analysis.headings,
        cards: analysis.cards,
        routes: analysis.routes,
        crawlMethod: analysis.crawlMethod,
        crawlDurationMs: analysis.crawlDurationMs,
        instruction,
        yamlPreview: yamlOutput.substring(0, 800),
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  return httpServer;
}
