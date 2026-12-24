# WindRunner 🌬️

An open-source public transport app for Slovenia: **SŽ trains**, **Nomago buses** and **Arriva buses** in one place.
Built with Expo (SDK 58), Expo Router and TypeScript. Works offline because the timetable is bundled in the app.

> Not affiliated with Slovenske železnice, Nomago or Arriva.
> Timetable data: DUJPP / NAP Slovenija, CC BY-SA 4.0.

## Features
- **Connection A → B**: direct trips, or also journeys with one change. It shows the whole day, opens at the next departure and greys out trips that have
  already left. Swipe sideways or use the day pills for another day. Tap ☆ to save the route.
- **Transfers** button on the results and for each saved route: off by default (Settings can change that). It turns itself
  on when a day has no direct ride, or once today's last direct ride has left. A saved route remembers what you
  picked. Allows 3 min for a change plus walking time between stations of the same town, waits of up to 2 h, and leaves out
  changes that aren't better than the direct trips. See `findWithChange` in `staticProvider.ts`. Tapping such a result shows
  both rides and the change; a delay that endangers the change is marked red.
- **Time to the station**: with location allowed, the From field shows how long it takes to get there, and route cards say
  when to leave; rides you can't reach any more turn red. It's an estimate from the straight-line distance (on foot up to
  3 km, otherwise by car, see `src/lib/geo.ts`), worked out on the phone: the location is never sent anywhere. The app asks at
  the first search; Settings can switch it off.
- **Town names cover all main stations**: "Celje" finds the trains from Celje *and* the buses from Celje AP, and every result
  says which station it uses. Picking "Celje AP" itself means only that station. The rule is `stationsOf` in `staticProvider.ts`.
- **Stop search** that ignores diacritics ("sentjur" finds "Šentjur") and remembers your recent stops
- **Route cards** ("My routes") on the home screen: next connection with a countdown, plus the one after.
  Each card shows trains, buses or both, chosen when you create it.
  At the top of the screen exactly two cards fit, whatever the size of the phone.
  Hold a card to drag it; hold and let go to delete it.
- **Trip view**: every stop on a line, with a marker for where the vehicle should be now (timetable + known delay, not GPS).
  Tap a stop to see its departures.
- **Delays** (optional) from the WindRunner server. The timetable never waits for them; they're filled in when they arrive.
- **Dark mode**: follows the phone, or pick light or dark in Settings. All colours are in `src/lib/theme.ts`.
- Settings: English / Slovenian (English by default), appearance, and whether transfers are always shown
- All times are in Slovenian time (Europe/Ljubljana), whatever time zone the phone uses

## Run it
```powershell
npm install
npx expo start                 # phone and PC on the same Wi-Fi
npx expo start --tunnel ngrok  # works from any network
```
Open **Expo Go** on Android and scan the QR code.

## Build an APK
```powershell
npx eas-cli@latest build -p android -e apk
```
Expo builds it on its servers (settings in `eas.json`). In your own copy, first change `owner`, `extra.eas.projectId` and
`android.package` in `app.json` to your own. Raise `version` and `android.versionCode` for every new release.

## Refresh the timetable
```powershell
npm run build-data              # downloads https://dujpp.si/gtfs/dujpp-ijpp.zip (~40 MB) to data/raw/
npm run build-data -- my.zip    # or use a local copy of the feed
```
The script prints every agency in the feed and keeps only those whose name matches Nomago, Arriva or
"SŽ - Potniški promet" (see `OPERATORS` in the script). It writes `assets/data/timetable.json` (~3 MB, ~0.7 MB gzipped).

## Code layout
```
scripts/build-data.mjs        GTFS ZIP -> compact JSON
src/data/types.ts             Stop, Departure (with optional delayMinutes), Connection...
src/data/provider.ts          TransitProvider interface: the only thing screens talk to
src/data/staticProvider.ts    offline implementation (search, calendar, departures, connections)
src/lib/                      time zone helpers, i18n (en/sl), theme, saved routes, haptics
src/components/               reusable UI (coloured header, route card, filter, rows, stop search)
src/app/                      screens (Expo Router: one file per screen)
```

### Live delays
`src/data/liveProvider.ts` wraps the offline timetable and adds `delayMinutes` from the server in `../server`
(address: `EXPO_PUBLIC_WINDRUNNER_API` in `.env`, see `.env.example`). Requests run in the background: screens get the
timetable at once and `useLiveVersion()` makes them ask again when new delays arrive. Without a server the app just shows no delays.

### Icon
`node scripts/build-icons.mjs` redraws all icon and splash PNGs from the SVG in the script (needs Edge or Chrome).

## Licence
Code: MIT. Timetable data: CC BY-SA 4.0, © DUJPP.
