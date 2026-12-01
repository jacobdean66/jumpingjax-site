import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GET } from '../../app/api/receptionist/catalog/route.js';
import { createCatalogGet } from './catalog-route.mjs';
import { fetchPublicCatalog, answerCatalogQuestion } from './catalog.mjs';
import { createCalendarReadBridge } from './calendar-availability.mjs';
import { evaluatePartySlot, partyDateAllowed, rentalDateAllowed, approvedRentalSlug } from './site-party-evaluator';

test('catalog route publishes only bounded public listings without inferred prices or availability', async () => {
  assert.equal(typeof GET, 'function');
  const response = await createCatalogGet({loadWebsiteRentals:async()=>[{
    categoryId:'water-slides',slug:'test-slide',title:'Test Slide',shortDescription:'Synthetic approved listing',
    startingPrice:0,
  }]})();
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.tenantId, 'jumping-jax');
  assert.equal(body.items.length, 1);
  for (const item of body.items) {
    assert.equal(item.listedStartingPriceUsd, null);
    assert.match(item.url, /^https:\/\/jumpingjaxllc\.com\/rentals\//);
  }
  assert.equal(body.availabilityVerified, false);
  assert.equal(body.bookingConfirmed, false);
});

test('calendar adapter evaluates a party slot with canonical site rules and no booking claim', async () => {
  const bridge = createCalendarReadBridge({
    fetchImpl: async () => new Response('[]', { headers: { 'content-type': 'application/json' } }),
    partySlotEvaluator: evaluatePartySlot,
    partyDateAllowed,
    rentalDateAllowed,
    approvedRentalSlug,
    clock: () => Date.UTC(2026, 11, 1),
  });
  const result = await bridge.partySlot({
    tenantId: 'jumping-jax', date: '2026-12-05', kind: 'public', roomId: 'room-10',
    startMinutes: 600, endMinutes: 690,
  });
  assert.equal(result.status, 'open-for-request');
  assert.equal(result.availabilityVerified, true);
  assert.equal(result.bookingConfirmed, false);
  assert.match(result.source, /\/api\/facility\/unavailable\?date=2026-12-05$/);
});

test('catalog fetched during request validates at receipt time and remains answerable', async () => {
  const started=Date.UTC(2026,11,1,1,0,0);
  let time=started;
  const source=await createCatalogGet({clock:()=>started+1000,loadWebsiteRentals:async()=>[{
    categoryId:'water-slides',slug:'test-slide',title:'Test Slide',shortDescription:'Synthetic listing',
    startingPrice:0,
  }]})();
  const body=await source.json();
  const catalog=await fetchPublicCatalog({tenantId:'jumping-jax',clock:()=>time,
    fetchImpl:async()=>{time+=1000;return Response.json(body);}});
  const answer=answerCatalogQuestion(catalog,{tenantId:'jumping-jax',text:'water slides',now:time});
  assert.match(answer.text,/Test Slide/);
  assert.equal(answer.availabilityVerified,false);
});
