// Waypoint feed for the iPhone widget and the "Add to Waypoint" Siri Shortcut.
// The Supabase key stays here, in the Netlify env var SUPABASE_ANON_KEY.
const TABLE = "https://hmxjngqxmesqixuxmoel.supabase.co/rest/v1/tasks";
const TZ = "America/Phoenix";

function localDate(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

export default async (req) => {
  const key = Netlify.env.get("SUPABASE_ANON_KEY");
  if (!key) return json({ error: "missing key" }, 500);
  const h = { apikey: key, Authorization: `Bearer ${key}`, "content-type": "application/json" };

  if (req.method === "GET") {
    const since = localDate(-45);
    const url = `${TABLE}?select=id,title,timeframe,due_date,done,category,created_at` +
      `&timeframe=in.(daily,weekly,work_now)` +
      `&or=(done.eq.false,due_date.gte.${since},timeframe.eq.work_now)` +
      `&order=created_at.asc&limit=300`;
    const r = await fetch(url, { headers: h });
    if (!r.ok) return json({ error: "read failed" }, 502);
    const rows = await r.json();
    // Done work items pile up forever: keep only the open ones
    const tasks = rows
      .filter((t) => !(t.timeframe === "work_now" && t.done))
      .map((t) => ({ id: t.id, title: t.title, tf: t.timeframe, due: t.due_date, done: !!t.done, cat: t.category || null }));
    return json({ today: localDate(), tasks });
  }

  if (req.method !== "POST") return json({ error: "method" }, 405);
  let b;
  try { b = await req.json(); } catch { return json({ error: "bad json" }, 400); }

  if (b.op === "check") {
    if (!/^[\w-]{1,64}$/.test(String(b.id || ""))) return json({ error: "bad id" }, 400);
    const r = await fetch(`${TABLE}?id=eq.${b.id}`, {
      method: "PATCH", headers: h, body: JSON.stringify({ done: b.done !== false }),
    });
    return json({ ok: r.ok }, r.ok ? 200 : 502);
  }

  if (b.op === "add") {
    const title = String(b.title || b.name || "").trim().slice(0, 140);
    if (!title) return json({ error: "empty" }, 400);
    const list = String(b.list || "today").toLowerCase();
    let row;
    if (list === "work") row = { title, timeframe: "work_now", category: "todo", goal_id: null, due_date: null, done: false };
    else if (list === "tomorrow") row = { title, timeframe: "daily", goal_id: null, due_date: localDate(1), done: false };
    else row = { title, timeframe: "daily", goal_id: null, due_date: localDate(), done: false };
    const r = await fetch(TABLE, { method: "POST", headers: h, body: JSON.stringify(row) });
    return json({ ok: r.ok }, r.ok ? 200 : 502);
  }

  return json({ error: "unknown op" }, 400);
};

export const config = { path: "/api/widget" };
