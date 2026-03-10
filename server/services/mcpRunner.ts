import { spawn } from "child_process";
import { Server as SocketIOServer } from "socket.io";
import { storage } from "../storage";
import { cloneRepo, cleanupRepo } from "./repoManager";
import { calculateScore } from "./scoreCalculator";
import * as fs from "fs/promises";
import * as path from "path";

class MCPSession {
  private childProcess: any = null;
  private messageCounter = 1;
  private pendingRequests = new Map<number, { resolve: Function, reject: Function }>();
  private buffer = "";

  constructor(
    public sessionId: string,
    public apiKey: string,
    public io: SocketIOServer
  ) {}

  async run(projectPath: string, projectName: string, appUrl: string, additionalInstructions?: string | null) {
    return new Promise<void>(async (resolve, reject) => {
      try {
        await storage.updateSession(this.sessionId, { status: "running" });

        this.childProcess = spawn("npx", ["-y", "@testsprite/testsprite-mcp@latest"], {
          env: { ...process.env, TESTSPRITE_API_KEY: this.apiKey, API_KEY: this.apiKey },
          stdio: ["pipe", "pipe", "pipe"]
        });

        this.childProcess.stdout.on("data", (data: Buffer) => {
          this.buffer += data.toString();
          this.processMessages();
        });

        this.childProcess.stderr.on("data", (data: Buffer) => {
          console.error(`[MCP STDERR] ${data.toString()}`);
        });

        this.childProcess.on("error", (err: Error) => {
          console.error("[MCP Error]", err);
          reject(err);
        });

        this.childProcess.on("exit", (code: number) => {
          console.log(`[MCP] exited with code ${code}`);
        });

        // Initialize MCP
        await this.sendRequest("initialize", {
          protocolVersion: "2.0",
          capabilities: {},
          clientInfo: { name: "vibe-gate", version: "1.0.0" }
        });

        this.sendNotification("initialized", {});

        // Fetch tools to check availability
        const toolsResponse: any = await this.sendRequest("tools/list", {});
        console.log("Available tools:", JSON.stringify(toolsResponse?.tools?.map((t:any) => t.name)));

        // STEP 1
        this.emitStatus("bootstrapping", "Setting up test environment...", 10);
        await this.callTool("testsprite_bootstrap_testing_environment", { projectName, projectPath, appUrl });

        // STEP 2
        this.emitStatus("analyzing", "Analyzing your codebase...", 25);
        await this.callTool("testsprite_analyze_project", { projectName, projectPath });

        // STEP 3
        this.emitStatus("generating_prd", "Generating product requirements...", 40);
        await this.callTool("testsprite_generate_prd", { projectName, projectPath });

        // STEP 4
        this.emitStatus("planning", "Creating test plan...", 55);
        await this.callTool("testsprite_generate_test_plans", { projectName, projectPath });

        // STEP 5
        this.emitStatus("executing", "Running tests against your app...", 70);
        await this.callTool("testsprite_generate_code_and_execute", { 
          projectName, 
          projectPath, 
          additionalInstruction: additionalInstructions || "" 
        });

        // STEP 6
        this.emitStatus("reporting", "Generating quality report...", 90);
        await this.callTool("testsprite_generate_report", { projectName, projectPath });

        // Parse Results
        await this.finalizeResults(projectPath);

        this.emitStatus("complete", "Done!", 100);
        resolve();
      } catch (error: any) {
        console.error("Pipeline Error:", error);
        await storage.updateSession(this.sessionId, { 
          status: "error", 
          error: error?.message || "Unknown error" 
        });
        this.emitStatus("error", `Error: ${error?.message}`);
        reject(error);
      } finally {
        if (this.childProcess) {
          this.childProcess.kill();
        }
      }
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
            reject(message.error);
          } else {
            resolve(message.result);
          }
        }
      } catch (err) {
        // Some output might not be JSON, ignore
      }
    }
  }

  private async callTool(name: string, argumentsObj: any) {
    console.log(`Calling tool: ${name}`);
    const res = await this.sendRequest("tools/call", {
      name,
      arguments: argumentsObj
    });
    console.log(`Tool ${name} completed`);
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
        params
      });
      if (this.childProcess?.stdin) {
        this.childProcess.stdin.write(request + "\n");
      }
      
      // Timeout after 300s
      setTimeout(() => {
        if (this.pendingRequests.has(id)) {
          this.pendingRequests.delete(id);
          reject(new Error(`Timeout calling method ${method}`));
        }
      }, 300000);
    });
  }

  private sendNotification(method: string, params: any) {
    const request = JSON.stringify({
      jsonrpc: "2.0",
      method,
      params
    });
    if (this.childProcess?.stdin) {
      this.childProcess.stdin.write(request + "\n");
    }
  }

  private emitStatus(stage: string, message: string, progress?: number) {
    this.io.to(this.sessionId).emit("status", { stage, message, progress });
  }

  private async finalizeResults(projectPath: string) {
    try {
      const testspritePath = path.join(projectPath, "testsprite_tests");
      
      let reportMarkdown = null;
      try {
        reportMarkdown = await fs.readFile(path.join(testspritePath, "TestSprite_MCP_Test_Report.md"), "utf-8");
      } catch (e) {
        console.log("No markdown report found");
      }

      let testResultsData = null;
      try {
        const jsonStr = await fs.readFile(path.join(testspritePath, "test_results.json"), "utf-8");
        testResultsData = JSON.parse(jsonStr);
      } catch (e) {
        console.log("No json report found");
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
        completedAt: new Date()
      });
    } catch (err) {
      console.error("Failed to finalize results:", err);
    }
  }
}

export async function startMCPRunner(
  sessionId: string, 
  data: { appUrl: string, repoUrl?: string | null, projectName: string, additionalInstructions?: string | null },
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
      console.warn("TESTSPRITE_API_KEY is not set. MCP calls may fail.");
    }

    const session = new MCPSession(sessionId, apiKey, io);
    await session.run(projectPath, data.projectName, data.appUrl, data.additionalInstructions);
    
  } catch (error) {
    console.error("Runner failed:", error);
  } finally {
    // cleanup
    await cleanupRepo(sessionId);
  }
}
