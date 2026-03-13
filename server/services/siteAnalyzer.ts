/* eslint-disable @typescript-eslint/no-var-requires */
import * as yaml from "js-yaml";
import * as cheerio from "cheerio";
import { URL } from "url";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface UserFlow {
  name: string;
  description: string;
  steps: string[];
}

export interface SiteAnalysis {
  appUrl: string;
  title: string;
  description: string;
  appType: string;
  hasLogin: boolean;
  hasChat: boolean;
  hasForms: boolean;
  buttons: string[];
  inputs: string[];
  textareas: string[];
  headings: string[];
  cards: string[];
  routes: string[];
  userFlows: UserFlow[];
  crawlMethod: string;
  crawlDurationMs: number;
  heuristicNote?: string;
}

// ─── App type detection ────────────────────────────────────────────────────────

const APP_TYPE_SIGNATURES: Record<string, string[]> = {
  "resume-builder": ["resume", "cv", "template", "download pdf", "generate resume", "work experience", "education", "skills", "portfolio", "job"],
  "ecommerce":      ["add to cart", "checkout", "buy now", "price", "product", "shop", "cart", "purchase", "order", "payment"],
  "todo-app":       ["add task", "todo", "to-do", "complete", "mark done", "delete task", "task list", "checklist", "productivity"],
  "ai-chat":        ["send message", "chat", "ai assistant", "ask me", "type your question", "conversation", "chatbot", "gpt", "claude"],
  "dashboard-analytics": ["dashboard", "analytics", "stats", "metrics", "charts", "reports", "data", "insights", "kpi", "overview"],
  "booking-scheduler": ["book", "appointment", "schedule", "reservation", "available", "calendar", "time slot", "pick a date", "confirm booking"],
  "social-app":     ["follow", "like", "share", "post", "feed", "profile", "comment", "tweet", "story", "friends"],
  "blog-cms":       ["read more", "article", "blog", "post", "category", "author", "published", "subscribe", "newsletter", "tags"],
  "saas-tool":      ["sign up", "get started", "free trial", "pricing", "features", "integrate", "api", "workflow", "automate", "dashboard"],
  "landing-page":   ["hero", "cta", "call to action", "learn more", "contact us", "about us", "our services", "testimonials", "footer"],
};

function detectAppType(textContent: string, buttons: string[], inputs: string[], title: string, url: string): string {
  const combined = [textContent, ...buttons, ...inputs, title, url].join(" ").toLowerCase();
  const scores: Record<string, number> = {};
  for (const [type, kws] of Object.entries(APP_TYPE_SIGNATURES)) {
    scores[type] = kws.filter((k) => combined.includes(k)).length;
  }
  const sorted = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  console.log("[ANALYZER] App type scores:", sorted.slice(0, 3).map(([t, s]) => `${t}:${s}`).join(", "));
  return sorted[0][1] > 0 ? sorted[0][0] : "web-app";
}

// ─── User flow generator ───────────────────────────────────────────────────────

