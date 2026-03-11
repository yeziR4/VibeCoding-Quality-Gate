import * as https from "https";
import * as http from "http";
import { URL } from "url";

export interface SiteElement {
  type: "button" | "link" | "input" | "textarea" | "heading" | "paragraph";
  text?: string;
  placeholder?: string;
  href?: string;
}

export interface SiteRoute {
  path: string;
  url: string;
}

export interface UserFlow {
  name: string;
  steps: string[];
}

export interface SiteAnalysis {
  title: string;
  description: string;
  appType: string;
  routes: SiteRoute[];
  elements: SiteElement[];
  userFlows: UserFlow[];
  hasLogin: boolean;
  hasChat: boolean;
  hasForms: boolean;
  isPublic: boolean;
  rawText: string;
}

function fetchUrl(url: string, maxRedirects = 3): Promise<string> {
  return new Promise((resolve, reject) => {
    let parsed: URL;
    try { parsed = new URL(url); } catch (e) { return reject(e); }
    const client = parsed.protocol === "https:" ? https : http;

    const req = (client as typeof https).get(
      url,
      {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; VibeCodingGate/1.0)",
          Accept: "text/html,application/xhtml+xml",
        },
        timeout: 15000,
      },
      (res) => {
        if (
          res.statusCode! >= 300 &&
          res.statusCode! < 400 &&
          res.headers.location &&
          maxRedirects > 0
        ) {
          const redirectUrl = new URL(res.headers.location, url).href;
          resolve(fetchUrl(redirectUrl, maxRedirects - 1));
          return;
        }
        let data = "";
        res.on("data", (chunk: Buffer) => (data += chunk.toString()));
        res.on("end", () => resolve(data));
      }
    );
    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy();
      reject(new Error("Timeout"));
    });
  });
}

function extractTitle(html: string): string {
  const m = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  return m ? m[1].trim() : "";
}

function extractMetaDescription(html: string): string {
  const m =
    html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]*content=["']([^"']+)["'][^>]*name=["']description["']/i);
  return m ? m[1].trim() : "";
}

function extractTextContent(html: string): SiteElement[] {
  const clean = html
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<svg[^>]*>[\s\S]*?<\/svg>/gi, "");

  const elements: SiteElement[] = [];

  for (const m of [...clean.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/gi)]) {
    const text = m[1].replace(/<[^>]+>/g, "").trim();
    if (text && text.length < 100) elements.push({ type: "button", text });
  }

  for (const m of [...clean.matchAll(/<a[^>]*href=["']([^"']+)["'][^>]*>([^<]+)<\/a>/gi)]) {
    const href = m[1].trim();
    const text = m[2].trim();
    let isLocal = false;
    if (href.startsWith("/") || href.startsWith("./") || href.startsWith("../")) isLocal = true;
    if (!href.startsWith("http")) isLocal = true;
    if (text && text.length < 100 && isLocal) {
      elements.push({ type: "link", text, href });
    }
  }

  for (const m of [...clean.matchAll(/<input[^>]*placeholder=["']([^"']+)["']/gi)]) {
    elements.push({ type: "input", placeholder: m[1].trim() });
  }

  for (const m of [...clean.matchAll(/<textarea[^>]*placeholder=["']([^"']+)["']/gi)]) {
    elements.push({ type: "textarea", placeholder: m[1].trim() });
  }

  for (const m of [...clean.matchAll(/<h[1-3][^>]*>([^<]+)<\/h[1-3]>/gi)]) {
    const text = m[1].trim();
    if (text && text.length < 200) elements.push({ type: "heading", text });
  }

  const paras = [...clean.matchAll(/<p[^>]*>([^<]{20,200})<\/p>/gi)];
  for (const m of paras.slice(0, 5)) {
    elements.push({ type: "paragraph", text: m[1].trim() });
  }

  return elements;
}

function extractRoutes(html: string, baseUrl: string): SiteRoute[] {
  const routes: SiteRoute[] = [];
  const seen = new Set<string>();
  let base: URL;
  try { base = new URL(baseUrl); } catch { return routes; }

  for (const m of [...html.matchAll(/href=["']([^"'#?]+)["']/gi)]) {
    try {
      const href = m[1].trim();
      if (!href || href === "/" || href.startsWith("mailto:") || href.endsWith(".css") || href.endsWith(".js")) continue;

      let fullPath: string;
      if (href.startsWith("http")) {
        const u = new URL(href);
        if (u.hostname !== base.hostname) continue;
        fullPath = u.pathname;
      } else {
        fullPath = href.startsWith("/") ? href : "/" + href;
      }

      if (!seen.has(fullPath) && fullPath.length < 60) {
        seen.add(fullPath);
        routes.push({ path: fullPath, url: base.origin + fullPath });
      }
    } catch {}
  }

  return routes.slice(0, 10);
}

