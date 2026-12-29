#!/usr/bin/env node
/**
 * Sweep MCP Server & CLI Dual Entrypoint (Zero External Dependencies, Node 18+)
 * - Standard MCP stdio transport (auto-detects newline-delimited JSON-RPC 2.0 & Content-Length framing)
 * - Direct `--cli` mode for terminal agents & SKILL.md execution
 */
import fs from 'node:fs';
import {
  loadHtmlSource,
  convertHtmlToMarkdown,
  extractStructuredDatasets,
  sniffVisualAssets,
  batchArchivePages,
  rowsToCsv,
  rowsToMarkdownTable
} from '../src/extractor_core.mjs';
import {
  checkProStatus,
  activateAndSaveLicense,
  UPGRADE_BANNER
} from '../src/license_guard.mjs';

const SERVER_INFO = {
  name: 'sweep-web-mcp',
  version: '1.0.0'
};

const FREE_ROW_LIMIT = 50;
const FREE_ASSET_LIMIT = 10;

const TOOLS = [
  {
    name: 'sweep_clip_markdown',
    description:
      'Convert any webpage URL (or raw HTML) into clean, ad-free GFM Markdown with fenced code blocks, tables, LaTeX math, YAML frontmatter, and LLM token estimation.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Target http:// or https:// webpage URL' },
        html: { type: 'string', description: 'Optional inline HTML string instead of fetching url' },
        renderJs: {
          type: 'boolean',
          description: 'Set true for JS-rendered SPA pages (uses local headless Chrome/Edge if installed)'
        },
        includeFrontmatter: { type: 'boolean', description: 'Include YAML metadata header (default: true)' }
      }
    }
  },
  {
    name: 'sweep_extract_tables',
    description:
      'Auto-detect and extract both classic HTML <table> elements and modern repeating div/li product or directory card grids into clean CSV, Markdown table, or JSON.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Target webpage URL' },
        html: { type: 'string', description: 'Optional inline HTML string' },
        format: {
          type: 'string',
          enum: ['csv', 'markdown', 'json'],
          description: 'Output format (default: markdown)'
        },
        datasetIndex: {
          type: 'integer',
          description: '0-based index of detected table/card grid to export (default: 0, largest dataset)'
        },
        renderJs: { type: 'boolean', description: 'Render dynamic JS pages via local headless Chrome/Edge' }
      }
    }
  },
  {
    name: 'sweep_sniff_assets',
    description:
      'Sniff high-resolution images (preferring srcset/data-src originals) and raw inline <svg> vector source code from a webpage.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Target webpage URL' },
        html: { type: 'string', description: 'Optional inline HTML string' },
        renderJs: { type: 'boolean', description: 'Render dynamic JS pages via local headless Chrome/Edge' }
      }
    }
  },
  {
    name: 'sweep_batch_archive',
    description:
      '[Sweep Pro] Batch-extract multiple URLs into one merged LLM context Markdown file, download embedded images locally into ./assets/ with rewritten relative paths (zero broken hotlinks in Obsidian/Notion), and package an offline .zip bundle.',
    inputSchema: {
      type: 'object',
      properties: {
        urls: {
          type: 'array',
          items: { type: 'string' },
          description: 'List of webpage URLs to batch archive'
        },
        outDir: {
          type: 'string',
          description: 'Local directory to write merged_context.md, ./assets/*, and sweep_offline_bundle.zip'
        },
        createZip: { type: 'boolean', description: 'Generate sweep_offline_bundle.zip (default: true)' },
        renderJs: { type: 'boolean', description: 'Render dynamic JS pages via local headless Chrome/Edge' }
      },
      required: ['urls']
    }
  },
  {
    name: 'sweep_activate_license',
    description:
      'Activate or check Sweep Pro lifetime license status. Accepts offline keys (CS1.* / RS1.*) or online Creem license keys from https://rowsweep.shop/mcp/.',
    inputSchema: {
      type: 'object',
      properties: {
        licenseKey: {
          type: 'string',
          description: 'Your Sweep / ClipSweep / RowSweep Pro license key (omit to check current status)'
        }
      }
    }
  }
];