function generateUserFlows(
  appType: string,
  analysis: Pick<SiteAnalysis, "buttons" | "inputs" | "textareas" | "routes" | "cards">
): UserFlow[] {
  const { buttons, inputs, textareas, routes } = analysis;

  const primaryAction = buttons.find((b) => /generate|create|build|submit|send|book|buy|add|start|get started/i.test(b));
  const downloadBtn   = buttons.find((b) => /download|pdf|export/i.test(b));
  const textarea      = textareas[0];
  const firstRoute    = routes.find((r) => r !== "/");

  const flowMap: Record<string, UserFlow[]> = {
    "resume-builder": [{
      name: "Select Template and Generate Resume",
      description: "Pick a resume template from the home page, fill in details via chat or form, generate and download",
      steps: [
        "Navigate to the home page",
        `Look for template cards or options: ${buttons.slice(0, 4).join(", ") || "template buttons"}`,
        "Click on the first available template",
        textarea
          ? `Fill in the textarea with realistic resume data: "Software Engineer with 5 years experience in React and Node.js"`
          : "Fill in any visible input fields with realistic data",
        primaryAction ? `Click the "${primaryAction}" button` : "Submit the form",
        "Verify the resume preview appears or changes",
        downloadBtn ? `Click "${downloadBtn}" to verify download works` : "Verify the output is visible",
      ],
    }],
    "ecommerce": [{
      name: "Browse and Add to Cart",
      description: "Find a product, view details, add to cart",
      steps: [
        "Navigate to the main product listing page",
        "Click on a product to view its details",
        "Click \"Add to Cart\" or equivalent button",
        "Verify the cart count updates",
        "Navigate to the cart page",
        "Verify the item appears in cart",
      ],
    }],
    "todo-app": [{
      name: "Add Complete and Delete Tasks",
      description: "Full task lifecycle test",
      steps: [
        "Navigate to the main task list",
        "Type \"Buy groceries\" in the task input field",
        "Click Add or press Enter to create the task",
        "Verify the new task appears in the list",
        "Click the checkbox or complete button on the task",
        "Verify the task is marked as done",
        "Delete the task and verify it is removed",
      ],
    }],
    "ai-chat": [{
      name: "Send Message and Receive Response",
      description: "Test the AI chat interaction",
      steps: [
        "Navigate to the chat interface",
        "Find the message input textarea or text field",
        "Type \"Hello, what can you help me with?\"",
        "Click Send or press Enter",
        "Wait for and verify a response appears",
        "Send a follow-up message to test conversation context",
      ],
    }],
    "dashboard-analytics": [{
      name: "View Dashboard and Navigate Sections",
      description: "Check that all dashboard panels load correctly",
      steps: [
        "Navigate to the main dashboard",
        "Verify charts and stats panels are visible",
        "Click through each main navigation section",
        "Verify data loads in each section without errors",
      ],
    }],
    "booking-scheduler": [{
      name: "Book an Appointment",
      description: "Complete a booking flow",
      steps: [
        "Navigate to the booking page",
        "Select an available date from the calendar",
        "Choose an available time slot",
        "Fill in any required contact details",
        "Click confirm or book button",
        "Verify booking confirmation appears",
      ],
    }],
    "web-app": [{
      name: "Core Functionality Test",
      description: "Test the main app functionality",
      steps: [
        "Load the main page and verify it renders",
        buttons[0] ? `Click the primary button: "${buttons[0]}"` : "Interact with the primary UI element",
        inputs[0] ? `Fill in the input field: "${inputs[0]}" with test data` : "Interact with the form if present",
        "Verify the response or state change occurs",
        firstRoute ? `Navigate to sub-page: ${firstRoute}` : "Navigate to at least one sub-page if available",
        "Check for any error messages or broken elements",
      ],
    }],
  };

  return flowMap[appType] || flowMap["web-app"];
}

// ─── Crawling helpers ──────────────────────────────────────────────────────────

async function crawlWithFetch(url: string): Promise<string> {
  const response = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; VibeCrawler/1.0)",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

async function crawlWithPuppeteer(url: string): Promise<string> {
  let browser: any = null;

  // Attempt 1: playwright-core (faster, more stable)
  try {
    const playwrightModule = await import("playwright-core");
    const chromium = playwrightModule.chromium;
    browser = await chromium.launch({
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
    });
    const page = await browser.newPage();
    await page.setDefaultNavigationTimeout(30000);
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 25000 });
    await new Promise((r) => setTimeout(r, 3000));
    const html = await page.content();
    await browser.close();
    return html;
  } catch (playwrightErr: any) {
    if (browser) { try { await browser.close(); } catch {} browser = null; }
    console.log("[ANALYZER] playwright-core failed:", playwrightErr.message);
  }

  // Attempt 2: puppeteer (dynamic import — avoids ESM require() error)
  try {
    const puppeteerModule = await import("puppeteer");
    const puppeteer = (puppeteerModule as any).default ?? puppeteerModule;
    browser = await puppeteer.launch({
      headless: "new",
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
        "--single-process",
        "--no-zygote",
      ],
    });
    const page = await browser.newPage();
    await page.setUserAgent("Mozilla/5.0 (compatible; VibeCrawler/1.0)");
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 25000 });
    await new Promise((r) => setTimeout(r, 3000));
    const html = await page.content();
    await browser.close();
    return html;
  } catch (puppeteerErr: any) {
    if (browser) { try { await browser.close(); } catch {} }
    throw new Error(`Both headless options failed: ${puppeteerErr.message}`);
  }
}

