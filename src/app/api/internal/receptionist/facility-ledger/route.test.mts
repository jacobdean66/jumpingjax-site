import test from 'node:test';
import assert from 'node:assert/strict';
import {POST} from './route.ts';

test('facility ledger route is unavailable until its distinct key is provisioned',async()=>{
  const prior=process.env.RECEPTIONIST_LEDGER_HMAC_KEY;
  delete process.env.RECEPTIONIST_LEDGER_HMAC_KEY;
  try{
    const response=await POST(new Request('https://jumpingjaxllc.com/api/internal/receptionist/facility-ledger',
      {method:'POST'}));
    assert.equal(response.status,503);
    assert.equal(response.headers.get('Cache-Control'),'no-store');
  }finally{
    if(prior===undefined)delete process.env.RECEPTIONIST_LEDGER_HMAC_KEY;
    else process.env.RECEPTIONIST_LEDGER_HMAC_KEY=prior;
  }
});
