// Native-screen feed. No Deno globals or database credentials: testable with Node.
export const MAX_ITEMS = 5;
export const MAX_CONTENT_BYTES = 2048;
const encoder = new TextEncoder();

export async function tokenDigest(token) {
  const bytes = await crypto.subtle.digest('SHA-256', encoder.encode(token));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
}

function equalDigest(a, b) {
  if (!/^[a-f0-9]{64}$/.test(b)) return false;
  let diff = 0;
  for (let i = 0; i < 64; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function clipped(value, limit) {
  const clean = String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
  let result = '', bytes = 0;
  for (const char of clean) {
    const size = encoder.encode(char).length;
    if (bytes + size > limit) return { text: result, truncated: true };
    result += char;
    bytes += size;
  }
  return { text: result, truncated: false };
}

function standardTier(value) {
  return value == null || value === '' || String(value).toLowerCase() === 'standard';
}

export function compactRows(rows) {
  return rows.filter(row => standardTier(row.sensitivity_tier) && standardTier(row.metadata?.sensitivity_tier))
    .slice(0, MAX_ITEMS).map(row => {
      const content = String(row.content ?? '').trim();
      const clippedContent = clipped(content, MAX_CONTENT_BYTES);
      const firstLine = content.split('\n').find(line => line.trim()) || 'Untitled capture';
      const title = clipped(firstLine.replace(/^\s*#{1,6}\s+/, '').replace(/\s+/g, ' '), 160);
      const candidate = row.source_type || row.metadata?.source || row.metadata?.source_type;
      const source = typeof candidate === 'string' && candidate !== 'unknown' ? candidate : 'Source unknown';
      const date = new Date(row.created_at);
      const dateLabel = Number.isFinite(date.getTime())
        ? new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(date)
        : 'Time unknown';
      return {
        id: String(row.id),
        title: title.text + (title.truncated ? '…' : ''),
        text: clippedContent.text,
        truncated: clippedContent.truncated,
        source: clipped(source, 48).text,
        created_at: row.created_at ?? null,
        date_label: dateLabel,
      };
    });
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  } });
}

export async function handleDeviceFeed(req, { allowedTokenHashes, loadRows, now = () => new Date() }) {
  // No query-string credentials, dashboard key, publishable key, or JWT fallback.
  const token = req.headers.get('x-ob1-device-token') || '';
  if (!/^ob1d_[A-Za-z0-9_-]{43}$/.test(token)) return json({ error: 'Unauthorized' }, 401);
  const digest = await tokenDigest(token);
  let valid = false;
  for (const hash of allowedTokenHashes) valid = equalDigest(digest, hash) || valid;
  if (!valid) return json({ error: 'Unauthorized' }, 401);
  if (req.method !== 'GET') return json({ error: 'Read only' }, 405);
  // Caller-supplied filters, IDs, limits, and offsets cannot widen this feed.
  if (new URL(req.url).search) return json({ error: 'Query parameters are not supported' }, 400);
  try {
    const items = compactRows(await loadRows());
    return json({ version: 1, updated_at: now().toISOString(), count: items.length, items });
  } catch {
    return json({ error: 'Feed temporarily unavailable' }, 503);
  }
}
