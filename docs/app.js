// Nyhetsläsare – klientdel (vanilla JS, ingen byggprocess)
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];


const VERDICT_LABEL = { relevant: "Viktigt", maybe: "Kanske", irrelevant: "Ointressant" };
const TAB_TITLE = { feed: "Flöde", stories: "Stort nu", agenda: "Agenda", saved: "Sparat", sources: "Källor", settings: "Inställningar" };
// Sammanfattningar hålls isär per flik, så att samma nyhet kan vara öppen på ett ställe men inte ett annat.
const TAB_CTX = { feed: "feed", stories: "story", saved: "saved" };

const state = {
  tab: "feed", view: "sorted", region: "", category: "", q: "", editing: null, savedView: "starred",
  time: localStorage.getItem("nyhetslasare-time") || "1",
  sort: localStorage.getItem("nyhetslasare-sort") === "arrival" ? "arrival" : "published",
  // Extra flöden bredvid (datorvyn), kolumn 2–4.
  focus2: "", focus3: "", focus4: "",
  view2: "sorted", region2: "int", category2: "",
  view3: "hot", region3: "", category3: "",
  view4: "sorted", region4: "se", category4: "",
  ...JSON.parse(localStorage.getItem("nyhetslasare-feed2") || "{}"),
  ...JSON.parse(localStorage.getItem("nyhetslasare-feed3") || "{}"),
  ...JSON.parse(localStorage.getItem("nyhetslasare-feed4") || "{}"),
};
const showThumbs = () => localStorage.getItem("nyhetslasare-thumbs") === "on"; // dolda som standard
const twoClickRead = () => localStorage.getItem("nyhetslasare-read-clicks") === "2";
let undoMsNow = 30e3; // från inställningen undoSeconds (läst-bocken, tummen ned)
// Antal extra flöden bredvid det vanliga (0–3), bara i datorvyn.
const EXTRA_COLS = [2, 3, 4];
function savedExtra() {
  const n = localStorage.getItem("nyhetslasare-cols");
  if (n !== null) return Math.max(0, Math.min(3, Number(n) || 0));
  return localStorage.getItem("nyhetslasare-split") === "on" ? 1 : 0; // äldre inställning
}
const extraCount = () => (isDesktop() ? savedExtra() : 0);
const activeCols = () => EXTRA_COLS.slice(0, extraCount());
const splitOn = () => extraCount() > 0;

// Läge: "server" om appen körs med Node-servern, "cloud" om den är ansluten
// till molntjänsten på Cloudflare, annars "local" där allt sker i webbläsaren
// (t.ex. på GitHub Pages).
let localBackend = null;
const CLOUD_KEY = "nyhetslasare-cloud";
let cloud = JSON.parse(localStorage.getItem(CLOUD_KEY) || "null"); // { url, token }

async function detectMode() {
  try {
    const res = await fetch("api/auth", { headers: { Accept: "application/json" } });
    const data = await res.json();
    if (data.mode === "server") return data;
  } catch {}
  if (cloud?.url) {
    try {
      return await api("/api/auth", { signal: AbortSignal.timeout(12000) });
    } catch (err) {
      const why = err?.name === "TimeoutError" ? "inget svar" : err.message;
      return { mode: "cloud", required: true, authed: false, error: `Kunde inte nå molntjänsten (${why}). Försök igen, eller välj fristående läge nedan.` };
    }
  }
  localBackend = await import("./local/backend.js");
  return localBackend.request("GET", "/api/auth");
}

