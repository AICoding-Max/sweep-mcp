/**
 * Zero-Dependency Web Extraction Core for Sweep MCP & Agent Skill (Node 18+)
 * - Hybrid Fetch + Optional Local Headless Chrome/Edge DOM Rendering for JS SPAs
 * - Clean HTML -> GFM Markdown + YAML Frontmatter + LaTeX + LLM Token Counter
 * - HTML <table> & Modern Repeating Card Grid -> CSV / Markdown / JSON
 * - High-Res Image & Inline SVG Sniffer + Offline ./assets/ & Store-ZIP Archiver
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';

const DEFAULT_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export function detectLocalBrowser() {
  const candidates = [
    process.env.CHROME_BIN,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium-browser',
    '/usr/bin/chromium',
    '/usr/bin/microsoft-edge',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
  ].filter(Boolean);
  for (const bin of candidates) {
    if (fs.existsSync(bin)) return bin;
  }
  return null;
}

export async function loadHtmlSource({ url, html, renderJs = false, timeoutMs = 15000 }) {
  if (html && typeof html === 'string') {
    return { html, finalUrl: url || 'about:blank', engine: 'inline_html' };
  }
  if (!url || !/^https?:\/\//i.test(url)) {
    throw new Error('A valid http:// or https:// URL (or inline html) is required');
  }
  if (renderJs) {
    const browserBin = detectLocalBrowser();
    if (browserBin) {
      const tmpProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'sweep_dom_'));
      try {
        const dom = execFileSync(
          browserBin,
          [
            '--headless=new',
            `--user-data-dir=${tmpProfile}`,
            '--no-first-run',
            '--no-default-browser-check',
            '--disable-gpu',
            '--virtual-time-budget=3500',
            '--dump-dom',
            url
          ],
          { encoding: 'utf8', timeout: timeoutMs, maxBuffer: 25 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }
        );
        if (dom && dom.length > 100) {
          return { html: dom, finalUrl: url, engine: 'headless_browser' };
        }
      } catch {
        // Gracefully fall back to standard fetch
      } finally {
        fs.rmSync(tmpProfile, { recursive: true, force: true });
      }
    }
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      headers: {
        'User-Agent': DEFAULT_UA,
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
      },
      redirect: 'follow',
      signal: ctrl.signal
    });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status} ${resp.statusText} when fetching ${url}`);
    }
    const text = await resp.text();
    return { html: text, finalUrl: resp.url || url, engine: 'http_fetch' };
  } finally {
    clearTimeout(timer);
  }
}

export function decodeHtmlEntities(str) {
  if (!str) return '';
  const map = {
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
    '&apos;': "'",
    '&nbsp;': ' ',
    '&mdash;': '—',
    '&ndash;': '–',
    '&hellip;': '…',
    '&copy;': '©'
  };
  return str
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp|mdash|ndash|hellip|copy);/gi, m => map[m.toLowerCase()] || m)
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)));
}

export function resolveUrl(raw, baseUrl) {
  if (!raw) return '';
  const cleaned = raw.trim();
  if (!cleaned || cleaned.startsWith('data:') || cleaned.startsWith('javascript:') || cleaned.startsWith('#')) {
    return cleaned;
  }
  try {
    return new URL(cleaned, baseUrl).href;
  } catch {
    return cleaned;
  }
}

function stripTags(htmlFrag) {
  return decodeHtmlEntities(
    String(htmlFrag || '')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

export function extractPageMeta(rawHtml, finalUrl) {
  const titleMatch = rawHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const descMatch =
    rawHtml.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) ||
    rawHtml.match(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i) ||
    rawHtml.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']*)["']/i);
  return {
    title: titleMatch ? stripTags(titleMatch[1]) : finalUrl,
    description: descMatch ? decodeHtmlEntities(descMatch[1].trim()) : '',
    url: finalUrl
  };
}

function parseTableRowsFromHtml(tableHtml) {
  const rows = [];
  const trRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let trMatch;
  while ((trMatch = trRe.exec(tableHtml)) !== null) {
    const cells = [];
    const cellRe = /<(th|td)\b[^>]*>([\s\S]*?)<\/\1>/gi;
    let cMatch;
    while ((cMatch = cellRe.exec(trMatch[1])) !== null) {
      cells.push(stripTags(cMatch[2]));
    }
    if (cells.some(c => c.length > 0)) {
      rows.push(cells);
    }
  }
  return rows;
}

export function rowsToMarkdownTable(rows) {
  if (!rows || rows.length === 0) return '';
  const colCount = Math.max(...rows.map(r => r.length));
  if (colCount === 0) return '';
  const norm = rows.map(r => {
    const copy = r.slice();
    while (copy.length < colCount) copy.push('');
    return copy.map(c => String(c || '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim());
  });
  const header = `| ${norm[0].join(' | ')} |`;
  const sep = `| ${norm[0].map(() => '---').join(' | ')} |`;
  const body = norm.slice(1).map(r => `| ${r.join(' | ')} |`).join('\n');
  return body ? `${header}\n${sep}\n${body}` : `${header}\n${sep}`;
}

export function rowsToCsv(rows) {
  return rows
    .map(r =>
      r
        .map(cell => {
          const s = String(cell ?? '');
          if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
          return s;
        })
        .join(',')
    )
    .join('\n');
}

export function estimateTokens(text) {
  const str = String(text || '');
  const cjk = (str.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) || []).length;
  const rest = str.length - cjk;
  return Math.max(1, Math.ceil(cjk * 1.5 + rest / 4));
}

export function convertHtmlToMarkdown(rawHtml, baseUrl, options = {}) {
  const { includeFrontmatter = true } = options;
  const meta = extractPageMeta(rawHtml, baseUrl);

  // Isolate <main> or <article> if present to strip header/sidebar clutter
  let body = rawHtml;
  const articleMatch =
    rawHtml.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i) ||
    rawHtml.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i) ||
    rawHtml.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  if (articleMatch && articleMatch[1].length > 180) {
    body = articleMatch[1];
  }

  // Remove noise blocks
  body = body
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|noscript|iframe|nav|footer|aside|form|svg)\b[^>]*>[\s\S]*?<\/\1>/gi, '');

  // Preserve LaTeX annotations (<annotation encoding="application/x-tex"> or data-latex)
  body = body.replace(
    /<annotation[^>]+encoding=["']application\/x-tex["'][^>]*>([\s\S]*?)<\/annotation>/gi,
    (_, tex) => ` $${decodeHtmlEntities(tex.trim())}$ `
  );
  body = body.replace(
    /<([a-z0-9]+)\b[^>]*\bdata-(?:latex|tex)=["']([^"']+)["'][^>]*>[\s\S]*?<\/\1>/gi,
    (_, _tag, tex) => ` $${decodeHtmlEntities(tex.trim())}$ `
  );

  // Protect <pre><code> blocks with placeholders
  const codeBlocks = [];
  body = body.replace(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi, (_, inner) => {
    const langMatch = inner.match(/class=["'][^"']*language-([a-z0-9_+-]+)/i);
    const lang = langMatch ? langMatch[1] : '';
    const codeText = decodeHtmlEntities(inner.replace(/<[^>]+>/g, '')).replace(/\n+$/, '');
    const token = `__SWEEP_CODE_BLOCK_${codeBlocks.length}__`;
    codeBlocks.push(`\n\`\`\`${lang}\n${codeText}\n\`\`\`\n`);
    return token;
  });

  // Convert <table> blocks into GFM tables
  body = body.replace(/<table\b[^>]*>([\s\S]*?)<\/table>/gi, (_, tableInner) => {
    const rows = parseTableRowsFromHtml(tableInner);
    if (rows.length === 0) return '';
    return `\n\n${rowsToMarkdownTable(rows)}\n\n`;
  });

  // Images (prefer data-src / srcset highest res / src)
  const imageRefs = [];
  body = body.replace(/<img\b([^>]*)>/gi, (_, attrs) => {
    const srcMatch =
      attrs.match(/\bdata-(?:original|src|lazy-src)=["']([^"']+)["']/i) ||
      attrs.match(/\bsrc=["']([^"']+)["']/i);
    if (!srcMatch) return '';
    const fullUrl = resolveUrl(srcMatch[1], baseUrl);
    if (!fullUrl || fullUrl.startsWith('data:')) return '';
    const altMatch = attrs.match(/\balt=["']([^"']*)["']/i);
    const alt = altMatch ? decodeHtmlEntities(altMatch[1].trim()).replace(/[\[\]]/g, '') : 'image';
    imageRefs.push({ url: fullUrl, alt });
    return `![${alt || 'image'}](${fullUrl})`;
  });

  // Links
  body = body.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (_, attrs, inner) => {
    const hrefMatch = attrs.match(/\bhref=["']([^"']+)["']/i);
    const label = stripTags(inner);
    if (!hrefMatch || !label) return label;
    const href = resolveUrl(hrefMatch[1], baseUrl);
    if (!href || href.startsWith('javascript:')) return label;
    return `[${label}](${href})`;
  });

  // Headings
  body = body.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, lvl, inner) => {
    const txt = stripTags(inner);
    return txt ? `\n\n${'#'.repeat(Number(lvl))} ${txt}\n\n` : '';
  });

  // Inline formatting
  body = body
    .replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, __, t) => `**${stripTags(t)}**`)
    .replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, __, t) => `*${stripTags(t)}*`)
    .replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (_, t) => `\`${decodeHtmlEntities(t.replace(/<[^>]+>/g, '')).trim()}\``)
    .replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, t) => `\n\n> ${stripTags(t)}\n\n`)
    .replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_, t) => `\n- ${stripTags(t)}`)
    .replace(/<hr\b[^>]*\/?>/gi, '\n\n---\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|section|ul|ol|header)\b>/gi, '\n\n');

  // Strip remaining tags
  body = decodeHtmlEntities(body.replace(/<[^>]+>/g, ''));

  // Restore code blocks
  codeBlocks.forEach((block, idx) => {
    body = body.replace(`__SWEEP_CODE_BLOCK_${idx}__`, block);
  });

  // Normalize whitespace
  const cleanMd = body
    .split('\n')
    .map(line => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const header = includeFrontmatter
    ? [
        '---',
        `title: "${meta.title.replace(/"/g, '\\"')}"`,
        `source: "${baseUrl}"`,
        `clipped_at: "${new Date().toISOString()}"`,
        '---',
        '',
        `# ${meta.title}`,
        ''
      ].join('\n')
    : '';

  const markdown = `${header}${cleanMd}`.trim();
  return {
    meta,
    markdown,
    imageRefs,
    estimatedTokens: estimateTokens(markdown)
  };
}

/**
 * Extracts both HTML <table> datasets and modern repeating card/list grids (RowSweep engine)
 */