async function crawlUrl(url: string): Promise<{ html: string; method: string; sparseHtml?: string }> {
  let sparseHtml: string | undefined;
  console.log("[ANALYZER] Fetching (static):", url);

  try {
    const html = await crawlWithFetch(url);
    const $test = cheerio.load(html);
    const bodyText = $test("body").text().replace(/\s+/g, " ").trim();

    if (bodyText.length < 300) {
      sparseHtml = html; // save before headless attempt
      console.log(`[ANALYZER] Sparse HTML (${bodyText.length} chars) — trying headless browser`);
      try {
        const renderedHtml = await crawlWithPuppeteer(url);
        return { html: renderedHtml, method: "headless" };
      } catch (headlessErr: any) {
        console.log("[ANALYZER] Headless failed:", headlessErr.message, "— using sparse HTML heuristics");
        return { html, method: "heuristic", sparseHtml: html };
      }
    }

    return { html, method: "static" };
  } catch (fetchErr: any) {
    console.log("[ANALYZER] Static fetch failed:", fetchErr.message, "— trying headless");
    try {
      const renderedHtml = await crawlWithPuppeteer(url);
      return { html: renderedHtml, method: "headless" };
    } catch (headlessErr: any) {
      console.log("[ANALYZER] Both fetch and headless failed:", headlessErr.message);
      return { html: "", method: "failed" };
    }
  }
}

// ─── Element extraction ────────────────────────────────────────────────────────

interface PageElements {
  buttons: string[];
  inputs: string[];
  textareas: string[];
  links: { text: string; href: string }[];
  headings: string[];
  cards: string[];
  placeholders: string[];
}

function extractElements($: cheerio.CheerioAPI): PageElements {
  const buttons: string[] = [];
  const inputs: string[] = [];
  const textareas: string[] = [];
  const links: { text: string; href: string }[] = [];
  const headings: string[] = [];
  const cards: string[] = [];
  const placeholders: string[] = [];

  $('button, [role="button"], input[type="submit"], input[type="button"], a.btn, a.button').each((_, el) => {
    const text = ($(el).text() || ($(el).attr("value") as string) || ($(el).attr("aria-label") as string) || "").trim();
    if (text && text.length > 0 && text.length < 60 && !buttons.includes(text)) {
      buttons.push(text);
    }
  });

  $("input:not([type='hidden']):not([type='submit']):not([type='button'])").each((_, el) => {
    const placeholder = ($(el).attr("placeholder") as string) || "";
    const label = (($(el).attr("aria-label") as string) || ($(el).attr("name") as string) || ($(el).attr("id") as string) || "").trim();
    const combined = (placeholder || label).trim();
    if (combined && combined.length < 80) {
      inputs.push(combined);
      if (placeholder) placeholders.push(placeholder);
    }
  });

  $("textarea").each((_, el) => {
    const placeholder = (($(el).attr("placeholder") as string) || ($(el).attr("aria-label") as string) || "").trim();
    if (placeholder) textareas.push(placeholder);
  });

  $("nav a, header a, [role='navigation'] a").each((_, el) => {
    const text = $(el).text().trim();
    const href = ($(el).attr("href") as string) || "";
    if (text && text.length > 0 && text.length < 40) {
      links.push({ text, href });
    }
  });

  $("h1, h2, h3").each((_, el) => {
    const text = $(el).text().trim();
    if (text && text.length > 0 && text.length < 100) headings.push(text);
  });

  $("[class*='card'], [class*='template'], [class*='item'], [class*='tile']").each((_, el) => {
    const text = ($(el).find("h2, h3, h4, p, span").first().text() || "").trim();
    if (text && text.length > 0 && text.length < 60 && !cards.includes(text)) {
      cards.push(text);
    }
  });

  return { buttons, inputs, textareas, links, headings, cards, placeholders };
}

