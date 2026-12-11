// Nyhetsläsare – klientdel (vanilla JS, ingen byggprocess)
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

const SUGGESTIONS = [
  { name: "SVT Kultur", url: "https://www.svt.se/kultur/rss.xml", region: "se" },
  { name: "SR Kulturnytt", url: "https://api.sr.se/api/rss/program/478", region: "se" },
  { name: "DN Kultur", url: "https://www.dn.se/rss/kultur/", region: "se" },
  { name: "Expressen Nöje", url: "https://feeds.expressen.se/noje/", region: "se" },
  { name: "Aftonbladet Nöjesbladet", url: "https://rss.aftonbladet.se/rss2/small/pages/sections/nojesbladet/", region: "se" },
  { name: "The Guardian Culture", url: "https://www.theguardian.com/culture/rss", region: "int" },
  { name: "BBC Entertainment & Arts", url: "https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml", region: "int" },
  { name: "Variety", url: "https://variety.com/feed/", region: "int" },
  { name: "The Hollywood Reporter", url: "https://www.hollywoodreporter.com/feed/", region: "int" },
  { name: "Pitchfork News", url: "https://pitchfork.com/feed/feed-news/rss", region: "int" },
];

const VERDICT_LABEL = { relevant: "Viktigt", maybe: "Kanske", irrelevant: "Ointressant" };
const TAB_TITLE = { feed: "Flöde", stories: "Stort nu", sources: "Källor", settings: "Inställningar" };

