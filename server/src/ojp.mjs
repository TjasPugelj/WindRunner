// OJP client (Open Journey Planner, CEN/TS 17118) – the API behind the NAP journey planner.
//
// OJP is XML over HTTP POST. We use two request types:
//   1. LocationInformationRequest – turn a stop name ("Celje") into an OJP stop id
//   2. StopEventRequest           – departures from that stop, with planned AND estimated times
//
// Written for OJP 2.0, but the parser also accepts OJP 1.0 element names.
// If the Slovenian service answers differently, call /debug/ojp?stop=... to see the raw XML
// and adjust the paths in parseStopEvents().

import { XMLParser } from 'fast-xml-parser';

const cfg = {
  url: process.env.OJP_URL ?? '',
  // Preferred: NAP login. The server gets a fresh access token by itself (tokens expire).
  tokenUrl: process.env.NAP_TOKEN_URL ?? 'https://b2b.nap.si/uc/user/token',
  username: process.env.NAP_USERNAME ?? '',
  password: process.env.NAP_PASSWORD ?? '',
  // Fallback: a fixed token pasted by hand (expires, so only for quick tests).
  token: process.env.NAP_USERNAME ? '' : (process.env.OJP_TOKEN ?? ''),
  // Most OJP services use "Authorization: Bearer <token>". Change via .env if NAP uses something else,
  // e.g. OJP_AUTH_HEADER=x-api-key and OJP_AUTH_PREFIX= (empty).
  authHeader: process.env.OJP_AUTH_HEADER ?? 'Authorization',
  authPrefix: process.env.OJP_AUTH_PREFIX ?? 'Bearer ',
  version: process.env.OJP_VERSION ?? '2.0',
  requestor: process.env.OJP_REQUESTOR_REF ?? 'WindRunner',
};

export const ojpConfigured = () => !!cfg.url && (!!cfg.token || (!!cfg.username && !!cfg.password));

// ---------- NAP login (OAuth2 "password" grant) ----------
// POST username + password to the token URL -> { access_token, expires_in }.
// We keep the token in memory and log in again shortly before it expires.
let login = { token: '', expiresAt: 0 };

async function accessToken() {
  if (!cfg.username) return cfg.token; // fixed token mode
  if (login.token && Date.now() < login.expiresAt - 60_000) return login.token;
  const res = await fetch(cfg.tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    // URLSearchParams encodes special characters in the password (&, +, = ...) correctly
    body: new URLSearchParams({ grant_type: 'password', username: cfg.username, password: cfg.password }),
    signal: AbortSignal.timeout(10_000),
  });
  // Never log the response body here: on success it contains the token.
  if (!res.ok) throw new Error(`NAP login failed: HTTP ${res.status} (check NAP_USERNAME / NAP_PASSWORD)`);
  const json = await res.json();
  if (!json.access_token) throw new Error('NAP login: no access_token in response');
  const lifetimeSec = Number(json.expires_in) > 0 ? Number(json.expires_in) : 30 * 60; // assume 30 min if not given
  login = { token: json.access_token, expiresAt: Date.now() + lifetimeSec * 1000 };
  console.log(`[${new Date().toISOString()}] NAP login OK, token valid for ${Math.round(lifetimeSec / 60)} min`);
  return login.token;
}

/** Is the login set up and working? Used by /health. Never returns the token. */
export async function checkLogin() {
  try {
    await accessToken();
    return { ok: true, mode: cfg.username ? 'login' : 'fixed-token' };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

// removeNSPrefix: <siri:RequestTimestamp> -> RequestTimestamp, so we don't care about namespaces
const parser = new XMLParser({ removeNSPrefix: true, ignoreAttributes: true, parseTagValue: false, trimValues: true });

/** Escape text for use inside XML. Stop names can contain & etc. */
const esc = (s) => String(s).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]);

/** Wrap a request body in the standard OJP envelope. */
function envelope(inner) {
  const now = new Date().toISOString();
  return `<?xml version="1.0" encoding="UTF-8"?>
<OJP xmlns="http://www.vdv.de/ojp" xmlns:siri="http://www.siri.org.uk/siri" version="${cfg.version}">
  <OJPRequest>
    <siri:ServiceRequest>
      <siri:RequestTimestamp>${now}</siri:RequestTimestamp>
      <siri:RequestorRef>${esc(cfg.requestor)}</siri:RequestorRef>
      ${inner.replaceAll('{{NOW}}', now)}
    </siri:ServiceRequest>
  </OJPRequest>
</OJP>`;
}