async function api(path, opts = {}) {
  if (localBackend) {
    try {
      return await localBackend.request(opts.method || "GET", path, opts.body);
    } catch (err) {
      console.error(err);
      throw err;
    }
  }
  const base = cloud?.url ? cloud.url : "";
  const auth = cloud?.token ? { Authorization: `Bearer ${cloud.token}` } : {};
  const res = await fetch(base + path, {
    ...opts,
    headers: { "Content-Type": "application/json", ...auth, ...(opts.headers || {}) },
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

// ---------- Direkt respons ----------
// Knapptryck ändras i appen direkt, och ändringen skickas i bakgrunden (en i
// taget, i ordning). Säger molnet/servern ifrån återställs det som ändrats och
// ett meddelande visas.
let syncChain = Promise.resolve();
let syncPending = 0;
const syncIdle = () => syncPending === 0;
function sync(request, { revert, done } = {}) {
  syncPending++;
  const p = syncChain.then(request);
  syncChain = p.catch(() => {});
  p.then(
    () => {
      syncPending--;
      done?.();
    },
    (err) => {
      syncPending--;
      revert?.();
      toast(`Kunde inte spara: ${err.message}. Ändringen ångrades.`, 4500);
    },
  );
  return p;
}
let toastTimer = null;
function toast(text, ms = 1800) {
  const el = $("#toast");
  el.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.textContent = ""), ms);
}
function setSwitch(btn, on) {
  btn.setAttribute("aria-checked", String(on));
  btn.closest(".ctrl-row")?.classList.toggle("off", !on);
}

function esc(s = "") {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

// I Senast inkommet: visa när en äldre artikel kom in, så att ordningen går att förstå.
function arrivedNote(i, ctx) {
  if (ctx !== "feed" || state.sort !== "arrival" || !i.fetchedAt) return "";
  const lag = new Date(i.fetchedAt) - new Date(i.published);
  return lag > 15 * 60e3 ? ` · <span class="arrived">inkom ${ago(i.fetchedAt) === "nyss" ? "nyss" : "för " + ago(i.fetchedAt) + " sedan"}</span>` : "";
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
function showLogin(message = "") {
  window.__nyhetslasareStarted = true;
  $("#app").classList.add("hidden");
  $("#login").classList.remove("hidden");
  $("#login-cloud").classList.toggle("hidden", !cloud);
  if (cloud) $("#login-cloud-url").textContent = cloud.url;
  $("#login-error").textContent = message;
}
$("#login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const password = $("#login-password").value;
    await api("/api/login", { method: "POST", body: { password } });
    if (cloud) {
      cloud.token = password;
      localStorage.setItem(CLOUD_KEY, JSON.stringify(cloud));
      document.body.dataset.mode = "cloud";
    }
    $("#login").classList.add("hidden");
    start();
  } catch (err) {
    $("#login-error").textContent = err.message;
  }
});

$("#login-disconnect").addEventListener("click", () => {
  localStorage.removeItem(CLOUD_KEY);
  location.reload();
});

// ---------- Molnläge (Cloudflare) ----------
function cloudMsg(text, isError = false) {
  const el = $("#cloud-msg");
  el.textContent = text;
  el.classList.toggle("error", isError);
}

// Ansluter den här enheten till molntjänsten och flyttar (om du vill) över
// källor, profiler, sparat och inställningar från det fristående läget.
$("#cloud-connect").addEventListener("click", async () => {
  const url = $("#cloud-url").value.trim().replace(/\/+$/, "");
  const token = $("#cloud-password").value;
  if (!/^https?:\/\//.test(url)) return cloudMsg("Fyll i adressen till tjänsten, t.ex. https://nyhetslasare.ditt-namn.workers.dev", true);
  if (!token) return cloudMsg("Fyll i lösenordet (APP_PASSWORD).", true);
  const call = async (path, opts = {}) => {
    const res = await fetch(url + path, {
      ...opts,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  };
  const btn = $("#cloud-connect");
  btn.disabled = true;
  cloudMsg("Ansluter…");
  try {
    const a = await call("/api/auth");
    if (a.mode !== "cloud") throw new Error("Adressen svarar, men är inte Nyhetsläsarens molntjänst");
    if (!a.authed) throw new Error("Fel lösenord");
    const st = await call("/api/status");
    const local = await api("/api/export");
    const hasLocal = local.sources.length > 0 || local.items.length > 0;
    // Tomt moln: flytta över det som finns här. Moln med data: följ
    // inställningen (standard är att synka, alltså använda molnets data).
    const move = hasLocal && (st.fresh || cloudExisting() === "replace");
    if (move) {
      cloudMsg("Flyttar över…");
      const r = await call("/api/import", { method: "POST", body: local });
      cloudMsg(`Flyttade ${r.sources} källor och ${r.items} artiklar.`);
    }
    localStorage.setItem(CLOUD_KEY, JSON.stringify({ url, token }));
    location.reload();
  } catch (err) {
    const hint = err instanceof TypeError
      ? " Kontrollera adressen, och att den här sidans adress finns i ALLOWED_ORIGINS i tjänstens inställningar."
      : "";
    cloudMsg(`Kunde inte ansluta: ${err.message}.${hint}`, true);
  } finally {
    btn.disabled = false;
  }
});

// Inställning: vad som händer när enheten ansluter till ett moln som redan har data.
const CLOUD_EXISTING_KEY = "nyhetslasare-cloud-existing";
const cloudExisting = () => (localStorage.getItem(CLOUD_EXISTING_KEY) === "replace" ? "replace" : "sync");
function showCloudExisting() {
  const v = cloudExisting();
  $$("[name=cloud-existing]").forEach((r) => (r.checked = r.value === v));
  $("#cloud-existing-text").textContent = v === "sync"
    ? "Enheten använder molnets källor, inställningar, sparade och lästa artiklar och synkar med dina andra enheter. Det som finns sparat lokalt på enheten rörs inte. Är molnet tomt flyttas enhetens data dit."
    : "Varning: nästa gång den här enheten ansluter ersätts allt i molnet med enhetens data, även på dina andra enheter.";
  $("#cloud-existing-text").classList.toggle("warn", v === "replace");
}
$("#cloud-existing-choice").addEventListener("change", (e) => {
  if (e.target.value === "replace" && !confirm("Vill du verkligen ersätta molnets data när den här enheten ansluter?\n\nAllt i molnet (källor, profiler, inställningar, sparade och lästa artiklar) skrivs då över med den här enhetens data, och dina andra enheter får samma sak. Det går inte att ångra.")) {
    showCloudExisting();
    return;
  }
  localStorage.setItem(CLOUD_EXISTING_KEY, e.target.value);
  showCloudExisting();
});
showCloudExisting();

$("#cloud-disconnect").addEventListener("click", () => {
  if (!confirm("Koppla från molnet på den här enheten? Appen går tillbaka till fristående läge med det som finns sparat i den här webbläsaren. Molnets data finns kvar.")) return;
  localStorage.removeItem(CLOUD_KEY);
  location.reload();
});

// ---------- Flikar ----------
$$(".tabbar button").forEach((b) =>
  b.addEventListener("click", () => {
    state.tab = b.dataset.tab;
    $$(".tabbar button").forEach((x) => x.classList.toggle("active", x === b));
    $$(".tab").forEach((t) => t.classList.toggle("hidden", t.id !== "tab-" + state.tab));
    $("#view-title").textContent = TAB_TITLE[state.tab];
    renderPanel();
    window.scrollTo(0, 0);
    render();
    queueColScroll();
  }),
);

// Snabbknappen Svenskkoppling: på = Visa: Svenskkoppling, av = tillbaka till
// det som var valt innan. Med flera flöden bredvid varandra (dator) har varje
// flöde en egen knapp mellan antalet artiklar och Visar, och knappen i raden
// under rubriken göms.
const viewBeforeSe = {};
const viewKey = (k) => (k === 1 ? "view" : "view" + k);
function updateSeToggle() {
  let split = false;
  try { split = splitOn(); } catch {} // vid start, innan visningsläget är inläst
  const b = $("#se-toggle");
  b.classList.toggle("hidden", split || state.tab !== "feed" || !state.focus);
  b.classList.toggle("on", seOn(1));
  b.title = state.focus === "inrikes" ? "Visa bara händelser i Sverige" : "Visa bara nyheter med svenskkoppling";
  b.setAttribute("aria-pressed", String(seOn(1)));
  for (const cb of $$(".col-se")) {
    const k = Number(cb.dataset.col);
    const f = k === 1 ? state.focus : state["focus" + k] || state.focus;
    const on = seOn(k);
    cb.classList.toggle("hidden", !split || !f);
    cb.title = f === "inrikes" ? "Visa bara händelser i Sverige i det här flödet" : "Visa bara nyheter med svenskkoppling i det här flödet";
    cb.classList.toggle("on", on);
    cb.setAttribute("aria-pressed", String(on));
  }
}
// I Inrikes är Sverige ett eget filter ovanpå valet i Visa (state.se, se2 …).
const seKey = (k) => (k === 1 ? "se" : "se" + k);
const seOverlay = (k) => colFocus(k) === "inrikes";
const seOn = (k) => (seOverlay(k) ? Boolean(state[seKey(k)]) : state[viewKey(k)] === "swedish");
// Visa: 🇸🇪-koppling finns inte i Inrikes: blir Sorterat med Sverigefiltret på.
function fixSeView(k) {
  if (!seOverlay(k) || state[viewKey(k)] !== "swedish") return false;
  state[viewKey(k)] = "sorted";
  state[seKey(k)] = true;
  return true;
}
function toggleSe(k) {
  if (seOverlay(k)) {
    state[seKey(k)] = !state[seKey(k)];
    if (k !== 1) saveCol(k);
    resetShown(k);
    updateSeToggle();
    loadFeed();
    return;
  }
  const key = viewKey(k);
  if (state[key] === "swedish") state[key] = !viewBeforeSe[k] || viewBeforeSe[k] === "swedish" ? "sorted" : viewBeforeSe[k];
  else {
    viewBeforeSe[k] = state[key];
    state[key] = "swedish";
  }
  renderDropdown(key);
  if (k !== 1) saveCol(k);
  resetShown(k);
  updateSeToggle();
  loadFeed();
}
$("#se-toggle").addEventListener("click", () => toggleSe(1));
$$(".col-se").forEach((b) => b.addEventListener("click", () => toggleSe(Number(b.dataset.col))));

// ---------- Larm ----------
let alertCfg = null; // larminställningarna (alerts) från servern
let alertInfo = null; // { log, devices, publicKey, push }
const notifSupported = () => typeof Notification !== "undefined" && "serviceWorker" in navigator;
function deviceName() {
  const ua = navigator.userAgent;
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone/iPad" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "Enhet";
  const br = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "webbläsare";
  return `${os} – ${br}`;
}
function keyBytes(b64) {
  const s = atob(b64.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64.length + 3) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}
async function currentSub() {
  if (!notifSupported() || !("PushManager" in window)) return null;
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}
// Slår på larm för den här enheten: tillstånd för aviseringar och, med moln
// eller server, en prenumeration som tjänsten skickar larmen till.
async function enableDevice() {
  if (!notifSupported()) throw new Error("Den här webbläsaren kan inte visa aviseringar.");
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error("Aviseringar är blockerade. Tillåt dem i webbläsarens inställningar för sidan.");
  alertInfo ||= await api("/api/alerts");
  if (!alertInfo.push) return;
  if (!("PushManager" in window)) throw new Error("Den här webbläsaren kan inte ta emot larm när appen är stängd. På iPhone: lägg först till appen på hemskärmen.");
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  // Annan nyckel (t.ex. bytt från server till moln): börja om.
  if (sub && localStorage.getItem("nyhetslasare-push-key") !== alertInfo.publicKey) {
    await sub.unsubscribe().catch(() => {});
    sub = null;
  }
  sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(alertInfo.publicKey) });
  localStorage.setItem("nyhetslasare-push-key", alertInfo.publicKey);
  await api("/api/alerts/subscribe", { method: "POST", body: { subscription: sub.toJSON(), device: deviceName() } });
}
async function disableDevice() {
  const sub = await currentSub();
  if (sub) {
    await api("/api/alerts/unsubscribe", { method: "POST", body: { endpoint: sub.endpoint } }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  }
}
async function deviceState() {
  if (!notifSupported()) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  if (Notification.permission !== "granted") return "off";
  if (!alertInfo?.push) return "on";
  const sub = await currentSub();
  return sub && alertInfo.devices.some((d) => d.endpoint === sub.endpoint) ? "on" : "off";
}
function updateAlertToggle() {
  const b = $("#alert-toggle");
  b.classList.toggle("hidden", state.tab !== "feed" || !alertCfg);
  const on = Boolean(alertCfg?.enabled);
  b.classList.toggle("on", on);
  b.setAttribute("aria-pressed", String(on));
  b.title = on ? "Larm på (alla enheter). Tryck för att stänga av." : "Larm av. Tryck för att slå på (alla enheter).";
}
function setAlertsEnabled(on) {
  const prev = Boolean(alertCfg?.enabled);
  const show = (v) => {
    alertCfg = { ...(alertCfg || {}), enabled: v };
    updateAlertToggle();
    setSwitch($("#alerts-switch"), v);
  };
  show(on);
  sync(() => api("/api/settings", { method: "PUT", body: { alerts: { enabled: on } } }), {
    revert: () => show(prev),
    done: () => syncIdle() && state.tab === "settings" && loadAlerts(),
  });
  // Slås larmen på från en enhet som inte tar emot dem än: fråga direkt
  // (kräver ett tryck, därför här och inte senare).
  if (on) {
    deviceState().then(async (ds) => {
      if (ds !== "off") return;
      try {
        await enableDevice();
      } catch (err) {
        alert(err.message);
      }
      if (state.tab === "settings") loadAlerts();
    });
  }
}
$("#alert-toggle").addEventListener("click", () => setAlertsEnabled(!alertCfg?.enabled));
$("#alerts-switch").addEventListener("click", () => setAlertsEnabled(!alertCfg?.enabled));

async function loadAlerts() {
  const [s, info] = await Promise.all([api("/api/settings"), api("/api/alerts")]);
  alertCfg = s.alerts;
  alertInfo = info;
  updateAlertToggle();
  const a = alertCfg;
  $("#alerts-switch").setAttribute("aria-checked", String(a.enabled));
  $("#alerts-switch").closest(".ctrl-row").classList.toggle("off", !a.enabled);
  $("#alerts-text").textContent = a.enabled
    ? `På${a.since ? " sedan " + when(a.since) : ""}. Gäller alla enheter.` + (a.hours.all ? "" : ` Larm skickas ${String(a.hours.from).padStart(2, "0")}–${String(a.hours.to).padStart(2, "0")}.`) + (info.push ? ` Larm skickas till ${info.devices.length} ${info.devices.length === 1 ? "enhet" : "enheter"}.` : "")
    : "Av. Inga larm skickas till någon enhet.";
  const ds = await deviceState();
  const local = !info.push;
  $("#alert-device-text").textContent = {
    unsupported: "Den här webbläsaren kan inte visa aviseringar.",
    blocked: "Aviseringar är blockerade för appen i den här webbläsaren. Tillåt dem i webbläsarens inställningar för sidan.",
    off: local ? "Den här enheten visar inga larm än." : "Den här enheten tar inte emot larm än.",
    on: local ? "Den här enheten visar larm, men bara medan appen är öppen (fristående läge)." : "Den här enheten tar emot larm, även när appen är stängd.",
  }[ds];
  const devBtn = $("#alert-device-btn");
  devBtn.classList.toggle("hidden", ds === "unsupported" || ds === "blocked" || (ds === "on" && local));
  devBtn.textContent = ds === "on" ? "Sluta ta emot på den här enheten" : "Ta emot larm på den här enheten";
  devBtn.dataset.state = ds;
  $("#alert-test-btn").classList.toggle("hidden", ds !== "on");
  for (const k of ["score", "hot", "swedish", "priority"]) {
    $(`[data-rule="${k}"]`).checked = a[k].on;
    $(`[data-min="${k}"]`).value = a[k].min;
  }
  $('[data-rule="keywords"]').checked = a.keywords.on;
  if (document.activeElement !== $("#alert-words")) $("#alert-words").value = a.keywords.words.join(", ");
  $("#alert-max").value = a.maxPerHour;
  const hourOpts = Array.from({ length: 24 }, (_, h) => `<option value="${h}">${String(h).padStart(2, "0")}:00</option>`).join("");
  if (!$("#alert-from").options.length) {
    $("#alert-from").innerHTML = hourOpts;
    $("#alert-to").innerHTML = hourOpts;
  }
  $$("[name=alert-hours]").forEach((r) => (r.checked = r.value === (a.hours.all ? "all" : "window")));
  $("#alert-from").value = String(a.hours.from);
  $("#alert-to").value = String(a.hours.to);
  $("#alert-hours-row").classList.toggle("hidden", a.hours.all);
  $("#alert-focuses").innerHTML = (s.focuses || []).map((f) =>
    `<label class="switch-row"><input type="checkbox" value="${f.id}" ${a.focuses.includes(f.id) ? "checked" : ""}> ${esc(f.label)}</label>`).join("");
  $("#alert-log").innerHTML = info.log.length
    ? `<ul class="alert-log">${info.log.map((e) => `<li><span class="muted">${when(e.at)}</span> ${e.link ? `<a href="${esc(e.link)}" target="_blank" rel="noopener">${esc(e.title)}</a>` : esc(e.title)}
        <span class="muted">– ${esc(e.source || "")} · ${esc(e.reason)}${e.held ? ` · ej skickat (${esc(e.held)})` : ""}</span></li>`).join("")}</ul>`
    : `<p class="muted small">Inga larm än.</p>`;
}
async function saveAlertRules() {
  $("#alert-hours-row").classList.toggle("hidden", $("[name=alert-hours]:checked")?.value !== "window");
  const body = { keywords: { on: $('[data-rule="keywords"]').checked, words: $("#alert-words").value.split(",") } };
  for (const k of ["score", "hot", "swedish", "priority"]) body[k] = { on: $(`[data-rule="${k}"]`).checked, min: $(`[data-min="${k}"]`).value };
  body.focuses = $$("#alert-focuses input:checked").map((c) => c.value);
  body.maxPerHour = $("#alert-max").value;
  body.hours = { all: $("[name=alert-hours]:checked")?.value !== "window", from: $("#alert-from").value, to: $("#alert-to").value };
  await api("/api/settings", { method: "PUT", body: { alerts: body } });
  loadAlerts();
}
$("#alerts-card").addEventListener("change", (e) => {
  if (e.target.matches(".alert-rules input, .alert-rules textarea, #alert-focuses input, #alert-max, [name=alert-hours], #alert-from, #alert-to")) {
    saveAlertRules().catch((err) => {
      toast(`Kunde inte spara: ${err.message}. Ändringen ångrades.`, 4500);
      loadAlerts();
    });
  }
});
$("#alert-device-btn").addEventListener("click", async (e) => {
  const b = e.currentTarget;
  b.disabled = true;
  try {
    if (b.dataset.state === "on") await disableDevice();
    else await enableDevice();
  } catch (err) {
    alert(err.message);
  } finally {
    b.disabled = false;
    loadAlerts();
  }
});
$("#alert-test-btn").addEventListener("click", async (e) => {
  const b = e.currentTarget;
  b.disabled = true;
  try {
    const sub = await currentSub();
    const r = await api("/api/alerts/test", { method: "POST", body: { endpoint: sub?.endpoint } });
    b.textContent = r.ok ? "Testlarm skickat" : "Kunde inte skicka";
  } catch (err) {
    b.textContent = "Kunde inte skicka";
  } finally {
    setTimeout(() => { b.textContent = "Skicka testlarm"; b.disabled = false; }, 3000);
  }
});

// Snabbraden under rubriken (🇸🇪-koppling, larm, av/på) visas bara i Flöde.
function updateQuickRow() {
  $("#quick-row").classList.toggle("hidden", state.tab !== "feed");
}

function render() {
  document.body.classList.toggle("story-wide", state.tab === "stories" && activeStoryCols().length >= 2);
  updateQuickRow();
  updateSeToggle();
  updateFocusLabel();
  updateAlertToggle();
  updatePowerToggle();
  if (state.tab === "settings") loadAlerts();
  if (state.tab === "feed") loadFeed();
  if (state.tab === "stories") loadStories();
  if (state.tab === "agenda") loadAgenda();
  if (state.tab === "saved") loadSaved();
  if (state.tab === "sources") loadSources();
  if (state.tab === "settings") loadSettings();
}

// ---------- Flöde ----------
// Rullgardinsknappar: Ämne (bevakningsområde), Visa, Region, Typ
const FILTERS = {
  // Ämne byter bevakningsområde för första kolumnen.
  focus: { label: "Ämne", options: [] },
  view: {
    label: "Visa",
    options: [
      { value: "sorted", label: "Sorterat" },
      { value: "relevant", label: "Viktigt" },
      { value: "hot", label: "Många medier" },
      // Mjukt bindestreck: "Svensk-/koppling" på två rader när ordet inte får plats.
      { value: "swedish", label: "🇸🇪-koppling", wrap: true, notFor: "inrikes" },
      { value: "all", label: "Allt" },
      { value: "hidden", label: "Bortsorterat" },
    ],
  },
  region: {
    label: "Region",
    options: [
      { value: "", label: "Alla" },
      { value: "se", label: "Sverige" },
      { value: "int", label: "Internationellt", short: "Utland" },
    ],
  },
  category: { label: "Typ", options: [{ value: "", label: "Alla" }] },
  time: {
    label: "Visa först",
    options: [
      { value: "1", label: "Senaste timmen" },
      { value: "3", label: "Senaste 3 timmarna" },
      { value: "6", label: "Senaste 6 timmarna" },
      { value: "12", label: "Senaste 12 timmarna" },
      { value: "24", label: "Senaste dygnet" },
      { value: "48", label: "Senaste 2 dygnen" },
    ],
  },
};
// Stort nu: extra kolumner med andra ämnen (datorvyn).
// Stort nu: ämne per kolumn, även den första (datorvyn).
const STORY_COLS = [1, ...EXTRA_COLS];
for (const k of STORY_COLS) FILTERS["sfocus" + k] = { label: "Ämne", options: [] };
for (const k of STORY_COLS) state["sfocus" + k] = localStorage.getItem("nyhetslasare-story-focus" + k) || "";
for (const k of EXTRA_COLS) {
  // Ämne per kolumn: varje extra flöde kan visa ett annat bevakningsområde.
  FILTERS["focus" + k] = { label: "Ämne", options: [] };
  FILTERS["view" + k] = FILTERS.view;
  FILTERS["region" + k] = { ...FILTERS.region };
  FILTERS["category" + k] = { label: "Typ", options: [{ value: "", label: "Alla" }] };
}
const DEFAULTS = { view: "sorted", region: "", category: "", time: "1", focus2: "", focus3: "", focus4: "",
  focus2: "", focus3: "", focus4: "",
  view2: "sorted", region2: "int", category2: "", view3: "hot", region3: "", category3: "", view4: "sorted", region4: "se", category4: "" };

function renderDropdown(key) {
  const f = FILTERS[key];
  const el = $(`.dd[data-key="${key}"]`);
  // Svenskkoppling finns inte för Inrikes (där har allt svenskkoppling).
  const options = f.options.filter((o) => !o.notFor || o.notFor !== colFocus(colOf(key)));
  const current = options.find((o) => o.value === state[key]) || options[0] || { label: "…" };
  const open = el.classList.contains("open");
  el.classList.toggle("changed", key.startsWith("sfocus") ? false : key.startsWith("focus") ? key !== "focus" && (state[key] || state.focus) !== state.focus : state[key] !== DEFAULTS[key]);
  if (key.startsWith("view") || key.startsWith("focus")) updateSeToggle();
  el.innerHTML = `<button class="dd-btn" aria-haspopup="listbox" aria-expanded="${open}">
      <span class="dd-label"><span class="dd-label-text">${f.label}</span><svg class="dd-chevron" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></span>
      <span class="dd-value ${current.wrap ? "wrap" : ""}">${esc(current.short || current.label)}</span>
    </button>
    <div class="dd-menu" role="listbox">${options.map((o) =>
      `<button role="option" data-value="${esc(o.value)}" class="${o.value === state[key] ? "selected" : ""}">${esc(o.label)}</button>`).join("")}</div>`;
}

// Kolumnen (1–4) som en menynyckel hör till, t.ex. "view3" -> 3.
const colOf = (key) => Number(String(key).match(/[234]$/)?.[0] || 1);
// Ämnet som en kolumn visar. Tomt = samma som appens ämne.
const colFocus = (k) => (k === 1 ? state.focus : state["focus" + k] || state.focus);
const COL_FIELDS = ["focus", "view", "region", "category", "se"];
function saveCol(k) {
  localStorage.setItem("nyhetslasare-feed" + k, JSON.stringify(Object.fromEntries(COL_FIELDS.map((f) => [f + k, state[f + k]]))));
}

// Talar om för appen (och molnet) vilka extra ämnen som syns i kolumnerna,
// så att de också hämtas och AI-sorteras. Bara i datorvyn.
let serverExtraFocuses = [];
let shownFocuses = []; // ämnena som fönstret visade senast de skickades
let focusesSentAt = 0;
const FOCUS_RESEND_MS = 10 * 60e3;
async function syncExtraFocuses() {
  updateFocusLabel();
  updateFocusButtons();
  if (!isDesktop()) return;
  const want = [...new Set([...activeCols().map(colFocus), storyFocus(1), ...activeStoryCols().map(storyFocus)])].filter((f) => f && f !== state.focus).slice(0, 4);
  const shown = [state.focus, ...want];
  const drop = shownFocuses.filter((f) => !shown.includes(f));
  // Molnet lägger ihop alla fönsters ämnen. Skicka när något av våra saknas,
  // när en kolumn stängts och annars då och då, så att ämnena hålls vid liv.
  const missing = want.some((f) => !serverExtraFocuses.includes(f));
  if (!missing && !drop.length && Date.now() - focusesSentAt < FOCUS_RESEND_MS) return;
  const prev = { serverExtraFocuses, shownFocuses, focusesSentAt };
  serverExtraFocuses = [...new Set([...want, ...serverExtraFocuses.filter((f) => !drop.includes(f))])];
  shownFocuses = shown;
  focusesSentAt = Date.now();
  try {
    await api("/api/settings", { method: "PUT", body: { extraFocuses: want, dropFocuses: drop } });
    if (missing) pollStatus();
  } catch (err) {
    ({ serverExtraFocuses, shownFocuses, focusesSentAt } = prev);
    toast("Kunde inte spara ämnena för kolumnerna: " + err.message);
  }
}

// Påminn molnet om kolumnernas ämnen då och då, så att de fortsätter hämtas
// och sorteras även när andra fönster eller enheter visar andra ämnen.
// Hämtar först vad molnet har, så att ämnen som fallit bort skickas direkt.
async function refreshFocuses() {
  if (!isDesktop() || document.visibilityState !== "visible") return;
  try {
    const before = state.focus;
    showFocus(await api("/api/settings"));
    if (state.focus !== before) render(); // ämnet byttes i ett annat fönster
  } catch {
    // Nästa gång fönstret visas eller om 5 minuter.
  }
}
setInterval(refreshFocuses, 5 * 60e3);
document.addEventListener("visibilitychange", refreshFocuses);

function setOpen(el, open) {
  el.classList.toggle("open", open);
  el.querySelector(".dd-btn")?.setAttribute("aria-expanded", String(open));
}

function closeDropdowns(except) {
  $$(".dd.open").forEach((d) => d !== except && setOpen(d, false));
}

$$(".dd").forEach((el) => {
  renderDropdown(el.dataset.key);
  el.addEventListener("click", (e) => {
    const opt = e.target.closest(".dd-menu button");
    const key = el.dataset.key;
    if (opt) {
      if (key === "focus") {
        setOpen(el, false);
        if (opt.dataset.value !== state.focus) setFocus(opt.dataset.value);
        return;
      }
      if (key.startsWith("sfocus")) {
        state[key] = opt.dataset.value;
        localStorage.setItem("nyhetslasare-story-focus" + colOf(key), state[key]);
        setOpen(el, false);
        renderDropdown(key);
        loadStories();
        syncExtraFocuses();
        return;
      }
      state[key] = opt.dataset.value;
      if (key.startsWith("focus")) {
        // Nytt ämne i en extra kolumn: Typ gäller inte längre.
        const k = colOf(key);
        state["category" + k] = "";
        fixSeView(k);
        renderDropdown("category" + k);
        renderDropdown("view" + k);
        updateSeToggle();
      }
      setOpen(el, false);
      renderDropdown(key);
      if (key === "time") {
        localStorage.setItem("nyhetslasare-time", state.time);
        loadStories();
      } else {
        const col = key.match(/[234]$/);
        if (col) saveCol(col[0]);
        resetShown(col ? Number(col[0]) : 1);
        loadFeed();
        if (key.startsWith("focus")) syncExtraFocuses();
      }
    } else if (e.target.closest(".dd-btn")) {
      closeDropdowns(el);
      setOpen(el, !el.classList.contains("open"));
    }
  });
});
document.addEventListener("click", (e) => {
  if (e.target.isConnected && !e.target.closest(".dd")) closeDropdowns();
});

function toggleSearch() {
  const input = $("#search");
  const show = !input.classList.toggle("hidden");
  $("#search-toggle").classList.toggle("changed", show);
  $("#search-toggle-top").classList.toggle("on", show);
  if (show) input.focus();
  else if (state.q) {
    input.value = "";
    state.q = "";
    loadFeed();
  }
}
$("#search-toggle").addEventListener("click", toggleSearch);
$("#search-toggle-top").addEventListener("click", toggleSearch);
let searchTimer;
$("#search").addEventListener("input", (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { state.q = e.target.value; resetShown(1); loadFeed(); }, 250);
});

// "5 medier" eller "5 medier · 3 samma text" när flera har publicerat samma byråtext.
function mediaText(s) {
  const base = s.sourceCount === 1 ? "1 källa" : `${s.sourceCount} medier`;
  return s.copiedCount > 0 ? `${base} · ${s.copiedCount + 1} samma text` : base;
}
// "✓ AI-granskad" när extragranskningen har gått igenom alla artiklar i händelsen.
const VALUE_WORD = { hög: "högt", medel: "medelhögt", låg: "lågt" };
const ACUTE_WORD = { skjutning: "Skjutning", mord: "Mord", mordförsök: "Mordförsök", dödsolycka: "Dödsolycka" };
const acuteBadge = (s) => (s.acute ? `<span class="badge acute" title="Pågående eller nyss inträffad händelse – visas i Stort nu även med en källa">Just nu · ${ACUTE_WORD[s.acute] || esc(s.acute)}</span>` : "");
const checkedBadge = (s) => (s.checked
  ? `<span class="badge checked" title="AI:n har granskat att artiklarna gäller samma händelse och bedömt nyhetsvärdet">✓ granskad${VALUE_WORD[s.value] ? ` · ${VALUE_WORD[s.value]} nyhetsvärde` : ""}</span>`
  : "");

// ---------- Sammanfatta ----------
const briefs = new Map(); // id -> sammanfattning
const briefOpen = new Set();
const briefBusy = new Set();
const briefErr = new Map();
const currentSources = new Map(); // id -> antal medier som nu rapporterar om nyheten

// Själva innehållet i en sammanfattning (laddar, fel eller text).
function briefBody(id) {
  if (briefBusy.has(id)) {
    return `<div class="brief-loading"><span class="dot-spin"></span>AI skriver… Det kan ta upp till en minut.</div>`;
  }
  if (briefErr.has(id)) {
    return `<p class="error small">${esc(briefErr.get(id))}</p>
      <button class="link" data-act="rebrief">Försök igen</button>`;
  }
  const b = briefs.get(id);
  if (!b) return "";
  const now = currentSources.get(id) || 1;
  const stale = b.sourceCount && now > b.sourceCount;
  return `
    ${stale ? `<div class="brief-stale">Fler medier har rapporterat sedan sammanfattningen skrevs (${b.sourceCount} → ${now}). <button class="link" data-act="rebrief">Uppdatera</button></div>` : ""}
    <div class="brief-ingress">${ingressLines(b.ingress)}</div>
    ${b.why ? `<p class="brief-why"><strong>Därför är det viktigt:</strong> ${esc(b.why)}</p>` : ""}
    ${b.background.length ? `<details class="brief-bg"><summary>Bakgrund och turer</summary>
      <ul>${b.background.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>
      ${b.sources?.length ? `<div class="brief-sources">Källor: ${b.sources.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a>`).join(" · ")}</div>` : ""}
    </details>` : ""}
    <div class="brief-foot">AI-genererat${b.webSearch ? " med webbsökning" : ""} – kontrollera uppgifterna. <button class="link" data-act="rebrief">Gör om</button></div>`;
}

// I mobilvyn fälls sammanfattningen ut under inlägget; i datorvyn visas den i sidopanelen.
function briefHtml(id, ctx = "feed") {
  if (isDesktop() || !briefOpen.has(ctx + ":" + id)) return "";
  return `<div class="brief">${briefBody(id)}</div>`;
}

function briefButton(id, ctx = "feed") {
  if (isDesktop()) {
    const shown = panel && panel.id === id && panel.ctx === ctx;
    return `<button data-act="brief" class="brief-btn ${shown ? "on" : ""}">${shown ? "Visas till höger" : briefs.has(id) ? "Visa sammanfattning" : "Sammanfatta"}</button>`;
  }
  const open = briefOpen.has(ctx + ":" + id);
  const label = open ? "Dölj sammanfattning" : briefs.has(id) ? "Visa sammanfattning" : "Sammanfatta";
  return `<button data-act="brief" class="brief-btn ${open ? "on" : ""} ${briefs.has(id) && !open ? "ready" : ""}">${label}</button>`;
}

// ---------- Sidopanel (datorvyn) ----------
let panel = null; // { id, ctx, title, sourceName, link }

function renderPanel() {
  const el = $("#side-panel");
  // Panelen syns först när man tryckt Sammanfatta; dessförinnan får
  // kolumnerna hela bredden. Antalet kolumner styr panelens bredd.
  const cols = state.tab === "feed" ? extraCount() + 1 : state.tab === "stories" ? Number($("#story-cols").dataset.n) || 1 : 1;
  document.body.dataset.pcols = String(cols);
  const showPanel = isDesktop() && Boolean(TAB_CTX[state.tab]) && Boolean(panel) && panel.ctx === TAB_CTX[state.tab];
  el.classList.toggle("hidden", !showPanel);
  if (!showPanel) return;
  el.innerHTML = `<div class="panel-card" data-id="${panel.id}">
    <div class="panel-head">
      <div>
        <div class="item-meta">${esc(panel.sourceName || "")}</div>
        <a class="panel-title" href="${esc(panel.link || "#")}" target="_blank" rel="noopener">${esc(panel.title)}</a>
      </div>
      <button class="icon-btn" data-act="close-panel" aria-label="Stäng">✕</button>
    </div>
    <div class="brief">${briefBody(panel.id)}</div>
  </div>`;
}

$("#side-panel").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-act]");
  if (!btn || !panel) return;
  if (btn.dataset.act === "close-panel") {
    panel = null;
    rerenderCurrent();
  } else if (btn.dataset.act === "rebrief") {
    onBriefClick(panel.id, true, rerenderCurrent, panel.ctx);
  }
});

function rerenderCurrent() {
  if (state.tab === "feed") rerenderFeed();
  if (state.tab === "stories") rerenderStories();
  if (state.tab === "saved") rerenderSaved();
  renderPanel();
}

// ---------- Visning: mobil / dator ----------
const wideQuery = window.matchMedia("(min-width: 1000px)");
function layoutChoice() {
  return localStorage.getItem("nyhetslasare-layout") || "auto";
}
function isDesktop() {
  const c = layoutChoice();
  return c === "desktop" || (c === "auto" && wideQuery.matches);
}
function applyLayout() {
  document.body.classList.toggle("desktop", isDesktop());
  $$("[name=layout]").forEach((r) => (r.checked = r.value === layoutChoice()));
  applySplit();
  rerenderCurrent();
}
wideQuery.addEventListener("change", applyLayout);
// Designprofil (färgtema) per enhet. applyTheme finns i index.html.
const themeNow = () => localStorage.getItem("nyhetslasare-theme") || "standard";
$$("[name=theme]").forEach((r) => {
  r.checked = r.value === themeNow();
  r.addEventListener("change", () => {
    localStorage.setItem("nyhetslasare-theme", r.value);
    window.applyTheme?.();
  });
});
window.matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => window.applyTheme?.());
$$("[name=read-clicks]").forEach((r) => {
  r.checked = r.value === (twoClickRead() ? "2" : "1");
  r.addEventListener("change", () => {
    localStorage.setItem("nyhetslasare-read-clicks", r.value);
    toast("Sparat ✓");
    rerenderCurrent();
  });
});
$("#s-undoSeconds").addEventListener("change", (e) => {
  undoMsNow = Number(e.target.value) * 1000;
  rerenderCurrent();
});
$("#show-thumbs").checked = showThumbs();
$("#page-size").value = localStorage.getItem("nyhetslasare-pagesize") || "25";
$("#page-size").addEventListener("change", (e) => {
  localStorage.setItem("nyhetslasare-pagesize", e.target.value);
  resetShown();
  toast("Sparat ✓");
  if (lastFeedData) loadFeed();
});
$("#show-thumbs").addEventListener("change", (e) => {
  localStorage.setItem("nyhetslasare-thumbs", e.target.checked ? "on" : "off");
  rerenderCurrent();
});
$$("[name=layout]").forEach((r) =>
  r.addEventListener("change", () => {
    localStorage.setItem("nyhetslasare-layout", r.value);
    applyLayout();
  }),
);

async function onBriefClick(id, refresh, rerender, ctx = "feed", meta = {}) {
  const key = ctx + ":" + id;
  if (isDesktop()) {
    // Datorvyn: visa i sidopanelen; ett nytt tryck på samma nyhet stänger den.
    const same = panel && panel.id === id && panel.ctx === ctx;
    if (same && !refresh) {
      panel = null;
      return rerenderCurrent();
    }
    if (!same) panel = { id, ctx, ...meta };
    rerender = rerenderCurrent;
  } else if (!refresh && briefOpen.has(key)) {
    briefOpen.delete(key);
    return rerender();
  }
  briefOpen.add(key);
  briefErr.delete(id);
  if (briefs.has(id) && !refresh) return rerender();
  briefBusy.add(id);
  rerender();
  try {
    briefs.set(id, await api(`/api/items/${id}/brief`, { method: "POST", body: { refresh } }));
  } catch (err) {
    briefErr.set(id, err.message);
  } finally {
    briefBusy.delete(id);
    rerender();
  }
}

// Flagga från landskod (två regionala indikatorbokstäver).
function flag(code) {
  return String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}
const COUNTRY_NAMES = typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames(["sv"], { type: "region" }) : null;
function flagsHtml(codes = []) {
  if (!codes.length) return "";
  const names = codes.map((c) => { try { return COUNTRY_NAMES?.of(c) || c; } catch { return c; } });
  return `<span class="flags" title="${esc(names.join(", "))}" aria-label="${esc(names.join(", "))}">${codes.map(flag).join("")}</span>`;
}

const ICON_SAVE = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M6 3h12v18l-6-4.5L6 21z"/></svg>`;
const ICON_SAVED = `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M6 3h12v18l-6-4.5L6 21z"/></svg>`;
const ICON_READ = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>`;

// Nedräkning för inlägg som är på väg bort ur flödet.
function leaveText(until) {
  const s = Math.max(0, Math.ceil((until - Date.now()) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
function leaveBar(i) {
  const down = i.leaving.kind === "down";
  return `<div class="leave-bar">
    <span>${down ? "Ointressant · försvinner om" : "Läst · flyttas till Läst om"} <span class="leave-count" data-until="${i.leaving.until}">${leaveText(i.leaving.until)}</span></span>
    <button data-act="${down ? "undo-down" : "undismiss"}">Ångra</button>
  </div>`;
}

// Läst-bocken. Standard: en tryckning = läst och bort ur flödet efter
// ångra-tiden. Med inställningen Två tryck: första = läst (ligger kvar
// grönmarkerad), andra = bort.
const undoText = () => (undoMsNow % 60e3 === 0 ? `${undoMsNow / 60e3} min` : `${Math.round(undoMsNow / 1000)} s`);
function readButton(i, ctx) {
  if (ctx === "saved" && i.read) return `<button data-act="unread" class="restore-btn" title="Återställ till flödet">Återställ</button>`;
  // Två tryck-läget: ett tredje tryck (medan artikeln är på väg bort) gör den oläst.
  if (i.dismissed && twoClickRead()) return `<button data-act="unread" class="icon-act on read-on gone" title="Markera som oläst" aria-label="Markera som oläst">${ICON_READ}</button>`;
  if (i.dismissed) return `<button data-act="undismiss" class="icon-act on read-on gone" title="Ångra borttagningen" aria-label="Ångra">${ICON_READ}</button>`;
  // Ett tryck-läget: en grön (läst, t.ex. efter Ångra) bock avmarkeras med ett tryck till.
  if (i.read && !twoClickRead()) return `<button data-act="unread" class="icon-act on read-on" title="Markera som oläst" aria-label="Markera som oläst">${ICON_READ}</button>`;
  if (i.read) return `<button data-act="dismiss" class="icon-act on read-on" title="Tryck igen för att ta bort ur flödet" aria-label="Ta bort">${ICON_READ}</button>`;
  if (!twoClickRead()) return `<button data-act="dismiss" class="icon-act" title="Läst. Tas bort ur flödet efter ${undoText()} (går att ångra)" aria-label="Läst">${ICON_READ}</button>`;
  return `<button data-act="read" class="icon-act" title="Läst. Tryck två gånger för att ta bort ur flödet" aria-label="Läst">${ICON_READ}</button>`;
}

// Bara rubriker (Flöde): källa, tid, flagga, rubrik och Spara/Läst. Ett tryck
// på rubriken fäller ut inlägget.
const compactOn = () => localStorage.getItem("nyhetslasare-compact") === "on";
const expanded = new Set();
function renderCompactToggle() {
  for (const b of $$(".compact-toggle")) {
    b.classList.toggle("on", compactOn());
    b.setAttribute("aria-pressed", String(compactOn()));
    b.title = compactOn() ? "Visa hela inläggen" : "Visa bara rubriker";
  }
}
function compactHtml(i, ctx, view) {
  const leaving = i.leaving && view !== "hidden" ? i.leaving : null;
  return `<article class="card item compact ${leaving ? "leaving" : ""} ${i.read ? "read" : i.starred ? "saved" : ""}" data-id="${i.id}">
    ${flagsHtml(i.countries)}
    <div class="item-meta head"><strong>${esc(i.sourceName)}</strong>${i.focusLabel ? ` · <span class="focus-tag">${esc(i.focusLabel)}</span>` : ""} · ${ago(i.published)}${arrivedNote(i, ctx)}${i.read ? ` · <span class="read-note">Läst</span>` : ""}</div>
    <div class="compact-row">
      <button type="button" class="item-title compact-title" data-act="expand" title="Visa hela inlägget">${esc(i.title)}</button>
      <div class="compact-btns item-actions">
        <button data-act="star" class="icon-act ${i.starred ? "on saved-on" : ""}" title="${i.starred ? "Ta bort från Sparat" : "Spara"}" aria-label="Spara">${i.starred ? ICON_SAVED : ICON_SAVE}</button>
        ${readButton(i, ctx)}
      </div>
    </div>
    ${leaving ? leaveBar(i) : ""}
  </article>`;
}

function itemHtml(i, ctx = "feed", view = state.view) {
  if (i.brief && !briefs.has(i.id)) briefs.set(i.id, i.brief);
  currentSources.set(i.id, i.story?.sourceCount || 1);
  const compact = ctx === "feed" && compactOn();
  if (compact && !expanded.has(i.id)) return compactHtml(i, ctx, view);
  const verdict = i.verdict;
  const badges = [
    `<span class="badge region">${i.region === "se" ? "SE" : "INT"}</span>`,
    i.story ? `<span class="badge ${i.story.hot ? "hot" : ""}" title="${esc(i.story.label)}">${i.story.hot ? "🔥 " : ""}${mediaText(i.story)}</span>` : "",
    i.copied || i.ai?.wire ? `<span class="badge wire" title="Samma text finns hos flera medier, troligen från en nyhetsbyrå">Byråtext</span>` : "",
    i.ai?.category ? `<span class="badge">${esc(i.ai.category)}</span>` : "",
    i.textType && i.textType !== "news" ? `<span class="badge type">${esc(i.textTypeLabel)}</span>` : "",
    verdict ? `<span class="badge ${verdict}">${VERDICT_LABEL[verdict]}${i.ai && !i.feedback ? " · " + i.ai.score : ""}</span>` : `<span class="badge">Osorterad</span>`,
  ].join("");
  const dim = ctx === "feed" && verdict === "irrelevant" && view !== "hidden";
  const leaving = ctx === "feed" && i.leaving && view !== "hidden" ? i.leaving : null;
  const thumbs = showThumbs()
    ? `<button data-act="up" class="${i.feedback === "up" ? "on" : ""}" title="Intressant">👍</button>
      <button data-act="down" class="${i.feedback === "down" ? "on" : ""}" title="Ointressant">👎</button>`
    : "";
  return `<article class="card item ${dim ? "dim" : ""} ${leaving ? "leaving" : ""} ${i.read ? "read" : i.starred ? "saved" : ""}" data-id="${i.id}">
    ${flagsHtml(i.countries)}
    <div class="item-meta head"><strong>${esc(i.sourceName)}</strong>${i.focusLabel ? ` · <span class="focus-tag">${esc(i.focusLabel)}</span>` : ""} · ${ago(i.published)}${arrivedNote(i, ctx)}${i.read && ctx === "feed" ? ` · <span class="read-note">Läst</span>` : ""}${compact ? ` · <button type="button" class="link" data-act="collapse">Fäll ihop</button>` : ""}</div>
    <a class="item-title" href="${esc(i.link)}" target="_blank" rel="noopener">${esc(i.title)}</a>
    ${i.summary ? `<p class="item-summary">${esc(i.summary)}</p>` : ""}
    <div class="item-meta">${badges}</div>
    ${i.hiddenReason ? `<div class="item-reason">${esc(i.hiddenReason)}</div>` : i.ai?.reason ? `<div class="item-reason">AI: ${esc(i.ai.reason)}</div>` : ""}
    <div class="item-actions">
      ${briefButton(i.id, ctx)}
      <span class="spacer"></span>
      ${thumbs}
      <button data-act="star" class="icon-act ${i.starred ? "on saved-on" : ""}" title="${i.starred ? "Ta bort från Sparat" : "Spara"}" aria-label="Spara">${i.starred ? ICON_SAVED : ICON_SAVE}</button>
      ${readButton(i, ctx)}
    </div>
    ${leaving ? leaveBar(i) : ""}
    ${briefHtml(i.id, ctx)}
  </article>`;
}

// Ritar om flödet från senaste data utan att hämta igen (för sammanfattningar).
let lastFeedData = null;
const lastColData = {}; // kolumn -> svar, för de extra flödena
document.addEventListener("click", (e) => {
  if (!e.target.closest(".sort-toggle")) return;
  state.sort = state.sort === "arrival" ? "published" : "arrival";
  localStorage.setItem("nyhetslasare-sort", state.sort);
  renderSort();
  loadFeed();
});
renderSort();
document.addEventListener("click", (e) => {
  if (!e.target.closest(".compact-toggle")) return;
  localStorage.setItem("nyhetslasare-compact", compactOn() ? "off" : "on");
  expanded.clear();
  renderCompactToggle();
  rerenderFeed();
});
renderCompactToggle();

function rerenderFeed() {
  if (lastFeedData) $("#feed-list").innerHTML = lastFeedData.items.map((i) => itemHtml(i, "feed")).join("") + moreButton(lastFeedData, 1);
  for (const k of activeCols()) {
    if (lastColData[k]) $(`#feed${k}-list`).innerHTML = lastColData[k].items.map((i) => itemHtml(i, "feed", state["view" + k])).join("") + moreButton(lastColData[k], k);
  }
}