function extractRoutes(html: string, baseUrl: string): string[] {
  const $ = cheerio.load(html);
  const routes = new Set<string>(["/"]);
  let baseOrigin: string;
  try { baseOrigin = new URL(baseUrl).origin; } catch { baseOrigin = ""; }

  $("a[href]").each((_, el) => {
    const href = ($(el).attr("href") as string) || "";
    if (href.startsWith("/") && href.length > 1 && !href.includes("#") && !href.includes(".")) {
      routes.add(href);
    } else if (baseOrigin && href.startsWith(baseOrigin)) {
      routes.add(href.replace(baseOrigin, "") || "/");
    }
  });

  return Array.from(routes).slice(0, 10);
}

// ─── Heuristic helpers (for sparse/failed HTML) ───────────────────────────────

function heuristicScore(text: string, keywords: string[]): number {
  return keywords.filter((k) => text.includes(k)).length;
}

function extractDomainName(url: string): string {
  try {
    const host = new URL(url).hostname.replace("www.", "");
    const name = host.split(".")[0];
    return name.charAt(0).toUpperCase() + name.slice(1);
  } catch {
    return "Web App";
  }
}

function inferButtons(appType: string, hasLogin: boolean): string[] {
  const base = hasLogin ? ["Sign In", "Sign Up", "Get Started", "Log In", "Create Account"] : [];
  const typeButtons: Record<string, string[]> = {
    "dashboard-analytics": ["Start Free Trial", "View Dashboard", "Upload Data", "Generate Report", "Watch Demo"],
    "saas-tool":           ["Start Free Trial", "View Demo", "Learn More", "Contact Sales"],
    "ecommerce":           ["Add to Cart", "Buy Now", "Checkout", "Shop Now"],
    "resume-builder":      ["Choose Template", "Generate Resume", "Download PDF", "Preview"],
    "ai-chat":             ["Send", "New Chat", "Clear", "Submit"],
    "blog-cms":            ["Read More", "Subscribe", "Share", "Comment"],
    "booking-scheduler":   ["Book Now", "Check Availability", "Confirm"],
  };
  return [...base, ...(typeButtons[appType] || [])];
}

function generateFlowsFromHeuristics(appType: string, hasLogin: boolean, title: string, url: string): UserFlow[] {
  if (appType === "dashboard-analytics" && hasLogin) {
    return [{
      name: "Sign Up and Access Dashboard",
      description: "New user registers and accesses the main analytics dashboard",
      steps: [
        "Navigate to the home page",
        "Click \"Get Started\" or \"Start Free Trial\" button",
        "Fill in the registration form with the test email and password",
        "Submit the form and verify redirect to dashboard or email confirmation",
        "If email verification required — check the test inbox",
        "After login, verify the main dashboard loads with charts/data panels",
        "Click through the main navigation items",
        "Verify charts or data visualizations render correctly",
      ],
    }, {
      name: "Sign In with Existing Account",
      description: "Returning user logs in and uses core features",
      steps: [
        "Click \"Sign In\" button",
        "Enter the test email and password",
        "Click the login button",
        "Verify successful redirect to dashboard",
        "Verify all navigation tabs are accessible",
      ],
    }];
  }

  if (appType === "saas-tool" && hasLogin) {
    return [{
      name: "Register and Explore Features",
      description: "Test the complete onboarding flow",
      steps: [
        "Navigate to home page and verify landing page loads",
        "Click \"Get Started\" or \"Sign Up\"",
        "Complete registration with test credentials",
        "Verify dashboard or onboarding flow loads",
        "Click through each main feature/section",
      ],
    }];
  }

  return [{
    name: "Core App Flow",
    description: `Test the main functionality of ${title || "the app"}`,
    steps: [
      "Navigate to the home page",
      hasLogin
        ? "Click Sign Up / Get Started and register with test credentials"
        : "Interact with the main UI elements",
      "Verify the primary feature works correctly",
      "Check for any error states or broken UI",
    ],
  }];
}

