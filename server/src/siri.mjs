// NAP SIRI API – live vehicle positions (VehicleMonitoring).
// Docs: b2b.siri.api.en.pdf from nap.si. Only VehicleMonitoringRequest is offered
// (EstimatedTimetable / StopMonitoring return HTTP 400).
//
//   POST https://b2b.nap.si/data/b2b.siri.api/ServiceRequest
//   Authorization: bearer <token>
//   <ServiceRequest xmlns="http://www.siri.org.uk/siri"> ... <VehicleMonitoringRequest/> ...

import { XMLParser } from 'fast-xml-parser';
import { accessToken } from './nap.mjs';

const SIRI_URL = process.env.SIRI_URL || 'https://b2b.nap.si/data/b2b.siri.api/ServiceRequest';

export function vehicleMonitoringRequestXml(lineRef) {
  // Must be UTC with "Z": with a "+01:00" offset NAP answers 200 but with zero vehicles.
  const now = new Date().toISOString();
  return `<?xml version="1.0" encoding="utf-8"?>
<ServiceRequest xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns="http://www.siri.org.uk/siri">
  <RequestTimestamp>${now}</RequestTimestamp>
  <VehicleMonitoringRequest>
    <RequestTimestamp>${now}</RequestTimestamp>${lineRef ? `\n    <LineRef>${lineRef.replace(/[<>&]/g, '')}</LineRef>` : ''}
  </VehicleMonitoringRequest>
</ServiceRequest>`;
}

/** POST a SIRI request, return the raw XML. Logs in again once if the token is rejected. */
export async function postSiri(xml, retried = false) {
  const res = await fetch(SIRI_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/xml', Authorization: `bearer ${await accessToken(retried)}` },
    body: xml,
    signal: AbortSignal.timeout(15_000),
  });
  if ((res.status === 401 || res.status === 403) && !retried) return postSiri(xml, true);
  const text = await res.text();
  if (!res.ok) throw new Error(`SIRI HTTP ${res.status}: ${text.slice(0, 300)}`);
  return text;
}

// ---------- NeTEx ids -> GTFS ids ----------
// The NAP ids hide the GTFS ids in hexadecimal (checked against the GTFS stops):
//   SI:SI0:ServiceJourney:00000000-1177-0008-0000-000000045cd2:IJPP  -> trip 0x45cd2 = 285906
//   SI:SI0:ServiceLink:00000000-1177-0003-0011-463800113ceb:IJPP      -> "00114638" + "00113ceb"
//                                                                        = to stop 1132088, from stop 1129707

/** Last hex group of a NeTEx id as a decimal string, or null. */
export function netexToGtfsId(ref) {
  const m = String(ref ?? '').match(/-([0-9a-f]{12}):[A-Z]+$/i);
  return m ? String(parseInt(m[1], 16)) : null;
}

/** ServiceLink id -> { from, to } GTFS stop ids. */
export function serviceLinkStops(ref) {
  const m = String(ref ?? '').match(/-([0-9a-f]{4})-([0-9a-f]{12}):[A-Z]+$/i);
  if (!m) return null;
  const hex = m[1] + m[2]; // 16 hex digits = two 8-digit stop ids
  return { to: String(parseInt(hex.slice(0, 8), 16)), from: String(parseInt(hex.slice(8), 16)) };
}

/** Stop sequence of the journey from its ServiceLinks: from of the first, then every "to". */
export function journeyStops(linkRefs) {
  const links = linkRefs.map(serviceLinkStops).filter(Boolean);
  return links.length ? [links[0].from, ...links.map((l) => l.to)] : [];
}

// ---------- parse ----------
const parser = new XMLParser({
  removeNSPrefix: true, ignoreAttributes: true, parseTagValue: false, trimValues: true,
  isArray: (name) => name === 'VehicleActivity' || name === 'JourneyPartInfo',
});
const str = (v) => (v == null ? '' : typeof v === 'object' ? String(v['#text'] ?? '') : String(v));

/** VehicleMonitoringDelivery -> [{ vehicleRef, tripId, lineRef, line, mode, lat, lon, recordedAt, validUntil, stopIds, ... }] */
export function parseVehicleMonitoring(xml) {
  const root = parser.parse(xml);
  const delivery = root?.ServiceDelivery?.VehicleMonitoringDelivery;
  const acts = (Array.isArray(delivery) ? delivery : [delivery]).flatMap((d) => d?.VehicleActivity ?? []);
  return acts.map((a) => {
    const j = a.MonitoredVehicleJourney ?? {};
    const journeyRef = str(j.VehicleJourneyRef);
    return {
      vehicleRef: str(j.VehicleRef),
      journeyRef,
      tripId: netexToGtfsId(journeyRef),
      lineRef: str(j.LineRef),
      line: str(j.PublishedLineName),
      journeyName: str(j.VehicleJourneyName),
      mode: str(j.VehicleMode),
      lat: Number(str(j.VehicleLocation?.Latitude)),
      lon: Number(str(j.VehicleLocation?.Longitude)),
      bearing: j.Bearing != null ? Number(str(j.Bearing)) : null,
      recordedAt: str(a.RecordedAtTime),
      validUntil: str(a.ValidUntilTime),
      stopIds: journeyStops((j.JourneyParts?.JourneyPartInfo ?? []).map((p) => str(p.JourneyPartRef))),
    };
  }).filter((v) => Number.isFinite(v.lat) && Number.isFinite(v.lon) && v.recordedAt);
}