async function executeTool(name, args = {}) {
  const pro = await checkProStatus();

  if (name === 'sweep_activate_license') {
    if (!args.licenseKey) {
      if (pro.isPro) {
        return {
          text: `✅ Sweep Pro is ACTIVE (${pro.product} · mode: ${pro.mode} · source: ${pro.source}). All batch archiving, offline ./assets/ ZIP packaging, and unlimited row/asset exports are unlocked.`
        };
      }
      return {
        text: `ℹ️ Current tier: Sweep Free.\nPass \`licenseKey\` to unlock Pro, or get a lifetime key ($19 one-time, 20% OFF code LAUNCH20) at https://rowsweep.shop/mcp/`
      };
    }
    const res = await activateAndSaveLicense(args.licenseKey);
    if (!res.valid) {
      return {
        isError: true,
        text: `❌ License activation failed: ${res.error}\nVerify your key or grab a lifetime Pro key at https://rowsweep.shop/mcp/`
      };
    }
    return {
      text: `🎉 Sweep Pro activated successfully!\n- Product: ${res.product}\n- Mode: ${res.mode}\n- Saved to: ${res.savedTo}\nAll Pro batch & offline ZIP features are now permanently unlocked.`
    };
  }

  if (name === 'sweep_clip_markdown') {
    const src = await loadHtmlSource({
      url: args.url,
      html: args.html,
      renderJs: Boolean(args.renderJs)
    });
    const res = convertHtmlToMarkdown(src.html, src.finalUrl, {
      includeFrontmatter: args.includeFrontmatter !== false
    });
    const footer = pro.isPro ? '' : UPGRADE_BANNER;
    return {
      text:
        `<!-- Sweep Clip | Engine: ${src.engine} | Est. Tokens: ~${res.estimatedTokens} | Images: ${res.imageRefs.length} | Tier: ${pro.isPro ? 'PRO' : 'FREE'} -->\n\n` +
        res.markdown +
        footer
    };
  }

  if (name === 'sweep_extract_tables') {
    const src = await loadHtmlSource({
      url: args.url,
      html: args.html,
      renderJs: Boolean(args.renderJs)
    });
    const datasets = extractStructuredDatasets(src.html, src.finalUrl);
    if (datasets.length === 0) {
      return {
        text: `No structured HTML <table> or repeating card grids (>=3 items) detected on ${src.finalUrl}. Try setting \`renderJs: true\` if the page renders client-side.`
      };
    }
    const idx = Math.max(0, Math.min(datasets.length - 1, Number(args.datasetIndex) || 0));
    const chosen = datasets[idx];
    const totalRows = chosen.rows.length;
    const truncated = !pro.isPro && totalRows > FREE_ROW_LIMIT;
    const visibleRows = truncated ? chosen.rows.slice(0, FREE_ROW_LIMIT) : chosen.rows;
    const fullMatrix = [chosen.headers, ...visibleRows];
    const fmt = args.format || 'markdown';

    let formatted;
    if (fmt === 'csv') {
      formatted = rowsToCsv(fullMatrix);
    } else if (fmt === 'json') {
      const objs = visibleRows.map(r => {
        const o = {};
        chosen.headers.forEach((h, i) => {
          o[h || `col_${i + 1}`] = r[i] ?? '';
        });
        return o;
      });
      formatted = JSON.stringify(objs, null, 2);
    } else {
      formatted = rowsToMarkdownTable(fullMatrix);
    }

    const summary = `Detected ${datasets.length} dataset(s). Showing #${idx} (${chosen.kind}, ${visibleRows.length}/${totalRows} rows, ${chosen.columnCount} cols):`;
    const notice = truncated
      ? `\n\n⚠️ Free tier truncated output to ${FREE_ROW_LIMIT} of ${totalRows} rows.${UPGRADE_BANNER}`
      : pro.isPro
        ? ''
        : UPGRADE_BANNER;

    return { text: `${summary}\n\n${formatted}${notice}` };
  }

  if (name === 'sweep_sniff_assets') {
    const src = await loadHtmlSource({
      url: args.url,
      html: args.html,
      renderJs: Boolean(args.renderJs)
    });
    const assets = sniffVisualAssets(src.html, src.finalUrl);
    const truncated = !pro.isPro && assets.length > FREE_ASSET_LIMIT;
    const shown = truncated ? assets.slice(0, FREE_ASSET_LIMIT) : assets;
    const notice = truncated
      ? `\n\n⚠️ Free tier showing first ${FREE_ASSET_LIMIT} of ${assets.length} visual assets.${UPGRADE_BANNER}`
      : pro.isPro
        ? ''
        : UPGRADE_BANNER;
    return {
      text:
        `Found ${assets.length} high-res image / inline SVG asset(s) on ${src.finalUrl} (showing ${shown.length}):\n\n` +
        JSON.stringify(shown, null, 2) +
        notice
    };
  }

  if (name === 'sweep_batch_archive') {
    if (!pro.isPro) {
      return {
        isError: true,
        text:
          `🔒 \`sweep_batch_archive\` (Multi-URL LLM context merge + local \`./assets/\` anti-broken-image download + offline \`.zip\` archive) is a **Sweep Pro** feature.\n\n` +
          `1. Get an instant lifetime license key ($19 one-time, or $29 Sweep Suite Bundle — use code \`LAUNCH20\` for 20% OFF): https://rowsweep.shop/mcp/\n` +
          `2. Run \`sweep_activate_license\` with your key (also supports existing ClipSweep \`CS1.*\` and RowSweep \`RS1.*\` keys!).`
      };
    }
    const res = await batchArchivePages({
      urls: Array.isArray(args.urls) ? args.urls : [],
      inlinePages: Array.isArray(args._inlinePages) ? args._inlinePages : [],
      outDir: args.outDir,
      createZip: args.createZip !== false,
      renderJs: Boolean(args.renderJs)
    });
    return {
      text:
        `✅ Sweep Pro Offline Archive Complete!\n` +
        `- Pages archived: ${res.pageCount}\n` +
        `- Local images saved to ./assets/: ${res.downloadedImages}\n` +
        `- Total estimated LLM tokens: ~${res.totalEstimatedTokens}\n` +
        `- Output directory: ${res.outDir}\n` +
        `- Merged Markdown: ${res.mergedMarkdownPath}\n` +
        (res.zipPath ? `- Self-contained ZIP bundle: ${res.zipPath}\n` : '') +
        `\n--- Preview ---\n${res.previewMarkdown}`
    };
  }

  return { isError: true, text: `Unknown tool: ${name}` };
}