// Antal artiklar som visas åt gången per flöde (inställning per enhet) och hur
// många varje flöde visar just nu (växer med "Visa fler").
const pageSize = () => Number(localStorage.getItem("nyhetslasare-pagesize")) || 25;
const shown = {}; // kolumn (1–4) -> antal
const shownFor = (k) => shown[k] || pageSize();
function resetShown(k) {
  if (k === undefined) for (const key of Object.keys(shown)) delete shown[key];
  else delete shown[k];
}
function moreButton(d, k) {
  if (!d || d.total <= d.items.length) return "";
  const n = Math.min(pageSize(), d.total - d.items.length);
  return `<button type="button" class="more-btn" data-more="${k}">+ Visa ${n} till <span class="muted">(${d.items.length} av ${d.total})</span></button>`;
}
function listHtml(d, k, view, empty) {
  if (!d.items.length) return `<div class="empty">${empty}</div>`;
  return d.items.map((i) => itemHtml(i, "feed", view)).join("") + moreButton(d, k);
}
const countText = (d) => `${d.total} artiklar` + (d.total > d.items.length ? ` (visar ${d.items.length})` : "");
// Ordning: publiceringstid eller när appen hämtade artikeln.
// Ordningsvalet: texterna sitter på var sin sida av en "skylt" som vänds ett halvt varv.
function renderSort() {
  for (const b of $$(".sort-toggle")) {
    if (!b.querySelector(".sort-flip")) {
      b.innerHTML = `<span class="sort-pre">Visar:</span> <span class="sort-flip"><span class="sort-face front">Senast publicerat</span><span class="sort-face back" aria-hidden="true">Senast inkommet</span></span>`;
    }
    const arrival = state.sort === "arrival";
    b.querySelector(".sort-flip").classList.toggle("flipped", arrival);
    b.querySelector(".front").setAttribute("aria-hidden", String(arrival));
    b.querySelector(".back").setAttribute("aria-hidden", String(!arrival));
    b.setAttribute("aria-pressed", String(arrival));
  }
}

