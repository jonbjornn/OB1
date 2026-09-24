import test from 'node:test';
import assert from 'node:assert/strict';
import { compactRows, handleDeviceFeed, tokenDigest } from './device-feed.mjs';
const token = 'ob1d_' + 'x'.repeat(43); // Test fixture, never enrolled.
const hash = await tokenDigest(token);
const row = {id:'one',content:'A useful capture',created_at:'2026-09-24T19:00:00Z',metadata:{},sensitivity_tier:'standard'};
function request(method = 'GET', supplied = token, query = '') {
  return new Request('https://example.test/device-feed'+query, {method,headers:{'x-ob1-device-token':supplied}});
}
const options = {allowedTokenHashes:[hash],loadRows:async()=>[row]};
test('missing, malformed, revoked and incorrect credentials never query data', async()=>{
  let calls=0;
  const opts={...options,loadRows:async()=>{calls++;return[row];}};
  for(const key of ['', 'bad', 'ob1d_'+ 'y'.repeat(43), hash]) {
    assert.equal((await handleDeviceFeed(request('GET',key),opts)).status,401);
  }
  assert.equal((await handleDeviceFeed(request(),{...opts,allowedTokenHashes:[]})).status,401);
  assert.equal(calls,0);
});
test('writes and query widening cannot reach the database',async()=>{
  const opts={...options,loadRows:async()=>{throw Error('must not run');}};
  for(const method of ['POST','PUT','PATCH','DELETE'])assert.equal((await handleDeviceFeed(request(method),opts)).status,405);
  assert.equal((await handleDeviceFeed(request('GET',token,'?exclude_restricted=false'),opts)).status,400);
});
test('small feed has no metadata, embeddings or write surface',async()=>{
  const response=await handleDeviceFeed(request(),options);
  const body=await response.json();
  assert.equal(response.status,200);assert.equal(body.version,1);assert.equal(body.count,1);
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.equal(body.items[0].text,row.content);assert.equal(body.items[0].metadata,undefined);
  assert.equal(body.items[0].embedding,undefined);
});
test('both sensitivity locations are enforced; empty feed is valid',async()=>{
  const hidden=[{...row,sensitivity_tier:'restricted'},{...row,metadata:{sensitivity_tier:'restricted'}},{...row,sensitivity_tier:'confidential'}];
  assert.deepEqual(compactRows(hidden),[]);
  const body=await(await handleDeviceFeed(request(),{...options,loadRows:async()=>[]})).json();
  assert.equal(body.count,0);assert.deepEqual(body.items,[]);
});
test('UTF-8 payload is bounded without splitting characters',()=>{
  const rows=Array.from({length:10},(_,i)=>({...row,id:String(i),content:'🛠'.repeat(6000),source_type:'s'.repeat(500)}));
  const result=compactRows(rows);assert.equal(result.length,5);
  for(const item of result){assert.ok(Buffer.byteLength(item.text)<=2048);assert.ok(item.truncated);assert.ok(!item.text.includes('\uFFFD'));}
  assert.ok(Buffer.byteLength(JSON.stringify({items:result}))<16384);
});
test('backend errors return a generic failure, never credentials',async()=>{
  const response=await handleDeviceFeed(request(),{...options,loadRows:async()=>{throw Error('private connection details');}});
  assert.equal(response.status,503);assert.ok(!(await response.text()).includes('private'));
});
