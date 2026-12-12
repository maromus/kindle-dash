# Enchanted Glade Dashboard

An always-on e-ink dashboard for a jailbroken Kindle Paperwhite 4 (1072×1448).
GitHub rebuilds the picture every 30 minutes, and the Kindle downloads it every 15.

The pixel-art glade (canopy, light shafts, waterfall, pond, fireflies) changes with the time of day (dawn, day, dusk, night) and the weather
(sun rays, rain, storms, snow, fog). Under it: the date, current weather, a 5-day
forecast, what you're reading, countdowns and a daily quote. The Kindle draws a live
clock in the strip at the bottom.

## What's in here

| File | What it does |
|---|---|
| `config.json` | **The file you edit**: location, now reading, countdowns, quotes |
| `dashboard.html` | The design and the pixel-art scene. Open it in a browser to preview with sample data |
| `render.mjs` | Fetches the weather (Open-Meteo, free, no key) and saves `dashboard.png` |
| `.github/workflows/build.yml` | Runs `render.mjs` every 30 min and publishes the picture with GitHub Pages |
| `kindle/glade-dashboard.sh` | The Kindle side. Goes in the Kindle's `documents` folder |

## Changing what it shows

Edit `config.json` on GitHub (pencil icon → Commit). The dashboard rebuilds straight away.

- **Now reading**: change `title`, `author` and `progress` (0–100).
- **Countdowns**: `{ "label": "My birthday", "date": "03-14", "yearly": true }` repeats every year.
  For a one-off date use the full date: `"date": "2027-04-02"`. The nearest two are shown.
- **Quotes**: add or remove entries. One is picked per day.
- **Location**: change `latitude`, `longitude` and `timezone`.

## On the Kindle

Tap **Enchanted Glade Dashboard** in the library. To leave, tap the screen, then tap again within
5 seconds. If it ever gets stuck, hold the power button for 15–20 seconds to restart the Kindle.
That's safe and puts everything back to normal.

Keeping Wi-Fi on and the screen awake uses more battery than reading, so it's best left on the charger.

## Notes

- GitHub pauses scheduled runs in a repo after 60 days with no commits. If the picture stops
  updating, go to **Actions → Build dashboard → Enable workflow** (or just edit `config.json`).
- The repo has to be **public** for free GitHub Pages, so anyone with the link can see the picture.
  It only contains your city, the book you're reading and your countdowns.
- Test other scenes locally: `node render.mjs --phase night --code 71` (snow), `--code 95` (storm),
  `--code 61` (rain), `--code 45` (fog). Phases: `dawn`, `day`, `dusk`, `night`.