async function loadFeed() {
  const params = new URLSearchParams({ view: state.view, region: state.region, category: state.category, q: state.q, sort: state.sort, limit: shownFor(1), se: seOverlay(1) && state.se ? "1" : "" });
  const cols = activeCols();
  const colParams = (k) => new URLSearchParams({ focus: colFocus(k), view: state["view" + k], region: state["region" + k], category: state["category" + k], sort: state.sort, limit: shownFor(k), se: seOverlay(k) && state["se" + k] ? "1" : "" });
  const [data, ...extra] = await Promise.all([api("/api/items?" + params), ...cols.map((k) => api("/api/items?" + colParams(k)))]);
  lastFeedData = data;
  for (const k of EXTRA_COLS) delete lastColData[k];
  cols.forEach((k, n) => (lastColData[k] = extra[n]));
  const catsOf = (d) => [{ value: "", label: "Alla" }, ...d.categories.map((c) => ({ value: c, label: c }))];
  FILTERS.category.options = catsOf(data);
  for (const k of EXTRA_COLS) FILTERS["category" + k].options = catsOf(lastColData[k] || data);
  for (const key of ["category", ...EXTRA_COLS.map((k) => "category" + k)]) if (!$(`.dd[data-key="${key}"]`).classList.contains("open")) renderDropdown(key);
  $("#feed-count").textContent = countText(data);
  $("#feed-list").innerHTML = listHtml(data, 1, state.view, "Inga artiklar här än.<br>Tryck på uppdateringsknappen eller lägg till källor under Källor.");
  cols.forEach((k, n) => {
    const d = extra[n];
    $(`#feed${k}-count`).textContent = countText(d);
    $(`#feed${k}-list`).innerHTML = listHtml(d, k, state["view" + k], "Inga artiklar med de här valen.");
  });
  scheduleLeave([...data.items, ...extra.flatMap((d) => d.items)]);
}

// Ladda om flödet när ett inlägg som är på väg bort ska försvinna.
let leaveTimer;
function scheduleLeave(items) {
  clearTimeout(leaveTimer);
  const next = Math.min(...items.filter((i) => i.leaving).map((i) => i.leaving.until));
  if (Number.isFinite(next)) leaveTimer = setTimeout(() => state.tab === "feed" && loadFeed(), Math.max(0, next - Date.now()) + 400);
}
setInterval(() => $$(".leave-count").forEach((el) => (el.textContent = leaveText(Number(el.dataset.until)))), 1000);

// Flera kolumner bredvid varandra (datorvyn): varje kolumns lista rullar för
// sig och fyller höjden ned till fönstrets underkant. --cols-top är var
// kolumnerna börjar på sidan.
function updateColScroll() {
  const feed = state.tab === "feed" && document.body.classList.contains("split-feed");
  const stories = state.tab === "stories" && $("#story-cols").dataset.n !== "1";
  const on = isDesktop() && (feed || stories);
  document.body.classList.toggle("cols-scroll", on);
  if (!on) return;
  const el = feed ? $("#tab-feed .feed-cols") : $("#story-cols");
  const top = Math.round(el.getBoundingClientRect().top + window.scrollY);
  document.body.style.setProperty("--cols-top", top + "px");
}
let colScrollFrame = 0;
const queueColScroll = () => {
  cancelAnimationFrame(colScrollFrame);
  colScrollFrame = requestAnimationFrame(updateColScroll);
};
window.addEventListener("resize", queueColScroll);
new ResizeObserver(queueColScroll).observe(document.querySelector("main"));
new ResizeObserver(queueColScroll).observe(document.querySelector(".topbar"));

// Extra flöden bredvid (datorvyn): upp till fyra flöden totalt.
function applySplit() {
  const n = extraCount();
  document.body.classList.toggle("split-feed", n > 0);
  queueColScroll();
  document.body.dataset.cols = String(n + 1);
  renderPanel();
  for (const k of EXTRA_COLS) $(`#feed${k}-col`).classList.toggle("hidden", k > n + 1);
  updateSeToggle();
  const b = $("#split-toggle");
  b.disabled = n >= 3;
  $("#split-text").textContent = n >= 3 ? "4 av 4 flöden visas" : `Lägg till flöde bredvid · ${n + 1} av 4 visas`;
  b.title = n >= 3 ? "Fyra flöden är max. Stäng ett med krysset ovanför det." : "Lägg till ett flöde bredvid med egna val för Visa, Region och Typ (upp till fyra)";
}
$("#split-toggle").addEventListener("click", () => {
  const n = savedExtra();
  if (n >= 3) return;
  localStorage.setItem("nyhetslasare-cols", String(n + 1));
  applySplit();
  loadFeed();
  syncExtraFocuses();
});
// Stänger ett extra flöde. Flödena till höger om det flyttar ett steg åt vänster.
$$(".col-close:not(.story-close)").forEach((btn) => btn.addEventListener("click", () => {
  const n = savedExtra();
  const k = Number(btn.dataset.col);
  for (let j = k; j < n + 1; j++) {
    for (const f of COL_FIELDS) state[f + j] = state[f + (j + 1)];
  }
  // Den sista kolumnen som stängs får standardvalen igen.
  for (const f of COL_FIELDS) state[f + (n + 1)] = DEFAULTS[f + (n + 1)];
  for (const k2 of EXTRA_COLS) {
    // Svenskkopplingen är en knapp, inte en meny.
    for (const f of COL_FIELDS) if (FILTERS[f + k2]) renderDropdown(f + k2);
    saveCol(k2);
  }
  localStorage.setItem("nyhetslasare-cols", String(Math.max(0, n - 1)));
  applySplit();
  loadFeed();
  syncExtraFocuses();
}));

// Knapparna på ett inlägg, i Flöde och i Sparat.
function itemClicks(listEl, ctx, rerender, reload) {
  listEl.addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-act]");
    if (!btn) return;
    const card = btn.closest(".item");
    const id = card.dataset.id;
    const act = btn.dataset.act;
    if (act === "expand" || act === "collapse") {
      act === "expand" ? expanded.add(id) : expanded.delete(id);
      return rerender();
    }
    if (act === "brief" || act === "rebrief") {
      const meta = {
        title: $(".item-title", card)?.textContent,
        link: $(".item-title", card)?.getAttribute("href"),
        sourceName: $(".item-meta strong", card)?.textContent,
      };
      return onBriefClick(id, act === "rebrief", rerender, ctx, meta);
    }
    // Ändra direkt i appen, skicka i bakgrunden.
    const lists = [lastFeedData, ...Object.values(lastColData), lastSavedData].filter(Boolean);
    const targets = lists.flatMap((d) => d.items.filter((i) => i.id === id));
    const before = targets.map((i) => ({ ...i }));
    const savedBefore = lastSavedData ? [...lastSavedData.items] : null;
    const until = Date.now() + undoMsNow;
    let request;
    if (act === "star") {
      const on = !targets[0]?.starred;
      for (const i of targets) i.starred = on;
      request = () => api(`/api/items/${id}/star`, { method: "POST" });
    } else if (["read", "dismiss", "undismiss", "unread"].includes(act)) {
      for (const i of targets) {
        if (act === "read" || act === "undismiss") Object.assign(i, { read: true, dismissed: false, leaving: null });
        if (act === "dismiss") Object.assign(i, { read: true, dismissed: true, leaving: { kind: "dismiss", until } });
        if (act === "unread") Object.assign(i, { read: false, dismissed: false, leaving: null });
      }
      const readState = { read: "read", dismiss: "dismiss", undismiss: "read", unread: "unread" }[act];
      request = () => api(`/api/items/${id}/read`, { method: "POST", body: { state: readState } });
    } else {
      const vote = act === "undo-down" || btn.classList.contains("on") ? null : act;
      for (const i of targets) {
        i.feedback = vote;
        if (vote === "down") i.leaving = { kind: "down", until };
        else if (i.leaving?.kind === "down") i.leaving = null;
      }
      request = () => api(`/api/items/${id}/feedback`, { method: "POST", body: { vote } });
    }
    // Under Sparat försvinner det som inte längre hör hemma i vyn.
    if (lastSavedData && ctx === "saved") {
      lastSavedData.items = lastSavedData.items.filter((i) => (state.savedView === "read" ? i.read : i.starred));
    }
    rerenderFeed();
    rerenderSaved();
    sync(request, {
      revert: () => {
        targets.forEach((i, k) => {
          for (const key of Object.keys(i)) delete i[key];
          Object.assign(i, before[k]);
        });
        if (savedBefore) lastSavedData.items = savedBefore;
        rerenderFeed();
        rerenderSaved();
      },
      done: () => {
        if (act === "star") pollStatus(); // följ sammanfattningen som startar i bakgrunden
        if (syncIdle()) reload();
      },
    });
  });
}
itemClicks($("#feed-list"), "feed", () => rerenderFeed(), () => loadFeed());
// "+ Visa 25 till" längst ned i ett flöde.
for (const el of [$("#feed-list"), ...EXTRA_COLS.map((k) => $(`#feed${k}-list`))]) {
  el.addEventListener("click", (e) => {
    const b = e.target.closest(".more-btn");
    if (!b) return;
    const k = Number(b.dataset.more);
    shown[k] = shownFor(k) + pageSize();
    b.disabled = true;
    b.textContent = "Hämtar…";
    loadFeed();
  });
}
for (const k of EXTRA_COLS) itemClicks($(`#feed${k}-list`), "feed", () => rerenderFeed(), () => loadFeed());
itemClicks($("#saved-list"), "saved", () => rerenderSaved(), () => loadSaved());

// ---------- Sparat ----------
let lastSavedData = null;
function rerenderSaved() {
  if (lastSavedData) $("#saved-list").innerHTML = lastSavedData.items.map((i) => itemHtml(i, "saved")).join("");
}
async function loadSaved() {
  const data = await api("/api/items?" + new URLSearchParams({ view: state.savedView, focus: "all", limit: 500 }));
  lastSavedData = data;
  $$("#saved-choice span").forEach((sp, k) => {
    const n = k === 0 ? data.counts.starred : data.counts.read;
    sp.textContent = (k === 0 ? "Sparat" : "Läst") + (n ? ` (${n})` : "");
  });
  $("#saved-hint").textContent = state.savedView === "read"
    ? "Artiklar du markerat som lästa. Tryck Återställ för att lägga tillbaka en i flödet. Listan töms efter fem dagar."
    : "Artiklar du sparat för att granska senare. De ligger kvar i fem dagar (sparat i måndags försvinner på lördagen).";
  $("#saved-list").innerHTML = data.items.length
    ? data.items.map((i) => itemHtml(i, "saved")).join("")
    : `<div class="empty">${state.savedView === "read"
        ? "Inga lästa artiklar än. Tryck på bocken på en artikel i flödet när du läst den."
        : "Inget sparat än. Tryck på bokmärket på en artikel för att spara den här."}</div>`;
}
$$("[name=savedView]").forEach((r) => r.addEventListener("change", () => {
  state.savedView = r.value;
  loadSaved();
}));

// ---------- Stort nu ----------
// Tidsintervall i timmar. Det valda visas först, därefter resten i tur och ordning
// med en avdelare emellan.
const TIME_STEPS = [1, 3, 6, 12, 24, 48];

function hoursText(h) {
  if (h === 1) return "1 timme";
  if (h < 24) return `${h} timmar`;
  return h === 24 ? "1 dygn" : `${h / 24} dygn`;
}

function stepHeading(from, to, first) {
  if (first) return FILTERS.time.options.find((o) => Number(o.value) === to).label;
  const unit = to < 24 ? "timmar" : "dygn";
  const n = (h) => (to < 24 ? h : h / 24);
  return `${n(from)}–${n(to)} ${unit} sedan`;
}

function storyHtml(s, hotThreshold) {
  const MAX = 8;
  const line = (i) => `<a href="${esc(i.link)}" target="_blank" rel="noopener">${esc(i.title)}</a>
    <span class="muted">– ${esc(i.sourceName)} · ${ago(i.published)}</span>`;
  // Dubbletter (samma text hos flera medier) fälls ihop till en rad med antal i
  // parentes; resten syns när raden fälls ut.
  const dups = new Map();
  for (const i of s.items) if (i.dup) dups.set(i.dup, [...(dups.get(i.dup) || []), i]);
  const rows = [];
  const seen = new Set();
  for (const i of s.items) {
    if (!i.dup) { rows.push([i]); continue; }
    if (seen.has(i.dup)) continue;
    seen.add(i.dup);
    rows.push(dups.get(i.dup));
  }
  const li = ([i, ...rest]) => !rest.length ? `<li>${line(i)}</li>`
    : `<li><details class="dups"><summary>${line(i)} <span class="dup-count">(${rest.length + 1} samma text)</span></summary>
      <ul>${rest.map((r) => `<li>${line(r)}</li>`).join("")}</ul></details></li>`;
  const hot = s.independentCount >= hotThreshold;
  const bid = s.items[0].id;
  if (s.brief && !briefs.has(bid)) briefs.set(bid, s.brief);
  if (s.origin && !origins.has(bid)) origins.set(bid, s.origin);
  currentSources.set(bid, s.sourceCount);
  return `<article class="card story" data-brief-id="${bid}">
    ${flagsHtml(s.countries)}
    <div class="item-meta head">
      <span class="badge ${hot ? "hot" : ""}">${hot ? "🔥 " : ""}${mediaText(s)}</span>
      ${acuteBadge(s)}
      ${checkedBadge(s)}
      ${s.regions.map((r) => `<span class="badge region">${r === "se" ? "SE" : "INT"}</span>`).join("")}
      <span>senast ${ago(s.latest)}</span>
    </div>
    <h3>${esc(s.label)}</h3>
    <div class="muted small">${s.sources.map(esc).join(", ")}</div>
    <ul>${rows.slice(0, MAX).map(li).join("")}</ul>
    ${rows.length > MAX ? `<details class="more"><summary>Visa alla ${s.items.length} artiklar</summary><ul>${rows.slice(MAX).map(li).join("")}</ul></details>` : ""}
    <div class="item-actions">${briefButton(bid, "story")}${originButton(bid)}</div>
    ${originHtml(s)}
    ${briefHtml(bid, "story")}
  </article>`;
}