export function extractStructuredDatasets(rawHtml, baseUrl) {
  const datasets = [];

  // 1. Classic HTML tables
  const tableRe = /<table\b[^>]*>([\s\S]*?)<\/table>/gi;
  let tMatch;
  let tIndex = 1;
  while ((tMatch = tableRe.exec(rawHtml)) !== null) {
    const rows = parseTableRowsFromHtml(tMatch[1]);
    if (rows.length >= 2) {
      datasets.push({
        id: `table_${tIndex++}`,
        kind: 'html_table',
        rowCount: rows.length - 1,
        columnCount: Math.max(...rows.map(r => r.length)),
        headers: rows[0],
        rows: rows.slice(1)
      });
    }
  }

  // 2. Modern repeating card/item lists (<li class="item">...</li> or <div class="product-card">...</div>)
  const cleanHtml = rawHtml
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|noscript|svg)\b[^>]*>[\s\S]*?<\/\1>/gi, '');

  const cardGroups = new Map();
  const tagTokenRe = /<(\/?)(li|article|div)\b([^>]*)>/gi;
  const stack = [];
  let tok;
  while ((tok = tagTokenRe.exec(cleanHtml)) !== null) {
    const isClose = tok[1] === '/';
    const tag = tok[2].toLowerCase();
    const attrs = tok[3] || '';
    const selfClosing = !isClose && /\/\s*$/.test(attrs);
    if (selfClosing) continue;

    if (!isClose) {
      const clsMatch = attrs.match(/\bclass=["']([^"']+)["']/i);
      const firstClass = clsMatch ? clsMatch[1].trim().split(/\s+/)[0] : '';
      stack.push({
        tag,
        firstClass,
        innerStart: tok.index + tok[0].length
      });
    } else {
      // Pop matching open tag
      for (let s = stack.length - 1; s >= 0; s--) {
        if (stack[s].tag === tag) {
          const opened = stack[s];
          stack.length = s;
          const firstClass = opened.firstClass;
          if (!firstClass || /^(container|wrapper|row|col|nav|menu|footer|header|card-grid|grid|list)$/i.test(firstClass)) {
            break;
          }
          const inner = cleanHtml.slice(opened.innerStart, tok.index);
          const text = stripTags(inner);
          if (text.length < 10 || text.length > 1400) break;

          const headingMatch = inner.match(/<(h[1-5]|strong|a)\b[^>]*>([\s\S]*?)<\/\1>/i);
          const title = headingMatch ? stripTags(headingMatch[2]) : text.slice(0, 60);
          const priceMatch = text.match(/(?:[$€£¥₹]|USD|CNY|RMB)\s?\d[\d,.]*/);
          const linkMatch = inner.match(/<a\b[^>]*\bhref=["']([^"']+)["']/i);
          const imgMatch = inner.match(/<img\b[^>]*\b(?:data-src|src)=["']([^"']+)["']/i);

          const key = `${tag}.${firstClass}`;
          if (!cardGroups.has(key)) cardGroups.set(key, []);
          cardGroups.get(key).push([
            title,
            priceMatch ? priceMatch[0] : '',
            text,
            linkMatch ? resolveUrl(linkMatch[1], baseUrl) : '',
            imgMatch ? resolveUrl(imgMatch[1], baseUrl) : ''
          ]);
          break;
        }
      }
    }
  }

  let cIndex = 1;
  for (const [selector, items] of cardGroups.entries()) {
    if (items.length >= 3) {
      // Deduplicate identical rows
      const seen = new Set();
      const unique = items.filter(r => {
        const sig = `${r[0]}|${r[3]}`;
        if (seen.has(sig)) return false;
        seen.add(sig);
        return true;
      });
      if (unique.length >= 3) {
        datasets.push({
          id: `cards_${cIndex++}`,
          kind: 'card_grid',
          selector,
          rowCount: unique.length,
          columnCount: 5,
          headers: ['Title', 'Price_Metric', 'Summary', 'Link_URL', 'Image_URL'],
          rows: unique
        });
      }
    }
  }

  datasets.sort((a, b) => b.rowCount - a.rowCount);
  return datasets;
}