function runHeuristics(url: string, title: string, metaDesc: string, ogType: string): Omit<SiteAnalysis, "appUrl" | "crawlDurationMs"> {
  const combined = [url, title, metaDesc].join(" ").toLowerCase();

  const typeScores: Record<string, number> = {
    "dashboard-analytics": heuristicScore(combined, ["analytics", "dashboard", "insights", "data", "visuali", "vizify", "metrics", "reports", "charts", "kpi"]),
    "saas-tool":           heuristicScore(combined, ["free trial", "pricing", "features", "integrate", "workflow", "platform", "solution", "enterprise", "team"]),
    "ecommerce":           heuristicScore(combined, ["shop", "buy", "cart", "product", "store", "order", "checkout"]),
    "resume-builder":      heuristicScore(combined, ["resume", "cv", "template", "portfolio", "job", "career"]),
    "ai-chat":             heuristicScore(combined, ["chat", "ai assistant", "gpt", "claude", "conversation", "prompt"]),
    "blog-cms":            heuristicScore(combined, ["blog", "article", "post", "news", "content", "publish"]),
    "booking-scheduler":   heuristicScore(combined, ["book", "appointment", "schedule", "reservation", "calendar"]),
  };

  const sorted = Object.entries(typeScores).sort((a, b) => b[1] - a[1]);
  const appType = sorted[0][1] > 0 ? sorted[0][0] : "saas-tool";

  const authSignals = [
    "sign in", "signin", "login", "log in", "sign up", "signup",
    "register", "get started", "free trial", "start free", "dashboard",
    "your account", "my account", "portal",
  ];
  const hasLoginFromSignals = authSignals.some((s) => combined.includes(s));
  // Dashboard-analytics and SaaS tools almost always require authentication
  const hasLoginFromType = ["dashboard-analytics", "saas-tool"].includes(appType) && typeScores[appType] > 0;
  const hasLogin = hasLoginFromSignals || hasLoginFromType;
  const inferredButtons = inferButtons(appType, hasLogin);
  const userFlows = generateFlowsFromHeuristics(appType, hasLogin, title, url);

  console.log(`[ANALYZER] Heuristic result — type: ${appType}, hasLogin: ${hasLogin}`);

  return {
    title: title || extractDomainName(url),
    description: metaDesc,
    appType,
    hasLogin,
    hasChat: combined.includes("chat") || combined.includes("ai assistant"),
    hasForms: hasLogin,
    buttons: inferredButtons,
    inputs: hasLogin ? ["Email", "Password"] : [],
    textareas: [],
    headings: title ? [title] : [],
    cards: [],
    routes: ["/"],
    userFlows,
    crawlMethod: "heuristic",
    heuristicNote: `Headless browser unavailable — analysis based on page title, meta tags, and URL. Title: "${title}"`,
  };
}

async function extractFromSparseHtml(html: string, url: string): Promise<Omit<SiteAnalysis, "appUrl" | "crawlDurationMs">> {
  const $ = cheerio.load(html);

  const title =
    $("title").text().trim() ||
    ($("meta[property='og:title']").attr("content") as string)?.trim() ||
    "";

  const metaDesc =
    ($("meta[name='description']").attr("content") as string)?.trim() ||
    ($("meta[property='og:description']").attr("content") as string)?.trim() ||
    "";

  const ogType = ($("meta[property='og:type']").attr("content") as string) || "";

  console.log("[ANALYZER] Sparse HTML — title:", title, "| desc:", metaDesc.substring(0, 80));

  return runHeuristics(url, title, metaDesc, ogType);
}

// ─── Minimal fallback ──────────────────────────────────────────────────────────