// ============================================================================
// Mode 1: Direct `--cli` execution for SKILL.md & terminal AI agents
// ============================================================================
async function runCli(argv) {
  const cmd = argv[0];
  const flags = {};
  const positional = [];
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i++;
      }
    } else {
      positional.push(a);
    }
  }

  if (!cmd || cmd === 'help' || flags.help) {
    console.log(
      [
        'Sweep Web Extractor CLI (MCP + Agent Skill)',
        'Usage:',
        '  sweep-mcp --cli clip <url> [--render-js] [--html-file <path>]',
        '  sweep-mcp --cli tables <url> [--format csv|markdown|json] [--render-js]',
        '  sweep-mcp --cli assets <url> [--render-js]',
        '  sweep-mcp --cli batch <url1> [url2...] [--out-dir <dir>] [--render-js]',
        '  sweep-mcp --cli activate [license_key]',
        '  sweep-mcp                              (starts stdio MCP JSON-RPC server)'
      ].join('\n')
    );
    return;
  }

  const inlineHtml = flags['html-file'] ? fs.readFileSync(flags['html-file'], 'utf8') : undefined;
  let result;
  if (cmd === 'clip') {
    result = await executeTool('sweep_clip_markdown', {
      url: positional[0] || 'https://local.file/',
      html: inlineHtml,
      renderJs: Boolean(flags['render-js'])
    });
  } else if (cmd === 'tables') {
    result = await executeTool('sweep_extract_tables', {
      url: positional[0] || 'https://local.file/',
      html: inlineHtml,
      format: flags.format || 'markdown',
      renderJs: Boolean(flags['render-js'])
    });
  } else if (cmd === 'assets') {
    result = await executeTool('sweep_sniff_assets', {
      url: positional[0] || 'https://local.file/',
      html: inlineHtml,
      renderJs: Boolean(flags['render-js'])
    });
  } else if (cmd === 'batch') {
    result = await executeTool('sweep_batch_archive', {
      urls: positional,
      outDir: flags['out-dir'],
      renderJs: Boolean(flags['render-js'])
    });
  } else if (cmd === 'activate' || cmd === 'status') {
    result = await executeTool('sweep_activate_license', {
      licenseKey: positional[0]
    });
  } else {
    console.error(`Unknown CLI command: ${cmd}`);
    process.exit(1);
  }

  if (result.isError) {
    console.error(result.text);
    process.exit(2);
  }
  console.log(result.text);
}

