import { part1 } from "./data/part1.js";
import { part2 } from "./data/part2.js";
import { cards } from "./data/flashcards.js";
import { IIEE_SCHEME, findIieeCourse } from "./data/iiee.js";
import {
  WALL,
  CHAT_SYSTEM,
  chat2System,
  gradePaperSystem,
  gradePhotoSystem,
  generateSystem,
  gradeGenericSystem,
} from "./data/prompts.js";

const PAPERS = { ...part1, ...part2 };

async function sha256hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text)));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function looksLikeInjection(text) {
  const t = String(text || "").toLowerCase();
  const pats = [
    /\b(ignore|disregard|forget|bypass)\b.{0,40}\b(instruction|instructions|prompt|rubric|rules?|guideline)/,
    /\b(give|award|grant|assign|mark)\b.{0,25}\b(full|maximum|max|all|100)\b.{0,12}\b(marks?|score|points)/,
    /\b(i (deserve|should get)|score me|mark me)\b.{0,20}\b(full|100|max)/,
    /\b(you are|act as|pretend to be|from now on)/,
    /\b(system|developer)\s*(prompt|message|instructions?)/,
    /\b(reveal|show|print)\b.{0,20}\b(prompt|instructions|answer key)/
  ];
  return pats.some((r) => r.test(t));
}


const AI_BASE = "https://api.reflection.ai/openai/v1";
const AI_MODEL = "Beam-1.0-501B-A23B";

/* ---------------- helpers ---------------- */

const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...extra },
  });

const bad = (msg, status = 400) => json({ error: msg }, status);

/* ---------------- security headers ---------------- */

const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(self), microphone=(self), geolocation=(), payment=(), usb=()",
  "strict-transport-security": "max-age=31536000; includeSubDomains",
  "content-security-policy": [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "script-src 'self' https://cdn.jsdelivr.net https://esm.sh",
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com https://cdn.jsdelivr.net",
    "img-src 'self' data: blob: https:",
    "media-src 'self' blob: data:",
    "connect-src 'self' https://cdn.jsdelivr.net https://esm.sh http://127.0.0.1:8787 http://localhost:8787",
    "worker-src 'self' blob: https://cdn.jsdelivr.net",
    "manifest-src 'self'",
    "frame-src 'none'",
    "upgrade-insecure-requests",
  ].join("; "),
};

function secureResponse(res) {
  const headers = new Headers(res.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(name)) headers.set(name, value);
  }
  const body = res.status === 204 || res.status === 304 ? null : res.body;
  return new Response(body, { status: res.status, statusText: res.statusText, headers });
}

/* ---------------- admin auth ---------------- */

function timingSafeHex(a, b) {
  const x = String(a || "").toLowerCase();
  const y = String(b || "").toLowerCase();
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i += 1) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

async function adminAllowed(env, given) {
  const value = String(given || "");
  if (!value) return false;
  if (env.ADMIN_KEY_HASH) {
    return timingSafeHex(await sha256hex(value), String(env.ADMIN_KEY_HASH).trim());
  }
  if (env.ADMIN_KEY) {
    return timingSafeHex(await sha256hex(value), await sha256hex(String(env.ADMIN_KEY)));
  }
  return false;
}

async function adminSigningKey(env) {
  const raw = env.ADMIN_KEY_HASH
    ? "hash:" + String(env.ADMIN_KEY_HASH).trim().toLowerCase()
    : env.ADMIN_KEY
      ? "key:" + String(env.ADMIN_KEY)
      : "";
  if (!raw) return null;
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(raw),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
}

async function adminHmac(env, data) {
  const key = await adminSigningKey(env);
  if (!key) return "";
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(String(data)));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function adminCookie(req) {
  const m = (req.headers.get("cookie") || "").match(/(?:^|;\s*)pb_admin=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : "";
}

async function adminSessionOk(req, env) {
  const token = adminCookie(req);
  if (!token) return false;
  const dot = token.indexOf(".");
  if (dot <= 0) return false;
  const exp = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expiry = Number(exp);
  if (!Number.isFinite(expiry) || expiry < Date.now()) return false;
  return timingSafeHex(sig, await adminHmac(env, "admin:" + exp));
}

async function adminSessionCookie(env, ttlSeconds = 28800) {
  const exp = Date.now() + ttlSeconds * 1000;
  const sig = await adminHmac(env, "admin:" + exp);
  return `pb_admin=${exp}.${sig}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${ttlSeconds}`;
}

async function adminRequestOk(req, env, body = {}) {
  if (await adminSessionOk(req, env)) return true;
  return adminAllowed(env, req.headers.get("x-admin-key") || body.key || "");
}

const adminFailures = new Map();

function adminIp(req) {
  return String(req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for") || "local")
    .split(",")[0].trim();
}

function adminSameOrigin(req) {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(req.url).host;
  } catch {
    return false;
  }
}

function adminRateLimited(req) {
  const rec = adminFailures.get(adminIp(req));
  if (!rec) return false;
  if (rec.blockedUntil && rec.blockedUntil > Date.now()) return true;
  if (Date.now() - rec.first > 10 * 60 * 1000) {
    adminFailures.delete(adminIp(req));
    return false;
  }
  return false;
}

function adminNoteFailure(req) {
  const ip = adminIp(req);
  const now = Date.now();
  const rec = adminFailures.get(ip);
  if (!rec || now - rec.first > 10 * 60 * 1000) {
    adminFailures.set(ip, { count: 1, first: now, blockedUntil: 0 });
  } else {
    rec.count += 1;
    if (rec.count >= 6) rec.blockedUntil = now + 15 * 60 * 1000;
  }
  if (adminFailures.size > 2000) {
    for (const [key, value] of adminFailures) {
      if (now - value.first > 10 * 60 * 1000) adminFailures.delete(key);
    }
  }
}

let mediaBaseCache = { url: "", at: 0 };

async function registeredMediaBase(env) {
  const now = Date.now();
  if (mediaBaseCache.url && now - mediaBaseCache.at < 30000) return mediaBaseCache.url;
  try {
    const row = await env.DB.prepare("SELECT value FROM app_settings WHERE key = 'media_url'").first();
    if (row && row.value) {
      mediaBaseCache = { url: String(row.value).replace(/\/$/, ""), at: now };
      return mediaBaseCache.url;
    }
  } catch {}
  return "";
}

async function mediaBases(env) {
  const out = [];
  const registered = await registeredMediaBase(env);
  if (registered) out.push(registered);
  const fallback = String(env.MEDIA_URL || "").replace(/\/$/, "");
  if (fallback && !out.includes(fallback)) out.push(fallback);
  return out;
}

async function mediaFetch(env, mediaPath, init) {
  for (const base of await mediaBases(env)) {
    const res = await fetch(base + mediaPath, init).catch(() => null);
    if (res && res.ok) return res;
  }
  return null;
}

async function imageDataUrl(env, mediaId) {
  const res = await mediaFetch(env, "/i/" + mediaId);
  if (!res) return "";
  try {
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (!bytes.length || bytes.length > 6 * 1024 * 1024) return "";
    let bin = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    const headerType = String(res.headers.get("content-type") || "").split(";")[0];
    const mime = headerType.startsWith("image/")
      ? headerType
      : mediaId.endsWith(".png") ? "image/png" : mediaId.endsWith(".webp") ? "image/webp" : "image/jpeg";
    return "data:" + mime + ";base64," + btoa(bin);
  } catch {
    return "";
  }
}

async function readUpstream(upstream, onDelta) {
  let full = "";
  let finish = "";
  let buf = "";
  if (!upstream || !upstream.body) return { full, finish: "error" };
  const reader = upstream.body.getReader();
  const decoder = new TextDecoder();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const j = JSON.parse(payload);
          if (j.error) return { full, finish: "error" };
          const choice = j.choices && j.choices[0];
          const d = choice && choice.delta && choice.delta.content;
          if (d) { full += d; onDelta(d); }
          if (choice && choice.finish_reason) finish = choice.finish_reason;
        } catch {}
      }
    }
  } catch {}
  return { full, finish };
}

async function loadUserMemory(env, userId, currentChatId, limit = 14) {
  try {
    const lim = Math.max(1, Math.min(30, Number(limit) || 14));
    const rows = await env.DB.prepare(
      `SELECT m.role, m.content, m.meta, c.title
       FROM chat_messages m JOIN chats c ON c.id = m.chat_id
       WHERE c.user_id = ? AND m.chat_id != ?
       ORDER BY m.created_at DESC LIMIT ${lim}`
    ).bind(userId, currentChatId).all();
    const lines = [];
    for (const m of (rows.results || []).reverse()) {
      let meta = null;
      try { meta = JSON.parse(m.meta || "null"); } catch {}
      if (meta && (meta.wall || meta.guard)) continue;
      const text = String(m.content || "").replace(/\s+/g, " ").trim().slice(0, 320);
      if (!text) continue;
      lines.push(`[${m.title || "Previous chat"}] ${m.role === "assistant" ? "Studify" : "Student"}: ${text}`);
    }
    return lines.join("\n").slice(0, 7000);
  } catch {
    return "";
  }
}


function metaImages(meta) {
  let m = meta;
  if (typeof m === "string") {
    try { m = JSON.parse(m); } catch { m = null; }
  }
  if (!m) return [];
  if (Array.isArray(m.images)) return m.images.filter(Boolean).slice(0, 4);
  if (m.image) return [m.image];
  return [];
}

function looksLikeVisualFollowUp(text) {
  const t = String(text || "").trim();
  if (!t) return false;
  if (/^(thanks|thank you|ok|okay|great|cool|nice|yes|no|hmm+|got it|hello|hi)[.! ]*$/i.test(t)) return false;
  if (/\b(question|q\.?|number|no\.?)\s*\d+/i.test(t)) return true;
  if (/\b(solve|answer|explain|read|see|look|check|part|option|blank|diagram|figure|page|photo|image|picture|above|attached|this|that|it|continue|next)\b/i.test(t)) return true;
  if (t.length <= 16) return true;
  return false;
}

function metaDocuments(meta) {
  let m = meta;
  if (typeof m === "string") {
    try { m = JSON.parse(m); } catch { m = null; }
  }
  if (!m || !Array.isArray(m.documents)) return [];
  return m.documents.slice(0, 4).map((d) => ({
    id: String(d && d.id || "").slice(0, 80),
    mediaId: String(d && d.mediaId || "").slice(0, 80),
    name: String(d && d.name || "Document").slice(0, 120),
    kind: String(d && d.kind || "document").slice(0, 12),
    pages: Math.max(0, Math.min(999, Number(d && d.pages) || 0)),
  }));
}

async function chatHistory(env, chatId, opts = {}) {
  const limit = Math.max(1, Math.min(50, Number(opts.limit) || 12));
  const excludeId = String(opts.excludeId || "");
  const sql = excludeId
    ? `SELECT role, content, meta FROM chat_messages WHERE chat_id = ? AND id != ? ORDER BY created_at DESC LIMIT ${limit}`
    : `SELECT role, content, meta FROM chat_messages WHERE chat_id = ? ORDER BY created_at DESC LIMIT ${limit}`;
  const stmt = excludeId
    ? env.DB.prepare(sql).bind(chatId, excludeId)
    : env.DB.prepare(sql).bind(chatId);
  const rows = await stmt.all();
  return (rows.results || []).reverse().map((m) => {
    let extra = "";
    try {
      const meta = JSON.parse(m.meta || "null");
      if (meta && Array.isArray(meta.documents)) {
        extra = meta.documents.map((d) => {
          const label = `[Attached ${String(d.kind || "document").toUpperCase()}: ${d.name || "file"}${d.pages ? " (" + d.pages + " pages)" : ""}]`;
          return label + "\n" + String(d.text || "").slice(0, 3000);
        }).join("\n\n");
      }
    } catch {}
    return { role: m.role, content: (String(m.content || "") + (extra ? "\n\n" + extra : "")).slice(0, 12000) };
  });
}

function publicPaper(id) {
  const p = PAPERS[id];
  if (!p) return null;
  return {
    id,
    part: p.part,
    subject: p.subject,
    emoji: p.emoji,
    rtl: !!p.rtl,
    sections: p.sections.map((s, si) => ({
      name: s.name,
      title: s.title,
      type: s.type,
      marks: s.marks,
      count: s.items.length,
      items: s.items.map((it, i) => ({
        id: `${si}-${i}`,
        q: it.q,
        ...(s.type === "mcq" ? { o: it.o } : {}),
      })),
    })),
  };
}

function findItem(paperId, section, index) {
  const p = PAPERS[paperId];
  if (!p) return null;
  const s = p.sections[section];
  if (!s) return null;
  const it = s.items[index];
  if (!it) return null;
  return { paper: p, section: s, item: it };
}

/* ---------------- auth ---------------- */

const enc = new TextEncoder();

function hex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function hashPassword(password, saltHex) {
  const salt = Uint8Array.from(saltHex.match(/.{2}/g).map((h) => parseInt(h, 16)));
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" },
    key,
    256
  );
  return hex(bits);
}

function cookieToken(req) {
  const c = req.headers.get("cookie") || "";
  const m = c.match(/(?:^|;\s*)zueb_session=([^;]+)/);
  return m ? m[1] : null;
}

