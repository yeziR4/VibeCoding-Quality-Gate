# VibeCoding Quality Gate

## Overview
Full-stack web app that accepts a vibe-coded app URL + optional GitHub repo, runs it through TestSprite MCP automated testing pipeline, and returns a quality score (0-100, letter grade A-F) with a detailed markdown report.

## Architecture
- **Frontend**: React + Vite, Tailwind CSS, shadcn/ui, Socket.IO client
- **Backend**: Express.js, Socket.IO server, PostgreSQL (Drizzle ORM)
- **Testing**: TestSprite MCP integration (spawns `@testsprite/testsprite-mcp` as child process, communicates via JSON-RPC over stdio)

## Key Files
- `server/services/mcpRunner.ts` — Core TestSprite MCP integration, orchestrates the full pipeline
- `server/services/siteAnalyzer.ts` — Pre-flight crawl: puppeteer/cheerio detection of app type, buttons, inputs, routes
- `server/services/scoreCalculator.ts` — Parses test results/markdown to calculate quality score
- `server/services/repoManager.ts` — Git repo cloning for optional repo analysis
- `server/routes.ts` — API endpoints (includes `/api/gate/analyze-preview` for real-time crawl preview)
- `server/storage.ts` — Database storage interface (PostgreSQL)
- `shared/schema.ts` — Drizzle schema + Zod types
- `shared/routes.ts` — Shared API route definitions
- `client/src/pages/Home.tsx` — Landing page with submission form
- `client/src/pages/Report.tsx` — Report display page
- `client/src/components/RunForm.tsx` — Form: Project Name, App URL, Repo URL, Focus Area dropdown, Credentials accordion, "How It Works" section
- `client/src/components/ProgressTracker.tsx` — Real-time progress via Socket.IO (includes "Analyzing App" stage)
- `client/src/components/QualityScoreBadge.tsx` — Animated score display

## Pre-Flight Site Intelligence (siteAnalyzer.ts)
1. First tries a plain `fetch` (fast, works for SSR/static sites)
2. Falls back to headless Puppeteer if fetch returns < 300 chars of body text
3. Crawls first sub-route found in nav for richer element detection
4. Detects: appType, hasLogin, hasChat, buttons, inputs, textareas, headings, cards, routes
5. Generates: `code_summary.yaml` (for TestSprite), `requirements.md`, and `buildSmartInstruction`
6. Exposed as `GET /api/gate/analyze-preview?url=<url>` for front-end preview usage

## TestSprite MCP Integration Flow
1. Pre-create config (status: "commited", localEndpoint, scope, type)
2. Start reverse proxy for remote URLs (so TestSprite tunnel can reach them)
3. Generate code_summary.yaml + raw PRD files
4. Call MCP tools: generate_standardized_prd → generate_frontend_test_plan
5. Call generate_code_and_execute → execute terminal command from next_action
6. Parse test results (markdown report + JSON) and calculate score

## Environment
- `TESTSPRITE_API_KEY` — Required for TestSprite MCP
- `SESSION_SECRET` — Express session secret
- `DATABASE_URL` — PostgreSQL connection string (auto-configured)

## Theme
- Dark theme: `#0a0a0f` bg, `#12121a` cards, `#7c3aed` primary purple
- JetBrains Mono for code/terminal elements