// ---------- Hitta tidpunkt (Stort nu) ----------
const origins = new Map(); // id -> svar
const originBusy = new Set();
const originErr = new Map();
const originOpen = new Set();
function clock(iso, dateOnly) {
  const d = new Date(iso);
  const day = d.toDateString() === new Date().toDateString() ? "i dag"
    : d.toDateString() === new Date(Date.now() - 864e5).toDateString() ? "i går"
    : d.toLocaleDateString("sv-SE", { weekday: "long", day: "numeric", month: "short" });
  return dateOnly ? day : `${day} kl. ${d.toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" })}`;
}
function originHtml(s) {
  const id = s.items[0].id;
  if (!originOpen.has(id)) return "";
  // Tidigast bland artiklarna i appen, som jämförelse (kräver ingen AI).
  const first = [...s.items].sort((a, b) => new Date(a.published) - new Date(b.published))[0];
  const own = `<div class="origin-own">Tidigast i dina källor: ${esc(first.sourceName)}, ${clock(first.published)}</div>`;
  if (originBusy.has(id)) return `<div class="origin"><div class="brief-loading"><span class="dot-spin"></span>AI letar efter när nyheten kom först … Det kan ta upp till en minut.</div>${own}</div>`;
  if (originErr.has(id)) return `<div class="origin"><div class="error small">${esc(originErr.get(id))}</div>${own}</div>`;
  const o = origins.get(id);
  if (!o) return "";
  const when = o.firstAt ? clock(o.firstAt, o.dateOnly) : "Gick inte att avgöra";
  const ahead = o.firstAt && new Date(o.firstAt) < new Date(first.published) - 60e3
    ? ` <span class="muted">(${agoBetween(o.firstAt, first.published)} före dina källor)</span>` : "";
  return `<div class="origin">
    <div class="origin-when"><strong>Först ute:</strong> ${esc(when)}${o.firstSource ? ` – ${o.link ? `<a href="${esc(o.link)}" target="_blank" rel="noopener">${esc(o.firstSource)}</a>` : esc(o.firstSource)}` : ""}${ahead}</div>
    ${o.note ? `<p class="origin-note">${esc(o.note)}${o.confidence ? ` <span class="muted">Säkerhet: ${esc(o.confidence)}.</span>` : ""}</p>` : ""}
    ${own}
    <div class="brief-foot">AI-genererat${o.webSearch ? " med webbsökning" : ", utan webbsökning"} – kontrollera uppgifterna. <button class="link" data-act="reorigin">Gör om</button></div>
  </div>`;
}
function agoBetween(a, b) {
  const min = Math.round((new Date(b) - new Date(a)) / 60e3);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return h < 48 ? `${h} tim${min % 60 ? " " + (min % 60) + " min" : ""}` : `${Math.round(h / 24)} dygn`;
}
async function onOriginClick(id, refresh) {
  if (!refresh && originOpen.has(id)) {
    originOpen.delete(id);
    return rerenderStories();
  }
  originOpen.add(id);
  originErr.delete(id);
  if (origins.has(id) && !refresh) return rerenderStories();
  originBusy.add(id);
  rerenderStories();
  try {
    origins.set(id, await api(`/api/items/${id}/origin`, { method: "POST", body: { refresh } }));
  } catch (err) {
    originErr.set(id, err.message);
  } finally {
    originBusy.delete(id);
    rerenderStories();
  }
}
function originButton(id) {
  const open = originOpen.has(id);
  return `<button data-act="origin" class="brief-btn ${open ? "on" : ""} ${origins.has(id) && !open ? "ready" : ""}">${open ? "Dölj tidpunkt" : origins.has(id) ? "Visa tidpunkt" : "Hitta tidpunkt"}</button>`;
}

function rerenderStories() {
  if (lastStoriesData) renderStories(lastStoriesData);
  for (const k of EXTRA_COLS) if (lastStoryCols[k]) renderStories(lastStoryCols[k], $(`#stories${k}-list`));
}
let lastStoriesData = null;

$("#story-cols").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-act]");
  if (!btn) return;
  const card = btn.closest(".story");
  const id = card.dataset.briefId;
  const meta = {
    title: $("h3", card)?.textContent,
    link: $("li a", card)?.getAttribute("href"),
    sourceName: $(".muted.small", card)?.textContent,
  };
  if (btn.dataset.act === "origin" || btn.dataset.act === "reorigin") return onOriginClick(id, btn.dataset.act === "reorigin");
  onBriefClick(id, btn.dataset.act === "rebrief", rerenderStories, "story", meta);
});

// Antal extra kolumner i Stort nu (0–3, bara datorvyn) och deras ämnen.
const savedStoryExtra = () => Math.max(0, Math.min(3, Number(localStorage.getItem("nyhetslasare-story-cols")) || 0));
const activeStoryCols = () => (isDesktop() ? EXTRA_COLS.slice(0, savedStoryExtra()) : []);
const focusIds = () => FILTERS.focus.options.map((o) => o.value);
function storyFocus(k) {
  // Första kolumnen: eget val i datorvyn, annars appens ämne.
  if (k === 1 && !isDesktop()) return state.focus;
  const f = state["sfocus" + k];
  return f && focusIds().includes(f) ? f : state.focus;
}
const lastStoryCols = {}; // kolumn -> svar
function applyStoryCols() {
  const cols = activeStoryCols();
  const n = cols.length;
  $("#story-cols").dataset.n = String(n + 1);
  document.body.classList.toggle("story-wide", n >= 2 && state.tab === "stories");
  renderPanel();
  queueColScroll();
  for (const k of EXTRA_COLS) $(`#story${k}-col`).classList.toggle("hidden", !cols.includes(k));
  const b = $("#story-col-add");
  b.disabled = savedStoryExtra() >= 3;
  $("#story-col-text").textContent = savedStoryExtra() >= 3 ? "4 av 4 ämnen visas" : `Lägg till ämne bredvid · ${n + 1} av 4 visas`;
}
$("#story-col-add").addEventListener("click", () => {
  const n = savedStoryExtra();
  if (n >= 3) return;
  const k = n + 2;
  // Nästa ämne som inte redan visas.
  const used = new Set([storyFocus(1), ...activeStoryCols().map(storyFocus)]);
  state["sfocus" + k] = focusIds().find((f) => !used.has(f)) || state.focus;
  localStorage.setItem("nyhetslasare-story-focus" + k, state["sfocus" + k]);
  localStorage.setItem("nyhetslasare-story-cols", String(n + 1));
  renderDropdown("sfocus" + k);
  loadStories();
  syncExtraFocuses();
});
$$(".story-close").forEach((btn) => btn.addEventListener("click", () => {
  const n = savedStoryExtra();
  const k = Number(btn.dataset.scol);
  for (let j = k; j < n + 1; j++) state["sfocus" + j] = state["sfocus" + (j + 1)] || "";
  state["sfocus" + (n + 1)] = "";
  for (const k2 of EXTRA_COLS) {
    localStorage.setItem("nyhetslasare-story-focus" + k2, state["sfocus" + k2] || "");
    renderDropdown("sfocus" + k2);
  }
  localStorage.setItem("nyhetslasare-story-cols", String(Math.max(0, n - 1)));
  loadStories();
  syncExtraFocuses();
}));

async function loadStories() {
  renderDropdown("time");
  applyStoryCols();
  const cols = activeStoryCols();
  const [main, ...extra] = await Promise.all([api("/api/stories?focus=" + encodeURIComponent(storyFocus(1))),
    ...cols.map((k) => api("/api/stories?focus=" + encodeURIComponent(storyFocus(k))))]);
  lastStoriesData = main;
  for (const k of EXTRA_COLS) delete lastStoryCols[k];
  cols.forEach((k, n) => (lastStoryCols[k] = extra[n]));
  rerenderStories();
}

function renderStories({ stories, hotThreshold }, target = $("#stories-list")) {
  if (!stories.length) {
    target.innerHTML = `<div class="empty">Inga händelser som flera källor rapporterar om just nu.</div>`;
    return;
  }
  const start = Number(state.time) || 1;
  const steps = [start, ...TIME_STEPS.filter((h) => h > start)];
  const age = (s) => (Date.now() - new Date(s.latest)) / 3600e3;
  const parts = [];
  steps.forEach((to, k) => {
    const from = k === 0 ? 0 : steps[k - 1];
    const inStep = stories.filter((s) => age(s) >= from && age(s) < to);
    if (k > 0 && !inStep.length) return;
    parts.push(`<div class="time-divider ${k === 0 ? "first" : ""}"><span>${stepHeading(from, to, k === 0)}</span></div>`);
    parts.push(inStep.length
      ? inStep.map((s) => storyHtml(s, hotThreshold)).join("")
      : `<div class="empty small">Inget som flera källor rapporterar om de senaste ${hoursText(to)}.</div>`);
  });
  const older = stories.filter((s) => age(s) >= steps[steps.length - 1]);
  if (older.length) {
    parts.push(`<div class="time-divider"><span>Äldre</span></div>`);
    parts.push(older.map((s) => storyHtml(s, hotThreshold)).join(""));
  }
  target.innerHTML = parts.join("");
}

// ---------- Agenda ----------
// Planerade händelser det kommande dygnet, per ämne. Tas fram bara på begäran.
let agendaData = null; // { agendas, running, errors }
let agendaTimer = null;
const focusLabel = (id) => FILTERS.focus.options.find((o) => o.value === id)?.label || id;
function agendaFocuses() {
  const saved = JSON.parse(localStorage.getItem("nyhetslasare-agenda-focuses") || "null");
  const valid = (saved || [state.focus]).filter((f) => focusIds().includes(f));
  return valid.length ? valid : [state.focus];
}
function renderAgendaForm() {
  const chosen = agendaFocuses();
  $("#agenda-focus").innerHTML = FILTERS.focus.options.map((o) =>
    `<label><input type="checkbox" value="${esc(o.value)}" ${chosen.includes(o.value) ? "checked" : ""}><span>${esc(o.label)}</span></label>`).join("");
  const range = localStorage.getItem("nyhetslasare-agenda-range") || "day";
  $$("[name=agenda-range]").forEach((r) => (r.checked = r.value === range));
  const running = Object.keys(agendaData?.running || {});
  const n = chosen.length;
  $("#agenda-run").disabled = chosen.every((f) => running.includes(f));
  $("#agenda-run").textContent = running.length ? "AI:n arbetar…" : n > 1 ? `Ta fram agenda för ${n} ämnen` : "Ta fram agenda";
}
$("#agenda-focus").addEventListener("change", () => {
  const list = $$("#agenda-focus input:checked").map((c) => c.value);
  localStorage.setItem("nyhetslasare-agenda-focuses", JSON.stringify(list.length ? list : [state.focus]));
  renderAgendaForm();
});
$$("[name=agenda-range]").forEach((r) => r.addEventListener("change", () => localStorage.setItem("nyhetslasare-agenda-range", r.value)));

async function loadAgenda() {
  clearTimeout(agendaTimer);
  // Ämnen och tidsfönster visas direkt, utan att vänta på svaret.
  renderAgendaForm();
  if (!agendaData) $("#agenda-list").innerHTML = `<div class="empty small">Hämtar sparade agendor…</div>`;
  try {
    agendaData = await api("/api/agenda");
  } catch (err) {
    $("#agenda-list").innerHTML = `<div class="error small">${esc(err.message)}</div>`;
    return;
  }
  renderAgendaForm();
  renderAgenda();
  // Fråga igen medan något pågår (det håller också molntjänsten vaken).
  if (Object.keys(agendaData.running || {}).length) agendaTimer = setTimeout(loadAgenda, 3000);
}
async function runAgenda(focuses) {
  const range = localStorage.getItem("nyhetslasare-agenda-range") || "day";
  try {
    await Promise.all(focuses.map((focus) => api("/api/agenda", { method: "POST", body: { focus, range } })));
  } catch (err) {
    toast("Kunde inte starta agendan: " + err.message, 5000);
  }
  loadAgenda();
  pollStatus();
}
$("#agenda-run").addEventListener("click", () => runAgenda(agendaFocuses()));
$("#agenda-list").addEventListener("click", (e) => {
  const b = e.target.closest("[data-agenda-redo]");
  if (b) runAgenda([b.dataset.agendaRedo]);
});

// Agendan räknas i svensk tid, oavsett vilken tidszon enheten står på.
const SWE_TZ = "Europe/Stockholm";
const deviceTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "";
const sweOffsetDiffers = (iso) => {
  const d = new Date(iso);
  const f = (tz) => d.toLocaleString("sv-SE", { timeZone: tz || undefined, hour: "2-digit", minute: "2-digit", day: "numeric" });
  return f(SWE_TZ) !== f(deviceTz());
};
function sweClock(iso) {
  const d = new Date(iso);
  const day = (x) => x.toLocaleDateString("sv-SE", { timeZone: SWE_TZ });
  const today = day(new Date()) === day(d) ? "i dag" : d.toLocaleDateString("sv-SE", { timeZone: SWE_TZ, weekday: "long", day: "numeric", month: "short" });
  return `${today} kl. ${d.toLocaleTimeString("sv-SE", { timeZone: SWE_TZ, hour: "2-digit", minute: "2-digit" })} svensk tid`;
}
function agendaRangeText(a) {
  if (a.range !== "tomorrow") return "Närmaste dygnet";
  const d = new Date(new Date(a.at).getTime() + 864e5);
  return "I morgon, " + d.toLocaleDateString("sv-SE", { timeZone: SWE_TZ, weekday: "long", day: "numeric", month: "long" });
}
// "Din tid": bara när enheten står på en annan tidszon än Sverige och
// händelsen har ett klockslag.
function agendaDeviceTime(e) {
  if (!/T\d{2}:\d{2}/.test(e.start || "") || !/[+-]\d{2}:?\d{2}$|Z$/.test(e.start)) return "";
  const d = new Date(e.start);
  if (Number.isNaN(d.getTime()) || !sweOffsetDiffers(d.toISOString())) return "";
  const t = d.toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" }).replace(":", ".");
  return `<span class="agenda-local"><span class="agenda-tz">din tid</span>${esc(t)}</span>`;
}
function agendaItemHtml(e) {
  const meta = [e.who && `<span><b>Vem:</b> ${esc(e.who)}</span>`, e.where && `<span><b>Var:</b> ${esc(e.where)}</span>`].filter(Boolean).join("");
  let host = "";
  try { host = e.link ? new URL(e.link).hostname.replace(/^www\./, "") : ""; } catch {}
  return `<div class="agenda-item">
    <div class="agenda-time">${esc(e.time)}${/^\d/.test(e.time) ? '<span class="agenda-tz">svensk tid</span>' : ""}${e.localTime ? `<span class="agenda-local"><span class="agenda-tz">lokal tid</span>${esc(e.localTime)}</span>` : ""}${agendaDeviceTime(e)}</div>
    <div class="agenda-body">
      <div class="agenda-what">${esc(e.what)}${e.uncertain ? ' <span class="badge">Osäker uppgift</span>' : ""}</div>
      ${meta ? `<div class="agenda-meta">${meta}</div>` : ""}
      ${e.why ? `<p class="agenda-why">${esc(e.why)}</p>` : ""}
      ${e.link ? `<a class="agenda-link small" href="${esc(e.link)}" target="_blank" rel="noopener">Källa: ${esc(host)}</a>` : ""}
    </div>
  </div>`;
}
function renderAgenda() {
  const d = agendaData || { agendas: {}, running: {}, errors: {} };
  // Huvudämnet först, sedan de valda, sedan övriga som har en agenda.
  const order = [...new Set([state.focus, ...agendaFocuses(), ...Object.keys(d.agendas), ...Object.keys(d.running), ...Object.keys(d.errors)])]
    .filter((f) => d.agendas[f] || d.running[f] || d.errors[f]);
  if (!order.length) {
    $("#agenda-list").innerHTML = `<div class="empty">Ingen agenda än. Välj ämnen och tryck på Ta fram agenda.</div>`;
    return;
  }
  $("#agenda-list").innerHTML = order.map((f) => {
    const a = d.agendas[f];
    const run = d.running[f];
    const err = d.errors[f];
    const age = a ? (Date.now() - new Date(a.at)) / 3600e3 : 0;
    const head = `<div class="agenda-head">
        <div><h2>${esc(focusLabel(f))}</h2>
        ${a ? `<div class="muted small">${esc(agendaRangeText(a))} · framtagen ${esc(sweClock(a.at))}</div>` : ""}</div>
        ${run ? "" : `<button type="button" class="btn-small-outline" data-agenda-redo="${esc(f)}">${a ? "Gör om" : "Försök igen"}</button>`}
      </div>`;
    const body = [];
    if (run) body.push(`<div class="brief-loading"><span class="dot-spin"></span>AI:n letar i kalendrar, pressprogram och nyheter … Det kan ta ett par minuter. Du kan lämna fliken under tiden.</div>`);
    if (err) body.push(`<div class="error small">${esc(err)}</div>`);
    if (a && !run) {
      if (a.range === "day" && age > 12) body.push(`<div class="warn small">Den här agendan är ${Math.round(age)} timmar gammal. Tryck på Gör om för en ny.</div>`);
      body.push(a.items.length
        ? a.items.map(agendaItemHtml).join("")
        : `<div class="empty small">Inga relevanta händelser hittades i tidsfönstret.</div>`);
      if (a.note) body.push(`<p class="muted small agenda-note">${esc(a.note)}</p>`);
      body.push(`<div class="brief-foot">AI-genererat${a.webSearch ? ` med webbsökning${a.searches ? ` (${a.searches} sökningar)` : ""}` : ", utan webbsökning"} – kontrollera uppgifterna innan du planerar efter dem.</div>`);
    }
    return `<section class="card agenda-card">${head}${body.join("")}</section>`;
  }).join("");
}

