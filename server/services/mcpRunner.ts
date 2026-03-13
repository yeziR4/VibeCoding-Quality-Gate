import { spawn, exec, ChildProcess } from "child_process";
import { Server as SocketIOServer } from "socket.io";
import { storage } from "../storage";
import { cloneRepo, cleanupRepo } from "./repoManager";
import { calculateScore } from "./scoreCalculator";
import { analyzeSite, generateCodeSummaryYaml, generateRequirementsMd, buildSmartInstruction } from "./siteAnalyzer";
import { createTempEmailSession, deleteTempEmailSession } from "./tempEmailService";
import * as fs from "fs/promises";
import * as path from "path";
import * as http from "http";
import * as https from "https";
import * as net from "net";

interface ToolResult {
  content?: Array<{ type: string; text?: string }>;
  [key: string]: any;
}

class MCPSession {
  private childProcess: any = null;
  private proxyServer: http.Server | null = null;
  private messageCounter = 1;
  private pendingRequests = new Map<number, { resolve: Function; reject: Function }>();
  private buffer = "";
  private toolResults: Map<string, string> = new Map();

  constructor(
    public sessionId: string,
    public apiKey: string,
    public io: SocketIOServer
  ) {}

  private async startReverseProxy(targetUrl: string): Promise<number> {
    const target = new URL(targetUrl);
    const isHttps = target.protocol === "https:";
    const targetPort = target.port ? parseInt(target.port) : (isHttps ? 443 : 80);

    // Shared HTTPS agent with keep-alive for connection reuse
    const agent = new https.Agent({
      rejectUnauthorized: false,
      keepAlive: true,
      maxSockets: 10,
    });

    const doProxyRequest = (req: http.IncomingMessage, res: http.ServerResponse, attempt: number) => {
      // Strip hop-by-hop headers that cause issues with proxying
      const filteredHeaders: Record<string, string | string[] | undefined> = {};
      for (const [k, v] of Object.entries(req.headers)) {
        const lower = k.toLowerCase();
        if (!["connection", "transfer-encoding", "te", "trailers", "upgrade",
               "proxy-authorization", "proxy-connection", "keep-alive"].includes(lower)) {
          filteredHeaders[k] = v;
        }
      }
      filteredHeaders["host"] = target.host;
      filteredHeaders["accept-encoding"] = "identity"; // Disable compression so proxy doesn't need to decode

      const options: any = {
        hostname: target.hostname,
        port: targetPort,
        path: (target.pathname !== "/" ? target.pathname : "") + (req.url || "/"),
        method: req.method,
        headers: filteredHeaders,
        rejectUnauthorized: false,
        timeout: 30000,
        agent: isHttps ? agent : undefined,
      };

      const proto = isHttps ? https : http;
      const proxyReq = proto.request(options, (proxyRes) => {
        const headers: Record<string, string | string[]> = {};
        for (const [k, v] of Object.entries(proxyRes.headers)) {
          const lower = k.toLowerCase();
          if (!["content-security-policy", "x-frame-options"].includes(lower) && v !== undefined) {
            headers[k] = v as string | string[];
          }
        }
        if (!res.headersSent) {
          res.writeHead(proxyRes.statusCode || 200, headers);
          proxyRes.pipe(res, { end: true });
        }
      });

      proxyReq.on("error", (err: any) => {
        const isReset = err.code === "ECONNRESET" || err.message?.includes("socket hang up");
        if (isReset && attempt < 2) {
          // Retry once on connection reset (common with HTTP/2 servers)
          setTimeout(() => doProxyRequest(req, res, attempt + 1), 200);
          return;
        }
        console.error(`[Proxy] Error (attempt ${attempt}): ${err.message}`);
        if (!res.headersSent) {
          res.writeHead(502);
          res.end("Bad Gateway");
        }
      });

      proxyReq.on("timeout", () => {
        proxyReq.destroy();
        if (!res.headersSent) {
          res.writeHead(504);
          res.end("Gateway Timeout");
        }
      });

      if (req.method !== "GET" && req.method !== "HEAD") {
        req.pipe(proxyReq, { end: true });
      } else {
        proxyReq.end();
      }
    };

    return new Promise<number>((resolve, reject) => {
      this.proxyServer = http.createServer((req, res) => {
        doProxyRequest(req, res, 0);
      });

      this.proxyServer.listen(0, "127.0.0.1", () => {
        const addr = this.proxyServer!.address() as net.AddressInfo;
        resolve(addr.port);
      });

      this.proxyServer.on("error", reject);
    });
  }

