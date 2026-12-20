// Jeden przebieg skanu na GitHub Actions. Pełna baza: DATA_DIR/data.json (przechowywana w cache Actions).
// Publiczny wynik dla strony: DATA_DIR/public.json + status.json (bez nazw sprzedających).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { classify } = require('../core/parse');
const { NTFY_TOPIC, DEFAULT_SETTINGS } = require('../core/settings');
const { makeContext, buildState } = require('../core/view');
const { Engine } = require('../core/engine');
const { createPlaywrightDrivers } = require('../core/browser-playwright');

const DAY = 86400000;
const dataDir = path.resolve(process.env.DATA_DIR || '.data');
fs.mkdirSync(dataDir, { recursive: true });

// Powiadomienia ntfy: tylko nowe ogłoszenia spełniające ustawienia z telefonu, każde raz
async function sendPush(engine) {
  const meta = engine.store.data.meta;
  try {
    const r = await fetch(`https://ntfy.sh/${NTFY_TOPIC}-cfg/json?poll=1&since=all`);
    const msgs = (await r.text()).trim().split('\n').filter(Boolean).map((x) => JSON.parse(x)).filter((m) => m.event === 'message');
    if (msgs.length) meta.pushCfg = JSON.parse(msgs[msgs.length - 1].message);
  } catch (e) {
    console.log('ntfy cfg:', e.message);
  }
  const cfg = meta.pushCfg;
  if (!cfg?.pushOn) return console.log('Powiadomienia wyłączone');
  const settings = { ...DEFAULT_SETTINGS, ...cfg, budget: null };
  const all = engine.store.all();
  const { market, ctx } = makeContext(all, engine.store.data.snapshots);
  const st = buildState({ all, market, ctx, settings });
  const sent = new Set(meta.pushed || []);
  const fresh = Date.now() - 2 * 3600 * 1000; // nie wysyłaj starych przy pierwszym włączeniu
  const hits = st.listings
    .filter((l) => l.deal && l.scam?.level === 'ok' && !sent.has(l.id) && (l.firstSeen || 0) >= fresh)
    .filter((l) => (!cfg.pushMax || l.price <= cfg.pushMax) && (l.profit ?? 0) >= (cfg.pushMinProfit || 0))
    .sort((a, b) => b.profit - a.profit);
  for (const l of hits) sent.add(l.id); // także te ponad limit — żeby nie spamowały później
  for (const l of hits.slice(0, 5)) {
    const src = l.source === 'vinted' ? 'Vinted' : 'OLX';
    const body = {
      topic: NTFY_TOPIC,
      title: `🔥 ${l.price} zł → +${l.profit} zł na czysto`,
      message: `${l.title}\n${[l.model, l.storage ? l.storage + ' GB' : '', l.battery ? '🔋' + l.battery + '%' : ''].filter(Boolean).join(' · ')} · ${src}`,
      click: l.url,
      tags: [l.source === 'vinted' ? 'green_circle' : 'orange_circle'],
      priority: (l.verdict?.score ?? 0) >= 85 ? 5 : 4,
      actions: [{ action: 'view', label: 'Otwórz ogłoszenie', url: l.url }],
    };
    try {
      await fetch('https://ntfy.sh/', { method: 'POST', body: JSON.stringify(body) });
    } catch (e) {
      console.log('ntfy:', e.message);
    }
  }
  if (hits.length > 5) {
    await fetch('https://ntfy.sh/', { method: 'POST', body: JSON.stringify({ topic: NTFY_TOPIC, title: `+${hits.length - 5} kolejnych okazji`, message: 'Otwórz aplikację, żeby zobaczyć wszystkie.', click: process.env.PAGES_URL || undefined }) }).catch(() => {});
  }
  meta.pushed = [...sent].slice(-3000);
  console.log('Powiadomienia wysłane:', Math.min(hits.length, 5), 'z', hits.length);
}

async function seedFromPages() {
  // pierwszy przebieg albo utracony cache: wystartuj z tego, co już jest opublikowane
  if (fs.existsSync(path.join(dataDir, 'data.json')) || !process.env.PAGES_URL) return;
  try {
    const r = await fetch(process.env.PAGES_URL.replace(/\/?$/, '/') + 'public.json');
    if (!r.ok) return;
    const pub = await r.json();
    const listings = {};
    for (const l of pub.listings || []) listings[l.id] = l;
    fs.writeFileSync(path.join(dataDir, 'data.json'), JSON.stringify({ listings, snapshots: pub.snapshots || [], settings: {}, meta: pub.meta || {} }));
    console.log('Start z opublikowanych danych:', Object.keys(listings).length, 'ogłoszeń');
  } catch (e) {
    console.log('Brak opublikowanych danych:', e.message);
  }
}

(async () => {
  await seedFromPages();
  const drivers = await createPlaywrightDrivers(fs.mkdtempSync(path.join(os.tmpdir(), 'okazje-')));
  const engine = new Engine({ dataDir, drivers });
  const meta = engine.store.data.meta;
  const kind = process.env.SCAN_KIND || (Date.now() - (meta.deepAt || 0) > DAY ? 'deep' : 'quick');
  console.log('Skan:', kind);
  engine.on('status', (s) => s.text && console.log('·', s.text));
  const res = await engine.runScan(kind);
  console.log('Wynik:', JSON.stringify(res), 'błędy:', JSON.stringify(engine.errors));
  await sendPush(engine).catch((e) => console.log('push:', e.message));
  engine.shutdown();
  await drivers?.close?.().catch(() => {});

  // publiczny eksport
  const cut = Date.now() - 21 * DAY;
  const listings = engine.store
    .all()
    .filter((l) => (l.lastSeen || 0) >= cut)
    .map((l) => {
      const o = { ...l, description: (l.description || '').slice(0, 900) };
      // przelicz flagi aktualnymi regułami (starsze wpisy mogły być sklasyfikowane wcześniej)
      const keep = (l.flags || []).filter((f) => !['broken', 'accessory', 'wanted', 'old', 'refurb'].includes(f));
      const c = classify({ title: l.title, description: l.description, price: l.price, condHint: l.cond, modelHint: l.model, strict: l.source === 'vinted' });
      o.flags = [...new Set([...keep, ...c.flags])];
      delete o.seller;
      delete o.sellerId;
      delete o.favorite;
      delete o.hidden;
      delete o.viewed;
      delete o.note;
      return o;
    });
  const pubMeta = { lastRun: meta.lastRun || Date.now(), deepAt: meta.deepAt || null, errors: engine.errors, count: listings.length };
  fs.writeFileSync(path.join(dataDir, 'public.json'), JSON.stringify({ meta: pubMeta, listings, snapshots: engine.store.data.snapshots }));
  fs.writeFileSync(path.join(dataDir, 'status.json'), JSON.stringify(pubMeta));
  console.log('public.json:', listings.length, 'ogłoszeń,', Math.round(fs.statSync(path.join(dataDir, 'public.json')).size / 1024), 'KB');
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