function detectLogin(html: string, elements: SiteElement[]): boolean {
  const signals = ["sign in", "sign up", "log in", "login", "register", "password", "forgot password", "create account"];
  const allText = [html.toLowerCase(), ...elements.map((e) => (e.text || e.placeholder || "").toLowerCase())].join(" ");
  return signals.filter((s) => allText.includes(s)).length >= 2;
}

function detectChat(html: string, elements: SiteElement[]): boolean {
  const signals = ["chat", "message", "send", "type here", "ask", "tell me", "describe"];
  const allText = elements.map((e) => (e.text || e.placeholder || "").toLowerCase()).join(" ");
  return signals.some((s) => allText.includes(s)) || html.toLowerCase().includes("chatbot");
}

function detectForms(html: string): boolean {
  return /<form/i.test(html) || /<input/i.test(html) || /<textarea/i.test(html);
}

function detectAppType(html: string, elements: SiteElement[], title: string): string {
  const allText = [title, ...elements.map((e) => e.text || e.placeholder || "")].join(" ").toLowerCase();
  if (/resume|cv|curriculum|skill|portfolio/.test(allText)) return "resume builder";
  if (/shop|cart|checkout|buy|price|product/.test(allText)) return "e-commerce";
  if (/dashboard|analytics|chart|report|data/.test(allText)) return "analytics dashboard";
  if (/chat|message|conversation|ai assistant/.test(allText)) return "chat application";
  if (/blog|article|post|news|content/.test(allText)) return "content platform";
  if (/todo|task|project|kanban|board/.test(allText)) return "task management";
  if (/form|survey|quiz|question/.test(allText)) return "form application";
  if (/book|appointment|schedule|calendar/.test(allText)) return "booking application";
  return "web application";
}

function buildUserFlows(analysis: SiteAnalysis): UserFlow[] {
  const primaryFlow: UserFlow = {
    name: `Core ${analysis.appType} workflow`,
    steps: ["Visit the app at the root URL"],
  };

  if (analysis.routes.length > 0) {
    primaryFlow.steps.push(`Explore navigation: ${analysis.routes.map((r) => r.path).join(", ")}`);
  }

  for (const t of analysis.elements.filter((e) => e.type === "textarea" || e.type === "input")) {
    primaryFlow.steps.push(`Fill input: "${t.placeholder || "text field"}"`);
  }

  for (const b of analysis.elements.filter((e) => e.type === "button")) {
    primaryFlow.steps.push(`Click button: "${b.text}"`);
  }

  return [primaryFlow];
}

export async function analyzeSite(appUrl: string, userDescription = ""): Promise<SiteAnalysis> {
  console.log("[ANALYZER] Starting site analysis for:", appUrl);

  const result: SiteAnalysis = {
    title: "",
    description: "",
    appType: "web application",
    routes: [],
    elements: [],
    userFlows: [],
    hasLogin: false,
    hasChat: false,
    hasForms: false,
    isPublic: true,
    rawText: "",
  };

  try {
    const html = await fetchUrl(appUrl);
    result.rawText = html;
    result.title = extractTitle(html);
    result.description = extractMetaDescription(html);

    const textContent = extractTextContent(html);
    result.elements = textContent;
    result.routes = extractRoutes(html, appUrl);

    result.hasLogin = detectLogin(html, textContent);
    result.hasChat = detectChat(html, textContent);
    result.hasForms = detectForms(html);
    result.appType = detectAppType(html, textContent, result.title);
    result.userFlows = buildUserFlows(result);

    // If the app has routes, try crawling the first sub-route to discover more elements
    if (result.routes.length > 0 && !result.hasChat) {
      try {
        const subHtml = await fetchUrl(result.routes[0].url);
        const subElements = extractTextContent(subHtml);
        result.hasChat = result.hasChat || detectChat(subHtml, subElements);
        const newElements = subElements.filter(
          (e) => !result.elements.some((ex) => ex.text === e.text && ex.placeholder === e.placeholder)
        );
        result.elements.push(...newElements.slice(0, 20));
        result.userFlows = buildUserFlows(result);
        console.log(`[ANALYZER] Sub-route ${result.routes[0].path} found ${newElements.length} additional elements`);
      } catch (e: any) {
        console.log("[ANALYZER] Sub-route crawl failed:", e.message);
      }
    }

    console.log("[ANALYZER] Analysis complete:", {
      title: result.title,
      appType: result.appType,
      hasLogin: result.hasLogin,
      hasChat: result.hasChat,
      routes: result.routes.length,
      elements: result.elements.length,
      buttons: result.elements.filter((e) => e.type === "button").map((e) => e.text),
    });
  } catch (e: any) {
    console.log("[ANALYZER] Crawl failed, using basic analysis:", e.message);
  }

  return result;
}