  async run(projectPath: string, projectName: string, appUrl: string, additionalInstructions?: string | null, needLoginExplicit?: boolean, testEmail?: string | null, testPassword?: string | null) {
    return new Promise<void>(async (resolve, reject) => {
      try {
        await storage.updateSession(this.sessionId, { status: "running" });

        // ── STEP -1: Create temp email identity for this test run ─────────
        this.emitStatus("creating_email", "📧 Creating TestSprite test identity...", 2);
        const emailSession = createTempEmailSession(this.sessionId);
        let autoEmail: string | null = null;
        let autoPassword: string | null = null;
        try {
          await emailSession.create();
          const shortId = this.sessionId.substring(0, 8);
          await emailSession.setUsername(`vibegate-${shortId}`);
          autoEmail = emailSession.email;
          autoPassword = `VibeTest@${shortId}!`;

          emailSession.startPolling((newEmail) => {
            console.log(`[TEMPMAIL] 📨 New email! Subject: ${newEmail.subject}`);
            this.io.to(this.sessionId).emit("email_received", { email: emailSession.getSummary() });
            if (newEmail.verificationLink) {
              emailSession.autoClickVerificationLinks().then((clicked) => {
                console.log("[TEMPMAIL] Auto-clicked:", clicked);
                this.io.to(this.sessionId).emit("email_verified", { link: newEmail.verificationLink, clicked: true });
              });
            }
          });

          this.emitStatus("email_ready", `✅ Test email ready: ${autoEmail}`, 4);
          console.log(`[MCP] Test email: ${autoEmail} | Password: ${autoPassword}`);
        } catch (emailErr: any) {
          console.error("[MCP] Temp email creation failed (continuing without):", emailErr.message);
          this.emitStatus("email_ready", "⚠️ Could not create temp email — continuing without", 4);
        }

        // Use auto-generated email unless user explicitly provided credentials
        const effectiveEmail = testEmail || autoEmail;
        const effectivePassword = testPassword || autoPassword;

        // ── STEP 0: Pre-flight site analysis (real headless crawl) ────────
        this.emitStatus("analyzing_site", "🔍 Crawling your app to understand its structure...", 5);
        let siteAnalysis;
        try {
          siteAnalysis = await analyzeSite(appUrl);
          console.log("[MCP] Site analysis complete:", JSON.stringify({
            appType: siteAnalysis.appType,
            hasLogin: siteAnalysis.hasLogin,
            buttons: siteAnalysis.buttons.length,
            inputs: siteAnalysis.inputs.length,
            textareas: siteAnalysis.textareas.length,
            routes: siteAnalysis.routes.length,
            crawlMethod: siteAnalysis.crawlMethod,
          }, null, 2));
          this.emitStatus(
            "site_analyzed",
            `✅ Identified: ${siteAnalysis.appType.replace(/-/g, " ")} | ${siteAnalysis.buttons.length} buttons | ${siteAnalysis.inputs.length} inputs | Login: ${siteAnalysis.hasLogin ? "required" : "not needed"}`,
            12
          );
        } catch (analyzeErr: any) {
          console.error("[MCP] Site analysis failed (using defaults):", analyzeErr.message);
          siteAnalysis = { appUrl, title: "Web Application", description: "", appType: "web-app", hasLogin: false, hasChat: false, hasForms: false, buttons: [], inputs: [], textareas: [], headings: [], cards: [], routes: ["/"], userFlows: [], crawlMethod: "failed", crawlDurationMs: 0 };
          this.emitStatus("site_analyzed", "⚠️ App crawl had issues — using basic config", 12);
        }

        const fakeBinDir = "/tmp/fake-bin";
        await fs.mkdir(fakeBinDir, { recursive: true });
        for (const cmd of ["xdg-open", "open"]) {
          const script = `#!/bin/sh\necho "suppressed: $@" >&2\nexit 0\n`;
          await fs.writeFile(path.join(fakeBinDir, cmd), script, { mode: 0o755 });
        }

        const testspriteDir = path.join(projectPath, "testsprite_tests", "tmp");
        await fs.mkdir(testspriteDir, { recursive: true });

        // Remove any stale execution.lock from previous runs
        try { await fs.unlink(path.join(testspriteDir, "execution.lock")); } catch {}

        // Set up local proxy for remote URLs so TestSprite tunnel can reach them
        const proxyPort = await this.startReverseProxy(appUrl);
        const localEndpoint = `http://localhost:${proxyPort}/`;

        // Use siteAnalysis.hasLogin (from real crawl) as primary needLogin signal
        const needLogin = needLoginExplicit || siteAnalysis.hasLogin;
        console.log(`[MCP] needLogin=${needLogin} (explicit=${needLoginExplicit}, crawled=${siteAnalysis.hasLogin}), hasCredentials=${!!(testEmail && testPassword)}`);

        // Include all URL fields so TestSprite uses proxy URL in generated test code (not vite.config port)
        const config: Record<string, unknown> = {
          status: "commited",
          scope: "codebase",
          type: "frontend",
          localEndpoint,
          appUrl: localEndpoint,
          serverUrl: localEndpoint,
          frontendUrl: localEndpoint,
          originalAppUrl: appUrl,
          serverMode: "production",
          testMode: "frontend",
        };
        if (effectiveEmail && effectivePassword) {
          config.testCredentials = {
            email: effectiveEmail,
            password: effectivePassword,
            loginUrl: `${appUrl}/login`,
          };
        }
        await fs.writeFile(path.join(testspriteDir, "config.json"), JSON.stringify(config, null, 2));
        console.log(`[MCP] Reverse proxy on port ${proxyPort} → ${appUrl}`);
        console.log(`[MCP] config.json written with appUrl: ${localEndpoint}`);

        // ── SMART config files from real crawl data ─────────────────────────
        const codeSummary = generateCodeSummaryYaml(siteAnalysis, proxyPort, projectName);
        await fs.writeFile(path.join(testspriteDir, "code_summary.yaml"), codeSummary);
        console.log("[MCP] Smart code_summary.yaml written from real crawl");

        const prdDir = path.join(testspriteDir, "prd_files");
        await fs.mkdir(prdDir, { recursive: true });
        const rawPrd = generateRequirementsMd(siteAnalysis);
        await fs.writeFile(path.join(prdDir, "requirements.md"), rawPrd);
        console.log("[MCP] Smart requirements.md written from real crawl");

        // Build smart instruction from real crawl data, with auto-generated email appended
        let smartInstruction = buildSmartInstruction(siteAnalysis, effectiveEmail, effectivePassword);
        if (effectiveEmail && effectivePassword) {
          smartInstruction += `\n\nTEST CREDENTIALS (auto-generated, do NOT ask user):\n  Email: ${effectiveEmail}\n  Password: ${effectivePassword}\n\nIf the app has a signup/registration flow: USE THESE CREDENTIALS to create a new account. Sign up as a brand new user to test the full registration experience. If email verification is required after signup, WAIT up to 30 seconds — the verification will be handled automatically.\n\nIf the app requires login with existing credentials: USE THE SAME CREDENTIALS above if a test account exists. Otherwise test the public/unauthenticated features only.`;
        }
        console.log("[MCP] Smart instruction preview:", smartInstruction.substring(0, 400));

        console.log("[MCP] Pre-created TestSprite config + smart code_summary.yaml + requirements.md");

        this.childProcess = spawn("npx", ["-y", "@testsprite/testsprite-mcp@latest"], {
          env: {
            ...process.env,
            TESTSPRITE_API_KEY: this.apiKey,
            API_KEY: this.apiKey,
            PATH: `${fakeBinDir}:${process.env.PATH}`,
            BROWSER: "echo",
          },
          stdio: ["pipe", "pipe", "pipe"],
        });

        this.childProcess.stdout.on("data", (data: Buffer) => {
          this.buffer += data.toString();
          this.processMessages();
        });

        this.childProcess.stderr.on("data", (data: Buffer) => {
          const text = data.toString().trim();
          if (text) console.error(`[MCP STDERR] ${text}`);
        });

        this.childProcess.on("error", (err: Error) => {
          console.error("[MCP Error]", err);
          reject(err);
        });

        this.childProcess.on("exit", (code: number) => {
          console.log(`[MCP] exited with code ${code}`);
        });

        await this.sendRequest("initialize", {
          protocolVersion: "2024-11-05",
          capabilities: {},
          clientInfo: { name: "vibe-quality-gate", version: "1.0.0" },
        });
        console.log("[MCP] Initialize response received");
        this.sendNotification("notifications/initialized", {});

        const toolsResponse: any = await this.sendRequest("tools/list", {});
        const availableTools: string[] = (toolsResponse?.tools || []).map((t: any) => t.name);
        console.log("[MCP] Available tools:", JSON.stringify(availableTools));

        const hasTool = (name: string) => availableTools.includes(name);

        // STEP 1 — Bootstrap (skip interactive, config pre-created)
        this.emitStatus("bootstrapping", "Setting up test environment...", 10);
        console.log("[MCP] Skipping interactive bootstrap (config pre-created)");

        // STEP 2 — Call code summary tool (it returns instructions, but triggers internal state)
        this.emitStatus("analyzing", "Analyzing your codebase...", 20);
        if (hasTool("testsprite_generate_code_summary")) {
          try {
            const result = await this.callToolAndStore("testsprite_generate_code_summary", {
              projectRootPath: projectPath,
            });
            await this.processNextActions(this.extractTextFromResult(result), projectPath);
          } catch (err: any) {
            console.log("[MCP] Code summary tool error:", err?.message);
          }
        }

        // STEP 3 — Generate PRD
        this.emitStatus("generating_prd", "Generating product requirements...", 35);
        if (hasTool("testsprite_generate_standardized_prd")) {
          try {
            const result = await this.callToolAndStore("testsprite_generate_standardized_prd", {
              projectPath,
            });
            await this.processNextActions(this.extractTextFromResult(result), projectPath);
          } catch (err: any) {
            console.log("[MCP] PRD tool error:", err?.message);
          }
        }

        // STEP 4 — Generate test plans (use dynamic needLogin)
        this.emitStatus("planning", "Creating test plans...", 50);
        if (hasTool("testsprite_generate_frontend_test_plan")) {
          try {
            const result = await this.callToolAndStore("testsprite_generate_frontend_test_plan", {
              projectPath,
              needLogin,  // ← was hardcoded to false, now dynamic
            });
            await this.processNextActions(this.extractTextFromResult(result), projectPath);
          } catch (err: any) {
            console.log("[MCP] Frontend test plan error:", err?.message);
          }
        }

        // STEP 5 — Generate and execute tests
        this.emitStatus("executing", "Running tests against your app...", 65);
        if (hasTool("testsprite_generate_code_and_execute")) {
          try {
            const result = await this.callToolAndStore("testsprite_generate_code_and_execute", {
              projectName,
              projectPath,
              testIds: [],
              additionalInstruction: smartInstruction,  // ← site-aware smart instruction
              serverMode: "production",
            });
            const text = this.extractTextFromResult(result);
            await this.processNextActions(text, projectPath);
          } catch (err: any) {
            console.log("[MCP] Execute tool error:", err?.message);
          }
        }

        // STEP 6 — Try dashboard
        this.emitStatus("reporting", "Generating quality report...", 85);
        if (hasTool("testsprite_open_test_result_dashboard")) {
          try {
            const result = await this.callToolAndStore("testsprite_open_test_result_dashboard", {
              projectPath,
              modificationContext: "Full test report",
            });
            await this.processNextActions(this.extractTextFromResult(result), projectPath);
          } catch (err: any) {
            console.log("[MCP] Dashboard tool error:", err?.message);
          }
        }

        await this.finalizeResults(projectPath);
        this.emitStatus("complete", "Done!", 100);
        resolve();
      } catch (error: any) {
        console.error("Pipeline Error:", error);
        try {
          await this.finalizeResults(projectPath);
        } catch {}
        await storage.updateSession(this.sessionId, {
          status: "error",
          error: error?.message || "Unknown error",
        });
        this.emitStatus("error", `Error: ${error?.message}`);
        reject(error);
      } finally {
        if (this.childProcess) {
          this.childProcess.kill();
        }
        if (this.proxyServer) {
          this.proxyServer.close();
        }
        // Final email check + stop polling
        try {
          const emailSession = (await import("./tempEmailService")).getTempEmailSession(this.sessionId);
          if (emailSession) {
            await emailSession.checkInbox();
            emailSession.stopPolling();
            const summary = emailSession.getSummary();
            console.log(`[TEMPMAIL] Final inbox summary: ${summary.emailCount} emails received`);
          }
        } catch (e) {}
      }
    });
  }