/** POST an OJP request, return the raw XML text. Throws on HTTP errors and timeouts. */
export async function postOjp(xml, retried = false) {
  if (!ojpConfigured()) throw new Error('OJP_URL and NAP_USERNAME/NAP_PASSWORD (or OJP_TOKEN) not set in server/.env');
  const token = await accessToken();
  const res = await fetch(cfg.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/xml', [cfg.authHeader]: cfg.authPrefix + token },
    body: xml,
    signal: AbortSignal.timeout(10_000),
  });
  // Token rejected (e.g. expired early)? Log in again once and retry.
  if ((res.status === 401 || res.status === 403) && cfg.username && !retried) {
    login = { token: '', expiresAt: 0 };
    return postOjp(xml, true);
  }
  const text = await res.text();
  // Never include the token in errors/logs – only status and the start of the body.
  if (!res.ok) throw new Error(`OJP HTTP ${res.status}: ${text.slice(0, 300)}`);
  return text;
}

// ---------- 1. stop name -> OJP stop id ----------

export function locationRequestXml(name) {
  return envelope(`<OJPLocationInformationRequest>
        <siri:RequestTimestamp>{{NOW}}</siri:RequestTimestamp>
        <InitialInput><Name>${esc(name)}</Name></InitialInput>
        <Restrictions><Type>stop</Type><NumberOfResults>10</NumberOfResults></Restrictions>
      </OJPLocationInformationRequest>`);
}

/** Parse LocationInformationResponse -> [{ ref, name }] */
export function parseLocations(xml) {
  const root = parser.parse(xml);
  const delivery = find(root, 'OJPLocationInformationDelivery');
  // OJP 2.0: PlaceResult/Place ; OJP 1.0: Location/Location
  const results = list(delivery?.PlaceResult ?? delivery?.Location);
  return results
    .map((r) => {
      const place = r.Place ?? r.Location ?? r;
      const sp = place.StopPlace ?? place.StopPoint ?? {};
      return {
        ref: text(sp.StopPlaceRef ?? sp.StopPointRef),
        name: text(sp.StopPlaceName ?? sp.StopPointName ?? place.Name ?? place.LocationName),
      };
    })
    .filter((x) => x.ref);
}

// ---------- 2. departures with real-time ----------

export function stopEventRequestXml(stopRef, fromIso, count = 60) {
  return envelope(`<OJPStopEventRequest>
        <siri:RequestTimestamp>{{NOW}}</siri:RequestTimestamp>
        <Location>
          <PlaceRef><StopPlaceRef>${esc(stopRef)}</StopPlaceRef></PlaceRef>
          <DepArrTime>${fromIso}</DepArrTime>
        </Location>
        <Params>
          <NumberOfResults>${count}</NumberOfResults>
          <StopEventType>departure</StopEventType>
          <UseRealtimeData>full</UseRealtimeData>
          <IncludeRealtimeData>true</IncludeRealtimeData>
        </Params>
      </OJPStopEventRequest>`);
}

/**
 * Parse StopEventResponse -> list of departures:
 *   { line, trainNumber, mode, destination, operator, scheduled, estimated, delayMinutes, cancelled }
 * `scheduled` / `estimated` are ISO timestamps. delayMinutes is null when there's no real-time data.
 */
export function parseStopEvents(xml) {
  const root = parser.parse(xml);
  const delivery = find(root, 'OJPStopEventDelivery');
  return list(delivery?.StopEventResult)
    .map((r) => {
      const ev = r.StopEvent ?? {};
      const call = ev.ThisCall?.CallAtStop ?? ev.ThisCall ?? {};
      const dep = call.ServiceDeparture ?? {};
      const svc = ev.Service ?? {};
      const scheduled = text(dep.TimetabledTime);
      const estimated = text(dep.EstimatedTime) || null;
      const delayMinutes = scheduled && estimated
        ? Math.round((Date.parse(estimated) - Date.parse(scheduled)) / 60_000)
        : null;
      return {
        line: text(svc.PublishedServiceName ?? svc.PublishedLineName) || null,
        trainNumber: text(svc.TrainNumber) || null,
        mode: text(svc.Mode?.PtMode) || null,
        destination: text(svc.DestinationText) || null,
        operator: text(svc.OperatorRef) || null,
        journeyRef: text(svc.JourneyRef) || null,
        scheduled,
        estimated,
        delayMinutes,
        cancelled: text(svc.Cancelled ?? call.NotServicedStop) === 'true',
      };
    })
    .filter((d) => d.scheduled);
}

// ---------- small XML helpers ----------

/** OJP texts are often wrapped: <Name><Text>Celje</Text></Name>. Unwrap to a plain string. */
function text(v) {
  if (v == null) return '';
  if (Array.isArray(v)) return text(v[0]);
  if (typeof v === 'object') return text(v.Text ?? v['#text'] ?? '');
  return String(v);
}
/** Always get an array (the parser returns a single object when there's only one element). */
const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
/** Depth-first search for the first element called `key`. */
function find(obj, key) {
  if (!obj || typeof obj !== 'object') return undefined;
  if (key in obj) return obj[key];
  for (const v of Object.values(obj)) {
    const hit = find(v, key);
    if (hit !== undefined) return hit;
  }
  return undefined;
}
