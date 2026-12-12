// Builds out/dashboard.png (1072x1448) from dashboard.html + config.json + live weather.
// Run: node render.mjs            (sample:  node render.mjs --phase night --code 61)
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') ? a.concat([[v.slice(2), arr[i + 1]]]) : a), []));
const cfg = JSON.parse(await readFile(new URL('./config.json', import.meta.url), 'utf8'));
const tz = cfg.location.timezone;
const now = new Date();

// local date parts in the dashboard's timezone
const part = (opts) => new Intl.DateTimeFormat('en-AU', { timeZone: tz, ...opts }).format(now);
const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(now); // YYYY-MM-DD
const [Y, M, D] = ymd.split('-').map(Number);
const todayUTC = Date.UTC(Y, M - 1, D);
const dayOfYear = Math.round((todayUTC - Date.UTC(Y, 0, 1)) / 864e5) + 1;

async function getWeather() {
  const q = new URLSearchParams({
    latitude: cfg.location.latitude, longitude: cfg.location.longitude, timezone: tz, forecast_days: 5,
    current: 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m,relative_humidity_2m,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset'
  });
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch('https://api.open-meteo.com/v1/forecast?' + q, { signal: AbortSignal.timeout(20000) });
      if (res.ok) return await res.json();
    } catch (e) { console.warn('weather attempt failed:', e.message); }
    await new Promise(r => setTimeout(r, 3000));
  }
  return null;
}

const wx = args.offline ? null : await getWeather();
let weather = { ok: false }, daily = [], phase = 'day';
if (wx) {
  const c = wx.current, d = wx.daily, off = wx.utc_offset_seconds * 1000;
  const toEpoch = (local) => Date.parse(local + 'Z') - off;
  weather = { ok: true, temp: c.temperature_2m, feels: c.apparent_temperature, code: c.weather_code, wind: c.wind_speed_10m,
    humidity: c.relative_humidity_2m, hi: d.temperature_2m_max[0], lo: d.temperature_2m_min[0], rain: d.precipitation_probability_max[0] ?? 0 };
  daily = d.time.map((t, i) => ({
    day: i === 0 ? 'Today' : new Date(t + 'T12:00:00Z').toLocaleDateString('en-AU', { weekday: 'short', timeZone: 'UTC' }),
    code: d.weather_code[i], hi: d.temperature_2m_max[i], lo: d.temperature_2m_min[i], rain: d.precipitation_probability_max[i] ?? 0
  }));
  const rise = toEpoch(d.sunrise[0]), set = toEpoch(d.sunset[0]), t = now.getTime(), m = 60e3;
  phase = t < rise - 30 * m || t > set + 30 * m ? 'night' : t < rise + 75 * m ? 'dawn' : t > set - 75 * m ? 'dusk' : 'day';
} else {
  const h = Number(part({ hour: 'numeric', hour12: false }));
  phase = h < 6 || h >= 21 ? 'night' : h < 8 ? 'dawn' : h >= 19 ? 'dusk' : 'day';
}
// testing overrides
if (args.phase) phase = args.phase;
if (args.code) { weather = { ok: true, temp: 18, feels: 16, code: Number(args.code), wind: 22, humidity: 80, hi: 21, lo: 12, rain: 80 }; if (!daily.length) daily = [['Today', +args.code, 21, 12, 80], ['Sun', 0, 27, 14, 0], ['Mon', 61, 19, 11, 70], ['Tue', 3, 22, 13, 30], ['Wed', 95, 24, 15, 60]].map(([day, code, hi, lo, rain]) => ({ day, code, hi, lo, rain })); }

// countdowns (yearly ones roll over to next year once passed)
const countdowns = (cfg.countdowns || []).map(c => {
  const [a, b, e] = c.date.split('-').map(Number);
  let target = e ? Date.UTC(a, b - 1, e) : Date.UTC(Y, a - 1, b);
  if (c.yearly && target < todayUTC) target = Date.UTC(Y + 1, (e ? b : a) - 1, e ? e : b);
  return { label: c.label, days: Math.round((target - todayUTC) / 864e5) };
}).filter(c => c.days >= 0).sort((a, b) => a.days - b.days);

// moon phase (days since a known new moon, 6 Jan 2000 18:14 UTC)
const SYN = 29.530588853;
const age = (((now.getTime() - Date.UTC(2000, 0, 6, 18, 14)) / 864e5) % SYN + SYN) % SYN;
const phaseFrac = age / SYN;
const PHASES = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'];
const moon = {
  frac: phaseFrac, name: PHASES[Math.floor((phaseFrac * 8 + 0.5)) % 8],
  lit: Math.round((1 - Math.cos(2 * Math.PI * phaseFrac)) / 2 * 100),
  toFull: Math.round(age < SYN / 2 ? SYN / 2 - age : SYN - age + SYN / 2),
  south: cfg.location.latitude < 0
};
const fmtLocal = (iso) => { const [h, m] = iso.slice(11, 16).split(':').map(Number); return `${(h % 12) || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };
let sun = null;
if (wx) {
  const rise = wx.daily.sunrise[0], set = wx.daily.sunset[0];
  const mins = (Date.parse(set + 'Z') - Date.parse(rise + 'Z')) / 6e4;
  sun = { rise: fmtLocal(rise), set: fmtLocal(set), daylight: `${Math.floor(mins / 60)}h ${String(Math.round(mins % 60)).padStart(2, '0')}m` };
}

const quotes = cfg.quotes || [];
const data = {
  weekday: part({ weekday: 'long' }),
  dateLong: part({ day: 'numeric', month: 'long' }),
  updated: part({ hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase(),
  phase, seed: Y * 1000 + dayOfYear, weather, daily,
  moon, sun, countdowns,
  quote: quotes.length ? quotes[dayOfYear % quotes.length] : null
};

// render with a headless browser
let chromium;
try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = await import('playwright-core')); }
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const page = await browser.newPage({ viewport: { width: 1072, height: 1448 }, deviceScaleFactor: 1 });
await page.addInitScript(() => { window.__RENDERER__ = true; });
await page.goto(pathToFileURL(path.resolve('dashboard.html')).href);
await page.evaluate(() => document.fonts.ready);
await page.evaluate((d) => window.render(d), data);
await mkdir('out', { recursive: true });
const outName = args.out || 'out/dashboard.png';
await page.locator('#screen').screenshot({ path: outName });
await browser.close();
await writeFile('out/.nojekyll', '');
await writeFile('out/index.html', `<!doctype html><meta charset="utf-8"><title>Cosy dashboard</title><body style="margin:0;background:#333;display:grid;place-items:center;min-height:100vh"><img src="dashboard.png?${Date.now()}" style="max-height:96vh;border:8px solid #111">`);
console.log('wrote', outName, '| phase:', phase, '| weather:', weather.ok ? weather.code : 'unavailable');