export function generateCodeSummaryYaml(
  analysis: SiteAnalysis,
  proxyPort: number,
  appUrl: string,
  projectName: string,
  userDescription = ""
): string {
  const targetUrl = `http://localhost:${proxyPort}`;
  let parsed: URL;
  try { parsed = new URL(appUrl); } catch { parsed = new URL("http://unknown"); }

  const buttonsList =
    analysis.elements.filter((e) => e.type === "button").map((e) => `    - "${e.text}"`).join("\n") ||
    "    - (auto-detect buttons)";

  const inputsList =
    analysis.elements
      .filter((e) => e.type === "input" || e.type === "textarea")
      .map((e) => `    - placeholder: "${e.placeholder}"`)
      .join("\n") || "    - (auto-detect inputs)";

  const headingsList =
    analysis.elements
      .filter((e) => e.type === "heading")
      .slice(0, 5)
      .map((e) => `    - "${e.text}"`)
      .join("\n") || "";

  const routesList =
    analysis.routes.length > 0
      ? analysis.routes.map((r) => `  - path: "${r.path}"\n    url: "${targetUrl}${r.path}"`).join("\n")
      : `  - path: "/"\n    url: "${targetUrl}"`;

  return `version: "2"
type: frontend
app_type: "${analysis.appType}"
project_name: "${projectName}"

description: >
  ${analysis.title || projectName}. ${analysis.description || ""}
  ${userDescription || ""}
  This is a ${analysis.appType}.
  ${analysis.hasLogin ? "Authentication is required." : "No login required — this is a public app."}
  ${analysis.hasChat ? "The app has a chat/conversational interface." : ""}

tech_stack:
  - language: JavaScript/TypeScript
  - framework: React (inferred from SPA structure)
  - hosting: ${parsed.hostname}

server:
  frontend:
    host: localhost
    port: ${proxyPort}
    url: "${targetUrl}"
    protocol: "http"

routes:
${routesList}

key_elements:
  buttons:
${buttonsList}
  inputs:
${inputsList}
  headings:
${headingsList}

authentication:
  required: ${analysis.hasLogin}
  public: ${!analysis.hasLogin}

user_flows:
${analysis.userFlows
  .map(
    (f) =>
      `  - name: "${f.name}"\n    steps:\n${f.steps.map((s, i) => `      ${i + 1}. ${s}`).join("\n")}`
  )
  .join("\n")}

testing_notes: >
  The app should be tested by interacting with its actual UI elements.
  ${analysis.hasChat ? "The app uses a conversational/chat interface — type input and submit." : ""}
  ${!analysis.hasLogin ? "Do NOT look for a login page. This app is publicly accessible." : ""}
  Focus on the primary user flow: ${analysis.userFlows[0]?.steps?.join(" → ") || "explore the app"}
`;
}