// ---------- Källor ----------
// Ett fel hos en källa som fungerat nyligen är oftast tillfälligt (gratistjänsterna
// som hämtar flödena är överbelastade). Det visas då lugnare, med detaljerna infällda.
function sourceErrorHtml(s) {
  if (!s.lastError) return "";
  const recentOk = (s.lastOk && Date.now() - new Date(s.lastOk) < 6 * 3600e3) || (!s.lastOk && s.itemCount > 0);
  const details = `<details class="err-details"><summary>Detaljer</summary>${esc(s.lastError)}</details>`;
  return recentOk
    ? `<div class="warn small">Tillfälligt fel vid senaste hämtningen${s.lastOk ? ` (fungerade ${ago(s.lastOk) === "nyss" ? "nyss" : "för " + ago(s.lastOk) + " sedan"})` : ""}. Provas igen automatiskt.${details}</div>`
    : `<div class="error small">Kunde inte hämtas. ${details}</div>`;
}
function renderSourceList(sources) {
  $("#sources-list").innerHTML = sources.length
    ? [...sources].sort((a, b) => Boolean(b.priority) - Boolean(a.priority)).map((s) => `<div class="card source ${s.enabled ? "" : "disabled"} ${s.priority ? "prio" : ""}" data-id="${s.id}">
        <div>
          <div class="name">${esc(s.name)} ${s.priority ? `<span class="badge prio-badge">Prioriterad</span> ` : ""}<span class="badge region">${s.region === "se" ? "SE" : "INT"}</span> <span class="badge">${s.type.toUpperCase()}</span></div>
          <div class="muted small">${s.enabled ? "" : "<strong>Pausad</strong> · "}${s.itemCount} ${s.itemCount === 1 ? "artikel" : "artiklar"}${s.lastFetched ? " · hämtad " + (ago(s.lastFetched) === "nyss" ? "nyss" : ago(s.lastFetched) + " sedan") : ""}</div>
          ${sourceErrorHtml(s)}
        </div>
        <div class="source-btns">
          <button data-prio="${s.id}" class="prio-btn ${s.priority ? "on" : ""}" aria-pressed="${Boolean(s.priority)}" title="${s.priority ? "Hämta som vanligt igen" : "Hämta oftare (eget intervall under Inställningar → Flöde)"}">Prio</button>
          <button data-toggle="${s.id}" class="${s.enabled ? "" : "primary"}" title="${s.enabled ? "Hämta inte den här källan tills vidare" : "Hämta källan igen"}">${s.enabled ? "Pausa" : "Starta"}</button>
          <button data-edit="${s.id}">Ändra</button>
        </div>
      </div>`).join("")
    : `<div class="empty">Inga källor än. Lägg till ett RSS-flöde eller välj bland förslagen nedan.</div>`;
  $$("[data-edit]").forEach((b) => b.addEventListener("click", () => openSource(sources.find((s) => s.id === b.dataset.edit))));
  // Prio och Pausa/Starta ändras direkt och sparas i bakgrunden.
  const flip = (id, key) => {
    const s = sources.find((x) => x.id === id);
    const value = !s[key];
    s[key] = value;
    renderSourceList(sources);
    sync(() => api(`/api/sources/${s.id}`, { method: "PUT", body: { [key]: value } }), {
      revert: () => {
        s[key] = !value;
        renderSourceList(sources);
      },
      done: () => syncIdle() && state.tab === "sources" && loadSources(),
    });
  };
  $$("[data-prio]").forEach((b) => b.addEventListener("click", () => flip(b.dataset.prio, "priority")));
  $$("[data-toggle]").forEach((b) => b.addEventListener("click", () => flip(b.dataset.toggle, "enabled")));
}
// Ämnesvalet i Källor: visa och ändra källorna i ett annat område utan att
// byta appens bevakningsområde. Källor där hämtas först när området väljs.
let srcFocus = null;
const srcFocusNow = () => srcFocus || state.focus;
function renderSrcFocus() {
  const list = FILTERS.focus.options || [];
  const cur = srcFocusNow();
  $("#src-focus-choice").innerHTML = list.map((f) =>
    `<label><input type="radio" name="src-focus" value="${f.value}" ${f.value === cur ? "checked" : ""}><span>${esc(f.value === state.focus ? f.label + " •" : serverExtraFocuses.includes(f.value) ? f.label + " ◦" : f.label)}</span></label>`).join("");
  const other = cur !== state.focus;
  const label = (id) => list.find((f) => f.value === id)?.label || id;
  $("#src-focus-note").classList.toggle("hidden", !other);
  $("#src-focus-note").textContent = other
    ? (serverExtraFocuses.includes(cur)
      ? `Du ändrar källorna för ${label(cur)}. Ämnet visas i en extra kolumn och hämtas därför redan. Appens huvudämne är ${label(state.focus)} (•).`
      : `Du ändrar källorna för ${label(cur)}. De hämtas inte nu, utan först när du väljer ${label(cur)} som ämne eller visar det i en extra kolumn. Appen bevakar fortfarande ${label(state.focus)} (•).`)
    : "";
  $("#tab-sources").classList.toggle("other-focus", other);
}
$("#src-focus-choice").addEventListener("change", (e) => {
  srcFocus = e.target.value === state.focus ? null : e.target.value;
  loadSources();
});

async function loadSources() {
  const fq = "?focus=" + encodeURIComponent(srcFocusNow());
  renderSrcFocus();
  const [sources, GROUPS] = await Promise.all([api("/api/sources" + fq), api("/api/suggestions" + fq)]);
  renderSourceList(sources);

  const have = new Set(sources.map((s) => s.url));
  const regionOf = (g) => (/^(Internationellt|Norden|USA|Europa)/.test(g.name) ? "int" : "se");
  $("#suggestions-list").innerHTML = GROUPS.map((g, gi) => {
    const missing = g.sources.filter((s) => !have.has(s.url));
    return `<div class="sugg-group">
      <div class="sugg-head">
        <strong>${esc(g.name)}</strong>
        ${missing.length ? `<button data-group="${gi}">Lägg till alla (${missing.length})</button>` : `<span class="muted small">Alla tillagda</span>`}
      </div>
      ${g.sources.map((s, si) => `<div class="suggestion">
        <span>${esc(s.name)}</span>
        ${have.has(s.url) ? `<span class="muted small">Tillagd</span>` : `<button data-sugg="${gi}:${si}">Lägg till</button>`}
      </div>`).join("")}
    </div>`;
  }).join("");
  $$("[data-sugg]").forEach((b) => b.addEventListener("click", () => {
    const [gi, si] = b.dataset.sugg.split(":").map(Number);
    openSource({ ...GROUPS[gi].sources[si], region: regionOf(GROUPS[gi]), type: "rss", enabled: true, isNew: true });
  }));
  $$("[data-group]").forEach((b) => b.addEventListener("click", async () => {
    const g = GROUPS[Number(b.dataset.group)];
    const list = g.sources.filter((s) => !have.has(s.url)).map((s) => ({ ...s, region: regionOf(g), type: "rss" }));
    b.disabled = true;
    b.textContent = "Lägger till…";
    await api("/api/sources/bulk", { method: "POST", body: { sources: list, focus: srcFocusNow() } });
    await loadSources();
    pollStatus();
  }));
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
    $("#test-result").textContent = srcFocusNow() === state.focus ? "Sparar och hämtar…" : "Sparar…";
    if (state.editing) await api(`/api/sources/${state.editing}`, { method: "PUT", body });
    else await api("/api/sources", { method: "POST", body: { ...body, focus: srcFocusNow() } });
    $("#source-dialog").close();
    loadSources();
  } catch (err) {
    $("#test-result").innerHTML = `<span class="error">${esc(err.message)}</span>`;
  }
});

// ---------- Inställningar ----------
// ---------- Bevakningsområde ----------
function showFocus(s) {
  if (s.undoSeconds) undoMsNow = s.undoSeconds * 1000;
  const f = s.focuses.find((x) => x.id === s.focus);
  state.focus = s.focus;
  serverExtraFocuses = s.extraFocuses || [];
  const valid = new Set(s.focuses.map((x) => x.id));
  for (const c of EXTRA_COLS) if (state["focus" + c] && !valid.has(state["focus" + c])) state["focus" + c] = "";
  for (const k of ["view", ...EXTRA_COLS.map((c) => "view" + c)]) {
    if (fixSeView(colOf(k)) && k !== "view") saveCol(colOf(k));
    if (!$(`.dd[data-key="${k}"]`).classList.contains("open")) renderDropdown(k);
  }
  updateSeToggle();
  FILTERS.focus.options = s.focuses.map((x) => ({ value: x.id, label: x.label, short: x.label.split(" ")[0] }));
  if (!$('.dd[data-key="focus"]').classList.contains("open")) renderDropdown("focus");
  for (const c of STORY_COLS) {
    FILTERS["sfocus" + c].options = FILTERS.focus.options;
    if (!$(`.dd[data-key="sfocus${c}"]`).classList.contains("open")) renderDropdown("sfocus" + c);
  }
  // Extra kolumner: "Samma" följer appens ämne.
  for (const c of EXTRA_COLS) {
    FILTERS["focus" + c].options = [{ value: "", label: `Samma (${f ? f.label : ""})`, short: f ? f.label.split(" ")[0] : "Samma" },
      ...FILTERS.focus.options.filter((o) => o.value !== s.focus)];
    if (!$(`.dd[data-key="focus${c}"]`).classList.contains("open")) renderDropdown("focus" + c);
  }
  if (isDesktop()) syncExtraFocuses();
  if (state.tab === "agenda") renderAgendaForm();
  updateFocusLabel();
  updateFocusButtons();
}

// Uppe till vänster: ämnena som visas just nu, t.ex. "Kultur och nöje + Sport"
// (i Flöde ämnena i flödeskolumnerna, i Stort nu i Stort nu-kolumnerna).
function updateFocusLabel() {
  const label = (id) => FILTERS.focus.options.find((o) => o.value === id)?.label || "";
  const feed = [colFocus(1), ...activeCols().map(colFocus)];
  const stories = [storyFocus(1), ...activeStoryCols().map(storyFocus)];
  const ids = state.tab === "feed" ? feed : state.tab === "stories" ? stories : [...feed, ...stories];
  $("#focus-label").textContent = [...new Set(ids.filter(Boolean))].map(label).filter(Boolean).join(" + ");
}

// Profil för AI:n: vilket ämnes profil som visas och redigeras.
let profileFocus = "";
let focusProfiles = {};
function showProfile() {
  const opts = FILTERS.focus.options;
  if (!opts.some((o) => o.value === profileFocus)) profileFocus = state.focus;
  $("#profile-focus-choice").innerHTML = opts.map((o) =>
    `<label><input type="radio" name="profile-focus" value="${o.value}" ${o.value === profileFocus ? "checked" : ""}><span>${esc(o.label)}</span></label>`).join("");
  $("#s-profile-focus").textContent = (opts.find((o) => o.value === profileFocus)?.label || "").toLowerCase();
  $("#s-profile").value = focusProfiles[profileFocus]?.text || "";
}
$("#profile-focus-choice").addEventListener("change", (e) => {
  if (e.target.name !== "profile-focus") return;
  profileFocus = e.target.value;
  showProfile();
});
// Profiltexten sparas för sig, på det ämne som är valt ovanför rutan.
$("#s-profile").addEventListener("change", async () => {
  const f = profileFocus || state.focus;
  const text = $("#s-profile").value;
  try {
    await api("/api/settings", { method: "PUT", body: { profile: text, profileFocus: f } });
    focusProfiles[f] = { ...(focusProfiles[f] || {}), text };
    flashSaved();
  } catch (err) {
    toast(`Kunde inte spara profilen: ${err.message}`, 4500);
  }
});

// Byter bevakningsområde, från menyn Ämne i Flöde eller från Inställningar.
async function setFocus(id) {
  state.focus = id;
  renderDropdown("focus");
  await api("/api/settings", { method: "PUT", body: { focus: id } });
  // Filter och sammanfattningar från förra området gäller inte längre.
  state.category = "";
  renderDropdown("category");
  for (const k of EXTRA_COLS) {
    state["category" + k] = "";
    renderDropdown("category" + k);
  }
  panel = null;
  lastFeedData = lastStoriesData = lastSavedData = null;
  resetShown();
  showFocus(await api("/api/settings"));
  render();
  pollStatus();
}

async function loadSettings() {
  const [s, st0] = await Promise.all([api("/api/settings"), api("/api/status")]);
  showFocus(s);
  $("#s-briefWebSearch").checked = s.briefWebSearch !== false;
  $$("[name=hideTypes]").forEach((c) => (c.checked = (s.hideTypes || []).includes(c.value)));
  showHideTypesLog(s.hideTypesLog);
  $("#s-apiKey").value = "";
  apiKeyTyped = false;
  // Används nyckeln i molnet/på servern är den lokala nyckeln bortkopplad: fäll ihop rutan.
  const keyBox = $("#apikey-box");
  keyBox.classList.toggle("detached", Boolean(s.apiKeyFromEnv));
  keyBox.open = !s.apiKeyFromEnv;
  $("#apikey-summary").textContent = s.apiKeyFromEnv
    ? `Lokal AI-nyckel bortkopplad – ${s.mode === "cloud" ? "molnets" : "serverns"} nyckel används`
    : "Anthropic API-nyckel";
  $("#s-apiKey-hint").textContent = (s.apiKeyFromEnv
    ? (s.mode === "cloud" ? "Nyckeln som är satt som hemlighet i Cloudflare (ANTHROPIC_API_KEY) används och går före den här. En nyckel du fyller i här sparas men används bara om hemligheten tas bort." : "Nyckeln som är satt på servern (ANTHROPIC_API_KEY) används och går före den här. En nyckel du fyller i här sparas men används bara om den tas bort.")
    : s.hasApiKey ? "En nyckel är sparad. Fyll i en ny för att byta." : "Ingen nyckel än. Skapa en på console.anthropic.com.") +
    (s.mode === "local" ? " Nyckeln sparas bara i den här webbläsaren." : "") +
    (s.mode === "cloud" && !s.apiKeyFromEnv ? " Nyckeln sparas i din molntjänst hos Cloudflare." : "");
  $("#s-corsProxy").value = s.corsProxy || "";
  $("#s-model").innerHTML = s.models.map((m) => `<option value="${m.id}" ${m.id === s.model ? "selected" : ""}>${esc(m.label)}</option>`).join("");
  $("#s-effort").value = s.effort;
  focusProfiles = s.focusProfiles || {};
  showProfile();
  const freq = [[1, "Varje minut"], [2, "Varannan minut"], [3, "Var 3:e minut"], [4, "Var 4:e minut"], [5, "Var 5:e minut"], [10, "Var 10:e minut"], [15, "Var 15:e minut"], [30, "Var 30:e minut"], [60, "Varje timme"],
    [120, "Varannan timme"], [240, "Var 4:e timme"], [480, "Var 8:e timme"], [720, "Två gånger per dygn"], [1440, "En gång per dygn"]];
  if (!freq.some(([m]) => m === s.refreshMinutes)) freq.push([s.refreshMinutes, `Var ${s.refreshMinutes}:e minut`]);
  $("#s-refreshMinutes").innerHTML = freq.sort((a, b) => a[0] - b[0])
    .map(([m, label]) => `<option value="${m}" ${m === s.refreshMinutes ? "selected" : ""}>${label}</option>`).join("");
  const pm = s.priorityMinutes || 2;
  const pfreq = freq.some(([m]) => m === pm) ? freq : [...freq, [pm, `Var ${pm}:e minut`]].sort((a, b) => a[0] - b[0]);
  $("#s-priorityMinutes").innerHTML = pfreq.map(([m, label]) => `<option value="${m}" ${m === pm ? "selected" : ""}>${label}</option>`).join("");
  $("#s-quietEnabled").checked = Boolean(s.quietEnabled);
  $("#s-quietFrom").value = String(s.quietFrom ?? 23);
  $("#s-quietTo").value = String(s.quietTo ?? 6);
  updateQuietNote();
  $("#s-dailyBudgetSek").value = s.dailyBudgetSek ? String(s.dailyBudgetSek).replace(".", ",") : "";
  $("#s-dailyMaxItems").value = s.dailyMaxItems || "";
  $("#s-aiMaxAgeHours").value = s.aiMaxAgeHours || "";
  showControl(s, st0.ai.limit, st0);
  $("#s-hotThreshold").value = s.hotThreshold;
  $("#s-keepDays").value = s.keepDays;
  $("#s-undoSeconds").value = String(s.undoSeconds || 30);
  $("#s-sekPerUsd").value = String(s.sekPerUsd ?? 9.5).replace(".", ",");
  // Så här såg formuläret ut när det lästes in: bara ändrade fält skickas sedan.
  formSnap = settingsForm();
  loadUsage();
  const st = await api("/api/status");
  $("#stats").textContent = `${st.sources} källor · ${st.items} artiklar · ${st.ai.pending} väntar på AI` +
    (st.ai.lastError ? ` · Senaste AI-fel: ${st.ai.lastError}` : "") +
    (cloudHealth(st) ? ` · ${cloudHealth(st)}` : "");
  if (cloud) {
    $("#cloud-status").textContent = `Ansluten till ${cloud.url}. Källorna hämtas och sorteras där ${freqText(s.refreshMinutes)}, även när appen är stängd.` +
      (st.lastRefresh ? ` Senaste hämtning: ${ago(st.lastRefresh) === "nyss" ? "nyss" : ago(st.lastRefresh) + " sedan"}.` : "");
  }
}