/**
 * Sniffs page high-res images & inline SVGs (ClipSweep asset engine)
 */
export function sniffVisualAssets(rawHtml, baseUrl) {
  const assets = [];
  const seen = new Set();

  // Images
  const imgRe = /<img\b([^>]*)>/gi;
  let m;
  while ((m = imgRe.exec(rawHtml)) !== null) {
    const attrs = m[1];
    let candidate = '';
    const srcsetMatch = attrs.match(/\bsrcset=["']([^"']+)["']/i);
    if (srcsetMatch) {
      const parts = srcsetMatch[1]
        .split(',')
        .map(s => s.trim().split(/\s+/)[0])
        .filter(Boolean);
      if (parts.length > 0) candidate = parts[parts.length - 1];
    }
    if (!candidate) {
      const sMatch =
        attrs.match(/\bdata-(?:original|src|lazy-src)=["']([^"']+)["']/i) ||
        attrs.match(/\bsrc=["']([^"']+)["']/i);
      if (sMatch) candidate = sMatch[1];
    }
    const url = resolveUrl(candidate, baseUrl);
    if (!url || url.startsWith('data:') || seen.has(url)) continue;
    seen.add(url);
    const altMatch = attrs.match(/\balt=["']([^"']*)["']/i);
    const extMatch = url.split('?')[0].match(/\.([a-z0-9]{2,5})$/i);
    assets.push({
      type: 'image',
      format: extMatch ? extMatch[1].toLowerCase() : 'img',
      url,
      alt: altMatch ? decodeHtmlEntities(altMatch[1].trim()) : ''
    });
  }

  // Inline SVGs
  const svgRe = /<svg\b[^>]*>[\s\S]*?<\/svg>/gi;
  let sMatch;
  let svgIdx = 1;
  while ((sMatch = svgRe.exec(rawHtml)) !== null) {
    const rawSvg = sMatch[0].trim();
    if (rawSvg.length < 40 || rawSvg.length > 250000) continue;
    const sig = rawSvg.slice(0, 140);
    if (seen.has(sig)) continue;
    seen.add(sig);
    assets.push({
      type: 'inline_svg',
      format: 'svg',
      name: `icon_${String(svgIdx++).padStart(2, '0')}.svg`,
      svgCode: rawSvg
    });
  }

  return assets;
}