const state = { tab: "feed", view: "sorted", region: "", category: "", q: "", editing: null };

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (res.status === 401 && path !== "/api/login") {
    showLogin();
    throw new Error("Inte inloggad");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Fel ${res.status}`);
  return data;
}

function esc(s = "") {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function ago(iso) {
  const min = Math.round((Date.now() - new Date(iso)) / 60000);
  if (min < 1) return "nyss";
  if (min < 60) return `${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} tim`;
  const d = Math.round(h / 24);
  return d === 1 ? "1 dag" : `${d} dagar`;
}

// ---------- Inloggning ----------
function showLogin() {
  $("#app").classList.add("hidden");
  $("#login").classList.remove("hidden");
}
$("#login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await api("/api/login", { method: "POST", body: { password: $("#login-password").value } });
    $("#login").classList.add("hidden");
    start();
  } catch (err) {
    $("#login-error").textContent = err.message;
  }
});

// ---------- Flikar ----------
$$(".tabbar button").forEach((b) =>
  b.addEventListener("click", () => {
    state.tab = b.dataset.tab;
    $$(".tabbar button").forEach((x) => x.classList.toggle("active", x === b));
    $$(".tab").forEach((t) => t.classList.toggle("hidden", t.id !== "tab-" + state.tab));
    $("#view-title").textContent = TAB_TITLE[state.tab];
    window.scrollTo(0, 0);
    render();
  }),
);

function render() {
  if (state.tab === "feed") loadFeed();
  if (state.tab === "stories") loadStories();
  if (state.tab === "sources") loadSources();
  if (state.tab === "settings") loadSettings();
}

// ---------- Flöde ----------
$$("#view-chips .chip").forEach((c) =>
  c.addEventListener("click", () => {
    state.view = c.dataset.view;
    $$("#view-chips .chip").forEach((x) => x.classList.toggle("active", x === c));
    loadFeed();
  }),
);
$("#region-filter").addEventListener("change", (e) => { state.region = e.target.value; loadFeed(); });
$("#category-filter").addEventListener("change", (e) => { state.category = e.target.value; loadFeed(); });
let searchTimer;
$("#search").addEventListener("input", (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { state.q = e.target.value; loadFeed(); }, 250);
});

function itemHtml(i) {
  const verdict = i.feedback === "up" ? "relevant" : i.feedback === "down" ? "irrelevant" : i.ai?.verdict;
  const badges = [
    `<span class="badge region">${i.region === "se" ? "SE" : "INT"}</span>`,
    i.story?.hot ? `<span class="badge hot" title="${esc(i.story.label)}">🔥 ${i.story.sourceCount} medier</span>` :
      i.story ? `<span class="badge" title="${esc(i.story.label)}">${i.story.sourceCount} medier</span>` : "",
    i.ai?.category ? `<span class="badge">${esc(i.ai.category)}</span>` : "",
    verdict ? `<span class="badge ${verdict}">${VERDICT_LABEL[verdict]}${i.ai && !i.feedback ? " · " + i.ai.score : ""}</span>` : `<span class="badge">Osorterad</span>`,
  ].join("");
  return `<article class="card item ${verdict === "irrelevant" && state.view !== "hidden" ? "dim" : ""}" data-id="${i.id}">
    <div class="item-meta"><strong>${esc(i.sourceName)}</strong> · ${ago(i.published)}</div>
    <a class="item-title" href="${esc(i.link)}" target="_blank" rel="noopener">${esc(i.title)}</a>
    ${i.summary ? `<p class="item-summary">${esc(i.summary)}</p>` : ""}
    <div class="item-meta">${badges}</div>
    ${i.ai?.reason ? `<div class="item-reason">AI: ${esc(i.ai.reason)}</div>` : ""}
    <div class="item-actions">
      <button data-act="up" class="${i.feedback === "up" ? "on" : ""}" title="Intressant">👍</button>
      <button data-act="down" class="${i.feedback === "down" ? "on" : ""}" title="Ointressant">👎</button>
      <button data-act="star" class="${i.starred ? "on" : ""}" title="Spara">${i.starred ? "★" : "☆"}</button>
    </div>
  </article>`;
}

async function loadFeed() {
  const params = new URLSearchParams({ view: state.view, region: state.region, category: state.category, q: state.q });
  const data = await api("/api/items?" + params);
  const sel = $("#category-filter");
  sel.innerHTML = `<option value="">Alla kategorier</option>` +
    data.categories.map((c) => `<option ${c === state.category ? "selected" : ""}>${esc(c)}</option>`).join("");
  $("#feed-count").textContent = `${data.total} artiklar` + (data.total > data.items.length ? ` (visar ${data.items.length})` : "");
  $("#feed-list").innerHTML = data.items.length
    ? data.items.map(itemHtml).join("")
    : `<div class="empty">Inga artiklar här än.<br>Lägg till källor under 📡 Källor.</div>`;
}

$("#feed-list").addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-act]");
  if (!btn) return;
  const card = btn.closest(".item");
  const id = card.dataset.id;
  const act = btn.dataset.act;
  if (act === "star") {
    await api(`/api/items/${id}/star`, { method: "POST" });
  } else {
    const vote = btn.classList.contains("on") ? null : act;
    await api(`/api/items/${id}/feedback`, { method: "POST", body: { vote } });
  }
  loadFeed();
});

// ---------- Stort nu ----------
async function loadStories() {
  const { stories, hotThreshold } = await api("/api/stories");
  $("#stories-list").innerHTML = stories.length
    ? stories.map((s) => `<article class="card story">
        <div class="item-meta">
          <span class="badge ${s.sourceCount >= hotThreshold ? "hot" : ""}">${s.sourceCount >= hotThreshold ? "🔥 " : ""}${s.sourceCount} medier</span>
          ${s.regions.map((r) => `<span class="badge region">${r === "se" ? "SE" : "INT"}</span>`).join("")}
          <span>senast ${ago(s.latest)}</span>
        </div>
        <h3>${esc(s.label)}</h3>
        <div class="muted small">${s.sources.map(esc).join(", ")}</div>
        <ul>${s.items.slice(0, 8).map((i) => `<li><a href="${esc(i.link)}" target="_blank" rel="noopener">${esc(i.title)}</a> <span class="muted">– ${esc(i.sourceName)}</span></li>`).join("")}</ul>
      </article>`).join("")
    : `<div class="empty">Inga händelser som flera källor rapporterar om just nu.</div>`;
}

// ---------- Källor ----------
async function loadSources() {
  const sources = await api("/api/sources");
  $("#sources-list").innerHTML = sources.length
    ? sources.map((s) => `<div class="card source ${s.enabled ? "" : "disabled"}" data-id="${s.id}">
        <div>
          <div class="name">${esc(s.name)} <span class="badge region">${s.region === "se" ? "SE" : "INT"}</span> <span class="badge">${s.type.toUpperCase()}</span></div>
          <div class="muted small">${s.itemCount} artiklar${s.lastFetched ? " · hämtad " + ago(s.lastFetched) + " sedan" : ""}</div>
          ${s.lastError ? `<div class="error small">Fel: ${esc(s.lastError)}</div>` : ""}
        </div>
        <button data-edit="${s.id}">Ändra</button>
      </div>`).join("")
    : `<div class="empty">Inga källor än. Lägg till ett RSS-flöde eller välj bland förslagen nedan.</div>`;
  $$("[data-edit]").forEach((b) => b.addEventListener("click", () => openSource(sources.find((s) => s.id === b.dataset.edit))));

  const have = new Set(sources.map((s) => s.url));
  $("#suggestions-list").innerHTML = SUGGESTIONS.map((s, k) => `<div class="suggestion">
      <span>${esc(s.name)} <span class="badge region">${s.region === "se" ? "SE" : "INT"}</span></span>
      ${have.has(s.url) ? `<span class="muted small">Tillagd</span>` : `<button data-sugg="${k}">Lägg till</button>`}
    </div>`).join("");
  $$("[data-sugg]").forEach((b) => b.addEventListener("click", () => openSource({ ...SUGGESTIONS[b.dataset.sugg], type: "rss", enabled: true, isNew: true })));
}

$("#add-source-btn").addEventListener("click", () => openSource(null));
$("#src-type").addEventListener("change", (e) => $("#json-fields").classList.toggle("hidden", e.target.value !== "json"));

function openSource(s) {
  state.editing = s && !s.isNew ? s.id : null;
  $("#source-dialog-title").textContent = state.editing ? "Ändra källa" : "Ny källa";
  $("#src-name").value = s?.name || "";
  $("#src-url").value = s?.url || "";
  $("#src-type").value = s?.type || "rss";
  $("#src-region").value = s?.region || "se";
  $("#src-enabled").checked = s ? s.enabled !== false : true;
  const j = s?.json || {};
  $("#src-itemsPath").value = j.itemsPath || "";
  $("#src-title").value = j.title || "";
  $("#src-link").value = j.link || "";
  $("#src-date").value = j.date || "";
  $("#src-summary").value = j.summary || "";
  $("#src-headers").value = s?.headers || "";
  $("#json-fields").classList.toggle("hidden", $("#src-type").value !== "json");
  $("#src-delete").classList.toggle("hidden", !state.editing);
  $("#test-result").textContent = "";
  $("#source-dialog").showModal();
}

function sourceFromForm() {
  return {
    name: $("#src-name").value,
    url: $("#src-url").value,
    type: $("#src-type").value,
    region: $("#src-region").value,
    enabled: $("#src-enabled").checked,
    headers: $("#src-headers").value,
    json: {
      itemsPath: $("#src-itemsPath").value,
      title: $("#src-title").value,
      link: $("#src-link").value,
      date: $("#src-date").value,
      summary: $("#src-summary").value,
    },
  };
}

$("#src-test").addEventListener("click", async () => {
  const out = $("#test-result");
  out.textContent = "Testar…";
  try {
    const r = await api("/api/sources/test", { method: "POST", body: sourceFromForm() });
    out.innerHTML = `✅ Hittade ${r.count} artiklar. Exempel:<br>` + r.sample.map((i) => "• " + esc(i.title)).join("<br>");
  } catch (err) {
    out.innerHTML = `<span class="error">❌ ${esc(err.message)}</span>`;
  }
});
$("#src-cancel").addEventListener("click", () => $("#source-dialog").close());
$("#src-delete").addEventListener("click", async () => {
  if (!confirm("Ta bort källan och dess artiklar?")) return;
  await api(`/api/sources/${state.editing}`, { method: "DELETE" });
  $("#source-dialog").close();
  loadSources();
});
$("#source-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const body = sourceFromForm();
  try {
    $("#test-result").textContent = "Sparar och hämtar…";
    if (state.editing) await api(`/api/sources/${state.editing}`, { method: "PUT", body });
    else await api("/api/sources", { method: "POST", body });
    $("#source-dialog").close();
    loadSources();
  } catch (err) {
    $("#test-result").innerHTML = `<span class="error">${esc(err.message)}</span>`;
  }
});

// ---------- Inställningar ----------
async function loadSettings() {
  const s = await api("/api/settings");
  $("#s-aiEnabled").checked = s.aiEnabled;
  $("#s-apiKey").value = "";
  $("#s-apiKey-hint").textContent = s.apiKeyFromEnv
    ? "Nyckeln är satt på servern (ANTHROPIC_API_KEY)."
    : s.hasApiKey ? "En nyckel är sparad. Fyll i en ny för att byta." : "Ingen nyckel än. Skapa en på console.anthropic.com.";
  $("#s-model").innerHTML = s.models.map((m) => `<option value="${m.id}" ${m.id === s.model ? "selected" : ""}>${esc(m.label)}</option>`).join("");
  $("#s-effort").value = s.effort;
  $("#s-profile").value = s.profile;
  $("#s-refreshMinutes").value = s.refreshMinutes;
  $("#s-hotThreshold").value = s.hotThreshold;
  $("#s-keepDays").value = s.keepDays;
  const st = await api("/api/status");
  $("#stats").textContent = `${st.sources} källor · ${st.items} artiklar · ${st.ai.pending} väntar på AI` +
    (st.ai.lastError ? ` · Senaste AI-fel: ${st.ai.lastError}` : "");
}

$("#settings-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const body = {
    aiEnabled: $("#s-aiEnabled").checked,
    model: $("#s-model").value,
    effort: $("#s-effort").value,
    profile: $("#s-profile").value,
    refreshMinutes: $("#s-refreshMinutes").value,
    hotThreshold: $("#s-hotThreshold").value,
    keepDays: $("#s-keepDays").value,
  };
  if ($("#s-apiKey").value.trim()) body.apiKey = $("#s-apiKey").value.trim();
  await api("/api/settings", { method: "PUT", body });
  $("#settings-msg").textContent = "Sparat ✓";
  setTimeout(() => ($("#settings-msg").textContent = ""), 2000);
  loadSettings();
});

$("#reclassify-btn").addEventListener("click", async () => {
  if (!confirm("Låta AI:n bedöma alla artiklar på nytt?")) return;
  await api("/api/reclassify", { method: "POST" });
  pollStatus();
});

// ---------- Uppdatera & status ----------
$("#refresh-btn").addEventListener("click", async () => {
  const b = $("#refresh-btn");
  b.classList.add("spin");
  try {
    await api("/api/refresh", { method: "POST" });
    render();
    pollStatus();
  } finally {
    b.classList.remove("spin");
  }
});

let pollTimer;
async function pollStatus() {
  clearTimeout(pollTimer);
  try {
    const st = await api("/api/status");
    const el = $("#ai-status");
    if (!st.ai.configured) el.textContent = "AI av – lägg in nyckel";
    else if (st.ai.running) el.textContent = `🤖 sorterar… (${st.ai.pending} kvar)`;
    else if (st.ai.lastError) el.textContent = "⚠️ AI-fel";
    else el.textContent = st.ai.pending ? `🤖 ${st.ai.pending} väntar` : "🤖 klar";
    el.title = st.ai.lastError || "";
    if (st.ai.running) {
      pollTimer = setTimeout(async () => {
        await pollStatus();
        if (state.tab === "feed") loadFeed();
      }, 4000);
    }
  } catch {}
}

async function start() {
  $("#app").classList.remove("hidden");
  render();
  pollStatus();
  setInterval(() => { if (state.tab === "feed" && document.visibilityState === "visible") loadFeed(); pollStatus(); }, 120000);
}

(async () => {
  const a = await api("/api/auth");
  if (a.required && !a.authed) showLogin();
  else start();
})();

if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