// Säger i klartext när nattpausen gäller med de valda tiderna.
function updateQuietNote() {
  const from = $("#s-quietFrom").value, to = $("#s-quietTo").value;
  const t = (h) => h.padStart(2, "0") + ":00";
  $("#quiet-note").textContent = !$("#s-quietEnabled").checked
    ? "Nattpausen är avstängd, så tiderna ovan används inte."
    : from === to
      ? "Ingen paus: start och slut är samma tid. Välj två olika tider."
      : `Pausat ${t(from)}–${t(to)}. Övrig tid hämtas nyheter automatiskt.`;
}
for (const id of ["s-quietEnabled", "s-quietFrom", "s-quietTo"]) $("#" + id).addEventListener("change", updateQuietNote);

// Inställningarna sparas direkt när något ändras (ingen spara-knapp).
const AUTO_SAVE_IDS = ["s-briefWebSearch", "s-apiKey", "s-model", "s-effort", "s-refreshMinutes",
  "s-priorityMinutes", "s-quietEnabled", "s-quietFrom", "s-quietTo", "s-dailyBudgetSek", "s-dailyMaxItems", "s-aiMaxAgeHours",
  "s-hotThreshold", "s-keepDays", "s-corsProxy", "s-undoSeconds"];
let saveTimer = null;
function flashSaved(text = "Sparat ✓") {
  toast(text);
}
function queueSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveSettings().catch((err) => {
      toast(`Kunde inte spara: ${err.message}. Ändringen ångrades.`, 4500);
      loadSettings();
    });
  }, 300);
}
for (const id of AUTO_SAVE_IDS) $("#" + id).addEventListener("change", queueSave);
$$("[name=hideTypes]").forEach((c) => c.addEventListener("change", queueSave));

// Formulärets värden. Bara fält som ändrats sedan inläsningen skickas, så att
// ett gammalt formulär (en annan flik, en annan enhet eller en sida som
// webbläsaren visar från minnet) aldrig skriver över andra inställningar.
let formSnap = null;
function settingsForm() {
  return {
    briefWebSearch: $("#s-briefWebSearch").checked,
    hideTypes: $$("[name=hideTypes]:checked").map((c) => c.value),
    model: $("#s-model").value,
    effort: $("#s-effort").value,
    refreshMinutes: $("#s-refreshMinutes").value,
    priorityMinutes: $("#s-priorityMinutes").value,
    quietEnabled: $("#s-quietEnabled").checked,
    quietFrom: $("#s-quietFrom").value,
    quietTo: $("#s-quietTo").value,
    dailyBudgetSek: $("#s-dailyBudgetSek").value,
    dailyMaxItems: $("#s-dailyMaxItems").value,
    aiMaxAgeHours: $("#s-aiMaxAgeHours").value,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "",
    hotThreshold: $("#s-hotThreshold").value,
    keepDays: $("#s-keepDays").value,
    undoSeconds: $("#s-undoSeconds").value,
    corsProxy: $("#s-corsProxy").value,
  };
}

// Nyckeln sparas bara när den skrivits eller klistrats in för hand, aldrig
// när webbläsaren fyllt i något automatiskt.
let apiKeyTyped = false;
for (const ev of ["keydown", "paste", "drop"]) $("#s-apiKey").addEventListener(ev, () => (apiKeyTyped = true));

async function saveSettings() {
  // Inställningarna är inte inlästa i det här fönstret än: spara ingenting,
  // annars skulle ett tomt formulär skriva över det som är sparat.
  if (!formSnap) return;
  const form = settingsForm();
  const body = {};
  for (const [k, v] of Object.entries(form)) if (!formSnap || JSON.stringify(v) !== JSON.stringify(formSnap[k])) body[k] = v;
  let newKey = $("#s-apiKey").value.trim();
  if (newKey && !apiKeyTyped) {
    $("#s-apiKey").value = "";
    newKey = "";
  }
  if (newKey) body.apiKey = newKey;
  if (!Object.keys(body).length) return;
  if (body.hideTypes) body.client = `app v${APP_VERSION}`;
  await api("/api/settings", { method: "PUT", body });
  delete body.client;
  formSnap = { ...(formSnap || form), ...body };
  delete formSnap.apiKey;
  flashSaved();
  pollStatus();
  // Ladda bara om allt när en ny nyckel sparats (texterna om nyckeln ändras),
  // så att det man skriver i andra fält inte skrivs över.
  if (newKey) loadSettings();
  else {
    const [s, st] = await Promise.all([api("/api/settings"), api("/api/status")]);
    showControl(s, st.ai.limit, st);
    // Kontrollera att servern verkligen sparade texttyperna.
    if (body.hideTypes && [...(s.hideTypes || [])].sort().join() !== [...body.hideTypes].sort().join()) {
      toast("Texttyperna sparades inte av servern. Försök igen om en stund.", 5000);
      loadSettings();
    }
  }
}

// Tillbaka till appen (ny flik, hemskärm eller webbläsarens bakåt): läs in
// inställningarna på nytt så att formuläret inte visar gamla värden.
function reloadSettingsView() {
  if (state.tab === "settings" && !saveTimer) loadSettings().catch(() => {});
}
window.addEventListener("pageshow", (e) => e.persisted && reloadSettingsView());
document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && reloadSettingsView());

// Kategorierna i Inställningar: kom ihåg vilka som är utfällda på enheten.
const OPEN_KEY = "nyhetslasare-settings-open";
const openGroups = new Set(JSON.parse(localStorage.getItem(OPEN_KEY) || "[]"));
$$(".set-group").forEach((d) => {
  d.open = openGroups.has(d.dataset.group);
  d.addEventListener("toggle", () => {
    if (d.open) openGroups.add(d.dataset.group);
    else openGroups.delete(d.dataset.group);
    localStorage.setItem(OPEN_KEY, JSON.stringify([...openGroups]));
  });
});

