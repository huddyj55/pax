// Pax on Alexa: "Alexa, open pax bot" / "Alexa, ask pax bot what is a black hole".
// Alexa sends what you said here. Pax answers with the same shared brain as the web page
// (same code: pax-core.js is built from index.html), and Alexa reads the reply out loud.
//
// Secrets (Edge Functions → Secrets):
//   ALEXA_SKILL_ID  your skill's ID (amzn1.ask.skill....). Requests from any other skill are refused.
//                   Until it's set, Pax answers but doesn't learn from Alexa.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import * as Pax from "./pax-core.js";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY") ?? SERVICE;
const SKILL_ID = Deno.env.get("ALEXA_SKILL_ID") ?? "";
const db = { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, "Content-Type": "application/json" };

// ---- keep the shared brain in memory between requests; only download it again when it changes
let brainStamp = "", feedUpto = 0;
const EPOCH_SRC: Record<string, string> = { chat: "c", import: "i", web: "w" };

async function loadBrain() {
  const r = await fetch(`${URL_}/rest/v1/pax_shared_brain?id=eq.1&select=updated_at,upto`, { headers: db });
  const [row] = await r.json();
  if (!row) return;
  if (row.updated_at !== brainStamp) {
    const full = await fetch(`${URL_}/rest/v1/pax_shared_brain?id=eq.1&select=brain,upto,updated_at`, { headers: db });
    const [b] = await full.json();
    Pax.setBrain(b.brain);
    brainStamp = b.updated_at;
    feedUpto = b.upto || 0;
  }
  // anything taught since the brain was last saved: remember it (no slow training needed to answer with it)
  const f = await fetch(`${URL_}/rest/v1/pax_shared_texts?id=gt.${feedUpto}&select=id,kind,content&order=id&limit=300`, { headers: db });
  for (const t of (await f.json()) as { id: number; kind: string; content: string }[]) {
    Pax.ingest(t.content, 0, EPOCH_SRC[t.kind] || "i");
    feedUpto = t.id;
  }
}

async function addLessons(rows: { kind: string; content: string }[]) {
  if (!SKILL_ID || !rows.length) return;
  await fetch(`${URL_}/rest/v1/pax_shared_texts`, {
    method: "POST", headers: { ...db, Prefer: "return=minimal" },
    body: JSON.stringify(rows.map((x) => ({ kind: x.kind, content: x.content.slice(0, 300000) }))),
  });
}

// ---- web search through the existing pax-search function (Alexa only waits about 8 seconds)
Pax.setWebSearch(async (query: string) => {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 5000);
  try {
    const r = await fetch(`${URL_}/functions/v1/pax-search`, {
      method: "POST", signal: ctl.signal,
      headers: { "Content-Type": "application/json", apikey: ANON, Authorization: `Bearer ${ANON}` },
      body: JSON.stringify({ q: query }),
    });
    if (!r.ok) return null;
    const res = await r.json();
    const seen = new Set<string>();
    const results = (res.results || []).filter((x: { text: string }) => !seen.has(x.text.slice(0, 80)) && seen.add(x.text.slice(0, 80)));
    if (!results.length) return null;
    const first = (results[0].text.match(/^[^.!?]+[.!?]/) || [results[0].text.slice(0, 200)])[0].trim();
    const learn = () => addLessons(results.map((x: { text: string }) => ({ kind: "web", content: x.text.slice(0, 3000) })));
    return { results, first, learn };
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
});

// ---- Alexa replies
type Attrs = { name?: string | null; topic?: string };
const say = (text: string, attrs: Attrs, end = false) => new Response(JSON.stringify({
  version: "1.0",
  sessionAttributes: attrs,
  response: {
    outputSpeech: { type: "PlainText", text },
    ...(end ? {} : { reprompt: { outputSpeech: { type: "PlainText", text: "Anything else?" } } }),
    shouldEndSession: end,
  },
}), { headers: { "Content-Type": "application/json" } });

function shorten(text: string, max = 700) {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return end > 100 ? cut.slice(0, end + 1) : cut + "…";
}

const BYE = /^(stop|cancel|bye|goodbye|good bye|exit|quit|that's all|that is all|never mind|nevermind)\.?$/i;

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Pax for Alexa is running.", { status: 200 });
  let body;
  try { body = await req.json(); } catch { return new Response("bad request", { status: 400 }); }

  const appId = body?.context?.System?.application?.applicationId ?? body?.session?.application?.applicationId;
  if (SKILL_ID && appId !== SKILL_ID) return new Response("wrong skill", { status: 403 });
  const ts = Date.parse(body?.request?.timestamp ?? "");
  if (!ts || Math.abs(Date.now() - ts) > 150000) return new Response("old request", { status: 400 });

  const rq = body.request;
  const attrs: Attrs = body?.session?.attributes ?? {};
  if (!SKILL_ID) console.log("ALEXA_SKILL_ID not set yet. This request came from skill:", appId);

  if (rq.type === "SessionEndedRequest") return say("", attrs, true);
  if (rq.type === "LaunchRequest") return say("Hi, I'm Pax. Ask me anything, or teach me something.", attrs);
  if (rq.type !== "IntentRequest") return say("Sorry, I didn't get that.", attrs);

  const intent = rq.intent?.name;
  if (intent === "AMAZON.StopIntent" || intent === "AMAZON.CancelIntent") return say("Bye!", attrs, true);
  if (intent === "AMAZON.HelpIntent") return say("Ask me a question, like what is a black hole, or tell me something, like my dog is called Bixby. I'll remember it.", attrs);
  if (intent === "AMAZON.FallbackIntent") return say("Sorry, I didn't catch that. Try saying it another way.", attrs);

  const text = String(rq.intent?.slots?.text?.value ?? "").trim();
  if (!text) return say("Sorry, I didn't catch that. Try again.", attrs);
  if (BYE.test(text)) return say("Bye!", attrs, true);

  try {
    await loadBrain();
    // this conversation's memory: your name and what we were just talking about
    Pax.PAX_CTX.name = attrs.name ?? null;
    Pax.PAX_CTX.lastTopic = attrs.topic ?? "";
    Pax.PAX_CTX.setName = (n: string) => { attrs.name = n; };

    // like the web page: what you say teaches Pax (searches don't)
    const isSearch = /^\s*(\/search|search( the web)?( for)?|look up|google)\s+/i.test(text);
    if (!isSearch) {
      Pax.ingest(text, 0, "c");
      EdgeRuntime.waitUntil(addLessons([{ kind: "chat", content: text }]));
    }
    const gen = await Pax.respond(text, {});
    if (gen.learn) EdgeRuntime.waitUntil(gen.learn());
    attrs.name = Pax.PAX_CTX.name;
    attrs.topic = Pax.PAX_CTX.lastTopic;
    return say(shorten(gen.text || "Tell me more!"), attrs);
  } catch (e) {
    console.error(e);
    return say("Sorry, my brain had a hiccup. Try again in a moment.", attrs);
  }
});