function buildMinimalAnalysis(appUrl: string): SiteAnalysis {
  return {
    appUrl,
    title: "Web Application",
    description: "",
    appType: "web-app",
    hasLogin: false,
    hasChat: false,
    hasForms: false,
    buttons: [],
    inputs: [],
    textareas: [],
    headings: [],
    cards: [],
    routes: ["/"],
    userFlows: generateUserFlows("web-app", { buttons: [], inputs: [], textareas: [], routes: ["/"], cards: [] }),
    crawlMethod: "failed",
    crawlDurationMs: 0,
  };
}

// ─── Main exported function ────────────────────────────────────────────────────

export async function analyzeSite(appUrl: string): Promise<SiteAnalysis> {
  console.log("[ANALYZER] Starting real site analysis for:", appUrl);
  const startTime = Date.now();

  let primaryHtml = "";
  let subRouteHtml = "";
  let crawlMethod = "unknown";

  const result = await crawlUrl(appUrl);
  primaryHtml = result.html;
  crawlMethod = result.method;
  console.log(`[ANALYZER] Primary crawl complete via ${crawlMethod} (${primaryHtml.length} bytes)`);

  // If headless failed but we have sparse HTML — use heuristic path
  if (crawlMethod === "heuristic" || (crawlMethod === "failed" && primaryHtml.length > 50)) {
    const heuristic = await extractFromSparseHtml(primaryHtml || result.sparseHtml || "", appUrl);
    return {
      ...heuristic,
      appUrl,
      crawlDurationMs: Date.now() - startTime,
    };
  }

  // Complete failure — minimal fallback
  if (!primaryHtml || primaryHtml.length < 50) {
    console.log("[ANALYZER] No HTML available — using URL-only heuristics");
    const heuristic = runHeuristics(appUrl, extractDomainName(appUrl), "", "");
    return { ...heuristic, appUrl, crawlDurationMs: Date.now() - startTime };
  }

  const $primary = cheerio.load(primaryHtml);
  const title = $primary("title").text().trim() || $primary("h1").first().text().trim() || "Web Application";
  const metaDesc =
    ($primary("meta[name='description']").attr("content") as string) ||
    ($primary("meta[property='og:description']").attr("content") as string) ||
    "";

  const primaryElements = extractElements($primary);
  const primaryRoutes = extractRoutes(primaryHtml, appUrl);
  const primaryText = $primary("body").text().replace(/\s+/g, " ").trim().substring(0, 2000);

  // Phase 2: Crawl first meaningful sub-route
  const subRoutes = primaryRoutes.filter((r) => r !== "/" && !r.includes("privacy") && !r.includes("terms"));
  if (subRoutes.length > 0) {
    try {
      const subUrl = new URL(subRoutes[0], appUrl).href;
      console.log("[ANALYZER] Crawling sub-route:", subUrl);
      const subResult = await crawlUrl(subUrl);
      subRouteHtml = subResult.html;
    } catch (err: any) {
      console.log("[ANALYZER] Sub-route crawl failed (non-fatal):", err.message);
    }
  }

  const subElements: PageElements = { buttons: [], inputs: [], textareas: [], links: [], headings: [], cards: [], placeholders: [] };
  if (subRouteHtml) {
    const $sub = cheerio.load(subRouteHtml);
    const extracted = extractElements($sub);
    Object.assign(subElements, extracted);
    console.log("[ANALYZER] Sub-route elements:", {
      buttons: extracted.buttons.length,
      inputs: extracted.inputs.length,
      textareas: extracted.textareas.length,
    });
  }

  // Merge and deduplicate
  const allButtons  = [...new Set([...primaryElements.buttons,  ...subElements.buttons])].slice(0, 15);
  const allInputs   = [...new Set([...primaryElements.inputs,   ...subElements.inputs])].slice(0, 10);
  const allTextareas= [...new Set([...primaryElements.textareas,...subElements.textareas])].slice(0, 5);
  const allHeadings = [...new Set([...primaryElements.headings, ...subElements.headings])].slice(0, 10);
  const allCards    = [...new Set([...primaryElements.cards,    ...subElements.cards])].slice(0, 8);

  // Login detection from actual page content
  const loginKeywords = ["sign in", "log in", "login", "email", "password", "sign up"];
  const loginButtonExists = allButtons.some((b) => loginKeywords.some((k) => b.toLowerCase().includes(k)));
  const loginInputExists  = allInputs.some((i) => i.toLowerCase().includes("password") || i.toLowerCase().includes("email"));
  const hasLogin = loginButtonExists && loginInputExists;

  const allText = [primaryText, title, metaDesc, ...allButtons, ...allInputs, ...allTextareas].join(" ");
  const appType = detectAppType(allText, allButtons, allInputs, title, appUrl);

  console.log(`[ANALYZER] Detected: ${appType} | Login: ${hasLogin}`);
  console.log(`[ANALYZER] Found: ${allButtons.length} buttons, ${allInputs.length} inputs, ${allTextareas.length} textareas, ${allHeadings.length} headings, ${allCards.length} cards`);

  const analysis: SiteAnalysis = {
    appUrl,
    title,
    description: metaDesc,
    appType,
    hasLogin,
    hasChat: allTextareas.length > 0 || allButtons.some((b) => /send|chat|message/i.test(b)),
    hasForms: allInputs.length > 0 || allTextareas.length > 0,
    buttons: allButtons,
    inputs: allInputs,
    textareas: allTextareas,
    headings: allHeadings,
    cards: allCards,
    routes: primaryRoutes,
    userFlows: [],
    crawlMethod,
    crawlDurationMs: Date.now() - startTime,
  };

  analysis.userFlows = generateUserFlows(appType, analysis);
  console.log(`[ANALYZER] Analysis complete in ${analysis.crawlDurationMs}ms`);
  return analysis;
}

