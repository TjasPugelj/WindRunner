// Tests the OJP parser with a hand-written sample response (OJP 2.0 format).
// Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLocations, parseStopEvents, stopEventRequestXml } from '../src/ojp.mjs';

const STOP_EVENTS = `<?xml version="1.0" encoding="UTF-8"?>
<OJP xmlns="http://www.vdv.de/ojp" xmlns:siri="http://www.siri.org.uk/siri" version="2.0">
 <OJPResponse><siri:ServiceDelivery><OJPStopEventDelivery>
  <StopEventResult><StopEvent>
   <ThisCall><CallAtStop>
    <ServiceDeparture>
     <TimetabledTime>2026-12-11T06:34:00+01:00</TimetabledTime>
     <EstimatedTime>2026-12-11T06:41:00+01:00</EstimatedTime>
    </ServiceDeparture>
   </CallAtStop></ThisCall>
   <Service>
    <Mode><PtMode>rail</PtMode></Mode>
    <PublishedServiceName><Text>LP</Text></PublishedServiceName>
    <TrainNumber>3616</TrainNumber>
    <DestinationText><Text>Celje</Text></DestinationText>
   </Service>
  </StopEvent></StopEventResult>
  <StopEventResult><StopEvent>
   <ThisCall><CallAtStop><ServiceDeparture>
     <TimetabledTime>2026-12-11T07:07:00+01:00</TimetabledTime>
   </ServiceDeparture></CallAtStop></ThisCall>
   <Service><Mode><PtMode>bus</PtMode></Mode><PublishedServiceName><Text>84</Text></PublishedServiceName></Service>
  </StopEvent></StopEventResult>
 </OJPStopEventDelivery></siri:ServiceDelivery></OJPResponse>
</OJP>`;

test('parses departures with and without real-time', () => {
  const d = parseStopEvents(STOP_EVENTS);
  assert.equal(d.length, 2);
  assert.deepEqual(
    { line: d[0].line, train: d[0].trainNumber, mode: d[0].mode, dest: d[0].destination, delay: d[0].delayMinutes },
    { line: 'LP', train: '3616', mode: 'rail', dest: 'Celje', delay: 7 },
  );
  assert.equal(d[1].delayMinutes, null); // no EstimatedTime -> unknown, not 0
  assert.equal(d[1].line, '84');
});

test('parses stop search results', () => {
  const xml = `<OJP xmlns="http://www.vdv.de/ojp"><OJPResponse><ServiceDelivery><OJPLocationInformationDelivery>
    <PlaceResult><Place><StopPlace><StopPlaceRef>SI:123</StopPlaceRef><StopPlaceName><Text>Celje</Text></StopPlaceName></StopPlace></Place></PlaceResult>
    <PlaceResult><Place><StopPlace><StopPlaceRef>SI:456</StopPlaceRef><StopPlaceName><Text>Celje AP</Text></StopPlaceName></StopPlace></Place></PlaceResult>
  </OJPLocationInformationDelivery></ServiceDelivery></OJPResponse></OJP>`;
  assert.deepEqual(parseLocations(xml), [{ ref: 'SI:123', name: 'Celje' }, { ref: 'SI:456', name: 'Celje AP' }]);
});

test('escapes stop ids in requests', () => {
  assert.match(stopEventRequestXml('A&B', '2026-12-11T06:00:00Z'), /A&amp;B/);
});
