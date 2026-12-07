// Pax web search (no AI summaries, only the pages' own text): searches the whole web with Tavily, reads the top pages, and adds Wikipedia.
// Works without a key (Tavily keyless, rate-limited). Optional secrets for more searches:
//   TAVILY_API_KEY (free 1,000 searches/month, no card)  or  BRAVE_API_KEY.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const BOT_UA = "PaxBot/1.3 (hobby chatbot)";
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

type Hit = { title: string; url: string; snippet: string };
type Result = { title: string; url: string; text: string; source: string };

async function get(url: string, init: RequestInit = {}, ms = 7000): Promise<Response | null> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { ...init, signal: ctl.signal, redirect: "follow" });
    return r.ok ? r : null;
  } catch { return null; } finally { clearTimeout(t); }
}
async function getJSON(url: string, init: RequestInit = { headers: { "User-Agent": BOT_UA } }, ms = 7000) {
  const r = await get(url, init, ms);
  try { return r ? await r.json() : null; } catch { return null; }
}
const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", mdash: "—", ndash: "–", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", middot: "·" };
function decode(s: string) {
  return s.replace(/&(#?[a-z0-9]+);/gi, (m, e) => {
    const k = e.toLowerCase();
    if (ENT[k] !== undefined) return ENT[k];
    if (k.startsWith("#x")) { const n = parseInt(k.slice(2), 16); return isNaN(n) ? m : String.fromCodePoint(n); }
    if (k.startsWith("#")) { const n = parseInt(k.slice(1), 10); return isNaN(n) ? m : String.fromCodePoint(n); }
    return m;
  });
}
const strip = (h: string) => decode(h.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return "web"; } };
const clean = (t: string) => t.replace(/[#*_>`|]+/g, " ").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\s+/g, " ").trim();

// ---- search engines
async function tavily(q: string, key: string): Promise<Hit[]> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (key) headers["Authorization"] = "Bearer " + key; else headers["X-Tavily-Access-Mode"] = "keyless";
  const d = await getJSON("https://api.tavily.com/search", { method: "POST", headers, body: JSON.stringify({ query: q, max_results: 6, search_depth: "basic", include_answer: false }) }, 12000);
  return (d?.results ?? []).map((r: { title?: string; url: string; content?: string }) => ({ title: clean(r.title || ""), url: r.url, snippet: clean(r.content || "") }));
}
async function brave(q: string, key: string): Promise<Hit[]> {
  const d = await getJSON(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=8`, { headers: { "Accept": "application/json", "X-Subscription-Token": key } });
  return (d?.web?.results ?? []).map((r: { title: string; url: string; description?: string }) => ({ title: strip(r.title || ""), url: r.url, snippet: strip(r.description || "") }));
}

// ---- read the main text of a web page
async function pageText(url: string): Promise<string> {
  const r = await get(url, { headers: { "User-Agent": BROWSER_UA, "Accept": "text/html", "Accept-Language": "en-US,en;q=0.9" } }, 5000);
  if (!r) return "";
  if (!/html|text/.test(r.headers.get("content-type") || "")) return "";
  let html = (await r.text()).slice(0, 1_500_000);
  html = html.replace(/<(script|style|noscript|svg|nav|header|footer|aside|form|button|iframe|figure)[\s\S]*?<\/\1>/gi, " ");
  const paras = [...html.matchAll(/<(p|li|h2|h3)[^>]*>([\s\S]*?)<\/\1>/gi)]
    .map((m) => strip(m[2]))
    .filter((t) => t.length > 60 && /[.!?]/.test(t) && !/cookie|subscribe|sign up|newsletter|javascript|advertis|privacy policy|all rights reserved/i.test(t));
  let out = "";
  for (const t of paras) { if (out.length + t.length > 2500) break; out += (out ? " " : "") + (/[.!?]$/.test(t) ? t : t + "."); }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  let q = "";
  try { q = String((await req.json()).q ?? ""); } catch { /* ignore */ }
  q = q.replace(/\s+/g, " ").trim().slice(0, 300);
  if (!q) return json({ results: [] });
  const enc = encodeURIComponent(q);
  const tavilyKey = Deno.env.get("TAVILY_API_KEY") || "", braveKey = Deno.env.get("BRAVE_API_KEY") || "";

  const [hits0, wikiSearch] = await Promise.all([
    tavily(q, tavilyKey),
    getJSON(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${enc}&srlimit=2&format=json`),
  ]);
  let hits = hits0, engine = "Tavily";
  if (!hits.length && braveKey) { hits = await brave(q, braveKey); engine = "Brave"; }

  const results: Result[] = [];

  // the top websites: search excerpt + the page's own text
  const sites = hits.filter((h) => /^https?:\/\//.test(h.url)).slice(0, 4);
  const texts = await Promise.all(sites.map((h) => pageText(h.url)));
  sites.forEach((h, i) => {
    let text = h.snippet;
    if (texts[i] && !texts[i].includes(h.snippet.slice(0, 40))) text = (text ? text + " " : "") + texts[i];
    if (text && text.length > 40) results.push({ title: h.title || host(h.url), url: h.url, text: text.slice(0, 3000), source: host(h.url) });
  });

  const titles: string[] = (wikiSearch?.query?.search ?? []).map((x: { title: string }) => x.title);
  if (titles.length) {
    const ex = await getJSON(`https://en.wikipedia.org/w/api.php?action=query&prop=extracts&exintro=1&explaintext=1&redirects=1&titles=${encodeURIComponent(titles.join("|"))}&format=json`);
    const pages: { title: string; extract?: string }[] = Object.values(ex?.query?.pages ?? {});
    pages.sort((a, b) => titles.indexOf(a.title) - titles.indexOf(b.title));
    for (const p of pages) {
      const text = (p.extract ?? "").trim();
      if (text.length < 40 || results.some((r) => r.url.includes("wikipedia.org/wiki/" + encodeURIComponent(p.title.replace(/ /g, "_"))))) continue;
      results.push({ title: p.title, url: `https://en.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, "_"))}`, text: text.slice(0, 3000), source: "Wikipedia" });
    }
  }
  return json({ query: q, engine: hits.length ? engine : "Wikipedia only", results: results.slice(0, 8) });
});
