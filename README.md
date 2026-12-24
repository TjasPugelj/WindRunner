# WindRunner

An open-source public transport app for Slovenia: **SŽ trains**, **Nomago buses** and **Arriva buses** in one place.

<p>
  <img src="docs/home-light.jpg" width="260" alt="Home screen in light mode: search and two saved routes with the next departures">
  <img src="docs/home-dark.jpg" width="260" alt="The same home screen in dark mode">
</p>

- Next departures for the routes you save, with a countdown
- Direct trips and journeys with a change, for any day
- Works offline: the timetable is inside the app
- Light and dark mode, English and Slovenian

> Not affiliated with Slovenske železnice, Nomago or Arriva.
> Timetable data: DUJPP / NAP Slovenija, CC BY-SA 4.0.

## Download
**[Download for Android](https://github.com/TjasPugelj/WindRunner/releases/latest)**: open the newest release on your phone and tap the `.apk` file.
Android will ask you to allow the install, because the app isn't in the Play Store.

## What's here
| Folder | What it is |
|---|---|
| [`app/`](app/README.md) | The phone app (Expo, React Native, TypeScript) |
| [`server/`](server/README.md) | Optional small server for live delays. It needs your own NAP account; without it the app works, just without delays |

## Run the code
You need [Node.js](https://nodejs.org) and the **Expo Go** app on your phone.
```powershell
git clone https://github.com/TjasPugelj/WindRunner.git
cd WindRunner/app
npm install
npx expo start
```
Scan the QR code with your phone (same Wi-Fi as the PC).

## Licence
Code: [MIT](LICENSE). Timetable data in `app/assets/data/`: CC BY-SA 4.0, © DUJPP.
