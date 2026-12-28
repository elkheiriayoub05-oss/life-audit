// The website version: everything is kept on this phone, and the chat uses the person's own AI key, if they add one.
const DATA = 'life-audit-data', KEY = 'life-audit-key', SPENT = 'life-audit-spent', MODEL = 'claude-haiku-5-5', PRICE = [0.1, 0.5]; // US dollars per million tokens
const read = (k, none) => { try { return JSON.parse(localStorage.getItem(k)) ?? none; } catch { return none; } };
const subs = [];
const snap = c => ({ metadata: { fromCache: false }, docs: Object.entries(read(DATA, {})).filter(([p]) => p.startsWith(c + '/')).map(([p, d]) => ({ id: p.slice(c.length + 1), data: () => d })) });
const tell = c => { for (const s of subs) if (!c || s.c === c) s.f(snap(s.c)); };
async function put(path, v) {
  const all = read(DATA, {});
  if (v) all[path] = v; else delete all[path];
  try { localStorage.setItem(DATA, JSON.stringify(all)); } catch { throw { code: 'quota_exceeded' }; }
  tell(path.split('/')[0]);
}
addEventListener('storage', e => { if (e.key === DATA) tell(); });
const db = { collection: c => ({ limit: () => ({ onSnapshot: f => { subs.push({ c, f }); queueMicrotask(() => f(snap(c))); } }) }), doc: p => ({ set: v => put(p, v), delete: () => put(p, null) }) };

const month = () => new Date().toISOString().slice(0, 7);
function count(u) {
  const cost = ((u.input_tokens + (u.cache_creation_input_tokens || 0) * 1.25 + (u.cache_read_input_tokens || 0) * 0.1) * PRICE[0] + u.output_tokens * PRICE[1]) / 1e6, s = read(SPENT, {});
  try { localStorage.setItem(SPENT, JSON.stringify({ [month()]: (s[month()] || 0) + cost })); } catch { /* only a counter */ }
}
async function call(body, signal) {
  let r;
  try {
    r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-api-key': read(KEY, ''), 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }, body: JSON.stringify(body) });
  } catch { throw { code: signal.aborted ? 'cancelled' : 'offline' }; }
  const out = await r.json().catch(() => ({}));
  if (r.ok) return out;
  throw { code: r.status === 401 || r.status === 403 ? 'bad_key' : /credit balance/i.test(out.error?.message || '') ? 'no_credit' : r.status === 429 ? 'rate_limited' : 'service' };
}
async function sample(turns, { tools, signal, onText }) {
  const messages = turns.map(t => ({ ...t })), system = messages.shift().content;
  for (let step = 0; step < 8; step++) {
    const res = await call({ model: MODEL, max_tokens: 16000, system, messages, tools: tools.map(t => ({ name: t.name, description: t.description, input_schema: t.inputSchema })), cache_control: { type: 'ephemeral' }, output_config: { effort: 'medium' } }, signal);
    count(res.usage);
    if (res.stop_reason === 'refusal') throw { code: 'refused' };
    if (res.stop_reason !== 'tool_use') { const text = res.content.filter(b => b.type === 'text').map(b => b.text).join('\n'); onText({ text }); return { text, truncated: res.stop_reason === 'max_tokens' }; }
    const results = [];
    for (const b of res.content) if (b.type === 'tool_use') {
      const out = { type: 'tool_result', tool_use_id: b.id };
      try { const t = tools.find(x => x.name === b.name); if (!t) throw new Error('No such tool.'); out.content = String(await t.execute(b.input)); } catch (e) { out.content = e.message; out.is_error = true; }
      results.push(out);
    }
    messages.push({ role: 'assistant', content: res.content }, { role: 'user', content: results });
  }
  return { text: 'That took more steps than I allow in one go. What I did so far is saved; ask me to carry on.', truncated: false };
}
sample.limits = async () => ({ tools: { maxCount: 16 } });

window.claude = {
  use: async n => n === 'db' ? db : n === 'sample' && read(KEY, '') ? sample : null,
  local: { hasKey: () => !!read(KEY, ''), setKey: k => { if (k) localStorage.setItem(KEY, JSON.stringify(k)); else localStorage.removeItem(KEY); }, spent: () => read(SPENT, {})[month()] || 0 },
};
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
