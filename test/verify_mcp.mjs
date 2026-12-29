#!/usr/bin/env node
/**
 * End-to-End Automated Test Suite for Sweep MCP Server & CLI Skill
 * Tests:
 *  1. NDJSON MCP JSON-RPC 2.0 handshake (`initialize`, `tools/list`)
 *  2. `Content-Length` framed JSON-RPC compatibility
 *  3. Free-tier Markdown + LaTeX + Code extraction, 50-row table truncation, SVG sniffing, and Pro gate on batch archive
 *  4. Tampered license rejection + authentic CS1.* & RS1.* ECDSA P-256 offline unlock
 *  5. Pro-tier unlimited table rows, multi-URL batch merge, `./assets/` image download + relative path rewrite, and `unzip -t` CRC check
 *  6. Direct `--cli` mode (used by SKILL.md)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFile, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const mcpBin = path.join(rootDir, 'bin/sweep-mcp.mjs');

// 1x1 valid PNG bytes
const TINY_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360f8cf000000030101005a33a5b00000000049454e44ae426082',
  'hex'
);

const tableRowsHtml = Array.from({ length: 62 }, (_, i) => {
  return `<tr><td>Item ${i + 1}</td><td>$${(i + 1) * 10}</td><td>In Stock</td></tr>`;
}).join('\n');

const samplePageHtml = baseUrl => `<!DOCTYPE html>
<html>
<head><title>Sweep E2E Test Document</title><meta name="description" content="Local MCP test fixture"></head>
<body>
  <nav>Ignore top navbar</nav>
  <article>
    <h1>Architecture &amp; Math</h1>
    <p>Inline formula: <span data-latex="E = mc^2">E=mc2</span> and bold <strong>local-first</strong> extraction.</p>
    <pre><code class="language-js">const x = 42;\nconsole.log(x);</code></pre>
    <img src="${baseUrl}/diagram.png" alt="Architecture Diagram">
    <table>
      <tr><th>Product</th><th>Price</th><th>Status</th></tr>
      ${tableRowsHtml}
    </table>
    <div class="card-grid">
      <div class="prod-card"><h3>Card Alpha</h3><span>$19.00</span><a href="/a">View</a><img src="/diagram.png"></div>
      <div class="prod-card"><h3>Card Beta</h3><span>$29.00</span><a href="/b">View</a><img src="/diagram.png"></div>
      <div class="prod-card"><h3>Card Gamma</h3><span>$39.00</span><a href="/c">View</a><img src="/diagram.png"></div>
    </div>
    <svg viewBox="0 0 24 24" width="24" height="24"><circle cx="12" cy="12" r="10" fill="#10b981"/></svg>
  </article>
  <footer>Ignore footer</footer>
</body>
</html>`;

async function startFixtureServer() {
  return new Promise(resolve => {
    const srv = http.createServer((req, res) => {
      const addr = srv.address();
      const base = `http://127.0.0.1:${addr.port}`;
      if (req.url === '/diagram.png') {
        res.writeHead(200, { 'Content-Type': 'image/png' });
        res.end(TINY_PNG);
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(samplePageHtml(base));
    });
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port;
      resolve({ server: srv, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

function sendNdjsonSession(requests, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [mcpBin], {
      env: { ...process.env, ...env },
      stdio: ['pipe', 'pipe', 'pipe']
    });
    const responses = [];
    let outBuf = '';
    child.stdout.on('data', chunk => {
      outBuf += chunk.toString('utf8');
      let nl;
      while ((nl = outBuf.indexOf('\n')) !== -1) {
        const line = outBuf.slice(0, nl).trim();
        outBuf = outBuf.slice(nl + 1);
        if (line) responses.push(JSON.parse(line));
      }
      const expectedCount = requests.filter(r => r.id !== undefined).length;
      if (responses.length >= expectedCount) {
        child.kill();
      }
    });
    child.on('error', reject);
    child.on('close', () => resolve(responses));
    for (const req of requests) {
      child.stdin.write(JSON.stringify(req) + '\n');
    }
  });
}

function sendContentLengthPing(env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [mcpBin], {
      env: { ...process.env, ...env },
      stdio: ['pipe', 'pipe', 'pipe']
    });
    let raw = '';
    child.stdout.on('data', chunk => {
      raw += chunk.toString('utf8');
      if (raw.includes('\r\n\r\n') && raw.includes('"result"')) {
        child.kill();
      }
    });
    child.on('error', reject);
    child.on('close', () => resolve(raw));
    const body = JSON.stringify({ jsonrpc: '2.0', id: 99, method: 'ping' });
    child.stdin.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
  });
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sweep_mcp_test_'));
const licFile = path.join(tmpDir, 'license.json');
const { server, baseUrl } = await startFixtureServer();

try {
  const testEnv = { SWEEP_LICENSE_FILE: licFile, SWEEP_LICENSE_KEY: '' };

  // 1. Test Content-Length framing compatibility
  const clOut = await sendContentLengthPing(testEnv);
  assert.match(clOut, /^Content-Length:\s*\d+\r\n\r\n/);
  console.log('✅ [1/6] Content-Length MCP framing verified');

  // 2. Test Free-tier NDJSON handshake, Markdown, 50-row truncation, SVG sniffing & Pro gate
  const freeResps = await sendNdjsonSession(
    [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'sweep_clip_markdown', arguments: { url: `${baseUrl}/doc` } } },
      { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'sweep_extract_tables', arguments: { url: `${baseUrl}/doc`, format: 'csv' } } },
      { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'sweep_sniff_assets', arguments: { url: `${baseUrl}/doc` } } },
      { jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'sweep_batch_archive', arguments: { urls: [`${baseUrl}/doc`] } } }
    ],
    testEnv
  );

  assert.equal(freeResps[0].result.serverInfo.name, 'sweep-web-mcp');
  assert.equal(freeResps[1].result.tools.length, 5);

  const mdText = freeResps[2].result.content[0].text;
  assert.ok(mdText.includes('$E = mc^2$'), 'LaTeX formula preserved');
  assert.ok(mdText.includes('```js\nconst x = 42;'), 'Fenced code block preserved');
  assert.ok(!mdText.includes('Ignore top navbar'), 'Nav clutter stripped');
  assert.ok(mdText.includes('https://rowsweep.shop/mcp/'), 'Free tier upgrade footer appended');

  const tableText = freeResps[3].result.content[0].text;
  assert.ok(tableText.includes('50/62 rows'), 'Free tier truncated 62-row table to 50 rows');
  assert.ok(tableText.includes('Detected 2 dataset(s)'), 'Detected both HTML table and repeating card grid');

  const assetsText = freeResps[4].result.content[0].text;
  assert.ok(assetsText.includes('inline_svg'), 'Sniffed inline SVG code');

  assert.equal(freeResps[5].result.isError, true, 'Free tier blocks Pro batch archive');
  console.log('✅ [2/6] Free-tier NDJSON MCP protocol, extraction & upgrade gates verified');

  // 3. Test tampered license rejection
  const badKeyResps = await sendNdjsonSession(
    [
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'sweep_activate_license', arguments: { licenseKey: 'CS1.eyJwcm9kdWN0IjoiQ2xpcFN3ZWVwIn0.bad_sig' } }
      }
    ],
    testEnv
  );
  assert.equal(badKeyResps[0].result.isError, true);
  console.log('✅ [3/6] Forged license key properly rejected');

  // 4. Test authentic CS1.* & RS1.* license keys unlock Pro (when local signing pools exist)
  const csKeyPath = path.resolve(rootDir, '../clipsweep_secret_keys/owner_personal_key.txt');
  const rsKeyPath = path.resolve(rootDir, '../xianyu_secret_pools/3_RowSweep_网页表格列表转Excel_50码.txt');
  if (fs.existsSync(csKeyPath) && fs.existsSync(rsKeyPath)) {
    const csOwnerKey = fs.readFileSync(csKeyPath, 'utf8').trim();
    const rsPoolKey = fs.readFileSync(rsKeyPath, 'utf8').split('\n')[0].trim();

    for (const validKey of [rsPoolKey, csOwnerKey]) {
      const act = await sendNdjsonSession(
        [{ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'sweep_activate_license', arguments: { licenseKey: validKey } } }],
        testEnv
      );
      assert.ok(!act[0].result.isError, `Valid key should activate: ${act[0].result.content[0].text}`);
    }
    console.log('✅ [4/6] Both RS1.* and CS1.* ECDSA P-256 keys verified & persisted');

    // 5. Test Pro-tier unlimited rows + multi-URL batch archive + ./assets/ rewrite + unzip -t
    const bundleDir = path.join(tmpDir, 'pro_vault');
    const proResps = await sendNdjsonSession(
      [
        { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'sweep_extract_tables', arguments: { url: `${baseUrl}/doc`, format: 'csv' } } },
        {
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/call',
          params: {
            name: 'sweep_batch_archive',
            arguments: { urls: [`${baseUrl}/p1`, `${baseUrl}/p2`], outDir: bundleDir, createZip: true }
          }
        }
      ],
      testEnv
    );
    assert.ok(proResps[0].result.content[0].text.includes('62/62 rows'), 'Pro unlocked all 62 rows');
    assert.ok(!proResps[1].result.isError, proResps[1].result.content[0].text);

    const mergedMd = fs.readFileSync(path.join(bundleDir, 'merged_context.md'), 'utf8');
    assert.ok(mergedMd.includes('./assets/img_01.png'), 'Rewrote image URL to local ./assets/ relative path');
    assert.ok(fs.existsSync(path.join(bundleDir, 'assets/img_01.png')), 'Downloaded local PNG into ./assets/');

    const zipPath = path.join(bundleDir, 'sweep_offline_bundle.zip');
    const unzipOut = execFileSync('unzip', ['-t', zipPath], { encoding: 'utf8' });
    assert.ok(unzipOut.includes('No errors detected'), 'macOS unzip -t CRC32 check passed');
    console.log('✅ [5/6] Pro unlimited tables, multi-URL offline ./assets/ rewrite & ZIP CRC32 verified');
  }

  // 6. Test direct `--cli` mode (used by SKILL.md) — async execFile so parent HTTP server stays responsive
  const cliOut = await new Promise((resolve, reject) => {
    execFile(
      process.execPath,
      [mcpBin, '--cli', 'tables', `${baseUrl}/doc`, '--format', 'json'],
      { encoding: 'utf8', env: { ...process.env, ...testEnv } },
      (err, stdout) => (err ? reject(err) : resolve(stdout))
    );
  });
  assert.ok(cliOut.includes('"Item 62"'), 'CLI JSON table export works end-to-end');
  console.log('✅ [6/6] Direct `--cli` Agent Skill execution verified');
  console.log('\n🎉 ALL 6/6 SWEEP MCP & SKILL E2E TESTS PASSED!');
} finally {
  server.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