  private async generateCodeSummary(projectPath: string, projectName: string, appUrl: string, localEndpoint?: string, proxyPort?: number): Promise<string> {
    const techStack = new Set<string>();
    const routes: { path: string; file: string; description: string }[] = [];
    const features: { name: string; description: string; files: string[] }[] = [];

    const files = await this.findSourceFiles(projectPath);

    for (const file of files.slice(0, 100)) {
      const ext = path.extname(file).toLowerCase();
      if ([".tsx", ".jsx"].includes(ext)) techStack.add("React");
      if ([".ts", ".tsx"].includes(ext)) techStack.add("TypeScript");
      if ([".js", ".jsx"].includes(ext)) techStack.add("JavaScript");
      if ([".py"].includes(ext)) techStack.add("Python");
      if ([".vue"].includes(ext)) techStack.add("Vue.js");
      if ([".svelte"].includes(ext)) techStack.add("Svelte");
      if ([".html"].includes(ext)) techStack.add("HTML");

      try {
        const content = await fs.readFile(file, "utf-8");
        if (content.includes("express")) techStack.add("Express.js");
        if (content.includes("tailwind")) techStack.add("Tailwind CSS");
        if (content.includes("next/")) techStack.add("Next.js");
      } catch {}
    }

    if (techStack.size === 0) techStack.add("Web Application");

    routes.push({ path: "/", file: "index.html", description: "Main application page" });

    features.push({
      name: "Main Application",
      description: `${projectName} web application at ${appUrl}`,
      files: files.slice(0, 5).map((f) => path.relative(projectPath, f)),
    });

    // Use proxy endpoint if available so TestSprite test generator uses the correct URL
    const testUrl = localEndpoint || appUrl;
    const testPort = proxyPort || (localEndpoint ? parseInt(new URL(localEndpoint).port || "80") : 443);
    const testProtocol = localEndpoint ? "http" : "https";
    const testHost = "localhost";

    const lines = [
      `version: "2"`,
      `type: frontend`,
      `tech_stack:`,
      ...Array.from(techStack).map((t) => `  - ${t}`),
      `# IMPORTANT: Test target is the local proxy below, NOT any URL found in vite.config.ts`,
      `server:`,
      `  frontend:`,
      `    host: ${testHost}`,
      `    port: ${testPort}`,
      `    url: ${testUrl}`,
      `    protocol: ${testProtocol}`,
      `    base_url: ${testUrl}`,
      `routes:`,
      ...routes.map((r) => [
        `  - path: ${r.path}`,
        `    file: ${r.file}`,
        `    auth_required: false`,
        `    description: ${r.description}`,
        `    url: ${testUrl}${r.path}`,
      ].join("\n")),
      `features:`,
      ...features.map((f) => [
        `  - name: ${f.name}`,
        `    description: ${f.description}`,
        `    files:`,
        ...f.files.map((fi) => `      - ${fi}`),
        `    entry_route: /`,
        `    user_interactions:`,
        `      - Navigate to the main page at ${testUrl}`,
        `      - Interact with the application interface`,
        `    api_calls: []`,
        `    auth_required: false`,
      ].join("\n")),
      `known_limitations: []`,
    ];

    return lines.join("\n");
  }

