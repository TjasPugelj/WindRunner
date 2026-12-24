// WindRunner server
// ---------------------------------------------------------------
// Live delays for the app. NAP only offers live vehicle POSITIONS (SIRI VehicleMonitoring),
// so the server turns positions into delays itself, using the GTFS timetable + route shapes:
//
//   every POLL_SECONDS: SIRI -> vehicles -> match to GTFS trip -> GPS on route -> delay
//
//   GET /health                    -> { ok, nap login, gtfs, last poll }
//   GET /v1/departures?stop=Celje  -> departures with delayMinutes (null = no live data)
//   GET /v1/vehicles               -> all vehicles we currently track, with their delay
//   GET /debug/siri                -> raw SIRI XML (only when DEBUG=1)
//
// Start:  npm start   (reads settings from server/.env)

import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkLogin, napConfigured } from './nap.mjs';
import { postSiri, vehicleMonitoringRequestXml } from './siri.mjs';
import { loadGtfs } from './gtfs.mjs';
import { createLive } from './live.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 8787);
const DEBUG = process.env.DEBUG === '1';
const CACHE_SECONDS = Number(process.env.CACHE_SECONDS ?? 30);
const POLL_SECONDS = Math.max(10, Number(process.env.POLL_SECONDS ?? 20));
// The same GTFS ZIP the app is built from (app: npm run build-data downloads it).
const GTFS_ZIP = resolve(HERE, '..', process.env.GTFS_ZIP || '../app/data/raw/dujpp-ijpp.zip');

if (!existsSync(GTFS_ZIP)) {
  console.error(`GTFS ZIP not found: ${GTFS_ZIP}\nRun "npm run build-data" in app/, or set GTFS_ZIP in server/.env`);
  process.exit(1);
}
const feed = loadGtfs(GTFS_ZIP);
// Which vehicles get delays. Trains only by default; LIVE_MODES=rail,bus also turns on Nomago and Arriva buses.
const LIVE_MODES = (process.env.LIVE_MODES || 'rail').split(',').map((m) => m.trim());
const live = createLive(feed, { modes: LIVE_MODES });

// ---------- polling SIRI ----------
async function poll() {
  try {
    const r = live.ingest(await postSiri(vehicleMonitoringRequestXml()));
    if (DEBUG) console.log(`[${new Date().toISOString()}] SIRI: ${r.vehicles} vehicles (${r.trains} trains), ${r.matched} with a delay [${LIVE_MODES}]`);
  } catch (e) {
    live.setError(e.message);
    console.error(`[${new Date().toISOString()}] SIRI poll failed:`, e.message);
  }
}
if (napConfigured()) {
  poll();
  setInterval(poll, POLL_SECONDS * 1000);
}

// ---------- HTTP ----------
function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, {
    'Content-Type': type,
    'Access-Control-Allow-Origin': '*', // the app (and Expo web) may call from anywhere
    'Cache-Control': `public, max-age=${CACHE_SECONDS}`,
  });
  res.end(type.startsWith('application/json') ? JSON.stringify(body) : body);
}

/** Read and validate the ?stop= parameter. */
function stopParam(url) {
  const stop = (url.searchParams.get('stop') ?? '').trim();
  if (!stop || stop.length > 100) throw httpError(400, 'Missing or invalid ?stop=');
  return stop;
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  try {
    if (req.method !== 'GET') throw httpError(405, 'GET only');

    if (url.pathname === '/health') {
      return send(res, 200, {
        ok: true,
        nap: napConfigured() ? await checkLogin() : { ok: false, error: 'not configured' },
        gtfs: { trips: feed.trips.size, shapes: feed.shapes.size },
        siri: live.status(),
      });
    }

    if (url.pathname === '/v1/departures') {
      const stop = stopParam(url);
      return send(res, 200, { stop, fetchedAt: new Date().toISOString(), departures: live.departures(stop) });
    }

    if (url.pathname === '/v1/vehicles') {
      return send(res, 200, { fetchedAt: new Date().toISOString(), vehicles: live.vehicles() });
    }

    if (url.pathname === '/debug/siri' && DEBUG) {
      return send(res, 200, await postSiri(vehicleMonitoringRequestXml(url.searchParams.get('line') ?? undefined)), 'application/xml; charset=utf-8');
    }

    throw httpError(404, 'Not found');
  } catch (err) {
    const status = err.status ?? 502; // 502 = the upstream NAP API failed
    if (status >= 500) console.error(`[${new Date().toISOString()}] ${url.pathname}:`, err.message);
    send(res, status, { error: err.message });
  }
});

server.listen(PORT, () => {
  console.log(`WindRunner server on http://localhost:${PORT}`);
  console.log(napConfigured() ? `SIRI: polling every ${POLL_SECONDS} s` : 'SIRI: NOT configured – set NAP_USERNAME and NAP_PASSWORD in server/.env');
  if (DEBUG) console.log(`Debug: http://localhost:${PORT}/debug/siri`);
});
