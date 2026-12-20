// Ustawienia domyślne (wspólne dla serwera i przeglądarki)
const { DEFAULT_FEES } = require('./money');

const DEFAULT_SETTINGS = {
  autoRefresh: true,
  intervalMin: 5,
  olxPages: 3,
  vintedPages: 2,
  minProfit: 120, // minimalny zarobek na czysto, żeby uznać za okazję
  budget: null, // "do ilu zł szukam" — ustawiane na ekranie głównym
  pushMax: 400, // powiadomienia ntfy: telefony do tej ceny (0 = bez limitu)
  vintedFirst: true, // Vinted na górze listy, OLX drugorzędnie
  showRepair: true, // okazje do naprawy (zbity ekran, bateria…)
  showParts: false, // okazje "na części"
  notify: true,
  watchModels: [],
  keepDays: 120,
  ...DEFAULT_FEES,
};

// Powiadomienia ntfy (ntfy.sh): skaner wysyła ultra okazję na kanał każdego progu cenowego, który obejmuje jej cenę.
// Telefon subskrybuje jeden kanał — ten z wybraną kwotą.
const PUSH_BUCKETS = [300, 400, 500, 700, 1000, 1500, 2500, 0]; // 0 = bez limitu
const pushTopicFor = (max) => `${NTFY_TOPIC}-${max ? 'do' + max : 'wszystkie'}`;
// "ultra okazja": sprawdzony sprzedawca, nie podejrzana, zarobek min. 100 zł i 20% ceny
const isUltra = (l) => l.deal && l.scam?.level === 'ok' && (l.profit ?? 0) >= Math.max(100, 0.2 * l.price);
const NTFY_TOPIC = 'okazje-73f77b7e9d530dff';

module.exports = { NTFY_TOPIC, PUSH_BUCKETS, pushTopicFor, isUltra, DEFAULT_SETTINGS };
