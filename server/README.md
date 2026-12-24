# WindRunner server

A small Node server that gives the WindRunner app **live delays**.
It keeps the NAP login secret: the login is only in `server/.env`, never in the app.

```
phone (WindRunner app) ──GET /v1/departures?stop=Celje AP──► this server ──SIRI + login──► NAP
```

## How delays are worked out
NAP only offers live vehicle **positions** (SIRI VehicleMonitoring), not delays. So every
`POLL_SECONDS` the server:

1. gets all vehicle positions from NAP,
2. finds each vehicle's GTFS trip. The NAP ids hold the GTFS ids in hex:
   `…ServiceJourney:…-000000045cd2:IJPP` = trip `285906`. If that trip isn't in the timetable,
   the server matches the stop sequence instead (from `JourneyParts`),
3. puts the GPS position on the trip's route line (GTFS `shapes.txt`) → metres along the route,
4. interpolates the timetable at that point → when the bus *should* be there,
5. delay = time of the GPS fix − scheduled time (smoothed a little against GPS noise).

The maths is in `src/geometry.mjs`, the matching in `src/live.mjs`.

## Setup
```powershell
cd server
npm install
copy .env.example .env     # then fill in NAP_USERNAME and NAP_PASSWORD
npm start
```
The server needs the GTFS ZIP at `app/data/raw/dujpp-ijpp.zip` (`npm run build-data` in `app/`
downloads it). Loading it takes ~4 s at start.

Check it at http://localhost:8787/health: `nap.ok` should be `true`, and `siri.vehicles` shows
how many vehicles NAP sent in the last poll.

## Endpoints
| URL | What it does |
|---|---|
| `/health` | Login status, timetable size, last SIRI poll (vehicles received / matched). |
| `/v1/departures?stop=Celje AP` | Departures from 1 h ago to 4 h ahead with `scheduled`, `estimated`, `delayMinutes` (`null` = no live data). |
| `/v1/vehicles` | All vehicles we track right now, with position and delay. |
| `/debug/siri` | Raw SIRI XML from NAP (`?line=` optional). Only with `DEBUG=1`. |

## Notes
- `npm test` runs the tests, including one that puts a fake bus 2 min late on a real Nomago trip.
- Delays are trains only by default. `LIVE_MODES=rail,bus` in `.env` also turns on Nomago and Arriva buses.
- As of 19 Dec 2026 NAP sends only buses, no SŽ trains. `siri.trains` in `/health` shows when that changes.
- SIRI request times must be UTC (`Z`). With `+01:00` NAP answers 200 with zero vehicles.
- Only Nomago, Arriva and SŽ trips are loaded (same as the app).
- SIRI `RecordedAtTime` has no timezone; it is Ljubljana local time.
- `src/ojp.mjs` is the old OJP client. It's unused: the NAP account has no OJP access.