/**
 * Pure Node.js Store ZIP Writer (CRC32 + standard PKZIP headers, zero external dependencies)
 */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32Buf(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function buildZipBuffer(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name.replace(/\\/g, '/'), 'utf8');
    const rawData = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(String(entry.data), 'utf8');
    const crc = crc32Buf(rawData);
    const compressed = zlib.deflateRawSync(rawData);
    const useDeflate = compressed.length < rawData.length;
    const payload = useDeflate ? compressed : rawData;
    const method = useDeflate ? 8 : 0;

    const localHdr = Buffer.alloc(30);
    localHdr.writeUInt32LE(0x04034b50, 0);
    localHdr.writeUInt16LE(20, 4);
    localHdr.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHdr.writeUInt16LE(method, 8);
    localHdr.writeUInt16LE(0, 10);
    localHdr.writeUInt16LE(0x599d, 12);
    localHdr.writeUInt32LE(crc, 14);
    localHdr.writeUInt32LE(payload.length, 18);
    localHdr.writeUInt32LE(rawData.length, 22);
    localHdr.writeUInt16LE(nameBuf.length, 26);
    localHdr.writeUInt16LE(0, 28);

    localParts.push(localHdr, nameBuf, payload);

    const centralHdr = Buffer.alloc(46);
    centralHdr.writeUInt32LE(0x02014b50, 0);
    centralHdr.writeUInt16LE(20, 4);
    centralHdr.writeUInt16LE(20, 6);
    centralHdr.writeUInt16LE(0x0800, 8);
    centralHdr.writeUInt16LE(method, 10);
    centralHdr.writeUInt16LE(0, 12);
    centralHdr.writeUInt16LE(0x599d, 14);
    centralHdr.writeUInt32LE(crc, 16);
    centralHdr.writeUInt32LE(payload.length, 20);
    centralHdr.writeUInt32LE(rawData.length, 24);
    centralHdr.writeUInt16LE(nameBuf.length, 28);
    centralHdr.writeUInt16LE(0, 30);
    centralHdr.writeUInt16LE(0, 32);
    centralHdr.writeUInt16LE(0, 34);
    centralHdr.writeUInt16LE(0, 36);
    centralHdr.writeUInt32LE(0, 38);
    centralHdr.writeUInt32LE(offset, 42);

    centralParts.push(centralHdr, nameBuf);
    offset += 30 + nameBuf.length + payload.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

function extFromContentType(ct, fallbackUrl) {
  const lower = String(ct || '').toLowerCase();
  if (lower.includes('png')) return 'png';
  if (lower.includes('jpeg') || lower.includes('jpg')) return 'jpg';
  if (lower.includes('svg')) return 'svg';
  if (lower.includes('gif')) return 'gif';
  if (lower.includes('webp')) return 'webp';
  const uMatch = String(fallbackUrl || '').split('?')[0].match(/\.([a-z0-9]{2,4})$/i);
  return uMatch ? uMatch[1].toLowerCase() : 'png';
}

/**
 * Pro Feature: Multi-URL Batch Context Merge + Offline ./assets/ & ZIP Bundle Archiver
 */
export async function batchArchivePages({ urls = [], inlinePages = [], outDir, createZip = true, renderJs = false }) {
  const targets = [
    ...urls.map(u => ({ url: u })),
    ...inlinePages.map(p => ({ url: p.url || 'https://local.test/page', html: p.html }))
  ];
  if (targets.length === 0) {
    throw new Error('Provide at least 1 URL in `urls`');
  }

  const targetOutDir = outDir ? path.resolve(outDir) : fs.mkdtempSync(path.join(os.tmpdir(), 'sweep_bundle_'));
  const assetsDir = path.join(targetOutDir, 'assets');
  fs.mkdirSync(assetsDir, { recursive: true });

  const zipEntries = [];
  const mergedSections = [];
  let imgCounter = 1;
  let totalTokens = 0;

  for (let i = 0; i < targets.length; i++) {
    const src = await loadHtmlSource({ url: targets[i].url, html: targets[i].html, renderJs });
    const clipped = convertHtmlToMarkdown(src.html, src.finalUrl, { includeFrontmatter: true });
    let md = clipped.markdown;

    // Download embedded images (up to 25 per page) and rewrite links to ./assets/
    const uniqueUrls = [...new Set(clipped.imageRefs.map(r => r.url))].slice(0, 25);
    for (const imgUrl of uniqueUrls) {
      try {
        const r = await fetch(imgUrl, { headers: { 'User-Agent': DEFAULT_UA }, signal: AbortSignal.timeout(8000) });
        if (!r.ok) continue;
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length < 32) continue;
        const ext = extFromContentType(r.headers.get('content-type'), imgUrl);
        const fileName = `img_${String(imgCounter++).padStart(2, '0')}.${ext}`;
        const relPath = `./assets/${fileName}`;
        fs.writeFileSync(path.join(assetsDir, fileName), buf);
        zipEntries.push({ name: `assets/${fileName}`, data: buf });
        md = md.split(imgUrl).join(relPath);
      } catch {
        // Keep remote URL if individual hotlink fails
      }
    }

    const slug = `page_${String(i + 1).padStart(2, '0')}.md`;
    fs.writeFileSync(path.join(targetOutDir, slug), md, 'utf8');
    zipEntries.push({ name: slug, data: md });
    mergedSections.push(md);
    totalTokens += clipped.estimatedTokens;
  }

  const combinedMd = mergedSections.join('\n\n---\n\n');
  const mergedPath = path.join(targetOutDir, 'merged_context.md');
  fs.writeFileSync(mergedPath, combinedMd, 'utf8');
  zipEntries.push({ name: 'merged_context.md', data: combinedMd });

  let zipPath = null;
  if (createZip) {
    zipPath = path.join(targetOutDir, 'sweep_offline_bundle.zip');
    fs.writeFileSync(zipPath, buildZipBuffer(zipEntries));
  }

  return {
    pageCount: targets.length,
    downloadedImages: imgCounter - 1,
    totalEstimatedTokens: totalTokens,
    outDir: targetOutDir,
    mergedMarkdownPath: mergedPath,
    zipPath,
    previewMarkdown: combinedMd.slice(0, 3500)
  };
}
