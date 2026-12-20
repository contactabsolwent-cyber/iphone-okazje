// Ustawienia domyślne (wspólne dla serwera i przeglądarki)
const { DEFAULT_FEES } = require('./money');

const DEFAULT_SETTINGS = {
  autoRefresh: true,
  intervalMin: 5,
  olxPages: 3,
  vintedPages: 2,
  minProfit: 120, // minimalny zarobek na czysto, żeby uznać za okazję
  budget: null, // "do ilu zł szukam" — ustawiane na ekranie głównym
  pushOn: false, // powiadomienia ntfy o ultra okazjach (wysyła skaner na GitHubie)
  pushMax: null, // tylko telefony do tej ceny
  pushMinProfit: 200, // i z co najmniej takim zarobkiem
  vintedFirst: true, // Vinted na górze listy, OLX drugorzędnie
  showRepair: true, // okazje do naprawy (zbity ekran, bateria…)
  showParts: false, // okazje "na części"
  notify: true,
  watchModels: [],
  keepDays: 120,
  ...DEFAULT_FEES,
};

// Temat powiadomień w aplikacji ntfy (ntfy.sh). Konfiguracja leci na temat + '-cfg'.
const NTFY_TOPIC = 'okazje-73f77b7e9d530dff';

module.exports = { NTFY_TOPIC, DEFAULT_SETTINGS };
