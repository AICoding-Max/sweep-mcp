/**
 * Dual-Mode License Guard for Sweep MCP & Agent Skill (Zero Dependencies, Node 18+)
 * - Mode A (Offline ECDSA P-256): Accepts both ClipSweep (CS1.*) and RowSweep (RS1.*) signed keys
 * - Mode B (Online Creem API): Accepts live Creem keys for RowSweep Pro, ClipSweep Pro, or Sweep Suite Bundle
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CS_PUBLIC_JWK = {
  kty: 'EC',
  x: 'Tbg7taCnzicxb51kH7k_mVGr50YLaUN_2mmwzTw_7Qc',
  y: 'h4IS4mSWw4ApR70m44BV1QlrbFKcAPZ6EWtAv67Da6k',
  crv: 'P-256'
};

const RS_PUBLIC_JWK = {
  kty: 'EC',
  x: '5gNsdy3IM0eZBZZ-hYCysWrQ8329JTqt_sXAnFcbQ14',
  y: 'EGei_JPVKakbr-9J_FRmljOkjQfxqeZnYjuoMCn7RMo',
  crv: 'P-256'
};

const ALLOWED_CREEM_PRODUCTS = new Set([
  'prod_34xfXlIsS3YhyWUdWowtHj', // ClipSweep Pro ($19)
  'prod_7OxDYc93bfsaQf5l9AadbY', // RowSweep Pro ($19)
  'prod_4eBAeen6q2O4W9JV5yW2hR'  // Sweep Suite Bundle ($29)
]);

const CREEM_ACTIVATE_URL = 'https://api.creem.io/v1/client/licenses/activate';

export function getLicenseStorePath() {
  if (process.env.SWEEP_LICENSE_FILE) {
    return path.resolve(process.env.SWEEP_LICENSE_FILE);
  }
  return path.join(os.homedir(), '.sweep-mcp', 'license.json');
}

function b64urlToBuffer(b64url) {
  const pad = b64url.length % 4 === 0 ? '' : '='.repeat(4 - (b64url.length % 4));
  return Buffer.from(b64url.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64');
}

export async function verifyOfflineToken(rawKey) {
  const trimmed = String(rawKey || '').trim();
  // Support combo lines containing CS1. or RS1. if user pastes full Xianyu line
  const match = trimmed.match(/(CS1|RS1)\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/);
  const candidate = match ? match[0] : trimmed;
  const parts = candidate.split('.');
  if (parts.length !== 3 || (parts[0] !== 'CS1' && parts[0] !== 'RS1')) {
    return { valid: false, error: 'Not an offline CS1./RS1. token' };
  }
  const jwk = parts[0] === 'CS1' ? CS_PUBLIC_JWK : RS_PUBLIC_JWK;
  try {
    const subtle = crypto.webcrypto.subtle;
    const pubKey = await subtle.importKey(
      'jwk',
      jwk,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );
    const signedBytes = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const sigBytes = b64urlToBuffer(parts[2]);
    const ok = await subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      pubKey,
      sigBytes,
      signedBytes
    );
    if (!ok) {
      return { valid: false, error: 'Offline signature verification failed' };
    }
    const payload = JSON.parse(b64urlToBuffer(parts[1]).toString('utf8'));
    return {
      valid: true,
      mode: 'offline',
      key: candidate,
      product: payload.product || (parts[0] === 'CS1' ? 'ClipSweep' : 'RowSweep'),
      plan: payload.plan || 'PRO_LIFETIME',
      email: payload.email || 'offline-pro'
    };
  } catch (err) {
    return { valid: false, error: err?.message || 'Invalid offline key payload' };
  }
}

export async function verifyCreemOnlineKey(rawKey) {
  const trimmed = String(rawKey || '').trim();
  if (trimmed.length < 8) {
    return { valid: false, error: 'License key is too short' };
  }
  try {
    const resp = await fetch(CREEM_ACTIVATE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify({
        key: trimmed,
        instance_name: `Sweep MCP (${os.hostname().slice(0, 32)})`
      })
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const msg = Array.isArray(data.message)
        ? data.message[0]
        : (data.message || data.error || 'Creem license activation rejected');
      return { valid: false, error: String(msg) };
    }
    if (!ALLOWED_CREEM_PRODUCTS.has(data.product_id)) {
      return { valid: false, error: 'License key belongs to a different Creem product' };
    }
    if (data.status !== 'active') {
      return { valid: false, error: `License status is ${data.status || 'inactive'}` };
    }
    return {
      valid: true,
      mode: 'creem',
      key: trimmed,
      product: data.product_id === 'prod_4eBAeen6q2O4W9JV5yW2hR' ? 'Sweep Suite Bundle' : 'Sweep Pro',
      plan: 'CREEM_PRO_LIFETIME',
      instanceId: data.instance?.id || null
    };
  } catch (err) {
    return { valid: false, error: `Network error contacting Creem API: ${err?.message || err}` };
  }
}

export async function activateAndSaveLicense(rawKey) {
  const trimmed = String(rawKey || '').trim();
  if (!trimmed) {
    return { valid: false, error: 'Empty license key provided' };
  }
  let res;
  if (trimmed.includes('CS1.') || trimmed.includes('RS1.')) {
    res = await verifyOfflineToken(trimmed);
  } else {
    res = await verifyCreemOnlineKey(trimmed);
  }
  if (!res.valid) {
    return res;
  }
  const storePath = getLicenseStorePath();
  fs.mkdirSync(path.dirname(storePath), { recursive: true });
  const record = {
    activatedAt: new Date().toISOString(),
    mode: res.mode,
    product: res.product,
    plan: res.plan,
    key: res.key,
    instanceId: res.instanceId || null
  };
  fs.writeFileSync(storePath, JSON.stringify(record, null, 2), { mode: 0o600 });
  return { ...res, savedTo: storePath };
}

export async function checkProStatus() {
  const envKey = (process.env.SWEEP_LICENSE_KEY || '').trim();
  if (envKey) {
    if (envKey.includes('CS1.') || envKey.includes('RS1.')) {
      const r = await verifyOfflineToken(envKey);
      if (r.valid) return { isPro: true, source: 'env', ...r };
    } else {
      // Check if cached store matches envKey to avoid repeated network calls on every tool run
      const storePath = getLicenseStorePath();
      if (fs.existsSync(storePath)) {
        try {
          const cached = JSON.parse(fs.readFileSync(storePath, 'utf8'));
          if (cached.key === envKey && cached.mode === 'creem') {
            return { isPro: true, source: 'env_cached', valid: true, ...cached };
          }
        } catch {}
      }
      const r = await activateAndSaveLicense(envKey);
      if (r.valid) return { isPro: true, source: 'env', ...r };
    }
  }

  const storePath = getLicenseStorePath();
  if (fs.existsSync(storePath)) {
    try {
      const saved = JSON.parse(fs.readFileSync(storePath, 'utf8'));
      if (saved.mode === 'offline' && saved.key) {
        const r = await verifyOfflineToken(saved.key);
        if (r.valid) return { isPro: true, source: 'file', ...r };
      } else if (saved.mode === 'creem' && saved.key) {
        return {
          isPro: true,
          valid: true,
          source: 'file',
          mode: 'creem',
          product: saved.product || 'Sweep Pro',
          plan: saved.plan || 'CREEM_PRO_LIFETIME'
        };
      }
    } catch {}
  }
  return { isPro: false };
}

export const UPGRADE_BANNER =
  '\n\n---\n💡 **Sweep MCP Free Tier** · Unlock **Sweep Pro ($19 one-time lifetime, 20% OFF code: `LAUNCH20`)** for multi-URL batch archiving, offline `./assets/` image bundles + ZIP export, and unlimited table rows:\n' +
  '👉 Global Instant Key: https://rowsweep.shop/mcp/  (or activate anytime via `sweep_activate_license`)';
