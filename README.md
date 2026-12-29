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

## Unlock Sweep Pro (One-Time Lifetime, Zero Subscription)

Already own **RowSweep Pro**, **ClipSweep Pro**, or the **Sweep Suite Bundle**? **Your existing license key works out of the box in `sweep-web-mcp`!**

- **Sweep Pro Key ($19 Lifetime · 20% OFF Launch Code: `LAUNCH20`)**: [https://rowsweep.shop/mcp/](https://rowsweep.shop/mcp/)
- **Browser Extensions**:
  - [ClipSweep on Chrome Web Store](https://chromewebstore.google.com/detail/cjdnakcbejmpjaleeaananfnknkjonba) · [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/oocidbjnbldjhinfkmecopjjelggniog)
  - [RowSweep on Chrome Web Store](https://chromewebstore.google.com/detail/cmdlbjhdohbnamihkakeofjcoajcpahl) · [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/lnblcjfoimcbmajjjajichbnfjclaokb)

## License

MIT