  private async generateRawPRD(projectPath: string, projectName: string, appUrl: string): Promise<string> {
    let readme = "";
    try {
      const readmePaths = ["README.md", "readme.md", "README.txt", "README"];
      for (const rp of readmePaths) {
        try {
          readme = await fs.readFile(path.join(projectPath, rp), "utf-8");
          break;
        } catch {}
      }
    } catch {}

    if (readme.length > 0) {
      return readme;
    }

    return [
      `# ${projectName}`,
      ``,
      `## Overview`,
      `${projectName} is a web application accessible at ${appUrl}.`,
      ``,
      `## Requirements`,
      `- The application should load successfully and display its main interface`,
      `- The application should be responsive and accessible`,
      `- Navigation should work correctly`,
      `- All interactive elements should function as expected`,
      `- The application should handle errors gracefully`,
      ``,
      `## Features`,
      `- Main application interface`,
      `- User interactions and navigation`,
      `- Content display and rendering`,
    ].join("\n");
  }

  private async findSourceFiles(dir: string): Promise<string[]> {
    const results: string[] = [];
    const sourceExts = [".ts", ".tsx", ".js", ".jsx", ".py", ".vue", ".svelte", ".html", ".css"];
    try {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (["node_modules", ".git", "dist", "build", "testsprite_tests"].includes(entry.name)) continue;
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          const subFiles = await this.findSourceFiles(fullPath);
          results.push(...subFiles);
        } else if (entry.isFile() && sourceExts.includes(path.extname(entry.name).toLowerCase())) {
          results.push(fullPath);
        }
      }
    } catch {}
    return results;
  }

  private async processNextActions(responseText: string, projectPath: string) {
    try {
      const parsed = JSON.parse(responseText);
      if (!parsed.next_action || !Array.isArray(parsed.next_action)) return;

      for (const action of parsed.next_action) {
        if (typeof action === "string") {
          console.log(`[MCP] Next action (instruction): ${action.substring(0, 200)}`);
          continue;
        }

        if (action.type === "tool" && action.tool === "Run in Terminal" && action.input?.command) {
          const command = action.input.command;
          const isTestSpriteCommand = command.includes("testsprite-mcp") || command.includes("testsprite");
          if (!isTestSpriteCommand) {
            console.warn(`[MCP] Blocked non-TestSprite command: ${command.substring(0, 200)}`);
            continue;
          }
          console.log(`[MCP] Executing terminal command: ${command}`);
          this.emitStatus("executing", "⚡ Running tests on TestSprite cloud... (up to 15 mins, please wait)", 70);

          // Remove stale execution.lock file before running tests
          const lockFile = path.join(projectPath, "testsprite_tests", "tmp", "execution.lock");
          try { await fs.unlink(lockFile); console.log(`[MCP] Removed stale execution.lock`); } catch {}

          // Start heartbeat — keeps user informed during long test runs
          const heartbeatMessages = [
            "TestSprite cloud is analyzing your app...",
            "Running navigation and interaction tests...",
            "Testing form validation flows...",
            "Checking authentication and routing...",
            "Running edge case scenarios...",
            "Finalizing test results...",
          ];
          let heartbeatTick = 0;
          const heartbeat = setInterval(() => {
            heartbeatTick++;
            const msg = heartbeatMessages[Math.min(heartbeatTick - 1, heartbeatMessages.length - 1)];
            const progress = Math.min(70 + heartbeatTick * 3, 92);
            this.emitStatus("executing", msg, progress);
          }, 30000);

          try {
            // 15-minute timeout — execAsync now always resolves, never rejects
            await this.execAsync(command, projectPath, 900000);
          } finally {
            clearInterval(heartbeat);
          }
        }

        if (action.type === "tool_use" && action.tool) {
          console.log(`[MCP] Next action suggests calling tool: ${action.tool}`);
        }
      }
    } catch {
      // Not JSON or no next_action
    }
  }

  private execAsync(command: string, cwd: string, timeoutMs = 900000): Promise<string> {
    return new Promise((resolve) => {
      // Always resolve (never reject) — non-zero exit is OK, TestSprite still writes results
      const child = exec(command, {
        cwd,
        timeout: timeoutMs,
        env: {
          ...process.env,
          TESTSPRITE_API_KEY: this.apiKey,
          API_KEY: this.apiKey,
          PATH: `/tmp/fake-bin:${process.env.PATH}`,
          BROWSER: "echo",
          NODE_TLS_REJECT_UNAUTHORIZED: "0",
        },
        maxBuffer: 10 * 1024 * 1024,
      }, (error, stdout, stderr) => {
        if (stdout) console.log(`[MCP] Terminal stdout (${stdout.length} chars): ${stdout.substring(0, 3000)}`);
        if (stderr) console.log(`[MCP] Terminal stderr: ${stderr.substring(0, 2000)}`);
        if (error) {
          console.log(`[MCP] Terminal command exited non-zero (continuing to read results): ${error.message.substring(0, 300)}`);
        }
        // Always resolve — even failed runs may have written test_results.json
        resolve(stdout || "");
      });
    });
  }

  private processMessages() {
    const lines = this.buffer.split("\n");
    this.buffer = lines.pop() || "";

    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const message = JSON.parse(line);
        if (message.id !== undefined && this.pendingRequests.has(message.id)) {
          const { resolve, reject } = this.pendingRequests.get(message.id)!;
          this.pendingRequests.delete(message.id);
          if (message.error) {
            reject(new Error(typeof message.error === "string" ? message.error : JSON.stringify(message.error)));
          } else {
            resolve(message.result);
          }
        }
      } catch (err) {
        // Non-JSON output
      }
    }
  }

  private extractTextFromResult(result: ToolResult): string {
    if (!result) return "";
    if (result.content && Array.isArray(result.content)) {
      return result.content
        .filter((c: any) => c.type === "text" && c.text)
        .map((c: any) => c.text)
        .join("\n");
    }
    if (typeof result === "string") return result;
    return JSON.stringify(result);
  }

  private async callToolAndStore(name: string, argumentsObj: any): Promise<ToolResult> {
    console.log(`[MCP] Calling tool: ${name} with params: ${JSON.stringify(argumentsObj)}`);
    const res = await this.sendRequest("tools/call", {
      name,
      arguments: argumentsObj,
    });

    const text = this.extractTextFromResult(res);
    this.toolResults.set(name, text);
    console.log(`[MCP] Tool ${name} completed (${text.length} chars): ${text.substring(0, 500)}`);
    return res;
  }

  private async sendRequest(method: string, params: any): Promise<any> {
    const id = this.messageCounter++;
    return new Promise((resolve, reject) => {
      this.pendingRequests.set(id, { resolve, reject });
      const request = JSON.stringify({
        jsonrpc: "2.0",
        id,
        method,
        params,
      });
      if (this.childProcess?.stdin) {
        this.childProcess.stdin.write(request + "\n");
      }

      setTimeout(() => {
        if (this.pendingRequests.has(id)) {
          this.pendingRequests.delete(id);
          reject(new Error(`Timeout waiting for response to method: ${method}`));
        }
      }, 300000);
    });
  }

  private sendNotification(method: string, params: any) {
    const request = JSON.stringify({
      jsonrpc: "2.0",
      method,
      params,
    });
    if (this.childProcess?.stdin) {
      this.childProcess.stdin.write(request + "\n");
    }
  }

  private emitStatus(stage: string, message: string, progress?: number) {
    this.io.to(this.sessionId).emit("status", { stage, message, progress });
  }

  private async findFilesRecursive(dir: string): Promise<string[]> {
    const results: string[] = [];
    try {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory() && entry.name !== "node_modules") {
          const subFiles = await this.findFilesRecursive(fullPath);
          results.push(...subFiles);
        } else if (entry.isFile()) {
          results.push(fullPath);
        }
      }
    } catch {}
    return results;
  }

  private async waitForResults(resultsPath: string, maxWaitMs = 120000): Promise<string | null> {
    const startTime = Date.now();
    while (Date.now() - startTime < maxWaitMs) {
      try {
        const content = (await fs.readFile(resultsPath, "utf-8")).trim();
        if (content && content !== "{}" && content !== "[]" && content.length > 10) {
          console.log(`[MCP] Results ready! Length: ${content.length}`);
          return content;
        }
      } catch {}
      console.log(`[MCP] Waiting for results to populate... (${Math.round((Date.now() - startTime) / 1000)}s elapsed)`);
      await new Promise(r => setTimeout(r, 5000));
    }
    console.log("[MCP] Max wait reached, reading whatever exists");
    try { return await fs.readFile(resultsPath, "utf-8"); } catch { return null; }
  }

  private async finalizeResults(projectPath: string) {
    try {
      const testspriteDir = path.join(projectPath, "testsprite_tests");

      // Fix 5: Poll for results up to 2 more minutes after terminal command completes
      const primaryResultsPath = path.join(testspriteDir, "tmp", "test_results.json");
      this.emitStatus("executing", "Collecting test results...", 93);
      await this.waitForResults(primaryResultsPath, 120000);

      // Fix 4: List all files so we can see exactly what TestSprite created
      const allFiles = await this.findFilesRecursive(projectPath);
      const testspriteFiles = allFiles.filter(f => f.startsWith(testspriteDir));
      console.log(`[MCP] All testsprite_tests files: ${testspriteFiles.map(f => path.relative(projectPath, f)).join(", ")}`);

      let reportMarkdown: string | null = null;
      let testResultsData: any = null;

      // Fix 4: Check all known report locations, including HTML
      const reportPaths = [
        path.join(testspriteDir, "testsprite-mcp-test-report.md"),
        path.join(testspriteDir, "TestSprite_MCP_Test_Report.md"),
        path.join(testspriteDir, "tmp", "raw_report.md"),
      ];

      for (const rp of reportPaths) {
        try {
          const content = await fs.readFile(rp, "utf-8");
          if (content.length > (reportMarkdown?.length || 0)) {
            reportMarkdown = content;
            console.log(`[MCP] Found report at: ${rp} (${content.length} chars)`);
          }
        } catch {}
      }

      // Check for HTML report, convert to readable text if no MD found
      const htmlPath = path.join(testspriteDir, "TestSprite_MCP_Test_Report.html");
      try {
        const html = await fs.readFile(htmlPath, "utf-8");
        console.log(`[MCP] Found HTML report (${html.length} chars)`);
        if (!reportMarkdown || html.length > reportMarkdown.length) {
          // Strip HTML tags for a readable version
          reportMarkdown = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
        }
      } catch {}

      // Also scan testsprite_tests/ for any other markdown reports
      for (const file of testspriteFiles) {
        if (file.endsWith(".md") && !file.includes("requirements.md") && !reportPaths.includes(file)) {
          try {
            const content = await fs.readFile(file, "utf-8");
            if (content.length > (reportMarkdown?.length || 0)) {
              reportMarkdown = content;
              console.log(`[MCP] Found testsprite markdown report: ${file} (${content.length} chars)`);
            }
          } catch {}
        }
      }

      // Fix 2: Read and fully log test_results.json
      const jsonResultPaths = [
        path.join(testspriteDir, "tmp", "test_results.json"),
        path.join(testspriteDir, "test_results.json"),
        path.join(testspriteDir, "TestSprite_MCP_Test_Report.json"),
      ];

      for (const jp of jsonResultPaths) {
        try {
          const rawContent = await fs.readFile(jp, "utf-8");
          console.log(`[MCP] test_results.json LENGTH: ${rawContent.length}`);
          console.log(`[MCP] test_results.json FULL CONTENT: ${rawContent.substring(0, 5000)}`);
          const parsed = JSON.parse(rawContent);
          console.log(`[MCP] Parsed keys: ${Object.keys(parsed || {}).join(", ")}`);
          console.log(`[MCP] Parsed type: ${Array.isArray(parsed) ? "array" : typeof parsed}`);
          if (Array.isArray(parsed)) {
            console.log(`[MCP] Array length: ${parsed.length}`);
            if (parsed[0]) console.log(`[MCP] First item: ${JSON.stringify(parsed[0]).substring(0, 300)}`);
          }
          if (rawContent.length > 10) {
            testResultsData = parsed;
            console.log(`[MCP] Using test results from: ${jp}`);
            break;
          }
        } catch {}
      }

      // Fallback: scan testsprite_tests/ for any JSON with results
      if (!testResultsData) {
        for (const file of testspriteFiles) {
          if (file.endsWith(".json") && !file.includes("package.json") &&
              !file.includes("config.json") && !file.includes("code_summary") &&
              !file.includes("test_plan")) {
            try {
              const content = await fs.readFile(file, "utf-8");
              const parsed = JSON.parse(content);
              if (parsed.results || parsed.testResults || parsed.tests || parsed.test_cases ||
                  parsed.passed !== undefined || parsed.summary || Array.isArray(parsed)) {
                testResultsData = parsed;
                console.log(`[MCP] Found test results JSON (fallback): ${file}`);
                break;
              }
            } catch {}
          }
        }
      }

      if (!reportMarkdown && !testResultsData) {
        console.log("[MCP] No report files found, building from tool responses...");
        reportMarkdown = this.buildReportFromToolResponses();
      }

      // Clean up placeholder text from TestSprite's template
      if (reportMarkdown) {
        reportMarkdown = reportMarkdown
          .replace(/\{\{TODO:AI_ANALYSIS\}\}/g, "See test error details above.")
          .replace(/\{AI_GNERATED_KET_GAPS_AND_RISKS\}/g, "See individual test case failures in the Requirement Validation Summary above.")
          .replace(/&amp;/g, "&");
      }

      const scoreInfo = calculateScore(testResultsData, reportMarkdown);

      await storage.updateSession(this.sessionId, {
        status: "complete",
        score: scoreInfo.score,
        grade: scoreInfo.grade,
        passed: scoreInfo.passed,
        failed: scoreInfo.failed,
        total: scoreInfo.total,
        reportMarkdown,
        testCasesJson: scoreInfo.testCases.length > 0 ? JSON.stringify(scoreInfo.testCases) : null,
        completedAt: new Date(),
      });

      console.log(`[MCP] Finalized: score=${scoreInfo.score}, grade=${scoreInfo.grade}, passed=${scoreInfo.passed}/${scoreInfo.total}, testCases=${scoreInfo.testCases.length}, testsExecuted=${scoreInfo.testsExecuted}`);
    } catch (err) {
      console.error("[MCP] Failed to finalize results:", err);
    }
  }

  private buildReportFromToolResponses(): string | null {
    const sections: string[] = [];
    sections.push("# TestSprite Quality Gate Report\n");
    sections.push(`*Generated by VibeCoding Quality Gate powered by TestSprite MCP*\n`);

    const toolOrder = [
      { key: "testsprite_generate_code_summary", label: "Code Analysis" },
      { key: "testsprite_generate_standardized_prd", label: "Product Requirements Document" },
      { key: "testsprite_generate_frontend_test_plan", label: "Frontend Test Plan" },
      { key: "testsprite_generate_backend_test_plan", label: "Backend Test Plan" },
      { key: "testsprite_generate_code_and_execute", label: "Test Execution Results" },
      { key: "testsprite_open_test_result_dashboard", label: "Test Dashboard" },
    ];

    let hasContent = false;
    for (const { key, label } of toolOrder) {
      const content = this.toolResults.get(key);
      if (content && content.trim().length > 0) {
        sections.push(`## ${label}\n`);

        // Try to extract useful info from next_action responses
        try {
          const parsed = JSON.parse(content);
          if (parsed.next_action) {
            // Extract any useful context from the next_action
            const useful = parsed.next_action.filter((a: any) => typeof a === "string");
            if (useful.length > 0) {
              sections.push(useful.join("\n\n"));
            } else {
              sections.push("*Analysis completed via TestSprite MCP pipeline.*");
            }
          } else {
            sections.push("```json\n" + JSON.stringify(parsed, null, 2) + "\n```");
          }
        } catch {
          if (!content.includes("Validation error") && !content.includes("Cannot open")) {
            sections.push(content.trim());
          }
        }
        sections.push("");
        hasContent = true;
      }
    }

    return hasContent ? sections.join("\n") : null;
  }
}

