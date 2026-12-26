// One Redis hash per game (party vs demo). Each player writes only their own
// field, so 30+ phones answering simultaneously never overwrite each other.
// Falls back to plain in-memory storage for local dev and unit tests.
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const key = (g) => `xmasquiz:${g}`;

async function redis(...cmd) {
  const res = await fetch(URL_, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd),
    signal: AbortSignal.timeout(5000),
  });
  const body = await res.json();
  if (!res.ok || body.error) throw new Error(`Redis: ${body.error || res.status}`);
  return body.result;
}

// Atomic hash update:
// op: { at?: phase stamp guard, nx?: field that must not exist, set?: {field: string}, del?: [field] }
const WRITE = `local o=cjson.decode(ARGV[1])
if o.at and (redis.call('HGET',KEYS[1],'at') or '')~=o.at then return 0 end
if o.nx and redis.call('HEXISTS',KEYS[1],o.nx)==1 then return 0 end
for _,f in ipairs(o.del or {}) do redis.call('HDEL',KEYS[1],f) end
for f,v in pairs(o.set or {}) do redis.call('HSET',KEYS[1],f,v) end
return redis.call('HINCRBY',KEYS[1],'rev',1)`;

const mem = new Map();
const hash = (g) => mem.get(key(g)) ?? mem.set(key(g), {}).get(key(g));

const local = {
  read: async (g) => ({ ...hash(g) }),
  write: async (g, o) => {
    const h = hash(g);
    if (o.at && (h.at ?? '') !== o.at) return 0;
    if (o.nx && o.nx in h) return 0;
    for (const f of o.del ?? []) delete h[f];
    Object.assign(h, o.set);
    return (h.rev = Number(h.rev ?? 0) + 1);
  },
  hit: async (k) => {
    const n = (mem.get(k) ?? 0) + 1;
    mem.set(k, n);
    return n;
  },
};

const remote = {
  read: async (g) => {
    const flat = (await redis('HGETALL', key(g))) ?? [];
    if (!Array.isArray(flat)) return flat;
    const h = {};
    for (let i = 0; i < flat.length; i += 2) h[flat[i]] = flat[i + 1];
    return h;
  },
  write: (g, o) => redis('EVAL', WRITE, 1, key(g), JSON.stringify(o)),
  hit: (k, ttl) =>
    redis(
      'EVAL',
      "local n=redis.call('INCR',KEYS[1]) if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end return n",
      1,
      k,
      ttl,
    ),
};

const db = () => {
  if (URL_) return remote;
  if (process.env.VERCEL) throw new Error('Redis is not configured');
  return local;
};

export const read = (g) => db().read(g);
export const write = (g, op) => db().write(g, op);
export const hit = (k, ttl) => db().hit(`xmasquiz:${k}`, ttl);
export const resetLocal = () => { mem.clear(); };