// ─── YAML generator ────────────────────────────────────────────────────────────

export function generateCodeSummaryYaml(analysis: SiteAnalysis, proxyPort?: number, projectName?: string): string {
  const proxyUrl = proxyPort ? `http://localhost:${proxyPort}` : analysis.appUrl;

  const obj = {
    project: {
      name: projectName || analysis.title || "Web Application",
      type: analysis.appType,
      description: analysis.description || `A ${analysis.appType} application`,
      detectedVia: analysis.crawlMethod,
      url: analysis.appUrl,
    },
    application: {
      primaryUrl: proxyUrl,
      hasAuthentication: analysis.hasLogin,
      hasChat: analysis.hasChat,
      hasForms: analysis.hasForms,
      framework: "Unknown (detected via crawl)",
    },
    server: {
      frontend: {
        host: "localhost",
        port: proxyPort || 443,
        url: proxyUrl,
        protocol: proxyPort ? "http" : "https",
      },
    },
    detectedElements: {
      buttons: analysis.buttons.slice(0, 10),
      inputFields: analysis.inputs.slice(0, 8),
      textareas: analysis.textareas.slice(0, 4),
      pageHeadings: analysis.headings.slice(0, 6),
      templateCards: analysis.cards.slice(0, 6),
    },
    routes: analysis.routes.map((r) => ({ path: String(r), url: `${proxyUrl}${r}`, detected: true })),
    userFlows: analysis.userFlows.map((flow) => ({
      name: String(flow.name),
      description: String(flow.description),
      steps: flow.steps.map((s) => String(s)),
    })),
    testingGuidance: {
      requiresLogin: analysis.hasLogin,
      loginNote: analysis.hasLogin
        ? "Login is required — provide test credentials in the form"
        : "No login required — do NOT navigate to login pages",
      primaryFlow: analysis.userFlows[0]?.name || "Core functionality test",
      criticalElements: [
        ...analysis.buttons.slice(0, 3).map((b) => `Button: "${b}"`),
        ...analysis.textareas.slice(0, 2).map((t) => `Textarea: "${t}"`),
        ...analysis.inputs.slice(0, 2).map((i) => `Input: "${i}"`),
      ].filter(Boolean),
    },
  };

  return (yaml as any).dump(obj, { indent: 2, lineWidth: 120, noRefs: true, quotingType: '"' });
}

