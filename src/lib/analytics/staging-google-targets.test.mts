import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchGoogleAdsReport, googleReportingConfig } from './google-reporting-core';
import { fetchSearchConsoleReport } from './search-console-core';

const staging = {
  JUMPINGJAX_STAGING_SITE_URL: 'https://jjx-staging.185.183.52.5.sslip.io',
  GOOGLE_CLIENT_ID: 'fixture-client', GOOGLE_CLIENT_SECRET: 'fixture-secret',
};

test('staging missing or production reporting targets cannot make provider requests', async () => {
  let requests = 0;
  const fetcher = (async () => { requests++; throw Error('provider reached'); }) as typeof fetch;
  for (const env of [staging, {...staging,
    JJX_STAGING_GOOGLE_ADS_CUSTOMER_ID: '7151399909',
    JJX_STAGING_GOOGLE_ADS_CAMPAIGN_ID: '24386017082',
    JJX_STAGING_GOOGLE_ADS_CONVERSION_ID: '7823548968',
    JJX_STAGING_SEARCH_CONSOLE_PROPERTY: 'https://jumpingjaxllc.com/',
  }, {...staging,
    JJX_STAGING_GOOGLE_ADS_CUSTOMER_ID: '1234567890',
    JJX_STAGING_GOOGLE_ADS_CAMPAIGN_ID: '1111111111',
    JJX_STAGING_GOOGLE_ADS_CONVERSION_ID: '2222222222',
    JJX_STAGING_SEARCH_CONSOLE_PROPERTY: 'https://JumpingJaxLLC.com/',
  }]) {
    const config = googleReportingConfig(env);
    assert.equal(config.stagingTargetsReady, false);
    assert.equal(config.oauthReady, false);
    await fetchGoogleAdsReport({config, refreshToken: 'fixture-refresh', fetcher});
    await fetchSearchConsoleReport({config, refreshToken: 'fixture-refresh', fetcher});
  }
  assert.equal(requests, 0);
});

test('staging targets select only isolated Ads and Search Console properties', async () => {
  const config = googleReportingConfig({...staging,
    JJX_STAGING_GOOGLE_ADS_CUSTOMER_ID: '1234567890',
    JJX_STAGING_GOOGLE_ADS_CAMPAIGN_ID: '1111111111',
    JJX_STAGING_GOOGLE_ADS_CONVERSION_ID: '2222222222',
    JJX_STAGING_SEARCH_CONSOLE_PROPERTY: 'https://stage.example.test/',
  });
  assert.equal(config.stagingTargetsReady, true);
  assert.equal(config.customerId, '1234567890');
  assert.equal(config.searchConsoleProperty, 'https://stage.example.test/');
  const adsCalls: string[] = [];
  await fetchGoogleAdsReport({config, refreshToken: 'fixture-refresh', fetcher: (async (input: string | URL | Request) => {
    const target = String(input); adsCalls.push(target);
    if (target.endsWith('/token')) return Response.json({access_token: 'fixture-access'});
    return Response.json([{results: []}]);
  }) as typeof fetch});
  assert.ok(adsCalls.some(url => url.includes('/customers/1234567890/')));
  assert.equal(adsCalls.some(url => url.includes('/customers/7151399909/')), false);
  const calls: string[] = [];
  const fetcher = (async (input: string | URL | Request) => {
    const target = String(input); calls.push(target);
    if (target.endsWith('/token')) return Response.json({access_token: 'fixture-access'});
    if (target.endsWith('/sites')) return Response.json({siteEntry: [{siteUrl: 'https://jumpingjaxllc.com/', permissionLevel: 'siteOwner'}]});
    return Response.json([]);
  }) as typeof fetch;
  const report = await fetchSearchConsoleReport({config, refreshToken: 'fixture-refresh', fetcher});
  assert.equal(report.status, 'permission_required');
  assert.equal(calls.some(url => url.includes('/sites/')), false);
});