// Ingressen är en trestegare med en mening per rad. Äldre sammanfattningar
// utan radbrytningar delas upp i meningar.
function ingressLines(text) {
  let lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 1) lines = text.match(/[^.!?]+[.!?]+(?=\s+[A-ZÅÄÖ0-9"”»]|\s*$)/g)?.map((l) => l.trim()) || lines;
  return lines.map((l) => `<p>${esc(l)}</p>`).join("");
}

// ---------- Kontrollpanel: flödet och AI:n på/av ----------
function when(iso) {
  return new Date(iso).toLocaleString("sv-SE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}
function freqText(min) {
  return min >= 60 ? (min === 60 ? "varje timme" : min === 1440 ? "en gång per dygn" : `var ${min / 60}:e timme`) : min === 1 ? "varje minut" : min === 2 ? "varannan minut" : `var ${min}:e minut`;
}
function showControl(s, limit, st = {}) {
  const feedOn = !s.feedPaused;
  const aiOn = !s.aiPaused;
  powerState = { feedPaused: !feedOn, aiPaused: !aiOn };
  updatePowerToggle();
  $("#ctrl-feed").setAttribute("aria-checked", String(feedOn));
  $("#ctrl-ai").setAttribute("aria-checked", String(aiOn));
  $("#ctrl-feed").closest(".ctrl-row").classList.toggle("off", !feedOn);
  $("#ctrl-ai").closest(".ctrl-row").classList.toggle("off", !aiOn || limit?.reason === "budget");
  $("#ctrl-feed-text").textContent = feedOn
    ? `På. Hämtar ${freqText(s.refreshMinutes)}${st.control?.prioritySources ? `, prioriterade källor (${st.control.prioritySources}) ${freqText(s.priorityMinutes || 2)}` : ""}${s.quietEnabled ? `, nattpaus ${String(s.quietFrom).padStart(2, "0")}–${String(s.quietTo).padStart(2, "0")}` : ""}.` +
      (st.nextWake ? ` Molntjänsten vaknar nästa gång ${new Date(st.nextWake).toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" })}.` : "")
    : `Av${s.feedPausedAt ? " sedan " + when(s.feedPausedAt) : ""}. Ingenting hämtas${s.mode === "cloud" && !st.nextWake ? " och molntjänsten sover" : ""}.`;
  $("#ctrl-ai-text").textContent = aiOn
    ? (limit ? limit.text : "På. Sorterar nya artiklar och sammanfattar.")
    : `Av${s.aiPausedAt ? " sedan " + when(s.aiPausedAt) : ""}. Ingen sortering eller sammanfattning.`;
  $("#s-resumeFeedHours").value = s.resumeFeedHours ?? 6;
  $("#s-resumeAiHours").value = s.resumeAiHours ?? 6;
}
async function reloadControl() {
  if (!syncIdle()) return;
  const [s, st] = await Promise.all([api("/api/settings"), api("/api/status")]);
  if (syncIdle()) showControl(s, st.ai.limit, st);
  pollStatus();
}
function toggleControl(key, btn) {
  const on = btn.getAttribute("aria-checked") === "true";
  const prev = powerState ? { ...powerState } : null;
  setSwitch(btn, !on);
  if (powerState) {
    powerState[key] = on;
    updatePowerToggle();
  }
  sync(() => api("/api/settings", { method: "PUT", body: { [key]: on } }), {
    revert: () => {
      setSwitch(btn, on);
      powerState = prev;
      updatePowerToggle();
    },
    done: reloadControl,
  });
}
$("#ctrl-feed").addEventListener("click", (e) => toggleControl("feedPaused", e.currentTarget));
$("#ctrl-ai").addEventListener("click", (e) => toggleControl("aiPaused", e.currentTarget));
for (const id of ["s-resumeFeedHours", "s-resumeAiHours"]) {
  $("#" + id).addEventListener("change", (e) =>
    api("/api/settings", { method: "PUT", body: { [id.slice(2)]: e.target.value } }).catch(() => {}));
}
// Av/på-knappen i snabbraden styr båda reglagen i kontrollpanelen samtidigt.
let powerState = null; // { feedPaused, aiPaused }
function updatePowerToggle() {
  const b = $("#power-toggle");
  b.classList.toggle("hidden", !powerState);
  if (!powerState) return;
  const feedOn = !powerState.feedPaused;
  const aiOn = !powerState.aiPaused;
  const all = feedOn && aiOn;
  const none = !feedOn && !aiOn;
  b.classList.toggle("on", all);
  b.classList.toggle("partial", !all && !none);
  b.setAttribute("aria-pressed", String(!none));
  $("#power-text").textContent = all ? "På" : none ? "Av" : feedOn ? "AI av" : "Flöde av";
  b.title = none ? "Flödet och AI:n är avstängda. Tryck för att slå på båda."
    : all ? "Flödet och AI:n är på. Tryck för att stänga av båda (även i molnet)."
    : "Delvis avstängt. Tryck för att stänga av båda.";
}
$("#power-toggle").addEventListener("click", () => {
  if (!powerState) return;
  const prev = { ...powerState };
  const turnOn = prev.feedPaused && prev.aiPaused;
  const show = (p) => {
    powerState = p;
    updatePowerToggle();
    setSwitch($("#ctrl-feed"), !p.feedPaused);
    setSwitch($("#ctrl-ai"), !p.aiPaused);
  };
  show({ feedPaused: !turnOn, aiPaused: !turnOn });
  sync(() => api("/api/settings", { method: "PUT", body: { feedPaused: !turnOn, aiPaused: !turnOn } }), {
    revert: () => show(prev),
    done: reloadControl,
  });
});


// ---------- AI-kostnad ----------
const kr = (v) => v.toLocaleString("sv-SE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " kr";
const num = (v) => Math.round(v).toLocaleString("sv-SE");
const PERIODS = [["today", "Idag"], ["month", "Den här månaden"], ["total", "Totalt"]];

async function loadUsage() {
  let u;
  try {
    u = await api("/api/usage");
  } catch {
    return;
  }
  const since = u.since ? new Date(u.since).toLocaleDateString("sv-SE", { day: "numeric", month: "short", year: "numeric" }) : null;
  $("#usage-body").innerHTML = PERIODS.map(([key, label]) => {
    const p = u[key];
    const parts = Object.entries(u.kinds)
      .filter(([k]) => p[k].calls)
      .map(([k, name]) => `${name} ${kr(p[k].sek)}`)
      .join(" · ");
    return `<div class="usage-row">
      <div class="usage-head"><span>${label}${key === "total" && since ? ` <span class="muted small">sedan ${esc(since)}</span>` : ""}</span><strong>${kr(p.all.sek)}</strong></div>
      <div class="muted small">${p.all.calls
        ? `${num(p.all.input)} tokens in · ${num(p.all.output)} ut · ${num(p.all.calls)} anrop` +
          (p.all.searches ? ` · ${num(p.all.searches)} ${p.all.searches === 1 ? "webbsökning" : "webbsökningar"}` : "") +
          (parts ? `<br>${parts}` : "")
        : "Inga AI-anrop."}</div>
    </div>`;
  }).join("");
}

$("#s-sekPerUsd").addEventListener("change", async () => {
  await api("/api/settings", { method: "PUT", body: { sekPerUsd: $("#s-sekPerUsd").value } });
  loadUsage();
});

$("#usage-reset").addEventListener("click", async () => {
  if (!confirm("Nollställa kostnadsräknaren?")) return;
  await api("/api/usage/reset", { method: "POST" });
  loadUsage();
});

$("#reclassify-btn").addEventListener("click", async () => {
  if (!confirm("Låta AI:n bedöma alla artiklar på nytt?")) return;
  await api("/api/reclassify", { method: "POST" });
  pollStatus();
});

// ---------- Uppdatera & status ----------
// ---------- Uppdatera & status ----------
async function startRefresh() {
  $("#refresh-btn").classList.add("spin");
  $("#refresh-all-btn").disabled = true;
  try {
    // I serverläget väntar anropet tills allt är hämtat; i webbläsarläget
    // startar det en kö i bakgrunden som vi följer via status.
    await api("/api/refresh", { method: "POST" });
  } finally {
    pollStatus();
  }
}
$("#refresh-btn").addEventListener("click", startRefresh);
$("#refresh-all-btn").addEventListener("click", startRefresh);

// Uppdateringsknappen i varje kolumn hämtar bara kolumnens ämne.
const buttonFocus = (b) => (b.dataset.scol ? storyFocus(Number(b.dataset.scol)) : colFocus(Number(b.dataset.col)));
const focusName = (f) => FILTERS.focus.options.find((o) => o.value === f)?.label || f;
let focusRuns = {}; // ämne -> förlopp, från status
const awaitedRuns = new Map(); // ämne -> id på körningen som startats härifrån
function updateFocusButtons() {
  for (const b of $$(".focus-refresh")) {
    const f = buttonFocus(b);
    const run = focusRuns[f];
    const label = run?.running ? `Hämtar ${focusName(f)}: ${run.done} av ${run.total} källor` : `Uppdatera ${focusName(f)}`;
    b.disabled = Boolean(run?.running);
    $(".focus-refresh-text", b).textContent = run?.running ? `${run.done}/${run.total}` : "";
    b.title = label;
    b.setAttribute("aria-label", label);
  }
}
function showFocusRuns(runs) {
  focusRuns = runs || {};
  updateFocusButtons();
  for (const [f, id] of awaitedRuns) {
    const run = focusRuns[f];
    if (run?.id === id && run.running) continue;
    awaitedRuns.delete(f);
    if (run?.id !== id) continue; // tjänsten har startat om under tiden
    const failed = run.failed ? ` ${run.failed} av ${run.total} källor svarade inte.` : "";
    toast(run.added ? `${focusName(f)}: ${run.added} ${run.added === 1 ? "ny artikel" : "nya artiklar"}.${failed}` : `${focusName(f)}: inget nytt.${failed}`, 4500);
    if (state.tab === "stories") loadStories();
  }
}
$$(".focus-refresh").forEach((b) => b.addEventListener("click", async () => {
  const f = buttonFocus(b);
  b.disabled = true;
  try {
    const { focus, run } = await api("/api/refresh/focus", { method: "POST", body: { focus: f } });
    if (!run.total) toast(`${focusName(f)} har inga påslagna källor.`);
    else awaitedRuns.set(focus, run.id);
    focusRuns = { ...focusRuns, [focus]: run };
  } catch (err) {
    toast(`Kunde inte uppdatera ${focusName(f)}: ${err.message}`, 4500);
  }
  updateFocusButtons();
  pollStatus();
}));

async function refreshControl(action) {
  try {
    await api(`/api/refresh/${action}`, { method: "POST" });
  } catch (err) {
    console.error(err);
  }
  pollStatus();
}
$("#refresh-pause").addEventListener("click", () => refreshControl("pause"));
$("#refresh-resume").addEventListener("click", () => refreshControl("resume"));
$("#refresh-stop").addEventListener("click", () => refreshControl("stop"));

function progressText(p) {
  if (p.paused) return `Pausad – ${p.done} av ${p.total} hämtade${p.pass >= 2 ? " i nytt försök" : ""}`;
  if (p.pass >= 2 && p.waiting) return `${p.total === 1 ? "1 källa" : p.total + " källor"} misslyckades. Försöker igen om en stund…`;
  const what = p.pass >= 2 ? "Försöker igen" : "Hämtar";
  return `${what} ${p.index || 1} av ${p.total}${p.current ? ": " + p.current : ""}`;
}

let pollTimer;
let lastDone = null;
// Appens version (samma som service workerns cache och core.APP_VERSION).
const APP_VERSION = 115;
// Senaste ändringarna av texttyperna, för att se vad som tömmer rutorna.
const TYPE_NAMES = { opinion: "åsikt", analysis: "analys", review: "recension", feature: "reportage" };
function showHideTypesLog(log = []) {
  const name = (list) => (list.length ? list.map((t) => TYPE_NAMES[t] || t).join(", ") : "inga");
  $("#hide-types-log").innerHTML = log.length
    ? "<strong>Senaste ändringar:</strong><br>" + log.slice(-5).reverse().map((e) =>
        `${esc(new Date(e.at).toLocaleString("sv-SE", { dateStyle: "short", timeStyle: "medium" }))}: ${esc(name(e.from))} → ${esc(name(e.to))}` +
        ` · ${esc(e.client || "okänd app (äldre version?)")}${e.device ? " · " + esc(e.device) : ""}`).join("<br>")
    : "";
}
// Varnar en gång om molnet kör en äldre version eller inte kan spara.
let cloudWarned = "";
function cloudHealth(st) {
  if (!cloud || !st) return "";
  if (st.saveError) return `Molnet kunde inte spara (${st.saveError.message}). Ändringar kan försvinna när molntjänsten startar om.`;
  if (st.version !== APP_VERSION) return `Molntjänsten kör en äldre version (${st.version ? "v" + st.version : "okänd"}, appen är v${APP_VERSION}). Inställningar kan då försvinna. Kontrollera att Cloudflare har byggt om tjänsten.`;
  return "";
}
async function pollStatus() {
  clearTimeout(pollTimer);
  let st;
  try {
    st = await api("/api/status");
  } catch {
    return;
  }
  const health = cloudHealth(st);
  if (health && health !== cloudWarned) toast(health, 9000);
  cloudWarned = health;
  const busy = st.refreshing;
  showFocusRuns(st.focusRuns);
  const focusBusy = Object.values(focusRuns).some((r) => r.running);
  $("#refresh-btn").classList.toggle("spin", busy && !st.paused);
  $("#refresh-all-btn").disabled = busy;
  $("#refresh-all-btn").textContent = st.paused ? "Pausad" : busy ? "Uppdaterar…" : "Uppdatera alla";

  const box = $("#refresh-progress");
  box.classList.toggle("hidden", !st.progress);
  if (st.progress) {
    $(".progress-text", box).textContent = progressText(st.progress);
    const pct = st.progress.waiting ? 0 : (st.progress.done / Math.max(1, st.progress.total)) * 100;
    $(".progress-bar div", box).style.width = pct + "%";
    box.classList.toggle("paused", !!st.paused);
    $("#refresh-pause").classList.toggle("hidden", !!st.paused);
    $("#refresh-resume").classList.toggle("hidden", !st.paused);
    $("#refresh-stop").classList.toggle("hidden", !st.paused);
  }

  if (st.control && syncIdle()) {
    powerState = { feedPaused: Boolean(st.control.feedPaused), aiPaused: Boolean(st.control.aiPaused) };
    updatePowerToggle();
  }
  const el = $("#ai-status");
  const limit = st.ai.limit;
  const feedOff = st.control?.feedPaused;
  el.classList.toggle("blocked", (Boolean(limit) || feedOff) && !busy);
  if (st.paused) el.textContent = "Pausad";
  else if (!busy && feedOff && limit?.reason === "stopped") el.textContent = "Allt avstängt";
  else if (!busy && feedOff) el.textContent = "Flödet av";
  else if (limit && !busy) el.textContent = { stopped: "AI av", budget: "AI-budget nådd", items: "AI-gräns nådd" }[limit.reason];
  else if (st.progress) el.textContent = st.progress.waiting ? "Väntar…" : `Hämtar ${st.progress.done}/${st.progress.total}`;
  else if (busy) el.textContent = "Hämtar…";
  else if (!st.ai.configured) el.textContent = "AI av – lägg in nyckel";
  else if (st.ai.running) el.textContent = `Sorterar… (${st.ai.pending} kvar)`;
  else if (st.ai.storyCheck?.running) el.textContent = "Granskar Stort nu…";
  else if (st.ai.lastError) el.textContent = "AI-fel";
  else el.textContent = st.ai.pending ? `${st.ai.pending} väntar på AI` : "AI klar";
  el.title = (feedOff ? "Flödet är avstängt. " : "") + (limit?.text || st.ai.lastError || "");
  showAiProgress(st);

  // Visa nya artiklar och källstatus allteftersom de kommer in.
  const done = `${st.progress?.pass}-${st.progress?.done}-${st.items}-${st.ai.pending}-${st.briefsRunning}`;
  if (done !== lastDone) {
    if (lastDone !== null) {
      if (state.tab === "feed") loadFeed();
      if (state.tab === "saved") loadSaved();
      if (state.tab === "sources") loadSources();
    }
    lastDone = done;
  }

  if (state.tab === "settings") loadUsage();
  // Tätare koll medan något pågår eller väntar på AI, så att nysorterade
  // artiklar dyker upp i flödet av sig själva.
  if (busy || focusBusy || st.ai.running || st.ai.storyCheck?.running || st.briefsRunning) pollTimer = setTimeout(pollStatus, 2000);
  else if (st.ai.pending && st.ai.configured && !st.ai.limit) pollTimer = setTimeout(pollStatus, 10000);
}

// Liten förloppsmätare för AI-sorteringen bredvid statustexten. Under en
// körning: sorterade av det som körningen tog. Annars: hur stor del av
// flödets senaste artiklar som är sorterade, och detaljer vid tryck.
let lastAiStatus = null;
function minutesAgo(iso) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1 ? "nyss" : m < 60 ? `${m} min sedan` : `${Math.floor(m / 60)} h ${m % 60} min sedan`;
}
function showAiProgress(st) {
  lastAiStatus = st;
  const box = $("#ai-status-box");
  const a = st.ai;
  let pct, cls;
  if (a.running && a.runTotal) {
    pct = (a.runDone / a.runTotal) * 100;
    cls = "running";
  } else if (a.storyCheck?.running) {
    pct = 100;
    cls = "running";
  } else if (a.limit || !a.configured || a.lastError || st.control?.aiPaused) {
    pct = 100;
    cls = "blocked";
  } else if (a.pending) {
    pct = 8;
    cls = "waiting";
  } else {
    pct = 100;
    cls = "idle";
  }
  box.className = "ai-status-box " + cls;
  $(".ai-bar i", box).style.width = Math.max(4, Math.min(100, pct)) + "%";
  if (!$("#ai-detail").classList.contains("hidden")) {
    const list = $("#ai-detail .ai-pending-list");
    const scroll = list ? list.scrollTop : 0;
    $("#ai-detail").innerHTML = aiDetailHtml(st);
    const list2 = $("#ai-detail .ai-pending-list");
    if (list2) list2.scrollTop = scroll;
    if (pendingOpen && pendingData && pendingData.total !== st.ai.pending) loadPendingList();
  }
}
function aiDetailHtml(st) {
  const a = st.ai;
  const lines = [];
  if (a.running && a.runTotal) lines.push(`<b>Sorterar nu:</b> ${a.runDone} av ${a.runTotal} klara i den här omgången (${a.pending} kvar totalt).`);
  else if (a.pending) lines.push(`<b>${a.pending} artiklar väntar</b> på AI-sortering.`);
  else lines.push("<b>Allt är sorterat.</b>");
  if (st.progress) lines.push(`Hämtar källor: ${st.progress.done} av ${st.progress.total}.`);
  if (a.pending && a.oldestPending) lines.push(`Den som väntat längst hämtades ${minutesAgo(a.oldestPending)}.`);
  if (a.running && a.runningSince) lines.push(`Omgången startade ${minutesAgo(a.runningSince)}.`);
  if (st.control?.aiPaused) lines.push("AI:n är avstängd (Kontrollpanel), så inget sorteras.");
  else if (a.limit) lines.push(esc(a.limit.text || "En AI-gräns är nådd."));
  else if (!a.configured) lines.push("Ingen API-nyckel: lägg in den under Inställningar → AI-sortering.");
  else if (a.lastError) lines.push("Senaste felet: " + esc(a.lastError));
  else if (a.blocked) lines.push(esc(a.blocked));
  else if (a.idle && a.pending) lines.push("Senaste försöket: " + esc(a.idle));
  else if (a.batchError) lines.push("En grupp misslyckades senast (" + esc(a.batchError) + "). Den försöks igen, efter tre försök släpps artiklarna igenom som Kanske.");
  else if (a.pending && !a.running) lines.push(st.refreshing ? "Sorteringen startar medan källorna hämtas (högst en gång i minuten) och när hämtningen är klar." : "Sorteringen startar vid nästa uppdatering, inom några minuter.");
  if (a.pending && a.configured && !st.control?.aiPaused && !a.limit) lines.push(`<button type="button" class="btn-small" data-ai-run ${aiRunBusy ? "disabled" : ""}>${aiRunBusy ? "Sorterar…" : "Sortera nu"}</button>${aiRunResult ? ` <span class="small">${esc(aiRunResult)}</span>` : ""}`);
  else if (aiRunResult) lines.push(`<span class="small">${esc(aiRunResult)}</span>`);
  if (a.lastRun) lines.push(`<span class="muted">Senaste sortering: ${minutesAgo(a.lastRun)}${a.lastClassified ? `, ${a.lastClassified} artiklar` : ""}.</span>`);
  const sc = a.storyCheck;
  if (sc && a.configured) {
    let t;
    if (sc.running) t = `<b>Granskar Stort nu:</b> ${sc.waiting ? `${sc.waiting} händelser kvar` : "pågår"}${sc.runningSince ? `, startade ${minutesAgo(sc.runningSince)}` : ""}.`;
    else if (sc.lastRun) t = `<b>Stort nu</b> granskades senast ${minutesAgo(sc.lastRun)}: ${sc.lastCount ? `${sc.lastCount} händelser${sc.lastSplit ? `, varav ${sc.lastSplit} delades upp i flera` : ""}` : "inget nytt att granska"}.${sc.waiting ? ` ${sc.waiting} väntar: de granskas så fort AI:n har sorterat klart de nya artiklarna${sc.lastError ? " (eller försöks igen efter felet nedan)" : ""}.` : ""}`;
    else t = "<b>Stort nu</b> har inte granskats än sedan start.";
    lines.push(t);
    if (sc.lastError && !sc.running) lines.push("Senaste granskningsfelet: " + esc(sc.lastError));
    lines.push('<span class="muted">Så fort det inte finns något kvar att sortera granskar AI:n händelserna i Stort nu från de senaste tolv timmarna, uppifrån och ned, tills allt är granskat: att artiklarna gäller samma händelse, och hur högt nyhetsvärdet är. Strömmar det hela tiden in nya artiklar granskas en omgång (sex händelser) varannan minut mellan sorteringarna. Händelser med lågt nyhetsvärde visas bara om minst fyra medier har egna texter.</span>');
  }
  if (a.limit || st.control?.aiPaused || !a.configured) lines.push('<button type="button" class="link-btn" data-open-settings>Öppna Inställningar</button>');
  lines.push('<span class="muted">Flödet uppdateras av sig självt när artiklar blir sorterade.</span>');
  let html = lines.map((l) => `<p>${l}</p>`).join("");
  if (a.pending) {
    html += `<details class="ai-pending" ${pendingOpen ? "open" : ""}><summary>Visa artiklarna som väntar</summary><div class="ai-pending-list">${pendingListHtml()}</div></details>`;
  }
  return html;
}

// Utfällbar lista över artiklarna som väntar (hämtas när listan öppnas och
// uppdateras sedan med statusen).
let pendingOpen = false;
let pendingData = null;
const FOCUS_NAME = (id) => FILTERS.focus.options.find((o) => o.value === id)?.label || id;
function pendingListHtml() {
  if (!pendingData) return '<p class="muted">Hämtar…</p>';
  if (!pendingData.items.length) return '<p class="muted">Inga artiklar väntar.</p>';
  const many = new Set(pendingData.items.map((i) => i.focus)).size > 1;
  return `<ol>${pendingData.items.map((i) => `<li>
      <a href="${esc(i.link || "#")}" target="_blank" rel="noopener">${esc(i.title || "(utan rubrik)")}</a>
      <span class="muted">${esc(i.source || "")}${many ? " · " + esc(FOCUS_NAME(i.focus)) : ""} · hämtad ${minutesAgo(i.fetchedAt || i.published)}${i.tries ? ` · ${i.tries} misslyckade försök` : ""}</span>
    </li>`).join("")}</ol>` + (pendingData.total > pendingData.items.length ? `<p class="muted">… och ${pendingData.total - pendingData.items.length} till.</p>` : "");
}
async function loadPendingList() {
  try {
    pendingData = await api("/api/ai/pending");
  } catch (err) {
    pendingData = { items: [], total: 0 };
    toast("Kunde inte hämta listan: " + err.message);
  }
  const box = $("#ai-detail .ai-pending-list");
  if (box) box.innerHTML = pendingListHtml();
}
$("#ai-detail").addEventListener("toggle", (e) => {
  if (!e.target.classList?.contains("ai-pending")) return;
  pendingOpen = e.target.open;
  if (pendingOpen) loadPendingList();
}, true);
$("#ai-status-box").addEventListener("click", (e) => {
  e.stopPropagation();
  const d = $("#ai-detail");
  const show = d.classList.contains("hidden");
  if (show && lastAiStatus) d.innerHTML = aiDetailHtml(lastAiStatus);
  d.classList.toggle("hidden", !show);
  $("#ai-status-box").setAttribute("aria-expanded", String(show));
  if (show) pollStatus();
});
// Sortera nu: kör en omgång direkt och visar svaret (eller felet).
let aiRunBusy = false;
let aiRunResult = "";
async function runAiNow() {
  if (aiRunBusy) return;
  aiRunBusy = true;
  aiRunResult = "";
  if (lastAiStatus) $("#ai-detail").innerHTML = aiDetailHtml(lastAiStatus);
  pollStatus();
  try {
    const r = await api("/api/ai/run", { method: "POST" });
    aiRunResult = r.error ? `Fel: ${r.error}`
      : r.done ? `${r.done} sorterade, ${r.pending} kvar.${r.batchError ? " En grupp misslyckades: " + r.batchError : ""}`
      : r.idle ? `Inget sorterades: ${r.idle}`
      : r.batchError ? `Inget sorterades. AI-svaret: ${r.batchError}`
      : `Inget sorterades (${r.pending} väntar).`;
  } catch (err) {
    aiRunResult = "Fel: " + err.message;
  } finally {
    aiRunBusy = false;
    await pollStatus();
    if (state.tab === "feed") loadFeed();
  }
}
$("#ai-detail").addEventListener("click", (e) => {
  if (e.target.closest("[data-ai-run]")) return runAiNow();
  if (!e.target.closest("[data-open-settings]")) return;
  $("#ai-detail").classList.add("hidden");
  $('.tabbar button[data-tab="settings"]').click();
});
document.addEventListener("click", (e) => {
  // Ett klick på något som ritats om under klicket (t.ex. Sortera nu) räknas inte som utanför.
  if (e.target.isConnected && !e.target.closest("#ai-detail") && !e.target.closest("#ai-status-box")) {
    $("#ai-detail").classList.add("hidden");
    $("#ai-status-box").setAttribute("aria-expanded", "false");
  }
});

async function start() {
  window.__nyhetslasareStarted = true;
  $("#app").classList.remove("hidden");
  // Tidszonen behövs för dygnsgränser och nattpaus (även hos Cloudflare).
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  api("/api/settings").then((s) => tz && s.timeZone !== tz && api("/api/settings", { method: "PUT", body: { timeZone: tz } })).catch(() => {});
  api("/api/settings").then((s) => {
    showFocus(s);
    alertCfg = s.alerts;
    updateAlertToggle();
  }).catch(() => {});
  applyLayout();
  render();
  pollStatus();
  setInterval(pollStatus, 30000);
  setInterval(() => { if (state.tab === "feed" && document.visibilityState === "visible") loadFeed(); }, 120000);
}

(async () => {
  const a = await detectMode();
  document.body.dataset.mode = a.mode;
  if (a.required && !a.authed) showLogin(a.error || "");
  else start();
})();

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
