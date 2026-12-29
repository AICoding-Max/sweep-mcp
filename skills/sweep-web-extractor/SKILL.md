---
name: sweep-web-extractor
description: >-
  Clean Web-to-Markdown archiver, repeating card/table to CSV/Excel extractor,
  high-res image/SVG sniffer, and offline ./assets/ ZIP packager for AI agents
  (powered by RowSweep & ClipSweep, zero external dependencies). Use whenever
  the user asks to extract clean Markdown from webpages/docs, scrape product
  grids or HTML tables into CSV/JSON, download page images/SVGs without broken
  hotlinks, or merge multiple URLs into an offline Obsidian/LLM context bundle.
---

# Sweep Web Extractor (MCP + CLI Skill)

Zero-dependency local web extraction engine combining **ClipSweep** (clean GFM Markdown + `./assets/` offline image archiver + SVG sniffer) and **RowSweep** (HTML `<table>` & modern repeating `div` card grid to CSV/JSON extractor).

## 1. Preferred Usage: Native MCP Tools

If the `sweep-mcp` MCP server is connected in your client (Cursor, Claude Code, Antigravity, Windsurf, Trae, Cline), call its tools directly:

- `sweep_clip_markdown({ url, renderJs?, includeFrontmatter? })`: Convert a webpage into clean, ad-free GFM Markdown with fenced code blocks, tables, LaTeX math, and token estimation.
- `sweep_extract_tables({ url, format?: "csv"|"markdown"|"json", renderJs? })`: Auto-detect both classic `<table>` elements and repeating `div`/`li` product or directory card lists, outputting aligned rows.
- `sweep_sniff_assets({ url, renderJs? })`: Sniff high-resolution images (`srcset` / lazy-load `data-src`) and raw inline `<svg>` vector source code.
- `sweep_batch_archive({ urls, outDir?, createZip?, renderJs? })` *(Pro)*: Batch-extract multiple URLs into one merged LLM context file (`merged_context.md`), download embedded images locally into `./assets/` with rewritten relative paths so Obsidian/Notion vaults never break, and package `sweep_offline_bundle.zip`.
- `sweep_activate_license({ licenseKey })`: Activate Sweep Pro offline (`CS1.*` / `RS1.*`) or online (Creem license key from https://rowsweep.shop/mcp/).

## 2. Fallback Usage: Direct Zero-Dependency CLI

When running inside a terminal-based agent without MCP mounted, run `bin/sweep-mcp.mjs --cli` via Node.js (`>=18`):

```bash
# 1. Clean webpage to Markdown (+ optional --render-js via local headless Chrome/Edge)
node "<skill-root>/bin/sweep-mcp.mjs" --cli clip "https://example.com/docs"

# 2. Extract tables & repeating product cards to CSV or JSON
node "<skill-root>/bin/sweep-mcp.mjs" --cli tables "https://example.com/pricing" --format csv

# 3. Sniff high-res images and inline SVG code
node "<skill-root>/bin/sweep-mcp.mjs" --cli assets "https://example.com"

# 4. Activate Sweep Pro license key (persists to ~/.sweep-mcp/license.json)
node "<skill-root>/bin/sweep-mcp.mjs" --cli activate "<YOUR_LICENSE_KEY>"

# 5. [Pro] Multi-URL batch merge + offline ./assets/ & ZIP bundle
node "<skill-root>/bin/sweep-mcp.mjs" --cli batch "https://example.com/p1" "https://example.com/p2" --out-dir "./vault_clip"
```

## 3. Dynamic SPA Pages (`--render-js` / `renderJs: true`)

For client-rendered React/Vue/Next.js pages where static HTTP fetch returns an empty shell, pass `renderJs: true` (MCP) or `--render-js` (CLI). Sweep automatically invokes the user's local Chrome or Microsoft Edge in isolated headless mode (`--dump-dom`) with zero Playwright/Puppeteer install required.
