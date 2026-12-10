import assert from 'node:assert/strict';
import test from 'node:test';
import { probeStagingCatalog } from './staging-catalog-readiness';

const config = {
  siteOrigin: 'https://jjx-staging.185.183.52.5.sslip.io',
  requestHost: 'jjx-staging.185.183.52.5.sslip.io',
  vercelEnvironment: undefined,
  supabaseOrigin: 'https://synthetic-stage.supabase.co',
  hasServiceKey: true,
};

test('staging catalog readiness requires a real read of visible synthetic inventory', async () => {
  assert.deepEqual(await probeStagingCatalog(config, async () => [{id: 'synthetic'}]),
                   {httpStatus: 200, status: 'ready', approvedRentalCount: 1});
  assert.deepEqual(await probeStagingCatalog(config, async () => []),
                   {httpStatus: 503, status: 'unavailable', reason: 'empty_catalog'});
  assert.deepEqual(await probeStagingCatalog(config, async () => { throw Error('private database detail'); }),
                   {httpStatus: 503, status: 'unavailable', reason: 'catalog_read_failed'});
});

test('inert or production-bound staging configuration fails closed without database call', async () => {
  let calls = 0;
  const load = async () => { calls++; return [{id: 'synthetic'}]; };
  for (const unsafe of [
    {...config, hasServiceKey: false},
    {...config, supabaseOrigin: 'https://agoqprldqphqrlotopau.supabase.co'},
    {...config, supabaseOrigin: 'https://stage.invalid'},
    {...config, supabaseOrigin: 'http://synthetic-stage.supabase.co'},
  ]) {
    const result = await probeStagingCatalog(unsafe, load);
    assert.equal(result.httpStatus, 503);
  }
  assert.equal(calls, 0);
  assert.equal((await probeStagingCatalog({...config, vercelEnvironment: 'production'}, load)).httpStatus, 404);
  assert.equal((await probeStagingCatalog({...config, siteOrigin: 'https://jumpingjaxllc.com'}, load)).httpStatus, 404);
  for (const requestHost of [null, 'jumpingjaxllc.com', 'jjx-staging.185.183.52.5.sslip.io:443']) {
    assert.equal((await probeStagingCatalog({...config, requestHost}, load)).httpStatus, 404);
  }
  assert.equal(calls, 0);
});

test('bounded protected PR preview origin is accepted', async () => {
  const result = await probeStagingCatalog({...config,
    siteOrigin: 'https://252.jjx-staging.185.183.52.5.sslip.io',
    requestHost: '252.jjx-staging.185.183.52.5.sslip.io'},
    async () => [{id: 'synthetic'}]);
  assert.equal(result.httpStatus, 200);
});