export async function startMCPRunner(
  sessionId: string,
  data: { appUrl: string; repoUrl?: string | null; projectName: string; additionalInstructions?: string | null; testEmail?: string | null; testPassword?: string | null; needLogin?: boolean },
  io: SocketIOServer
) {
  let projectPath = `/tmp/vibe-gate/${sessionId}`;

  try {
    if (data.repoUrl) {
      projectPath = await cloneRepo(data.repoUrl, sessionId);
    } else {
      await fs.mkdir(projectPath, { recursive: true });
    }

    const apiKey = process.env.TESTSPRITE_API_KEY || "";
    if (!apiKey) {
      await storage.updateSession(sessionId, {
        status: "error",
        error: "TESTSPRITE_API_KEY is not configured. Please set it in your environment variables.",
      });
      io.to(sessionId).emit("status", {
        stage: "error",
        message: "TESTSPRITE_API_KEY is not configured.",
      });
      return;
    }

    const session = new MCPSession(sessionId, apiKey, io);
    await session.run(projectPath, data.projectName, data.appUrl, data.additionalInstructions, data.needLogin || false, data.testEmail || null, data.testPassword || null);
  } catch (error: any) {
    console.error("Runner failed:", error);
    await storage.updateSession(sessionId, {
      status: "error",
      error: error?.message || "Unknown error",
    });
    io.to(sessionId).emit("status", {
      stage: "error",
      message: `Error: ${error?.message || "Unknown error"}`,
    });
  } finally {
    await cleanupRepo(sessionId);
  }
}