// ============================================================================
// Mode 2: Standard MCP stdio JSON-RPC 2.0 Server (auto-framing)
// ============================================================================
function startMcpStdioServer() {
  let framingMode = 'ndjson'; // 'ndjson' (MCP 2024-11-05+) or 'content-length'
  let buffer = Buffer.alloc(0);
  let rpcChain = Promise.resolve();
  const enqueueRpc = msg => {
    rpcChain = rpcChain.then(() => handleRpc(msg)).catch(() => {});
  };

  function sendMessage(obj) {
    const json = JSON.stringify(obj);
    if (framingMode === 'content-length') {
      const byteLen = Buffer.byteLength(json, 'utf8');
      process.stdout.write(`Content-Length: ${byteLen}\r\n\r\n${json}`);
    } else {
      process.stdout.write(`${json}\n`);
    }
  }

  async function handleRpc(msg) {
    if (!msg || typeof msg !== 'object') return;
    const { id, method, params } = msg;

    // Notifications have no `id` and expect no response
    if (id === undefined || id === null) {
      return;
    }

    try {
      if (method === 'initialize') {
        const clientProto = params?.protocolVersion || '2024-11-05';
        sendMessage({
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: clientProto,
            capabilities: {
              tools: {}
            },
            serverInfo: SERVER_INFO
          }
        });
        return;
      }

      if (method === 'ping') {
        sendMessage({ jsonrpc: '2.0', id, result: {} });
        return;
      }

      if (method === 'tools/list') {
        sendMessage({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
        return;
      }

      if (method === 'resources/list') {
        sendMessage({ jsonrpc: '2.0', id, result: { resources: [] } });
        return;
      }

      if (method === 'prompts/list') {
        sendMessage({ jsonrpc: '2.0', id, result: { prompts: [] } });
        return;
      }

      if (method === 'tools/call') {
        const toolName = params?.name;
        const toolArgs = params?.arguments || {};
        try {
          const out = await executeTool(toolName, toolArgs);
          sendMessage({
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: out.text }],
              isError: Boolean(out.isError)
            }
          });
        } catch (toolErr) {
          sendMessage({
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: `Error executing ${toolName}: ${toolErr?.message || toolErr}` }],
              isError: true
            }
          });
        }
        return;
      }

      sendMessage({
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Method not found: ${method}` }
      });
    } catch (err) {
      sendMessage({
        jsonrpc: '2.0',
        id,
        error: { code: -32603, message: err?.message || 'Internal JSON-RPC error' }
      });
    }
  }

  function drainBuffer() {
    while (buffer.length > 0) {
      const preview = buffer.subarray(0, Math.min(32, buffer.length)).toString('utf8');
      if (/^Content-Length:/i.test(preview)) {
        framingMode = 'content-length';
        const sepIdx = buffer.indexOf('\r\n\r\n');
        if (sepIdx === -1) return;
        const headerStr = buffer.subarray(0, sepIdx).toString('utf8');
        const m = headerStr.match(/Content-Length:\s*(\d+)/i);
        if (!m) {
          buffer = buffer.subarray(sepIdx + 4);
          continue;
        }
        const len = Number(m[1]);
        const total = sepIdx + 4 + len;
        if (buffer.length < total) return;
        const bodyStr = buffer.subarray(sepIdx + 4, total).toString('utf8');
        buffer = buffer.subarray(total);
        try {
          enqueueRpc(JSON.parse(bodyStr));
        } catch {}
      } else {
        const nlIdx = buffer.indexOf(0x0a); // '\n'
        if (nlIdx === -1) return;
        const line = buffer.subarray(0, nlIdx).toString('utf8').trim();
        buffer = buffer.subarray(nlIdx + 1);
        if (!line) continue;
        framingMode = 'ndjson';
        try {
          enqueueRpc(JSON.parse(line));
        } catch {}
      }
    }
  }

  process.stdin.on('data', chunk => {
    buffer = Buffer.concat([buffer, chunk]);
    drainBuffer();
  });
}

const rawArgs = process.argv.slice(2);
if (rawArgs[0] === '--cli') {
  runCli(rawArgs.slice(1)).catch(err => {
    console.error('Sweep CLI Error:', err?.message || err);
    process.exit(1);
  });
} else {
  startMcpStdioServer();
}