export function generateRequirementsMd(
  analysis: SiteAnalysis,
  appUrl: string,
  projectName: string,
  userDescription = ""
): string {
  const buttons = analysis.elements.filter((e) => e.type === "button").map((e) => e.text!);
  const inputs = analysis.elements.filter((e) => e.type === "input" || e.type === "textarea");
  const headings = analysis.elements.filter((e) => e.type === "heading").slice(0, 5);

  return `# ${projectName} — Test Requirements

## App Overview
- **URL**: ${appUrl}
- **Type**: ${analysis.appType}
- **Title**: ${analysis.title || projectName}
- **Auth Required**: ${analysis.hasLogin ? "Yes" : "No — public app, no login needed"}
- **Has Chat/Conversational UI**: ${analysis.hasChat ? "Yes" : "No"}
${userDescription ? `\n## User-Provided Description\n${userDescription}\n` : ""}
## Discovered UI Elements

### Buttons Found
${buttons.length > 0 ? buttons.map((b) => `- "${b}"`).join("\n") : "- (to be discovered during testing)"}

### Input Fields Found
${inputs.length > 0 ? inputs.map((i) => `- Input with placeholder: "${i.placeholder}"`).join("\n") : "- (to be discovered during testing)"}

### Page Headings
${headings.length > 0 ? headings.map((h) => `- ${h.text}`).join("\n") : ""}

## Available Routes
${analysis.routes.length > 0 ? analysis.routes.map((r) => `- ${r.path}`).join("\n") : "- / (main page)"}

## Primary User Flow to Test
${analysis.userFlows[0]?.steps?.map((s, i) => `${i + 1}. ${s}`).join("\n") || "1. Visit the app\n2. Interact with main features\n3. Verify expected behavior"}

## Critical Test Scenarios
1. **Happy path**: Complete the primary user flow successfully
2. **Empty state**: What happens with no input or empty state
3. **Error handling**: What happens when things go wrong
4. **UI responsiveness**: Does the UI respond to user interactions
${analysis.hasChat ? "5. **Chat interaction**: Type a message and submit, verify response appears" : ""}
${buttons.includes("Generate Resume") ? "5. **Resume generation**: Fill in details and click Generate Resume, verify resume preview appears" : ""}
${buttons.includes("Download as PDF") ? "6. **PDF download**: After generating, test Download as PDF button" : ""}

## IMPORTANT TESTING INSTRUCTIONS
${!analysis.hasLogin ? `- This app does NOT require login. Do NOT try to log in.
- Start testing from the root URL directly.` : ""}
${analysis.hasChat ? `- The primary interaction is via a CHAT/TEXT INPUT interface.
- Type realistic content into the input field and click the submit/generate button.` : ""}
- Use realistic test data when filling forms or inputs.
- If the app has multiple template/variant options, test at least 2 of them.
`;
}

export function buildSmartInstruction(
  analysis: SiteAnalysis,
  appUrl: string,
  userDescription: string | null | undefined,
  testEmail: string | null | undefined,
  testPassword: string | null | undefined
): string {
  const parts: string[] = [];

  parts.push(`=== APP CONTEXT ===`);
  parts.push(`This is a "${analysis.appType}" located at ${appUrl}`);
  if (analysis.title) parts.push(`App title: ${analysis.title}`);

  if (userDescription) {
    parts.push(`\n=== USER DESCRIPTION ===`);
    parts.push(userDescription);
  }

  if (!analysis.hasLogin) {
    parts.push(`\n=== AUTHENTICATION ===`);
    parts.push(`❌ DO NOT look for or attempt login. This app is 100% public.`);
    parts.push(`✅ Start testing directly from: ${appUrl}`);
  } else if (testEmail && testPassword) {
    parts.push(`\n=== TEST CREDENTIALS ===`);
    parts.push(`Use these EXACT credentials (do NOT use placeholder/example credentials):`);
    parts.push(`Email: ${testEmail}`);
    parts.push(`Password: ${testPassword}`);
  }

  const buttons = analysis.elements.filter((e) => e.type === "button");
  if (buttons.length > 0) {
    parts.push(`\n=== KNOWN BUTTONS TO INTERACT WITH ===`);
    buttons.forEach((b) => parts.push(`- Click button labeled: "${b.text}"`));
  }

  const inputs = analysis.elements.filter((e) => e.type === "input" || e.type === "textarea");
  if (inputs.length > 0) {
    parts.push(`\n=== KNOWN INPUTS TO FILL ===`);
    inputs.forEach((i) => {
      parts.push(`- Fill input "${i.placeholder}" with realistic test data`);
      if (/name/i.test(i.placeholder || "")) parts.push(`  (use: "Alex Johnson")`);
      if (/work|skill|experience|education/i.test(i.placeholder || ""))
        parts.push(`  (use: "5 years as Software Engineer at Google, React/Node.js, BS Computer Science MIT")`);
      if (/email/i.test(i.placeholder || "")) parts.push(`  (use: testuser@example.com)`);
    });
  }

  if (analysis.routes.length > 0) {
    parts.push(`\n=== KNOWN ROUTES/PAGES ===`);
    analysis.routes.forEach((r) => parts.push(`- ${r.path}`));
  }

  if (analysis.userFlows.length > 0) {
    parts.push(`\n=== PRIMARY USER FLOW TO TEST ===`);
    analysis.userFlows[0].steps.forEach((s, i) => parts.push(`${i + 1}. ${s}`));
  }

  if (analysis.hasChat) {
    parts.push(`\n=== CHAT INTERFACE TESTING ===`);
    parts.push(`This app uses a conversational interface. When testing:`);
    parts.push(`1. Find the text input or textarea`);
    parts.push(`2. Type a realistic message (not "test" or "hello")`);
    parts.push(`3. Click the submit/send/generate button`);
    parts.push(`4. Wait for the AI response to appear`);
    parts.push(`5. Verify the response is meaningful and not an error`);
  }

  return parts.join("\n");
}