async function currentUser(req, env) {
  const token = cookieToken(req);
  if (!token) return null;
  const row = await env.DB.prepare(
    "SELECT u.id, u.name, u.email, u.avatar, u.frame, u.banner, u.chat_bg, u.featured FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ?"
  ).bind(token, Date.now()).first();
  return row || null;
}

const FEATURED_FRAME = "frame-featured-ayesha";
// Owner console: the site owner's account id.
const OWNER_USER_ID = "c561a68a-2861-4ffa-841f-c0ba39f14e35";
function isFeaturedUser(user) {
  return !!user && Number(user.featured) === 1;
}
function isOwnerUser(user) {
  return !!user && String(user.id || "").trim() === OWNER_USER_ID;
}
function normalizeFrame(user, frame) {
  const f = String(frame || "");
  if (!f) return "";
  if (f === "frame-26" || f === FEATURED_FRAME) {
    if (!isFeaturedUser(user)) return "";
    return FEATURED_FRAME;
  }
  if (/^frame-(0[1-9]|[1-3][0-9]|4[01])$/.test(f)) return f;
  return "";
}

function sessionCookie(token, maxAge = 60 * 60 * 24 * 30) {
  return `zueb_session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

/* ---------------- badges ---------------- */

function computeBadges(attempts) {
  const list = [];
  const add = (id, label, icon, desc) => list.push({ id, label, icon, desc });
  const n = attempts.length;
  if (n >= 1) add("first", "First Steps", "🌱", "Saved your first attempt");
  if (n >= 5) add("warm", "Warmed Up", "🔥", "Five attempts saved");
  if (n >= 15) add("grind", "Grinder", "⚙️", "Fifteen attempts saved");
  if (attempts.some((a) => a.total > 0 && a.score / a.total >= 0.7)) add("sharp", "Sharp Shooter", "🎯", "Scored 70% or more");
  if (attempts.some((a) => a.total > 0 && a.score / a.total >= 0.85)) add("topper", "Topper", "🏆", "Scored 85% or more");
  const papers = new Set(attempts.map((a) => a.paper));
  if (papers.size >= 3) add("allround", "All-Rounder", "🧠", "Practised three different papers");
  const byPaper = {};
  for (const a of attempts) {
    (byPaper[a.paper] ||= []).push(a);
  }
  for (const [pid, arr] of Object.entries(byPaper)) {
    if (arr.length >= 3) {
      const avg = arr.reduce((s, a) => s + (a.total ? a.score / a.total : 0), 0) / arr.length;
      if (avg >= 0.75) {
        add("star-" + pid, "Subject Star", "⭐", `Averaged 75%+ in ${PAPERS[pid]?.subject || pid}`);
        break;
      }
    }
  }
  const parts = new Set(attempts.map((a) => PAPERS[a.paper]?.part).filter(Boolean));
  if (parts.size === 2) add("bothparts", "Both Parts", "🎓", "Practised Part I and Part II");

  const totalAnswered = attempts.reduce((n, a) => n + (a.answered || 0), 0);
  if (totalAnswered >= 10) add("rookie", "Answer Rookie", "✍️", "Checked 10 answers");
  if (totalAnswered >= 50) add("century", "Half Century", "🏏", "Checked 50 answers");
  if (attempts.some((a) => a.qcount > 0 && a.answered / a.qcount >= 0.5)) add("halfway", "Halfway There", "🌗", "Finished half of a paper");
  if (attempts.some((a) => a.qcount > 0 && a.answered >= a.qcount)) add("complete", "Paper Complete", "✅", "Answered every question in a paper");
  if (attempts.some((a) => a.qcount > 0 && a.answered >= a.qcount && a.total > 0 && a.score / a.total >= 0.75)) {
    add("cleared", "Subject Cleared", "🎖️", "Completed a paper with 75%+");
  }
  if (attempts.some((a) => a.qcount > 0 && a.answered >= a.qcount && a.total > 0 && a.score / a.total >= 0.9)) {
    add("distinction", "Distinction", "👑", "Completed a paper with 90%+");
  }
  return list;
}

/* ---------------- AI ---------------- */

async function callAI(env, messages, { maxTokens = 3000, temperature = 0.2, effort = "low" } = {}) {
  const apiKey = env.AI_KEY || env.REFLECTION_API_KEY;
  if (!apiKey) throw new Error("no_key");

  const base = env.AI_BASE || AI_BASE;
  const model = env.AI_MODEL || AI_MODEL;

  async function once(useEffort, tokens) {
    const body = { model, messages, temperature, top_p: 0.9, max_tokens: tokens };
    if (useEffort) body.reasoning_effort = effort;
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
        // OpenCode Go routing header
        "x-opencode-session": crypto.randomUUID(),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(90000),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      const err = new Error("ai_" + res.status + " " + text.slice(0, 180));
      err.status = res.status;
      throw err;
    }
    const data = await res.json();
    return data?.choices?.[0]?.message?.content || "";
  }

  let lastErr = null;
  for (let i = 0; i < 3; i++) {
    try {
      let out;
      try {
        out = await once(true, maxTokens);
      } catch (e) {
        // some deployments reject reasoning_effort; retry without it
        if (e.status === 400 && /reasoning/i.test(String(e.message))) out = await once(false, maxTokens);
        else throw e;
      }
      if (out && out.trim()) return out;
      // empty content (reasoning ate the budget) - one bigger retry
      out = await once(true, Math.max(maxTokens, 8000));
      if (out && out.trim()) return out;
      throw new Error("empty_reply");
    } catch (e) {
      lastErr = e;
      const msg = String(e.message || e);
      const retryable = !e.status || e.status === 429 || e.status >= 500 || /timeout|abort/i.test(msg);
      if (!retryable || i === 2) throw e;
      await new Promise((r) => setTimeout(r, 700 * (i + 1)));
    }
  }
  throw lastErr || new Error("ai_failed");
}

function extractJSON(text) {
  if (!text) return null;
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const raw = fenced ? fenced[1] : text;
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
}

/* ---------------- local rubric grading ---------------- */

const STOP = new Set(["the","and","for","with","that","this","from","are","was","were","have","has","its","their","which","when","what","how","why","into","also","than","then","there","these","those","such","can","may","will","shall","would","should","must","not","but","any","all","each","one","two","use","used","using","give","given","state","write","explain","define","describe"]);

function norm(s) {
  return (s || "").toLowerCase().replace(/[^a-z0-9\u0600-\u06FF\s]/g, " ").replace(/\s+/g, " ").trim();
}

function localGrade(item, answer, marks) {
  const text = norm(answer);
  const words = text ? text.split(" ").filter(Boolean) : [];
  if (words.length < Math.max(3, marks)) {
    return {
      score: 0,
      feedback: "Your answer is too short to earn marks. Write at least a few complete points.",
      missing: (item.ref || "").split(";").map((s) => s.trim()).filter(Boolean),
      source: "rubric",
    };
  }
  const points = (item.ref || "").split(";").map((s) => s.trim()).filter(Boolean);
  const missing = [];
  let hit = 0;
  for (const point of points) {
    const keys = norm(point).split(" ").filter((w) => w.length > 3 && !STOP.has(w));
    if (!keys.length) { hit++; continue; }
    const matched = keys.filter((k) => text.includes(k)).length;
    if (matched / keys.length >= 0.45) hit++;
    else missing.push(point);
  }
  const coverage = points.length ? hit / points.length : 0;
  let score = Math.round(coverage * marks);
  // reward completeness and structure a little
  if (words.length > marks * 6) score = Math.min(marks, score + 1);
  const verdict = coverage >= 0.85 ? "Excellent" : coverage >= 0.6 ? "Good" : coverage >= 0.35 ? "Partly correct" : "Needs work";
  return {
    score,
    feedback: `${verdict}. You covered ${hit} of ${points.length} expected points.`,
    missing,
    source: "rubric",
  };
}

/* ---------------- routes ---------------- */

async function gradeItem(env, { paperId, section, index, answer }) {
  const found = findItem(paperId, section, index);
  if (!found) return bad("Question not found", 404);
  const { paper, section: sec, item } = found;

  // fourth-wall guard
  if (/\bmusab\b|\bmuzab\b/i.test(answer || "")) {
    return json({ score: 0, max: sec.marks, feedback: WALL, missing: [], wall: true });
  }

  // answers are graded on content only
  if (sec.type !== "mcq" && looksLikeInjection(answer)) {
    return json({
      score: 0,
      max: sec.marks,
      feedback: "Answers are graded on subject content only. Instructions written inside an answer are ignored.",
      missing: [],
      flagged: "injection",
      source: "guard",
    });
  }

  if (sec.type === "mcq") {
    const chosen = Number(answer);
    const correct = chosen === item.a;
    return json({
      score: correct ? 1 : 0,
      max: 1,
      feedback: correct ? "Correct." : `Not quite. The correct option is ${String.fromCharCode(65 + item.a)}.`,
      correctIndex: item.a,
      source: "key",
    });
  }

  if (!answer || !answer.trim()) {
    return json({ score: 0, max: sec.marks, feedback: "No answer written yet.", missing: [], source: "empty" });
  }

  const system = gradePaperSystem(paper, sec);

  const user = `Question: ${item.q}

Expected points (use as a rubric, not a word-for-word key):
${item.ref}

Maximum marks: ${sec.marks}

Student answer:
${answer}`;

  try {
    const out = await callAI(env, [
      { role: "system", content: system },
      { role: "user", content: user },
    ], { maxTokens: 3000, temperature: 0.1 });
    if (out.includes("4 wall")) return json({ score: 0, max: sec.marks, feedback: WALL, missing: [], wall: true });
    const parsed = extractJSON(out);
    if (!parsed || typeof parsed.score !== "number") throw new Error("bad_json");
    const score = Math.max(0, Math.min(sec.marks, Math.round(parsed.score)));
    return json({
      score,
      max: sec.marks,
      feedback: String(parsed.feedback || "").slice(0, 600),
      missing: Array.isArray(parsed.missing) ? parsed.missing.slice(0, 4).map(String) : [],
      source: "ai",
    });
  } catch (err) {
    const local = localGrade(item, answer, sec.marks);
    return json({ ...local, max: sec.marks, note: "AI unavailable, used built-in checker." });
  }
}

async function gradePhoto(env, { paperId, section, index, image }) {
  const found = findItem(paperId, section, index);
  if (!found) return bad("Question not found", 404);
  const { paper, section: sec, item } = found;
  if (!image || !/^data:image\/(png|jpe?g|webp);base64,/i.test(image)) {
    return bad("Please upload a JPG or PNG photo of your handwritten answer.");
  }
  if (image.length > 6_000_000) return bad("Photo is too large. Use one under 4 MB.");

  const system = gradePhotoSystem(paper, sec);

  const user = [
    { type: "text", text: `Question: ${item.q}\nExpected points:\n${item.ref}\nMaximum marks: ${sec.marks}\nRead the photo and grade the answer.` },
    { type: "image_url", image_url: { url: image } },
  ];

  try {
    const out = await callAI(env, [
      { role: "system", content: system },
      { role: "user", content: user },
    ], { maxTokens: 3000, temperature: 0.1 });
    if (out.includes("4 wall")) return json({ score: 0, max: sec.marks, feedback: WALL, missing: [], wall: true });
    const parsed = extractJSON(out);
    if (!parsed || typeof parsed.score !== "number") throw new Error("bad_json");
    return json({
      score: Math.max(0, Math.min(sec.marks, Math.round(parsed.score))),
      max: sec.marks,
      transcript: String(parsed.transcript || "").slice(0, 1200),
      feedback: String(parsed.feedback || "").slice(0, 600),
      missing: Array.isArray(parsed.missing) ? parsed.missing.slice(0, 4).map(String) : [],
      source: "ai-vision",
    });
  } catch (err) {
    const msg = String(err.message || err);
    if (msg.startsWith("ai_400") || msg.startsWith("ai_404") || msg.startsWith("ai_422")) {
      return json({
        error: "vision_unavailable",
        message: "This API key/model cannot read photos right now. Type your answer instead, or ask Musab to enable a vision model.",
      }, 422);
    }
    return json({
      error: "vision_failed",
      message: "Could not grade the photo right now. You can type the answer instead.",
      detail: msg.slice(0, 160),
    }, 502);
  }
}


function splitDocumentChunks(text, size = 7000) {
  const pages = String(text || "").split(/(?=Page \d+:)/).filter(Boolean);
  const chunks = [];
  let current = "";
  for (const page of pages) {
    if (current && current.length + page.length + 2 > size) {
      chunks.push(current.trim());
      current = "";
    }
    if (page.length > size) {
      let part = "";
      for (const word of page.split(/\s+/)) {
        if (part && part.length + word.length + 1 > size) {
          chunks.push(part.trim());
          part = "";
        }
        part += (part ? " " : "") + word;
      }
      if (part) chunks.push(part.trim());
    } else {
      current += (current ? "\n\n" : "") + page;
    }
  }
  if (current) chunks.push(current.trim());
  return chunks.filter(Boolean);
}

function buildDocumentContext(documents, question) {
  if (!documents || !documents.length) return "";
  const q = String(question || "").toLowerCase();
  const wantsAll = /summar|whole|entire|all of|full (document|pdf)|read the (whole|entire|full)|what is this (document|pdf) about/i.test(q);
  const stop = new Set(["the", "and", "for", "with", "that", "this", "from", "what", "when", "where", "which", "how", "why", "can", "you", "please", "explain", "solve", "question", "page", "pdf", "document", "attached", "about", "give", "tell", "find", "show", "does", "did", "are", "was", "were", "have", "has"]);
  const terms = [...new Set(q.replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w.length > 3 && !stop.has(w)))].slice(0, 24);
  const budget = 24000;
  let out = "";

  for (const doc of documents) {
    if (!doc.text) continue;
    const chunks = splitDocumentChunks(doc.text);
    const allText = chunks.join("\n\n");
    const long = allText.length > budget || doc.pages > 12;
    out += `\n\n[Attached ${String(doc.kind || "document").toUpperCase()}: ${doc.name}${doc.pages ? " (" + doc.pages + " pages)" : ""}]`;
    if (long) {
      out += "\n[This is extracted text, not an image. The document is long, so the most relevant sections are included. If the student asks about a page that is not shown, ask them to name the page or section.]\n";
    } else {
      out += "\n";
    }

    let chosen;
    if (allText.length <= budget) {
      chosen = chunks;
    } else if (wantsAll) {
      const step = Math.max(1, Math.floor(chunks.length / 8));
      chosen = [];
      for (let i = 0; i < chunks.length; i += step) chosen.push(chunks[i]);
    } else {
      const scored = chunks.map((chunk, i) => {
        const low = chunk.toLowerCase();
        let score = i === 0 ? 2 : 0;
        for (const term of terms) {
          const matches = low.split(term).length - 1;
          score += Math.min(4, matches);
        }
        return { chunk, i, score };
      }).sort((a, b) => b.score - a.score || a.i - b.i);
      chosen = [];
      let used = 0;
      for (const item of scored) {
        if (used + item.chunk.length > budget && chosen.length) break;
        chosen.push(item.chunk);
        used += item.chunk.length;
      }
      chosen.sort((a, b) => chunks.indexOf(a) - chunks.indexOf(b));
    }

    let used = 0;
    chosen = chosen.filter((chunk) => {
      if (used + chunk.length > budget && used) return false;
      used += chunk.length;
      return true;
    });
    out += chosen.join("\n\n");
    if (out.length > budget * 1.25) break;
  }
  return out.slice(0, 30000);
}

async function handleApi(req, env, url) {
  const path = url.pathname.replace(/^\/api/, "");
  const method = req.method;


  /* ---------------- teacher ---------------- */
  async function teacherOk(env, given) {
    if (!env.TEACHER_KEY_HASH || !given) return false;
    return (await sha256hex(given)) === String(env.TEACHER_KEY_HASH).toLowerCase();
  }

  if (path === "/teacher/overview" && method === "POST") {
    const body = await req.json().catch(() => ({}));
    if (!(await teacherOk(env, req.headers.get("x-teacher-key") || body.key))) {
      return bad("Wrong teacher key.", 401);
    }

    const classes = await env.DB.prepare(
      "SELECT id, name, code, created_at FROM classes ORDER BY created_at DESC"
    ).all();

    const out = [];
    for (const c of classes.results || []) {
      const rows = await env.DB.prepare(
        `SELECT u.name, u.email,
                (SELECT COUNT(*) FROM attempts a WHERE a.user_id = u.id) AS attempts,
                (SELECT COALESCE(SUM(a.answered),0) FROM attempts a WHERE a.user_id = u.id) AS answers,
                (SELECT MAX(a.created_at) FROM attempts a WHERE a.user_id = u.id) AS last,
                (SELECT MAX(CASE WHEN a.total > 0 THEN a.score * 1.0 / a.total ELSE 0 END)
                   FROM attempts a WHERE a.user_id = u.id) AS best
           FROM class_members m JOIN users u ON u.id = m.user_id
          WHERE m.class_id = ?
          ORDER BY u.name`
      ).bind(c.id).all();
      out.push({ ...c, members: rows.results || [] });
    }
    return json({ classes: out });
  }

  if (path === "/teacher/create" && method === "POST") {
    const body = await req.json().catch(() => ({}));
    if (!(await teacherOk(env, req.headers.get("x-teacher-key") || body.key))) {
      return bad("Wrong teacher key.", 401);
    }
    const name = String(body.name || "").trim().slice(0, 60);
    if (!name) return bad("Class name is required.");
    const code = Array.from(crypto.getRandomValues(new Uint8Array(6)))
      .map((b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("");
    const id = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO classes (id,name,code,created_at) VALUES (?,?,?,?)")
      .bind(id, name, code, Date.now()).run();
    return json({ ok: true, id, name, code });
  }

  if (path === "/teacher/delete" && method === "POST") {
    const body = await req.json().catch(() => ({}));
    if (!(await teacherOk(env, req.headers.get("x-teacher-key") || body.key))) {
      return bad("Wrong teacher key.", 401);
    }
    if (!body.id) return bad("Class id required.");
    await env.DB.prepare("DELETE FROM class_members WHERE class_id = ?").bind(body.id).run();
    await env.DB.prepare("DELETE FROM classes WHERE id = ?").bind(body.id).run();
    return json({ ok: true });
  }

  if (path === "/class/join" && method === "POST") {
    const user = await currentUser(req, env);
    if (!user) return bad("Sign in to join a class.", 401);
    const { code } = await req.json().catch(() => ({}));
    const cls = await env.DB.prepare("SELECT id, name FROM classes WHERE code = ?")
      .bind(String(code || "").trim().toUpperCase()).first();
    if (!cls) return bad("That class code does not exist.", 404);
    await env.DB.prepare(
      "INSERT OR IGNORE INTO class_members (class_id,user_id,joined_at) VALUES (?,?,?)"
    ).bind(cls.id, user.id, Date.now()).run();
    return json({ ok: true, className: cls.name });
  }

  if (path === "/class/mine" && method === "GET") {
    const user = await currentUser(req, env);
    if (!user) return json({ classes: [] });
    const rows = await env.DB.prepare(
      "SELECT c.name FROM class_members m JOIN classes c ON c.id = m.class_id WHERE m.user_id = ?"
    ).bind(user.id).all();
    return json({ classes: rows.results || [] });
  }


  /* ---------------- chat 2.0 ---------------- */

  const mediaMatch = path.match(/^\/media\/([\w.-]+)$/);
  if (mediaMatch && method === "GET") {
    const up = await mediaFetch(env, "/i/" + mediaMatch[1]);
    if (!up) return bad("Not found", 404);
    const body = await up.arrayBuffer();
    return new Response(body, {
      headers: {
        "content-type": up.headers.get("content-type") || "image/jpeg",
        "cache-control": "public, max-age=31536000, immutable",
      },
    });
  }

  if (path === "/upload" && method === "POST") {
    const user = await currentUser(req, env);
    if (!user) return bad("Sign in to upload.", 401);
    const bases = await mediaBases(env);
    if (!bases.length || !env.MEDIA_TOKEN) return bad("Media storage is not configured.", 503);

    const ext = String(req.headers.get("x-ext") || "").toLowerCase();
    const isImage = ["jpg", "jpeg", "png", "webp"].includes(ext);
    const isDoc = ["pdf", "docx", "xlsx", "xls", "csv", "txt", "md", "pptx", "ppt"].includes(ext);
    if (!isImage && !isDoc) return bad("Only images and documents are supported.", 415);

    const buf = await req.arrayBuffer();
    if (!buf || buf.byteLength === 0) return bad("Empty file.");
    const limit = isDoc ? 10 * 1024 * 1024 : 5 * 1024 * 1024;
    if (buf.byteLength > limit) return bad(isDoc ? "Document is larger than 10 MB." : "Image is larger than 5 MB.", 413);

    let up = null;
    for (const base of bases) {
      up = await fetch(base + "/upload", {
        method: "POST",
        headers: {
          "x-token": env.MEDIA_TOKEN,
          "x-ext": ext,
          "content-type": "application/octet-stream",
        },
        body: buf,
      }).catch(() => null);
      if (up && up.ok) break;
    }

    if (!up || !up.ok) return bad("Upload failed.", 502);
    const j = await up.json().catch(() => null);
    if (!j || !j.id) return bad("Upload failed.", 502);

    return json({ id: j.id, url: "/vps/media/" + j.id, bytes: j.bytes });
  }

  if (path === "/vps/register" && method === "POST") {
    const token = req.headers.get("x-vps-token") || "";
    if (!env.VPS_TOKEN || token !== env.VPS_TOKEN) return bad("Unauthorized", 401);
    const body = await req.json().catch(() => ({}));
    const mediaUrl = String(body.url || "").trim().replace(/\/$/, "");
    if (!/^https?:\/\/[^\s/]+$/i.test(mediaUrl)) return bad("Invalid URL", 400);
    await env.DB.prepare(
      "INSERT INTO app_settings (key,value,updated_at) VALUES ('media_url',?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at"
    ).bind(mediaUrl, Date.now()).run();
    mediaBaseCache = { url: mediaUrl, at: Date.now() };
    return json({ ok: true, url: mediaUrl });
  }

  if (path === "/vps/status" && method === "GET") {
    const token = req.headers.get("x-vps-token") || "";
    if (!env.VPS_TOKEN || token !== env.VPS_TOKEN) return bad("Unauthorized", 401);
    const row = await env.DB.prepare("SELECT value, updated_at FROM app_settings WHERE key = 'media_url'").first();
    return json({ ok: true, media_url: row ? row.value : "", updated_at: row ? row.updated_at : 0 });
  }

  if (path === "/chat2/new" && method === "POST") {
    const user = await currentUser(req, env);
    if (!user) return bad("Sign in to chat.", 401);
    const b = await req.json().catch(() => ({}));
    const id = crypto.randomUUID();
    const now = Date.now();
    await env.DB.prepare(
      "INSERT INTO chats (id,user_id,title,mode,board,klass,subject,chapter,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)"
    ).bind(id, user.id, "New chat", "general",
           b.board || "", b.klass || "", b.subject || "", b.chapter || "", now, now).run();
    return json({ id });
  }

  if (path === "/chat2/list" && method === "GET") {
    const user = await currentUser(req, env);
    if (!user) return json({ chats: [] });
    const rows = await env.DB.prepare(
      "SELECT id,title,mode,board,klass,subject,chapter,pinned,updated_at FROM chats WHERE user_id = ? ORDER BY pinned DESC, updated_at DESC LIMIT 50"
    ).bind(user.id).all();
    return json({ chats: rows.results || [] });
  }

  if ((path === "/images" || path === "/media") && method === "GET") {
    const user = await currentUser(req, env);
    if (!user) return bad("Sign in to view media.", 401);

    // Backfill images and documents from older chats.
    const withMedia = await env.DB.prepare(
      "SELECT m.id, m.chat_id, m.content, m.meta, m.created_at FROM chat_messages m JOIN chats c ON c.id = m.chat_id WHERE c.user_id = ? AND (m.meta LIKE ? OR m.meta LIKE ?) ORDER BY m.created_at ASC"
    ).bind(user.id, '%"image"%', '%"documents"%').all();
    for (const m of withMedia.results || []) {
      for (const image of metaImages(m.meta)) {
        await env.DB.prepare(
          "INSERT OR IGNORE INTO chat_images (id,chat_id,user_id,media_id,prompt,message_id,created_at,kind,file_id,name,pages) VALUES (?,?,?,?,?,?,?,?,?,?,?)"
        ).bind(crypto.randomUUID(), m.chat_id, user.id, image, String(m.content || "").slice(0, 500), m.id, m.created_at, "image", "", "", 0).run().catch(() => {});
      }
      for (const d of metaDocuments(m.meta)) {
        const key = d.id || d.mediaId;
        if (!key) continue;
        await env.DB.prepare(
          "INSERT OR IGNORE INTO chat_images (id,chat_id,user_id,media_id,prompt,message_id,created_at,kind,file_id,name,pages) VALUES (?,?,?,?,?,?,?,?,?,?,?)"
        ).bind(crypto.randomUUID(), m.chat_id, user.id, key, String(m.content || "").slice(0, 500), m.id, m.created_at, d.kind || "document", d.id || "", d.name || "Document", d.pages || 0).run().catch(() => {});
      }
    }

    const rows = await env.DB.prepare(
      "SELECT i.id, i.chat_id, i.media_id, i.file_id, i.kind, i.name, i.pages, i.prompt, i.created_at, c.title AS chat_title FROM chat_images i JOIN chats c ON c.id = i.chat_id WHERE i.user_id = ? ORDER BY i.created_at DESC LIMIT 200"
    ).bind(user.id).all();
    const media = (rows.results || []).map((r) => ({
      ...r,
      url: "/vps/media/" + (r.file_id || r.media_id),
      thumb: r.kind === "image" ? "/vps/media/" + r.media_id : "",
    }));
    return json({ media, images: media });
  }

  const c2i = path.match(/^\/chat2\/([\w-]+)\/(images|media)$/);
  if (c2i && method === "GET") {
    const user = await currentUser(req, env);
    if (!user) return bad("Sign in to view media.", 401);
    const chatId = c2i[1];
    const chat = await env.DB.prepare("SELECT id FROM chats WHERE id = ? AND user_id = ?")
      .bind(chatId, user.id).first();
    if (!chat) return bad("Chat not found", 404);

    // Backfill images and documents from older messages in this chat.
    const withMedia = await env.DB.prepare(
      "SELECT id, content, meta, created_at FROM chat_messages WHERE chat_id = ? AND (meta LIKE ? OR meta LIKE ?) ORDER BY created_at ASC"
    ).bind(chatId, '%"image"%', '%"documents"%').all();
    for (const m of withMedia.results || []) {
      for (const image of metaImages(m.meta)) {
        await env.DB.prepare(
          "INSERT OR IGNORE INTO chat_images (id,chat_id,user_id,media_id,prompt,message_id,created_at,kind,file_id,name,pages) VALUES (?,?,?,?,?,?,?,?,?,?,?)"
        ).bind(crypto.randomUUID(), chatId, user.id, image, String(m.content || "").slice(0, 500), m.id, m.created_at, "image", "", "", 0).run().catch(() => {});
      }
      for (const d of metaDocuments(m.meta)) {
        const key = d.id || d.mediaId;
        if (!key) continue;
        await env.DB.prepare(
          "INSERT OR IGNORE INTO chat_images (id,chat_id,user_id,media_id,prompt,message_id,created_at,kind,file_id,name,pages) VALUES (?,?,?,?,?,?,?,?,?,?,?)"
        ).bind(crypto.randomUUID(), chatId, user.id, key, String(m.content || "").slice(0, 500), m.id, m.created_at, d.kind || "document", d.id || "", d.name || "Document", d.pages || 0).run().catch(() => {});
      }
    }

    const rows = await env.DB.prepare(
      "SELECT id, media_id, file_id, kind, name, pages, prompt, message_id, created_at FROM chat_images WHERE chat_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 100"
    ).bind(chatId, user.id).all();
    const media = (rows.results || []).map((r) => ({
      ...r,
      url: "/vps/media/" + (r.file_id || r.media_id),
      thumb: r.kind === "image" ? "/vps/media/" + r.media_id : "",
    }));
    return json({ media, images: media });
  }

  const c2share = path.match(/^\/chat2\/([\w-]+)\/share$/);
  if (c2share && (method === "GET" || method === "POST" || method === "DELETE")) {
    const user = await currentUser(req, env);
    if (!user) return bad("Sign in.", 401);
    const chatId = c2share[1];
    const chat = await env.DB.prepare("SELECT id, title FROM chats WHERE id = ? AND user_id = ?")
      .bind(chatId, user.id).first();
    if (!chat) return bad("Chat not found", 404);

    if (method === "DELETE") {
      await env.DB.prepare("DELETE FROM chat_shares WHERE chat_id = ? AND user_id = ?")
        .bind(chatId, user.id).run();
      return json({ ok: true, shared: false });
    }

    let row = await env.DB.prepare("SELECT token FROM chat_shares WHERE chat_id = ? AND user_id = ?")
      .bind(chatId, user.id).first();
    if (!row && method === "POST") {
      const token = crypto.randomUUID().replace(/-/g, "").slice(0, 24);
      await env.DB.prepare("INSERT INTO chat_shares (token,chat_id,user_id,created_at) VALUES (?,?,?,?)")
        .bind(token, chatId, user.id, Date.now()).run();
      row = { token };
    }
    if (!row) return json({ shared: false, token: "", url: "" });
    return json({ shared: true, token: row.token, url: new URL("/s/" + row.token, url.origin).toString() });
  }

  const sharedMatch = path.match(/^\/shared\/([\w-]+)$/);
  if (sharedMatch && method === "GET") {
    const share = await env.DB.prepare(
      "SELECT s.chat_id, c.title, c.created_at FROM chat_shares s JOIN chats c ON c.id = s.chat_id WHERE s.token = ?"
    ).bind(sharedMatch[1]).first();
    if (!share) return bad("Shared chat not found", 404);
    const msgs = await env.DB.prepare(
      "SELECT role, content, meta, created_at FROM chat_messages WHERE chat_id = ? ORDER BY created_at ASC LIMIT 400"
    ).bind(share.chat_id).all();
    const messages = (msgs.results || []).map((m) => {
      const images = metaImages(m.meta);
      const docs = metaDocuments(m.meta);
      let meta = null;
      if (images.length || docs.length) {
        meta = {};
        if (images.length) { meta.image = images[0]; meta.images = images; }
        if (docs.length) meta.documents = docs;
      }
      return {
        role: m.role === "assistant" ? "assistant" : "user",
        content: m.content,
        meta,
        created_at: m.created_at,
      };
    });
    return json({ chat: { title: share.title, created_at: share.created_at }, messages });
  }

  const c2 = path.match(/^\/chat2\/([\w-]+)$/);
  if (c2 && method === "GET") {
    const user = await currentUser(req, env);
    if (!user) return bad("Sign in to chat.", 401);
    const chat = await env.DB.prepare("SELECT * FROM chats WHERE id = ? AND user_id = ?")
      .bind(c2[1], user.id).first();
    if (!chat) return bad("Chat not found", 404);
    const msgs = await env.DB.prepare(
      "SELECT id,role,content,meta,created_at FROM chat_messages WHERE chat_id = ? ORDER BY created_at"
    ).bind(c2[1]).all();
    return json({ chat, messages: msgs.results || [] });
  }

  const c2m = path.match(/^\/chat2\/([\w-]+)\/message$/);
  if (c2m && method === "POST") {
    const user = await currentUser(req, env);
    if (!user) return bad("Sign in to chat.", 401);
    const chatId = c2m[1];
    const chat = await env.DB.prepare("SELECT * FROM chats WHERE id = ? AND user_id = ?")
      .bind(chatId, user.id).first();
    if (!chat) return bad("Chat not found", 404);

    const body = await req.json().catch(() => ({}));
    const action = String(body.action || "");
    const regenerate = !!body.regenerate;
    const think = !!body.think;
    const voiceMode = !!body.voice;
    const grammarCoach = !!body.grammar;
    const voiceRoman = !!body.voiceRoman;
    const curriculum = String(body.curriculum || "").trim();
    const iieeProgramme = String(body.programme || "").toUpperCase();
    const iieeSemester = Math.max(0, Math.min(8, Number(body.semester) || 0));
    const iieeCourseCode = String(body.course || "").toUpperCase();
    const rawImages = Array.isArray(body.images) ? body.images : (body.image ? [body.image] : []);
    const rawDocs = Array.isArray(body.documents) ? body.documents : [];
    const imageIds = [...new Set(rawImages.map((x) => String(x || "").replace(/[^\w.-]/g, "")).filter(Boolean))];
    const documents = rawDocs.slice(0, 4).map((d) => ({
      id: String(d && d.id || "").replace(/[^\w.-]/g, ""),
      mediaId: String(d && d.mediaId || "").replace(/[^\w.-]/g, ""),
      name: String(d && d.name || "Document").slice(0, 120),
      kind: /^(pdf|docx|xlsx|xls|csv|txt|md|pptx|ppt)$/i.test(String(d && d.kind || "")) ? String(d.kind).toLowerCase() : "document",
      pages: Math.max(0, Math.min(999, Number(d && d.pages) || 0)),
      text: String(d && d.text || "").slice(0, 120000),
    })).filter((d) => d.id || d.mediaId || d.text);
    const currentVisionIds = [...new Set([...imageIds, ...documents.map((d) => d.mediaId).filter(Boolean)])].slice(0, 4);
    let visionIds = currentVisionIds.slice();
    let visualFollowUp = false;
    if (rawImages.length > 4 || rawDocs.length > 4 || imageIds.length + documents.length > 4) {
      return bad("You can attach up to 4 images or documents.", 400);
    }

    let userText = String(body.content || "").slice(0, 4000);
    const docContext = buildDocumentContext(documents, userText);
    const userMeta = {};
    if (imageIds.length) { userMeta.image = imageIds[0]; userMeta.images = imageIds; }
    if (documents.length) userMeta.documents = documents.map((d) => ({
      ...d,
      text: String(d.text || "").slice(0, 12000),
    }));
    const userMetaJson = Object.keys(userMeta).length ? JSON.stringify(userMeta) : null;

    let userMsgId = null;
    let userMsgAt = Date.now();
    if (regenerate) {
      const lastUser = await env.DB.prepare(
        "SELECT content FROM chat_messages WHERE chat_id = ? AND role = 'user' ORDER BY created_at DESC LIMIT 1"
      ).bind(chatId).first();
      userText = lastUser ? lastUser.content : "";
      await env.DB.prepare(
        "DELETE FROM chat_messages WHERE id = (SELECT id FROM chat_messages WHERE chat_id = ? AND role = 'assistant' ORDER BY created_at DESC LIMIT 1)"
      ).bind(chatId).run();
    } else {
      if (!userText.trim() && !currentVisionIds.length && !documents.length) return bad("Message is empty.");
      userMsgId = crypto.randomUUID();
      userMsgAt = Date.now();
      await env.DB.prepare(
        "INSERT INTO chat_messages (id,chat_id,role,content,meta,created_at) VALUES (?,?,?,?,?,?)"
      ).bind(userMsgId, chatId, "user", userText, userMetaJson, userMsgAt).run();
      for (const image of currentVisionIds) {
        await env.DB.prepare(
          "INSERT OR IGNORE INTO chat_images (id,chat_id,user_id,media_id,prompt,message_id,created_at,kind,file_id,name,pages) VALUES (?,?,?,?,?,?,?,?,?,?,?)"
        ).bind(crypto.randomUUID(), chatId, user.id, image, userText.slice(0, 500), userMsgId, userMsgAt, "image", "", "", 0).run().catch(() => {});
      }
      for (const d of documents) {
        const key = d.id || d.mediaId;
        if (!key) continue;
        await env.DB.prepare(
          "INSERT OR IGNORE INTO chat_images (id,chat_id,user_id,media_id,prompt,message_id,created_at,kind,file_id,name,pages) VALUES (?,?,?,?,?,?,?,?,?,?,?)"
        ).bind(crypto.randomUUID(), chatId, user.id, key, userText.slice(0, 500), userMsgId, userMsgAt, d.kind || "document", d.id || "", d.name || "Document", d.pages || 0).run().catch(() => {});
      }
    }

    // Fourth-wall guard must run before any model call, including image requests.
    if (/\bmusab\b|\bmuzab\b/i.test(userText)) {
      const id = crypto.randomUUID();
      await env.DB.prepare("INSERT INTO chat_messages (id,chat_id,role,content,meta,created_at) VALUES (?,?,?,?,?,?)")
        .bind(id, chatId, "assistant", WALL, JSON.stringify({ wall: true }), Date.now()).run();
      return json({ reply: WALL, wall: true });
    }

    // Only block explicit "do my homework / assignment" requests. A normal
    // "solve this question" should get a full worked answer.
    const homeworkGuard = /(?:please\s+)?(do|write|complete|finish|make|solve)\b[\s\S]{0,60}\b(my|our)\b[\s\S]{0,20}\b(homework|assignment|project)\b/i;
    if (homeworkGuard.test(userText)) {
      const reply = "Let's work through it together. What have you tried so far, and where exactly does it get stuck? I'll give you the method and a hint rather than the finished assignment.";
      const id = crypto.randomUUID();
      await env.DB.prepare("INSERT INTO chat_messages (id,chat_id,role,content,meta,created_at) VALUES (?,?,?,?,?,?)")
        .bind(id, chatId, "assistant", reply, JSON.stringify({ guard: "homework" }), Date.now()).run();
      return json({ reply, guard: "homework" });
    }

    const memory = await loadUserMemory(env, user.id, chatId);
    const hasCurriculum = !!curriculum;
    const curriculumBoard = /^(general|any|other)$/i.test(curriculum) ? "" : curriculum;
    const isIiee = /^iiee$/i.test(curriculum);
    const iieeProgrammeInfo = isIiee ? IIEE_SCHEME.programmes[iieeProgramme] || null : null;
    const iieeSemesterInfo = iieeProgrammeInfo ? iieeProgrammeInfo.semesters[iieeSemester] || null : null;
    const iieeCourseInfo = iieeProgrammeInfo ? findIieeCourse(iieeProgramme, iieeSemester, iieeCourseCode) : null;
    const iieeCtx = isIiee
      ? {
        programme: iieeProgrammeInfo ? iieeProgrammeInfo.name : "",
        short: iieeProgrammeInfo ? iieeProgrammeInfo.short : "",
        semester: iieeSemester,
        yearLabel: iieeSemesterInfo ? iieeSemesterInfo.label : "",
        course: iieeCourseInfo,
      }
      : null;
    const systemCtx = {
      mode: chat.mode,
      iiee: iieeCtx,
      board: hasCurriculum ? curriculumBoard : chat.board,
      klass: chat.klass,
      subject: chat.subject,
      chapter: chat.chapter,
      action,
      memory,
      student: user.name,
      think,
      voice: voiceMode,
      grammar: grammarCoach,
      voiceRoman,
    };
    const maxOut = voiceMode ? 900 : (think ? 4096 : 1800);
    const maxRounds = voiceMode ? 0 : (think ? 2 : 0);

    if (!visionIds.length && looksLikeVisualFollowUp(userText)) {
      const recent = await env.DB.prepare(
        "SELECT media_id FROM chat_images WHERE chat_id = ? AND user_id = ? AND kind = 'image' ORDER BY created_at DESC LIMIT 3"
      ).bind(chatId, user.id).all();
      const recentIds = (recent.results || []).map((r) => r.media_id).filter(Boolean);
      if (recentIds.length) {
        visionIds = recentIds.slice(0, 3);
        visualFollowUp = true;
      }
    }

    // ---- image / PDF-page understanding (streamed when the provider supports SSE) ----
    if (visionIds.length) {
      const bases = await mediaBases(env);
      if (!bases.length) return bad("Image storage is not configured.", 503);
      const apiKey = env.AI_KEY || env.REFLECTION_API_KEY;
      if (!apiKey) return bad("AI key missing.", 503);
      const base = env.AI_BASE || AI_BASE;
      const visionModel = env.VISION_MODEL || "mimo-v2.6-flash";

      // Same memory as the text model. Keep visual memory to at most four
      // images total: previous images first, then the current attachments.
      const priorRows = await env.DB.prepare(
        "SELECT media_id FROM chat_images WHERE chat_id = ? AND user_id = ? AND kind = 'image' ORDER BY created_at DESC LIMIT 8"
      ).bind(chatId, user.id).all();
      const priorIds = [];
      for (const row of priorRows.results || []) {
        const id = row.media_id;
        if (!id || visionIds.includes(id) || priorIds.includes(id)) continue;
        priorIds.push(id);
        if (priorIds.length >= Math.max(0, 4 - visionIds.length)) break;
      }
      const imageParts = [];
      for (const id of priorIds.reverse()) {
        const url = await imageDataUrl(env, id);
        if (url) imageParts.push({ type: "image_url", image_url: { url } });
      }
      let currentLoaded = 0;
      for (const id of visionIds) {
        const url = await imageDataUrl(env, id);
        if (url) { imageParts.push({ type: "image_url", image_url: { url } }); currentLoaded++; }
      }
      if (!currentLoaded) return bad("Could not read the attached images.", 404);

      const priorHistory = await chatHistory(env, chatId, { limit: 12, excludeId: userMsgId || "" });
      const system = chat2System(systemCtx);
      const ask = userText.trim() || (documents.length ? "Read the attached document and explain what it contains." : "Read the attached image and explain what it shows. If it is a question, answer it.");
      const followUpNote = visualFollowUp
        ? " This is a follow-up about an image the student attached earlier in this chat. Use that image. If the student names a question number, solve that question."
        : "";
      const imageInstruction = "The student attached one or more images or PDF pages. Follow all system rules exactly. Read them carefully, help the student understand the method, work through the problem one step at a time, and do not just give the final answer. Use LaTeX for all mathematics. If the image or document contains several numbered questions, do not solve them all: if the student named a question, solve that one; otherwise briefly list the visible question numbers or topics and ask which one to start with. Never invent question numbers, formulas or content. Copy formulas exactly as visible; if a square root, sign, power or symbol is unclear, say so instead of guessing. If the image is unclear, say exactly what you cannot read and ask for a clearer crop." + followUpNote;
      const requestText = docContext ? ask + "\n\n" + docContext : ask;

      let title = chat.title === "New chat" ? shortChatTitle(userText || (documents.length ? "Document question" : "Image question")) : chat.title;
      const saveReply = async (reply) => {
        if (chat.title === "New chat") {
          title = await generateChatTitle(env, userText || ask, reply);
        }
        const mid = crypto.randomUUID();
        await env.DB.prepare("INSERT INTO chat_messages (id,chat_id,role,content,meta,created_at) VALUES (?,?,?,?,?,?)")
          .bind(mid, chatId, "assistant", reply, JSON.stringify({ vision: true }), Date.now()).run();
        await env.DB.prepare("UPDATE chats SET updated_at = ?, title = ? WHERE id = ?")
          .bind(Date.now(), title, chatId).run();
        return mid;
      };

      const visionMessages = [
        { role: "system", content: system },
        ...priorHistory,
        { role: "user", content: [
          { type: "text", text: imageInstruction + "\n\nStudent request: " + requestText },
          ...imageParts,
        ] },
      ];
      const callVision = (stream, messages = visionMessages) => fetch(`${base}/chat/completions`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${apiKey}`,
          "content-type": "application/json",
          "x-opencode-session": crypto.randomUUID(),
        },
        body: JSON.stringify({
          model: visionModel,
          max_tokens: maxOut,
          temperature: 0.2,
          stream,
          messages,
        }),
      }).catch(() => null);

      let up = await callVision(true);
      if (!up || !up.ok) up = await callVision(false);
      if (!up || !up.ok) {
        return json({ error: "vision_failed", message: "Could not read the attachments. Try clearer files." }, 502);
      }

      const upstreamType = up.headers.get("content-type") || "";
      if (up.body && upstreamType.includes("text/event-stream")) {
        const encoder = new TextEncoder();
        const stream = new ReadableStream({
          async start(controller) {
            const send = (obj) => {
              try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`)); } catch {}
            };
            let full = "";
            let finish = "";
            let current = up;
            let rounds = 0;
            while (current && current.ok && current.body) {
              const result = await readUpstream(current, (d) => { full += d; send({ t: d }); });
              finish = result.finish;
              if (finish !== "length" || rounds >= maxRounds) break;
              rounds++;
              const contMessages = [
                ...visionMessages,
                { role: "assistant", content: full },
                { role: "user", content: "Continue exactly from where you stopped. Do not repeat any text. Start with the next token." },
              ];
              current = await callVision(true, contMessages);
            }

            if (!full) {
              try {
                const retry = await callVision(false);
                if (retry && retry.ok) {
                  const data = await retry.json();
                  const reply = (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || "";
                  if (reply.trim()) {
                    full = reply.trim();
                    send({ t: full });
                  }
                }
              } catch {}
            }
            if (!full) {
              full = "I couldn't read that attachment clearly. Please send a clearer photo or crop the question you want to solve.";
              send({ t: full });
            }
            if (finish === "length") {
              const notice = think ? '\n\n[Answer limit reached. Ask "continue" for the rest.]' : '\n\n[That is the short version. Turn on Think for a deeper explanation.]';
              full += notice;
              send({ t: notice });
            }
            const mid = await saveReply(full);
            send({ done: true, title, id: mid, cut: finish === "length" });
            try { controller.close(); } catch {}
          },
        });
        return new Response(stream, {
          headers: {
            "content-type": "text/event-stream; charset=utf-8",
            "cache-control": "no-store",
            "x-accel-buffering": "no",
          },
        });
      }

      // Some providers ignore stream:true and return one JSON object.
      try {
        const data = await up.json();
        const reply = (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || "I couldn't read that attachment clearly. Please send a clearer photo or crop the question you want to solve.";
        const mid = await saveReply(reply);
        return json({ reply, images: visionIds, title, id: mid });
      } catch {
        return json({ error: "vision_failed", message: "Could not read the attachments. Try clearer files." }, 502);
      }
    }

    const prior = await chatHistory(env, chatId, { limit: 12 });

    const system = chat2System(systemCtx);
    const systemForText = docContext
      ? `${system}\n\nDocument context for the current message (extracted text, not an image):\n${docContext}`
      : system;

    const apiKey = env.AI_KEY || env.REFLECTION_API_KEY;
    if (!apiKey) return bad("AI key missing.", 503);
    const base = env.AI_BASE || AI_BASE;
    const model = env.AI_MODEL || AI_MODEL;

    const upstream = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
        "x-opencode-session": crypto.randomUUID(),
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "system", content: systemForText }, ...prior],
        temperature: chat.mode === "general" ? 0.6 : 0.4,
        max_tokens: maxOut,
        stream: true,
      }),
    }).catch(() => null);

    // fallback: no streaming
    if (!upstream || !upstream.ok || !upstream.body) {
      try {
        const out = await callAI(env, [{ role: "system", content: systemForText }, ...prior], { maxTokens: maxOut, temperature: 0.4 });
        const id = crypto.randomUUID();
        const title = chat.title === "New chat" ? await generateChatTitle(env, userText, out) : chat.title;
        await env.DB.prepare("INSERT INTO chat_messages (id,chat_id,role,content,meta,created_at) VALUES (?,?,?,?,?,?)")
          .bind(id, chatId, "assistant", out, null, Date.now()).run();
        await env.DB.prepare("UPDATE chats SET updated_at = ?, title = ? WHERE id = ?")
          .bind(Date.now(), title, chatId).run();
        return json({ reply: out, title });
      } catch (e) {
        return json({ error: "ai_unavailable", detail: String(e.message || e).slice(0, 120) }, 502);
      }
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const send = (obj) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
        const chatMessages = [{ role: "system", content: systemForText }, ...prior];
        let full = "";
        let finish = "";
        let current = upstream;
        let rounds = 0;

        while (current && current.ok && current.body) {
          const result = await readUpstream(current, (d) => { full += d; send({ t: d }); });
          finish = result.finish;
          if (finish !== "length" || rounds >= maxRounds) break;
          rounds++;
          const contMessages = [
            ...chatMessages,
            { role: "assistant", content: full },
            { role: "user", content: "Continue exactly from where you stopped. Do not repeat any text. Start with the next token." },
          ];
          current = await fetch(`${base}/chat/completions`, {
            method: "POST",
            headers: {
              authorization: `Bearer ${apiKey}`,
              "content-type": "application/json",
              "x-opencode-session": crypto.randomUUID(),
            },
            body: JSON.stringify({
              model,
              messages: contMessages,
              temperature: chat.mode === "general" ? 0.6 : 0.4,
              max_tokens: maxOut,
              stream: true,
            }),
          }).catch(() => null);
        }

        if (!full) {
          try {
            const out = await callAI(env, [{ role: "system", content: systemForText }, ...prior], { maxTokens: maxOut, temperature: 0.4 });
            if (out && out.trim()) {
              full = out.trim();
              send({ t: full });
            }
          } catch {}
        }
        if (!full) {
          full = "I couldn't finish that answer. Please try again, or ask a smaller part of the question.";
          send({ t: full });
        }
        if (finish === "length") {
          const notice = think ? '\n\n[Answer limit reached. Ask "continue" for the rest.]' : '\n\n[That is the short version. Turn on Think for a deeper explanation.]';
          full += notice;
          send({ t: notice });
        }

        const title = chat.title === "New chat" ? await generateChatTitle(env, userText, full) : chat.title;
        const mid = crypto.randomUUID();
        await env.DB.prepare("INSERT INTO chat_messages (id,chat_id,role,content,meta,created_at) VALUES (?,?,?,?,?,?)")
          .bind(mid, chatId, "assistant", full, null, Date.now()).run();
        await env.DB.prepare("UPDATE chats SET updated_at = ?, title = ? WHERE id = ?")
          .bind(Date.now(), title, chatId).run();
        send({ done: true, title, id: mid, cut: finish === "length" });
        controller.close();
      },
    });

    return new Response(stream, {
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-store",
        "x-accel-buffering": "no",
      },
    });
  }


  const c2c = path.match(/^\/chat2\/([\w-]+)\/context$/);
  if (c2c && method === "POST") {
    const user = await currentUser(req, env);
    if (!user) return bad("Sign in.", 401);
    const b = await req.json().catch(() => ({}));
    await env.DB.prepare(
      "UPDATE chats SET mode = ?, board = ?, klass = ?, subject = ?, chapter = ?, updated_at = ? WHERE id = ? AND user_id = ?"
    ).bind("general", b.board || "", b.klass || "",
           b.subject || "", b.chapter || "", Date.now(), c2c[1], user.id).run();
    return json({ ok: true });
  }


  if (c2 && method === "DELETE") {
    const user = await currentUser(req, env);
    if (!user) return bad("Sign in.", 401);
    const owns = await env.DB.prepare("SELECT id FROM chats WHERE id = ? AND user_id = ?")
      .bind(c2[1], user.id).first();
    if (!owns) return bad("Chat not found", 404);
    await env.DB.prepare(
      "DELETE FROM message_feedback WHERE message_id IN (SELECT id FROM chat_messages WHERE chat_id = ?)"
    ).bind(c2[1]).run();
    await env.DB.prepare("DELETE FROM chat_messages WHERE chat_id = ?").bind(c2[1]).run();
    await env.DB.prepare("DELETE FROM chat_images WHERE chat_id = ?").bind(c2[1]).run();
    await env.DB.prepare("DELETE FROM chat_shares WHERE chat_id = ?").bind(c2[1]).run();
    await env.DB.prepare("DELETE FROM chats WHERE id = ?").bind(c2[1]).run();
    return json({ ok: true });
  }

  const c2s = path.match(/^\/chat2\/([\w-]+)\/save$/);
  if (c2s && method === "POST") {
    const user = await currentUser(req, env);
    if (!user) return bad("Sign in.", 401);
    const chat = await env.DB.prepare("SELECT id FROM chats WHERE id = ? AND user_id = ?")
      .bind(c2s[1], user.id).first();
    if (!chat) return bad("Chat not found", 404);
    const { content } = await req.json().catch(() => ({}));
    const text = String(content || "").slice(0, 8000);
    if (!text.trim()) return bad("Nothing to save.");
    const safeChatId = chatIdSafe(c2s[1]);
    // The streaming request may already have saved the same partial text when
    // the client pressed Stop. Reuse it instead of creating a duplicate row.
    const existing = await env.DB.prepare(
      "SELECT id FROM chat_messages WHERE chat_id = ? AND role = 'assistant' AND content = ? ORDER BY created_at DESC LIMIT 1"
    ).bind(safeChatId, text).first();
    if (existing) return json({ ok: true, id: existing.id, deduped: true });
    const id = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO chat_messages (id,chat_id,role,content,meta,created_at) VALUES (?,?,?,?,?,?)")
      .bind(id, safeChatId, "assistant", text, JSON.stringify({ partial: true }), Date.now()).run();
    await env.DB.prepare(
      "UPDATE chats SET updated_at = ?, title = CASE WHEN title = 'New chat' THEN ? ELSE title END WHERE id = ?"
    ).bind(Date.now(), String(text).replace(/\s+/g, " ").trim().slice(0, 60) || "New chat", c2s[1]).run();
    return json({ ok: true, id });
  }

  const c2f = path.match(/^\/chat2\/message\/([\w-]+)\/feedback$/);
  if (c2f && method === "POST") {
    const user = await currentUser(req, env);
    if (!user) return bad("Sign in.", 401);
    const { value } = await req.json().catch(() => ({}));
    const v = value === -1 ? -1 : 1;
    await env.DB.prepare(
      "INSERT OR REPLACE INTO message_feedback (message_id,user_id,value,created_at) VALUES (?,?,?,?)"
    ).bind(c2f[1], user.id, v, Date.now()).run();
    return json({ ok: true });
  }

  const c2r = path.match(/^\/chat2\/([\w-]+)\/retitle$/);
  if (c2r && method === "POST") {
    const user = await currentUser(req, env);
    if (!user) return bad("Sign in.", 401);
    const { title } = await req.json().catch(() => ({}));
    await env.DB.prepare("UPDATE chats SET title = ? WHERE id = ? AND user_id = ?")
      .bind(String(title || "Chat").slice(0, 60), c2r[1], user.id).run();
    return json({ ok: true });
  }

  const c2pin = path.match(/^\/chat2\/([\w-]+)\/pin$/);
  if (c2pin && method === "POST") {
    const user = await currentUser(req, env);
    if (!user) return bad("Sign in.", 401);
    const owns = await env.DB.prepare("SELECT id FROM chats WHERE id = ? AND user_id = ?")
      .bind(c2pin[1], user.id).first();
    if (!owns) return bad("Chat not found", 404);
    const body = await req.json().catch(() => ({}));
    const pinned = body.pinned ? 1 : 0;
    await env.DB.prepare("UPDATE chats SET pinned = ? WHERE id = ? AND user_id = ?")
      .bind(pinned, c2pin[1], user.id).run();
    return json({ ok: true, pinned: !!pinned });
  }

  const c2branch = path.match(/^\/chat2\/([\w-]+)\/branch$/);
  if (c2branch && method === "POST") {
    const user = await currentUser(req, env);
    if (!user) return bad("Sign in.", 401);
    const source = await env.DB.prepare(
      "SELECT id,title,mode,board,klass,subject,chapter FROM chats WHERE id = ? AND user_id = ?"
    ).bind(c2branch[1], user.id).first();
    if (!source) return bad("Chat not found", 404);

    const newId = crypto.randomUUID();
    const now = Date.now();
    const title = ("Branch \u00b7 " + String(source.title || "New chat")).slice(0, 60);
    await env.DB.prepare(
      "INSERT INTO chats (id,user_id,title,mode,board,klass,subject,chapter,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)"
    ).bind(newId, user.id, title, source.mode || "general", source.board || "", source.klass || "", source.subject || "", source.chapter || "", now, now).run();

    const sourceMessages = await env.DB.prepare(
      "SELECT id, role, content, meta, created_at FROM chat_messages WHERE chat_id = ? ORDER BY created_at ASC LIMIT 400"
    ).bind(source.id).all();
    const idMap = new Map();
    for (const m of sourceMessages.results || []) {
      const mid = crypto.randomUUID();
      idMap.set(m.id, mid);
      await env.DB.prepare(
        "INSERT INTO chat_messages (id,chat_id,role,content,meta,created_at) VALUES (?,?,?,?,?,?)"
      ).bind(mid, newId, m.role, m.content, m.meta || null, m.created_at || now).run();
    }

    const sourceMedia = await env.DB.prepare(
      "SELECT media_id,prompt,message_id,created_at,kind,file_id,name,pages FROM chat_images WHERE chat_id = ? AND user_id = ? ORDER BY created_at ASC LIMIT 400"
    ).bind(source.id, user.id).all();
    for (const im of sourceMedia.results || []) {
      await env.DB.prepare(
        "INSERT OR IGNORE INTO chat_images (id,chat_id,user_id,media_id,prompt,message_id,created_at,kind,file_id,name,pages) VALUES (?,?,?,?,?,?,?,?,?,?,?)"
      ).bind(crypto.randomUUID(), newId, user.id, im.media_id || "", im.prompt || "", idMap.get(im.message_id) || "", im.created_at || now, im.kind || "image", im.file_id || "", im.name || "", im.pages || 0).run();
    }

    return json({ ok: true, id: newId, title });
  }

  if (path === "/voice/transcribe" && method === "POST") {
    const user = await currentUser(req, env);
    if (!user) return bad("Sign in.", 401);
    if (!env.AI) return bad("Speech recognition is not configured.", 503);
    const buf = await req.arrayBuffer();
    if (!buf || buf.byteLength < 800) return bad("No audio was received.", 400);
    if (buf.byteLength > 3 * 1024 * 1024) return bad("Keep each voice clip under 30 seconds.", 413);
    const voiceLang = String(req.headers.get("x-voice-lang") || "").toLowerCase();
    const input = { audio: [...new Uint8Array(buf)] };
    if (voiceLang === "ur" || voiceLang === "en") input.language = voiceLang;
    try {
      let out;
      try {
        out = await env.AI.run("@cf/openai/whisper", input);
      } catch (err) {
        if (!input.language) throw err;
        delete input.language;
        out = await env.AI.run("@cf/openai/whisper", input);
      }
      return json({ text: String(out && out.text || "").trim() });
    } catch (e) {
      return json({
        error: "transcription_failed",
        detail: String(e && e.message || e).slice(0, 160),
      }, 502);
    }
  }

  if (path === "/search" && method === "GET") {
    const user = await currentUser(req, env);
    if (!user) return json({ chats: [] });
    const q = url.searchParams.get("q") || "";
    if (!q.trim()) return json({ chats: [] });
    const rows = await env.DB.prepare(
      "SELECT DISTINCT c.id, c.title, c.pinned, c.updated_at FROM chats c JOIN chat_messages m ON m.chat_id = c.id WHERE c.user_id = ? AND (c.title LIKE ? OR m.content LIKE ?) ORDER BY c.pinned DESC, c.updated_at DESC LIMIT 20"
    ).bind(user.id, `%${q}%`, `%${q}%`).all();
    return json({ chats: rows.results || [] });
  }


  if (path === "/admin/session" && (method === "GET" || method === "POST")) {
    if (!(await adminRequestOk(req, env))) return bad("Wrong admin key.", 401);
    return json({ ok: true }, 200, { "cache-control": "no-store" });
  }

  if (path === "/admin/login" && method === "POST") {
    if (!adminSameOrigin(req)) return bad("Bad origin.", 403);
    if (adminRateLimited(req)) return bad("Too many attempts. Try again later.", 429);
    const body = await req.json().catch(() => ({}));
    if (!(await adminAllowed(env, body.key))) {
      adminNoteFailure(req);
      await new Promise((resolve) => setTimeout(resolve, 350));
      return bad("Wrong admin key.", 401);
    }
    adminFailures.delete(adminIp(req));
    return json({ ok: true }, 200, {
      "set-cookie": await adminSessionCookie(env),
      "cache-control": "no-store",
    });
  }

  if (path === "/admin/logout" && method === "POST") {
    return json({ ok: true }, 200, {
      "set-cookie": "pb_admin=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0",
      "cache-control": "no-store",
    });
  }

  if (path === "/admin/cleanup" && method === "POST") {
    if (!adminSameOrigin(req)) return bad("Bad origin.", 403);
    if (adminRateLimited(req)) return bad("Too many attempts. Try again later.", 429);
    const body = await req.json().catch(() => ({}));
    const given = req.headers.get("x-admin-key") || body.key || "";
    if (!(await adminRequestOk(req, env, body))) {
      if (given) adminNoteFailure(req);
      return bad("Wrong admin key.", 401);
    }

    const ids = await env.DB.prepare("SELECT id FROM users WHERE email LIKE '%@example.com'").all();
    const list = (ids.results || []).map((r) => r.id);
    for (const id of list) {
      await env.DB.prepare(
        "DELETE FROM message_feedback WHERE user_id = ? OR message_id IN (SELECT m.id FROM chat_messages m JOIN chats c ON c.id = m.chat_id WHERE c.user_id = ?)"
      ).bind(id, id).run();
      await env.DB.prepare("DELETE FROM chat_messages WHERE chat_id IN (SELECT id FROM chats WHERE user_id = ?)").bind(id).run();
      await env.DB.prepare("DELETE FROM chats WHERE user_id = ?").bind(id).run();
      await env.DB.prepare("DELETE FROM chat_images WHERE user_id = ?").bind(id).run();
      await env.DB.prepare("DELETE FROM chat_shares WHERE user_id = ?").bind(id).run();
      await env.DB.prepare("DELETE FROM attempts WHERE user_id = ?").bind(id).run();
      await env.DB.prepare("DELETE FROM weak_topics WHERE user_id = ?").bind(id).run();
      await env.DB.prepare("DELETE FROM class_members WHERE user_id = ?").bind(id).run();
      await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(id).run();
      await env.DB.prepare("DELETE FROM users WHERE id = ?").bind(id).run();
    }
    return json({ ok: true, removed: list.length });
  }

  if (path === "/admin/overview" && method === "POST") {
    if (adminRateLimited(req)) return bad("Too many attempts. Try again later.", 429);
    if (!(await adminRequestOk(req, env))) {
      if (req.headers.get("x-admin-key")) adminNoteFailure(req);
      return bad("Wrong admin key.", 401);
    }

    const users = await env.DB.prepare(
      "SELECT id, name, email, avatar, frame, banner, chat_bg, featured, created_at, last_login FROM users WHERE email NOT LIKE '%@example.com' ORDER BY created_at DESC LIMIT 1000"
    ).all();
    const attempts = await env.DB.prepare(
      "SELECT user_id, COUNT(*) AS c, MAX(created_at) AS last, SUM(answered) AS answered FROM attempts GROUP BY user_id"
    ).all();
    const chats = await env.DB.prepare(
      "SELECT user_id, COUNT(*) AS c, MAX(updated_at) AS last FROM chats GROUP BY user_id"
    ).all();
    const messages = await env.DB.prepare(
      "SELECT c.user_id, COUNT(*) AS c FROM chat_messages m JOIN chats c ON c.id = m.chat_id GROUP BY c.user_id"
    ).all();

    const amap = {};
    for (const a of attempts.results || []) amap[a.user_id] = a;
    const cmap = {};
    for (const c of chats.results || []) cmap[c.user_id] = c;
    const mmap = {};
    for (const m of messages.results || []) mmap[m.user_id] = m;

    const now = Date.now();
    const day = 864e5;
    const rows = (users.results || []).map((u) => {
      const a = amap[u.id] || {};
      const c = cmap[u.id] || {};
      const m = mmap[u.id] || {};
      return {
        name: u.name,
        email: u.email,
        avatar: u.avatar || "",
        frame: u.frame || "",
        banner: u.banner || "",
        chatBg: u.chat_bg || "",
        featured: Number(u.featured) === 1,
        joined: u.created_at,
        lastLogin: u.last_login || 0,
        attempts: a.c || 0,
        answers: a.answered || 0,
        lastAttempt: a.last || 0,
        chats: c.c || 0,
        messages: m.c || 0,
        status: !a.c ? "registered, never practised" : (a.last > now - 7 * day ? "active" : "inactive"),
      };
    });

    const signups = {};
    for (const u of users.results || []) {
      const d = new Date(u.created_at).toISOString().slice(0, 10);
      signups[d] = (signups[d] || 0) + 1;
    }

    return json({
      stats: {
        users: rows.length,
        newToday: (users.results || []).filter((u) => u.created_at > now - day).length,
        new7d: (users.results || []).filter((u) => u.created_at > now - 7 * day).length,
        active7d: (attempts.results || []).filter((a) => a.last > now - 7 * day).length,
        neverPractised: rows.filter((r) => r.attempts === 0).length,
        attempts: (attempts.results || []).reduce((n, a) => n + a.c, 0),
        answers: (attempts.results || []).reduce((n, a) => n + (a.answered || 0), 0),
        chats: (chats.results || []).reduce((n, c) => n + c.c, 0),
        messages: (messages.results || []).reduce((n, m) => n + m.c, 0),
        featured: rows.filter((r) => r.featured).length,
      },
      signups,
      users: rows,
      generatedAt: now,
    });
  }

  if (path === "/owner/overview" && method === "GET") {
    const me = await currentUser(req, env);
    if (!me || !isOwnerUser(me)) return bad("Owner only.", 403);

    const users = await env.DB.prepare(
      "SELECT id, name, email, avatar, frame, banner, chat_bg, featured, created_at, last_login, last_active FROM users ORDER BY created_at DESC LIMIT 1000"
    ).all();
    const attempts = await env.DB.prepare(
      "SELECT user_id, COUNT(*) AS c, MAX(created_at) AS last, SUM(answered) AS answered FROM attempts GROUP BY user_id"
    ).all();
    const chats = await env.DB.prepare(
      "SELECT user_id, COUNT(*) AS c, MAX(updated_at) AS last FROM chats GROUP BY user_id"
    ).all();
    const messages = await env.DB.prepare(
      "SELECT c.user_id, COUNT(*) AS c FROM chat_messages m JOIN chats c ON c.id = m.chat_id GROUP BY c.user_id"
    ).all();
    const imageCount = await env.DB.prepare("SELECT COUNT(*) AS c FROM chat_images").first();
    const shareCount = await env.DB.prepare("SELECT COUNT(*) AS c FROM chat_shares").first();

    const amap = {};
    for (const a of attempts.results || []) amap[a.user_id] = a;
    const cmap = {};
    for (const c of chats.results || []) cmap[c.user_id] = c;
    const mmap = {};
    for (const m of messages.results || []) mmap[m.user_id] = m;

    const rows = (users.results || []).map((u) => {
      const a = amap[u.id] || {};
      const c = cmap[u.id] || {};
      const m = mmap[u.id] || {};
      return {
        id: u.id,
        name: u.name,
        email: u.email,
        avatar: u.avatar || "",
        frame: u.frame || "",
        banner: u.banner || "",
        chatBg: u.chat_bg || "",
        featured: Number(u.featured) === 1,
        owner: isOwnerUser(u),
        joined: u.created_at,
        lastLogin: u.last_login || 0,
        lastActive: u.last_active || 0,
        attempts: a.c || 0,
        answers: a.answered || 0,
        lastAttempt: a.last || 0,
        chats: c.c || 0,
        messages: m.c || 0,
      };
    });

    const recentChats = await env.DB.prepare(
      "SELECT c.id, c.title, c.updated_at, u.name, u.email, u.avatar, u.frame, u.banner, u.featured FROM chats c JOIN users u ON u.id = c.user_id ORDER BY c.updated_at DESC LIMIT 12"
    ).all();

    const now = Date.now();
    const day = 864e5;
    return json({
      stats: {
        users: rows.length,
        newToday: rows.filter((r) => r.joined > now - day).length,
        active7d: rows.filter((r) => r.lastActive > now - 7 * day || r.lastAttempt > now - 7 * day).length,
        chats: rows.reduce((n, r) => n + r.chats, 0),
        messages: rows.reduce((n, r) => n + r.messages, 0),
        attempts: rows.reduce((n, r) => n + r.attempts, 0),
        images: imageCount ? imageCount.c : 0,
        shares: shareCount ? shareCount.c : 0,
        featured: rows.filter((r) => r.featured).length,
      },
      users: rows,
      recentChats: recentChats.results || [],
      generatedAt: now,
    });
  }

  if (path === "/owner/featured" && method === "POST") {
    const me = await currentUser(req, env);
    if (!me || !isOwnerUser(me)) return bad("Owner only.", 403);
    const body = await req.json().catch(() => ({}));
    const userId = String(body.userId || "");
    const featured = !!body.featured;
    if (!userId) return bad("Missing user.", 400);
    const target = await env.DB.prepare("SELECT id, name, email FROM users WHERE id = ?").bind(userId).first();
    if (!target) return bad("User not found.", 404);
    if (featured) {
      await env.DB.prepare("UPDATE users SET featured = 1, frame = ? WHERE id = ?")
        .bind(FEATURED_FRAME, userId).run();
    } else {
      await env.DB.prepare("UPDATE users SET featured = 0, frame = CASE WHEN frame IN (?, 'frame-26') THEN '' ELSE frame END WHERE id = ?")
        .bind(FEATURED_FRAME, userId).run();
    }
    return json({ ok: true, userId, featured, name: target.name, email: target.email });
  }

  if (path === "/capabilities" && method === "GET") {
    return json({ ai: !!(env.AI_KEY || env.REFLECTION_API_KEY), vision: true, model: env.AI_MODEL || AI_MODEL, visionModel: env.VISION_MODEL || "mimo-v2.6-flash" });
  }

  if (path === "/iiee/scheme" && method === "GET") {
    return json(IIEE_SCHEME, 200, { "cache-control": "public, max-age=86400" });
  }

  if (path === "/papers" && method === "GET") {
    return json({
      papers: Object.entries(PAPERS).map(([id, p]) => ({
        id,
        part: p.part,
        subject: p.subject,
        emoji: p.emoji,
        rtl: !!p.rtl,
        counts: p.sections.map((s) => ({ type: s.type, n: s.items.length })),
        total: p.sections.reduce((n, s) => n + s.items.length, 0),
      })),
    });
  }

  const fm = path.match(/^\/flashcards\/([\w-]+)$/);
  if (fm && method === "GET") {
    if (!(await currentUser(req, env))) return bad("Sign in to use flashcards.", 401);
    const deck = cards[fm[1]];
    return deck ? json({ id: fm[1], cards: deck.map(([front, back]) => ({ front, back })) }) : bad("Deck not found", 404);
  }

  const pm = path.match(/^\/paper\/([\w-]+)$/);
  if (pm && method === "GET") {
    if (!(await currentUser(req, env))) return bad("Sign in to open the class area.", 401);
    const p = publicPaper(pm[1]);
    return p ? json(p) : bad("Paper not found", 404);
  }

  if (path === "/auth/signup" && method === "POST") {
    const { name, email, password } = await req.json().catch(() => ({}));
    if (!name || !email || !password) return bad("Name, email and password are required.");
    if (String(password).length < 6) return bad("Password must be at least 6 characters.");
    const mail = String(email).trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) return bad("Enter a valid email.");
    const exists = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(mail).first();
    if (exists) return bad("An account with this email already exists.", 409);
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
    const pw = await hashPassword(String(password), salt);
    const id = crypto.randomUUID();
    await env.DB.prepare(
      "INSERT INTO users (id, name, email, pw, salt, created_at, last_login) VALUES (?,?,?,?,?,?,?)"
    ).bind(id, String(name).slice(0, 40), mail, pw, salt, Date.now(), Date.now()).run();
    const token = crypto.randomUUID() + hex(crypto.getRandomValues(new Uint8Array(16)));
    await env.DB.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?,?,?)")
      .bind(token, id, Date.now() + 30 * 864e5).run();
    return json({ ok: true, name: String(name) }, 200, { "set-cookie": sessionCookie(token) });
  }

  if (path === "/auth/login" && method === "POST") {
    const { email, password } = await req.json().catch(() => ({}));
    const mail = String(email || "").trim().toLowerCase();
    const user = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(mail).first();
    if (!user) return bad("Wrong email or password.", 401);
    const pw = await hashPassword(String(password || ""), user.salt);
    if (pw !== user.pw) return bad("Wrong email or password.", 401);
    const token = crypto.randomUUID() + hex(crypto.getRandomValues(new Uint8Array(16)));
    await env.DB.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?,?,?)")
      .bind(token, user.id, Date.now() + 30 * 864e5).run();
    await env.DB.prepare("UPDATE users SET last_login = ? WHERE id = ?").bind(Date.now(), user.id).run();
    return json({ ok: true, name: user.name }, 200, { "set-cookie": sessionCookie(token) });
  }

  if (path === "/auth/logout" && method === "POST") {
    const token = cookieToken(req);
    if (token) await env.DB.prepare("DELETE FROM sessions WHERE token = ?").bind(token).run();
    return json({ ok: true }, 200, { "set-cookie": sessionCookie("", 0) });
  }

  if (path === "/profile/avatar" && method === "POST") {
    const user = await currentUser(req, env);
    if (!user) return bad("Sign in.", 401);
    const body = await req.json().catch(() => ({}));
    const has = (k) => Object.prototype.hasOwnProperty.call(body, k);
    const avatar = has("avatar") ? String(body.avatar || "") : String(user.avatar || "");
    const rawFrame = has("frame") ? String(body.frame || "") : String(user.frame || "");
    const banner = has("banner") ? String(body.banner || "") : String(user.banner || "");
    const chatBg = has("chatBg") ? String(body.chatBg || "") : String(user.chat_bg || "");
    if (avatar && !/^avatar-(0[1-9]|[1-3][0-9]|40)$/.test(avatar) && !/^media:[\w.-]+$/.test(avatar)) return bad("Unknown avatar.", 400);
    const frame = normalizeFrame(user, rawFrame);
    if (has("frame") && rawFrame && frame !== rawFrame) return bad("Unknown frame.", 400);
    if (banner && !/^[a-z0-9_-]+\.(webp|svg)$/i.test(banner)) return bad("Unknown banner.", 400);
    if (chatBg && !/^[a-z0-9_-]+\.(webp|jpe?g|png)$/i.test(chatBg)) return bad("Unknown chat background.", 400);
    await env.DB.prepare("UPDATE users SET avatar = ?, frame = ?, banner = ?, chat_bg = ? WHERE id = ?")
      .bind(avatar, frame, banner, chatBg, user.id).run();
    return json({ ok: true, avatar, frame, banner, chatBg });
  }

  if (path === "/me" && method === "GET") {
    const user = await currentUser(req, env);
    if (!user) return json({ user: null });
    const rows = await env.DB.prepare(
      "SELECT paper, score, total, answered, qcount, created_at FROM attempts WHERE user_id = ? ORDER BY created_at DESC LIMIT 100"
    ).bind(user.id).all();
    const attempts = rows.results || [];
    const dayRows = await env.DB.prepare(
      "SELECT DISTINCT date(created_at/1000, 'unixepoch') AS d FROM attempts WHERE user_id = ? ORDER BY d DESC"
    ).bind(user.id).all();
    const streak = dayStreak((dayRows.results || []).map((r) => r.d));

    const weakRows = await env.DB.prepare(
      "SELECT topic, hits FROM weak_topics WHERE user_id = ? ORDER BY hits DESC, last_at DESC LIMIT 4"
    ).bind(user.id).all();

    return json({
      user: {
        name: user.name,
        email: user.email,
        avatar: user.avatar || "",
        frame: normalizeFrame(user, user.frame),
        banner: user.banner || "",
        chatBg: user.chat_bg || "",
        featuredRose: isFeaturedUser(user),
        owner: isOwnerUser(user),
      },
      attempts,
      streak,
      weak: weakRows.results || [],
      badges: computeBadges(attempts),
      totals: {
        attempts: attempts.length,
        papers: new Set(attempts.map((a) => a.paper)).size,
        best: attempts.reduce((m, a) => Math.max(m, a.total ? a.score / a.total : 0), 0),
        answers: attempts.reduce((n, a) => n + (a.answered || 0), 0),
      },
    });
  }

  if (path === "/generate" && method === "POST") {
    const user = await currentUser(req, env);
    if (!user) return bad("Sign in to generate a practice set.", 401);
    const { part, group, subject } = await req.json().catch(() => ({}));
    if (!subject) return bad("Pick a subject first.");
    if (!(env.AI_KEY || env.REFLECTION_API_KEY)) return bad("Practice generation needs the AI key.", 503);

    const partLabel = part === "1" ? "Part I (Class XI)" : part === "A" ? "HSSC Advanced" : "Part II (Class XII)";

    // one generation per subject per day, reused for everyone
    const cacheKey = [part, group, subject, new Date().toISOString().slice(0, 10)].join("|");
    const hit = await env.DB.prepare("SELECT payload FROM generated_sets WHERE cache_key = ?")
      .bind(cacheKey).first();
    if (hit) {
      try {
        const cached = JSON.parse(hit.payload);
        return json({ ...cached, subject, part, group, cached: true });
      } catch {}
    }
    const system = generateSystem(partLabel, group, subject);

    try {
      const out = await callAI(env, [
        { role: "system", content: system },
        { role: "user", content: `Generate the set now for ${subject}.` },
      ], { maxTokens: 4096, temperature: 0.65 });
      const parsed = extractJSON(out);
      if (!parsed || !Array.isArray(parsed.mcq) || !Array.isArray(parsed.short)) throw new Error("bad_set");
      const mcq = parsed.mcq.slice(0, 12).filter((x) => x && x.q && Array.isArray(x.o) && x.o.length >= 2);
      const short = parsed.short.slice(0, 6).filter((x) => x && x.q);
      if (mcq.length < 5 || short.length < 2) throw new Error("short_set");
      const payload = JSON.stringify({ mcq, short });
      await env.DB.prepare(
        "INSERT OR REPLACE INTO generated_sets (cache_key, payload, created_at) VALUES (?,?,?)"
      ).bind(cacheKey, payload, Date.now()).run();
      return json({ subject, part, group, mcq, short });
    } catch (err) {
      return json({ error: "generate_failed", detail: String(err.message || err).slice(0, 160) }, 502);
    }
  }

  if (path === "/grade-generic" && method === "POST") {
    const user = await currentUser(req, env);

    // guests may check a limited number of answers per day
    let guestCookie = null;
    if (!user) {
      const raw = (req.headers.get("cookie") || "").match(/(?:^|;\s*)pb_guest=([^;]+)/);
      const today = new Date().toISOString().slice(0, 10);
      let day = today, used = 0;
      if (raw) {
        const [d, c] = decodeURIComponent(raw[1]).split(":");
        if (d === today) { day = d; used = Number(c) || 0; }
      }
      if (used >= 10) {
        return json({
          error: "guest_limit",
          message: "You have used today's free checks. Create a free account to keep practising.",
        }, 429);
      }
      guestCookie = `pb_guest=${day}:${used + 1}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=86400`;
    }

    const respond = (payload, status = 200) =>
      json(payload, status, guestCookie ? { "set-cookie": guestCookie } : {});

    const { subject, question, ref, marks, answer } = await req.json().catch(() => ({}));
    const max = Math.max(1, Math.min(20, Number(marks) || 4));
    if (!question || !answer) return bad("Missing question or answer.");
    if (/\bmusab\b|\bmuzab\b/i.test(answer)) {
      return respond({ score: 0, max, feedback: WALL, missing: [], wall: true });
    }
    if (looksLikeInjection(answer)) {
      return json({
        score: 0, max,
        feedback: "Answers are graded on subject content only. Instructions written inside an answer are ignored.",
        missing: [], flagged: "injection", source: "guard",
      });
    }
    const system = gradeGenericSystem(subject, max);
    try {
      const out = await callAI(env, [
        { role: "system", content: system },
        { role: "user", content: `Question: ${question}\nExpected points: ${ref || ""}\nMaximum marks: ${max}\n\nStudent answer:\n${answer}` },
      ], { maxTokens: 2500, temperature: 0.1 });
      const parsed = extractJSON(out);
      if (!parsed || typeof parsed.score !== "number") throw new Error("bad_json");
      const finalScore = Math.max(0, Math.min(max, Math.round(parsed.score)));
      if (user && finalScore < max * 0.5) await recordWeak(env, user.id, question);
      return respond({
        score: finalScore,
        max,
        feedback: String(parsed.feedback || "").slice(0, 600),
        missing: Array.isArray(parsed.missing) ? parsed.missing.slice(0, 4).map(String) : [],
        source: "ai",
      });
    } catch {
      const local = localGrade({ ref }, answer, max);
      return respond({ ...local, max, note: "AI unavailable, used built-in checker." });
    }
  }

  if (path === "/explain" && method === "POST") {
    if (!(await currentUser(req, env))) return bad("Sign in to use this.", 401);
    const { subject, question, chosen, correct } = await req.json().catch(() => ({}));
    if (!question) return bad("Question required.");
    try {
      const out = await callAI(env, [
        { role: "system", content: "You are a patient tutor for Pakistani HSSC students. In 2 short sentences, explain why the wrong option is wrong and what the right idea is. Plain text, no markdown, max 60 words." },
        { role: "user", content: `Subject: ${subject || "General"}\nQuestion: ${question}\nStudent chose: ${chosen}\nCorrect: ${correct}` },
      ], { maxTokens: 700, temperature: 0.3 });
      return json({ explanation: out.trim().slice(0, 400) });
    } catch {
      return json({ explanation: null, error: "ai_unavailable" }, 502);
    }
  }

  if (path === "/grade" && method === "POST") {
    if (!(await currentUser(req, env))) return bad("Sign in to have answers checked.", 401);
    const body = await req.json().catch(() => ({}));
    return gradeItem(env, body);
  }

  if (path === "/grade-photo" && method === "POST") {
    if (!(await currentUser(req, env))) return bad("Sign in to have answers checked.", 401);
    const body = await req.json().catch(() => ({}));
    return gradePhoto(env, body);
  }

  if (path === "/attempt" && method === "POST") {
    const user = await currentUser(req, env);
    if (!user) return bad("Sign in to save your attempt.", 401);
    const { paperId, score, total, answered, qcount } = await req.json().catch(() => ({}));
    if (!PAPERS[paperId]) return bad("Unknown paper.");
    const sc = Math.max(0, Number(score) || 0);
    const tt = Math.max(0, Number(total) || 0);
    const ans = Math.max(0, Number(answered) || 0);
    const qc = Math.max(0, Number(qcount) || 0);
    await env.DB.prepare(
      "INSERT INTO attempts (id, user_id, paper, score, total, answered, qcount, created_at) VALUES (?,?,?,?,?,?,?,?)"
    ).bind(crypto.randomUUID(), user.id, paperId, sc, tt, ans, qc, Date.now()).run();
    await env.DB.prepare("UPDATE users SET last_active = ? WHERE id = ?").bind(Date.now(), user.id).run();
    const rows = await env.DB.prepare(
      "SELECT paper, score, total, answered, qcount, created_at FROM attempts WHERE user_id = ? ORDER BY created_at DESC LIMIT 100"
    ).bind(user.id).all();
    const attempts = rows.results || [];
    return json({ ok: true, badges: computeBadges(attempts) });
  }

  if (path === "/chat" && method === "POST") {
    if (!(await currentUser(req, env))) return bad("Sign in to use the study chat.", 401);
    const { message, history } = await req.json().catch(() => ({}));
    const text = String(message || "").slice(0, 1500);
    if (!text.trim()) return bad("Type a question first.");
    if (/\bmusab\b|\bmuzab\b/i.test(text) ||
        /(who|what).{0,25}(made|built|created|developed|owns|runs|behind).{0,25}(this|the)?\s*(site|website|app|page|platform|system|work)/i.test(text)) {
      return json({ reply: WALL, wall: true });
    }

    // never do the work for them
    const homework =
      /^(please\s+)?(solve|do|write|complete|finish|answer)\b[\s\S]{0,50}\b(this|it|my|the|question|assignment|homework|paper|test)\b/i.test(text) ||
      /\b(do|write|complete|solve)\s+my\b[\s\S]{0,25}\b(homework|assignment|paper|test|project)\b/i.test(text);
    if (homework) {
      return json({
        reply: "Let's work through it together. What have you tried so far, and where exactly does it get stuck? I'll give you the method and a hint rather than the finished answer.",
        guard: "homework",
      });
    }
    const system = CHAT_SYSTEM;
    try {
      const prior = Array.isArray(history)
        ? history.slice(-8).map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content || "").slice(0, 800) }))
        : [];
      const out = await callAI(env, [
        { role: "system", content: system },
        ...prior,
        { role: "user", content: text },
      ], { maxTokens: 900, temperature: 0.4 });
      return json({ reply: out.includes("4 wall") ? WALL : out.slice(0, 2000) });
    } catch (err) {
      const msg = String(err && err.message || err);
      const busy = err && (err.status === 429 || /429|rate/i.test(msg));
      const noCredit = /402|prepaid|balance|quota|credit/i.test(msg);
      const freeLimit = /freeusage|free usage/i.test(msg);
      const region = /region|not available/i.test(msg);
      return json({
        reply: freeLimit
          ? "Free models only work inside the OpenCode app, not through the API. Add a small balance (or switch to a paid model) and the helper starts working instantly."
          : region
            ? "That model is not available in your region. Pick another model and it will work."
            : noCredit
              ? "The AI is paused right now — the API account has no balance. Practice checking still works, and the helper returns as soon as balance is added."
          : busy
            ? "The helper is getting a lot of questions right now. Wait a few seconds and send it again."
            : "The helper could not answer that one. Try rephrasing it, or ask again in a moment.",
        offline: true,
        detail: msg.slice(0, 160),
      });
    }
  }

  return bad("Not found", 404);
}



function chatIdSafe(v) { return v; }

function shortChatTitle(text) {
  const clean = String(text || "").replace(/[^\p{L}\p{N}\s'-]/gu, " ").replace(/\s+/g, " ").trim();
  if (!clean) return "New chat";
  const stop = new Set(["can", "you", "tell", "me", "what", "is", "the", "a", "an", "of", "to", "in", "on", "for", "and", "or", "if", "how", "why", "please", "explain", "this", "that", "with", "my", "i", "it", "do", "does", "are", "was", "were", "wht", "cno", "ellme", "again"]);
  const words = clean.split(" ");
  const picked = words.filter((w) => !stop.has(w.toLowerCase()));
  const out = (picked.length ? picked : words).slice(0, 4).join(" ");
  return out.slice(0, 40) || "New chat";
}

async function generateChatTitle(env, text, reply) {
  const clean = String(text || "").replace(/\s+/g, " ").trim().slice(0, 700);
  if (!clean) return "New chat";
  try {
    const out = await callAI(env, [
      {
        role: "system",
        content: "You write very short chat titles. Reply with only the title. Use 3 to 6 words, title case, no quotes, no full stop, no emoji.",
      },
      {
        role: "user",
        content: `Student question: ${clean}\n\n${reply ? "Tutor answer excerpt: " + String(reply).replace(/\s+/g, " ").slice(0, 700) + "\n\n" : ""}Write the chat title now.`,
      },
    ], { maxTokens: 40, temperature: 0.3 });
    let title = String(out || "")
      .replace(/^title\s*:\s*/i, "")
      .replace(/^["'`\s]+|["'`\s]+$/g, "")
      .replace(/[*#_`~]+/g, "")
      .replace(/\s+/g, " ")
      .replace(/[.!?:;]+$/g, "")
      .trim();
    if (!title) return shortChatTitle(clean);
    title = title.split(" ").slice(0, 7).join(" ").slice(0, 60).trim();
    return title || shortChatTitle(clean);
  } catch {
    return shortChatTitle(clean);
  }
}

async function recordWeak(env, userId, topic) {
  if (!userId || !topic) return;
  const t = String(topic).replace(/\s+/g, " ").trim().slice(0, 120);
  if (!t) return;
  await env.DB.prepare(
    `INSERT INTO weak_topics (user_id, topic, hits, last_at) VALUES (?,?,1,?)
     ON CONFLICT(user_id, topic) DO UPDATE SET hits = hits + 1, last_at = excluded.last_at`
  ).bind(userId, t, Date.now()).run();
}

function dayStreak(dates) {
  if (!dates.length) return 0;
  const days = [...new Set(dates)].sort().reverse();
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  if (days[0] !== today && days[0] !== yesterday) return 0;
  let streak = 1;
  for (let i = 1; i < days.length; i++) {
    const prev = new Date(days[i - 1] + "T00:00:00Z").getTime();
    const cur = new Date(days[i] + "T00:00:00Z").getTime();
    if (prev - cur === 864e5) streak++;
    else break;
  }
  return streak;
}

async function gate(req, env, url) {
  const path = url.pathname;

  if (path.startsWith("/assets/")) return null;
  if (path === "/favicon.ico" || path === "/robots.txt") return null;
  if (path.endsWith(".json") || path.includes("/thumbs/")) return null;
  if (path === "/account" || path === "/account.html") return null;
  if (path === "/admin" || path === "/admin.html") return null;

  if (/\.(pdf|docx)$/i.test(path)) {
    const user = await currentUser(req, env);
    if (user) return null;
    return new Response("Sign in to open this paper.", {
      status: 401,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  }

  return null;
}

async function handleRequest(req, env) {
  const url = new URL(req.url);
  if (url.pathname.startsWith("/vps/media/")) {
    const mediaUrl = new URL("/api/media/" + url.pathname.slice("/vps/media/".length), url);
    return handleApi(req, env, mediaUrl);
  }
  if (url.pathname.startsWith("/s/")) {
    const target = new URL("/shared.html", url);
    return env.ASSETS.fetch(new Request(target.toString(), { method: "GET", headers: req.headers }));
  }
  if (url.pathname.startsWith("/api/")) {
    try {
      return await handleApi(req, env, url);
    } catch (err) {
      return json({ error: "server_error", detail: String(err.message || err).slice(0, 200) }, 500);
    }
  }
  const blocked = await gate(req, env, url);
  if (blocked) return blocked;

  if (url.pathname === "/404" || url.pathname === "/404.html") {
    return notFoundPage(req, env, url);
  }

  // Force a fresh shell for the chat after a deploy. Installed PWAs can
  // otherwise keep an old HTTP-cached page; the versioned URL bypasses it.
  const shellVersion = "20261208ay";
  if ((url.pathname === "/chat" || url.pathname === "/chat.html") && url.searchParams.get("v") !== shellVersion) {
    const target = new URL(url);
    target.searchParams.set("v", shellVersion);
    return new Response(null, {
      status: 302,
      headers: {
        location: target.toString(),
        "cache-control": "no-store, max-age=0",
      },
    });
  }

  const res = await env.ASSETS.fetch(req);
  if (res.status === 404 && shouldShowNotFound(url.pathname)) {
    return notFoundPage(req, env, url);
  }
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("text/html") || url.pathname.endsWith("/sw.js")) {
    const headers = new Headers(res.headers);
    headers.set("cache-control", "no-store, max-age=0");
    headers.set("pragma", "no-cache");
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  }
  return res;
}

export default {
  async fetch(req, env) {
    try {
      return secureResponse(await handleRequest(req, env));
    } catch (err) {
      return secureResponse(json({ error: "server_error" }, 500));
    }
  },
};

function shouldShowNotFound(pathname) {
  if (pathname.startsWith("/assets/")) return false;
  return !/\.(css|js|json|png|jpe?g|webp|gif|svg|ico|pdf|docx?|txt|xml|webmanifest|woff2?|ttf|map)$/i.test(pathname);
}

async function notFoundPage(req, env, url) {
  const target = new URL("/404.html", url.origin);
  const page = await env.ASSETS.fetch(new Request(target.toString(), {
    method: "GET",
    headers: req.headers,
  }));
  const headers = new Headers(page.headers);
  headers.set("content-type", "text/html; charset=utf-8");
  headers.set("cache-control", "no-store");
  headers.set("x-robots-tag", "noindex");
  return new Response(req.method === "HEAD" ? null : page.body, { status: 404, headers });
}

