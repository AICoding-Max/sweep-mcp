# Sweep Web MCP & Agent Skill (`sweep-web-mcp`)

**Zero-dependency local MCP Server & AI Agent Skill** for clean **Web-to-Markdown** extraction, **repeating card grid & HTML table to CSV/JSON** conversion, **high-res image/SVG sniffing**, and **self-contained offline `./assets/` ZIP archiving**.

Powered by the local-first extraction engines behind [**RowSweep**](https://rowsweep.shop/) and [**ClipSweep**](https://rowsweep.shop/clipsweep/).

---

## Why Sweep MCP?

- **Zero `npm install` bloat**: Pure Node.js (`>=18`) standard library. Starts in `<15ms`, zero Puppeteer/Playwright 400MB downloads.
- **Hybrid SPA Rendering (`renderJs: true`)**: Automatically uses your existing local Google Chrome or Microsoft Edge in isolated headless mode (`--dump-dom`) when scraping client-rendered React/Vue/Next.js pages.
- **Repeating Card Grid + HTML Table Detection**: Extracts modern `div`/`li` e-commerce product grids and directory listings—not just legacy `<table>` tags.
- **Zero Broken Hotlinks in Obsidian / LLM Knowledge Bases**: Downloads embedded images into local `./assets/`, rewrites Markdown links to relative paths, and packages a self-contained `.zip` archive.

---

## Quick Setup (Cursor / Claude Code / Windsurf / Antigravity / Cline)

### 1. Clone or Download
```bash
git clone https://github.com/AICoding-Max/sweep-mcp.git
```

### 2. Add to `mcp.json` / `claude_desktop_config.json`
```json
{
  "mcpServers": {
    "sweep-web": {
      "command": "node",
      "args": ["/absolute/path/to/sweep-mcp/bin/sweep-mcp.mjs"],
      "env": {
        "SWEEP_LICENSE_KEY": ""
      }
    }
  }
}
```

### 3. Or Install as an Agent `SKILL.md`
Copy `skills/sweep-web-extractor` into `~/.claude/skills/` or `~/.agents/skills/`. Agents can invoke `bin/sweep-mcp.mjs --cli` directly without MCP!

---

## Available MCP Tools

| Tool | Tier | Description |
| :--- | :--- | :--- |
| `sweep_clip_markdown` | **Free** | Clean GFM Markdown + code blocks + tables + LaTeX + YAML frontmatter + token count |
| `sweep_extract_tables` | **Free / Pro** | HTML `<table>` & repeating `div` card grids → CSV / Markdown / JSON (Free: 50 rows; Pro: Unlimited) |
| `sweep_sniff_assets` | **Free / Pro** | High-res `srcset` images & raw inline `<svg>` vector source (Free: 10 items; Pro: Unlimited) |
| `sweep_batch_archive` | **Pro** | Multi-URL batch LLM context merge + local `./assets/` image download + `sweep_offline_bundle.zip` |
| `sweep_activate_license` | **Free** | Activate offline (`CS1.*` / `RS1.*`) or online Creem Pro license key |

---

## Unlock Sweep Pro & Explore the 5+1 Local-First Ecosystem

Already own **RowSweep Pro**, **ClipSweep Pro**, or the **Sweep Ultimate 5-in-1 Suite**? **Your existing license key works out of the box in `sweep-web-mcp`!**

- **★ Get Sweep Ultimate 5-in-1 Suite ($49 Lifetime · Extra 20% OFF Code: `LAUNCH20`)**: [**Official Creem Store →**](https://l.creem.io/rowsweep-github)
- **Single Extension / MCP Pro Key ($19 One-Time Lifetime, Zero Subscription)**: [https://l.creem.io/rowsweep-github](https://l.creem.io/rowsweep-github)
- **Official Directories**: [Glama.ai MCP Directory](https://glama.ai/mcp/servers/AICoding-Max/sweep-mcp) · [Apify Store (`rowsweep/sweep-mcp`)](https://apify.com/rowsweep/sweep-mcp) · [Official Portal (`rowsweep.shop`)](https://rowsweep.shop/)

| Tool | Focus | Install / Docs |
| :--- | :--- | :--- |
| **RowSweep** | Repeating `div` card grids & HTML tables → clean UTF-8 CSV / Excel TSV | [Chrome Store](https://chromewebstore.google.com/detail/cmdlbjhdohbnamihkakeofjcoajcpahl) · [Edge Store](https://microsoftedge.microsoft.com/addons/detail/lnblcjfoimcbmajjjajichbnfjclaokb) · [Docs](https://rowsweep.shop/) |
| **ClipSweep** | Offline Markdown + local `./assets/` PNG/SVG ZIP bundles for Obsidian & LLMs | [Chrome Store](https://chromewebstore.google.com/detail/cjdnakcbejmpjaleeaananfnknkjonba) · [Edge Store](https://microsoftedge.microsoft.com/addons/detail/oocidbjnbldjhinfkmecopjjelggniog) · [Docs](https://rowsweep.shop/clipsweep/) |
| **ChatSweep** | Floating AI Chat TOC outline, `/{{variable}}` prompts & no-break PDF export | [Docs & Download](https://rowsweep.shop/chatsweep/) |
| **SnapSweep** | Full-page screenshots, 1-click auto privacy redaction & Apple glass mockups | [Edge Store](https://microsoftedge.microsoft.com/addons/detail/gcjcppclmacoenahoaokfeocehfmkghg) · [Docs](https://rowsweep.shop/snapsweep/) |
| **StyleSweep** | 60fps hover CSS inspector, standalone HTML+CSS / Tailwind & color palettes | [Edge Store](https://microsoftedge.microsoft.com/addons/detail/idofdfpacegdoedmoiapggabpkechlhg) · [Docs](https://rowsweep.shop/stylesweep/) |
| **Sweep MCP** | Zero-dependency stdio MCP Server & `SKILL.md` for Cursor, Claude & Windsurf | [MCP Docs](https://rowsweep.shop/mcp/) |

- **Creators & Affiliates**: Earn **30% lifetime commission** (180-day cookie, auto-approved) → [Join Sweep Affiliate Program](https://affiliates.creem.io/join/rowsweep)

## License

MIT