// ─── Requirements Markdown ─────────────────────────────────────────────────────

export function generateRequirementsMd(analysis: SiteAnalysis): string {
  const flows = analysis.userFlows
    .map(
      (flow, i) =>
        `### Flow ${i + 1}: ${flow.name}\n${flow.description}\n\n` +
        flow.steps.map((s, j) => `${j + 1}. ${s}`).join("\n")
    )
    .join("\n\n");

  return `# Product Requirements: ${analysis.title}

## App Overview
- **Type**: ${analysis.appType}
- **URL**: ${analysis.appUrl}
- **Requires Login**: ${analysis.hasLogin ? "YES" : "NO"}
- **Has Chat/AI Interface**: ${analysis.hasChat ? "YES" : "NO"}

## Detected UI Elements
- **Buttons**: ${analysis.buttons.slice(0, 8).map((b) => `"${b}"`).join(", ") || "none detected"}
- **Inputs**: ${analysis.inputs.slice(0, 6).map((i) => `"${i}"`).join(", ") || "none detected"}
- **Textareas**: ${analysis.textareas.map((t) => `"${t}"`).join(", ") || "none detected"}
- **Templates/Cards**: ${analysis.cards.slice(0, 6).map((c) => `"${c}"`).join(", ") || "none detected"}

## Available Routes
${analysis.routes.map((r) => `- \`${r}\``).join("\n")}

## User Flows
${flows}

## Critical Testing Notes
${analysis.hasLogin ? "- ⚠️ LOGIN REQUIRED: The app requires authentication. Use provided test credentials." : "- ✅ PUBLIC APP: Do NOT try to log in — there is no authentication required."}
${analysis.hasChat ? "- 💬 AI CHAT DETECTED: Fill the chat textarea with realistic test input and verify AI response appears." : ""}
${analysis.cards.length > 0 ? `- 🃏 TEMPLATE/CARD SELECTION: Detected ${analysis.cards.length} cards/templates — click on them to navigate to the next step.` : ""}
`;
}

// ─── Smart instruction builder ────────────────────────────────────────────────

export function buildSmartInstruction(
  analysis: SiteAnalysis,
  testEmail?: string | null,
  testPassword?: string | null
): string {
  const parts: string[] = [];

  parts.push(`APP TYPE: ${analysis.appType.toUpperCase().replace(/-/g, " ")}.`);

  if (!analysis.hasLogin) {
    parts.push("DO NOT try to log in — this is a public app with no authentication.");
  } else if (testEmail && testPassword) {
    parts.push(`LOGIN IS REQUIRED — use these EXACT credentials:`);
    parts.push(`Email: ${testEmail}`);
    parts.push(`Password: ${testPassword}`);
  } else {
    parts.push("LOGIN IS REQUIRED — use the provided test credentials to authenticate first.");
  }

  if (analysis.cards.length > 0) {
    parts.push(
      `Detected ${analysis.cards.length} template/option cards: ${analysis.cards.slice(0, 4).map((c) => `"${c}"`).join(", ")}. Click one of them to start the main flow.`
    );
  }

  if (analysis.textareas.length > 0) {
    parts.push(
      `Found a textarea: "${analysis.textareas[0]}". Fill it with realistic, detailed content appropriate for a ${analysis.appType} — do not leave it empty or use placeholder text like "test".`
    );
  }

  const primaryActionButton = analysis.buttons.find((b) =>
    /generate|create|build|submit|send|book|buy|add|start|get started/i.test(b)
  );
  if (primaryActionButton) {
    parts.push(
      `The primary action button is "${primaryActionButton}" — click it after filling inputs to trigger the core functionality.`
    );
  }

  if (analysis.userFlows[0]?.steps) {
    parts.push(`PRIMARY FLOW: ${analysis.userFlows[0].steps.slice(0, 4).join(" → ")}`);
  }

  parts.push("Focus on testing the REAL functionality, not just page load. Verify that state changes happen after interactions.");

  return parts.join(" ");
}
