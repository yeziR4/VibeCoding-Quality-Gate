# VibeCoding Quality Gate

## Overview
Full-stack web app that accepts a vibe-coded app URL + optional GitHub repo, runs it through TestSprite MCP automated testing pipeline, and returns a quality score (0-100, letter grade A-F) with a detailed markdown report.

## Architecture
- **Frontend**: React + Vite, Tailwind CSS, shadcn/ui, Socket.IO client
- **Backend**: Express.js, Socket.IO server, PostgreSQL (Drizzle ORM)
- **Testing**: TestSprite MCP integration (spawns `@testsprite/testsprite-mcp` as child process, communicates via JSON-RPC over stdio)

## Key Files
- `server/services/mcpRunner.ts` — Core TestSprite MCP integration, orchestrates the full pipeline
- `server/services/scoreCalculator.ts` — Parses test results/markdown to calculate quality score
- `server/services/repoManager.ts` — Git repo cloning for optional repo analysis
- `server/routes.ts` — API endpoints
- `server/storage.ts` — Database storage interface (PostgreSQL)
- `shared/schema.ts` — Drizzle schema + Zod types
- `shared/routes.ts` — Shared API route definitions
- `client/src/pages/Home.tsx` — Landing page with submission form
- `client/src/pages/Report.tsx` — Report display page
- `client/src/components/ProgressTracker.tsx` — Real-time progress via Socket.IO
- `client/src/components/QualityScoreBadge.tsx` — Animated score display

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
