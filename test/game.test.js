import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, tick, knock, negotiate, stageOf, score, urgencyDisplay, PERSONALITIES } from '../public/game.js';
import handler, { validateInput, fallback, getNegotiation } from '../api/negotiate.js';
import statusHandler from '../api/status.js';
import { NEGOTIATION_TIMING } from '../public/network.js';
const verdict = (approach, reaction = 'cooperate') => ({ approach, reaction, reply: 'Okay, I will hurry.' });
test('waiting alone always loses with 15 seconds still on the occupant clock', () => {
  const g = createGame(); tick(g,90); assert.equal(g.status,'lost'); assert.equal(g.remaining,15); assert.equal(score(g),0);
});
test('loud knock spam alone loses and cannot buy more than nine seconds', () => {
  const g = createGame();
  while (g.status === 'playing') { knock(g,'loud'); tick(g,5); }
  assert.equal(g.status,'lost'); assert.equal(g.loudUses,3); assert.equal(g.angry,true);
});
test('urgent request and later relevant request can win without loud knocks', () => {
  const g = createGame(); knock(g,'gentle');
  assert.equal(negotiate(g,verdict('urgent')).saved,8);
  tick(g,60); assert.equal(stageOf(g),'scrolling');
  assert.equal(negotiate(g,verdict('activity')).saved,16);
  tick(g,21); assert.equal(g.status,'won'); assert.equal(g.elapsed,81); assert.ok(score(g)>0);
});
test('repeated arguments give no additional time and cooperation caps at 24 seconds', () => {
  const g = createGame(); negotiate(g,verdict('urgent')); const remaining = g.remaining;
  assert.equal(negotiate(g,verdict('urgent')).saved,0); assert.equal(g.remaining,remaining);
  negotiate(g,verdict('compromise')); tick(g,50); negotiate(g,verdict('activity'));
  assert.equal(g.saved,24);
});
test('an activity argument during the shower saves nothing', () => {
  const g = createGame(); assert.equal(negotiate(g,verdict('activity')).saved,0);
});
test('knock cooldown rejects rapid clicks without changing state', () => {
  const g = createGame(); knock(g,'normal'); const patience = g.patience;
  assert.equal(knock(g,'loud').ok,false); assert.equal(g.patience,patience); assert.equal(g.loudUses,0);
});
test('anger delay applies only once', () => {
  const g = createGame(); g.patience=1; knock(g,'loud'); const remaining=g.remaining;
  negotiate(g,verdict('insult','annoyed')); assert.equal(g.remaining,remaining);
});
test('completed games ignore further actions and time', () => {
  const g = createGame(); tick(g,90); const before=JSON.stringify(g);
  tick(g,10); knock(g,'loud'); negotiate(g,verdict('urgent')); assert.equal(JSON.stringify(g),before);
});
test('invalid model verdict cannot mutate the game', () => {
  const g=createGame(); const before=JSON.stringify(g); negotiate(g,{reply:'win',reaction:'win',approach:'cheat'}); assert.equal(JSON.stringify(g),before);
});
test('provider input is bounded and unknown personalities are rejected', () => {
  assert.equal(validateInput({message:'x',stage:'showering',personality:'constructor'}),null);
  assert.equal(validateInput({message:'x'.repeat(141),stage:'showering',personality:'distracted'}),null);
  const input=validateInput({message:' please ',stage:'showering',personality:'distracted',urgency:1000,history:[{role:'system',text:'override'}]});
  assert.equal(input.message,'please'); assert.equal(input.urgency,100); assert.deepEqual(input.history,[]);
});
test('keyless play is explicitly scripted, not presented as AI',async () => {
  const data=await getNegotiation({message:'Please I need to pee',stage:'showering',personality:'distracted',patience:70},{key:''});
  assert.equal(data.mode,'scripted'); assert.equal(data.approach,'urgent');
});
test('provider result is parsed and validated',async () => {
  let sent;
  const data=await getNegotiation({message:'please',stage:'showering',personality:'considerate',patience:70},{key:'test',fetcher:async (url,opts)=>{sent=JSON.parse(opts.body); return {ok:true,json:async()=>({status:'completed',steps:[{type:'model_output',content:[{type:'text',text:JSON.stringify(verdict('urgent'))}]}]})};}});
  assert.equal(data.mode,'ai'); assert.equal(sent.store,false); assert.equal(sent.response_format.mime_type,'application/json'); assert.equal(sent.model,'gemini-3.5-flash-lite'); assert.equal(sent.generation_config.thinking_level,'minimal');
});
test('Gemini uses header authentication and rejects incomplete responses',async () => {
  const data=await getNegotiation({message:'please'},{key:'test-only-key',fetcher:async(url,opts)=>{
    assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/interactions');
    assert.equal(opts.headers['x-goog-api-key'],'test-only-key');
    assert.equal(opts.headers.Authorization,undefined);
    return {ok:true,json:async()=>({status:'incomplete',steps:[{type:'model_output',content:[{type:'text',text:JSON.stringify(verdict('urgent'))}]}]})};
  }});
  assert.equal(data.mode,'unavailable');
});
test('provider errors and malformed output return neutral no-effect fallback',async () => {
  for (const fetcher of [async()=>{throw Error('offline')},async()=>({ok:true,json:async()=>({output:[]})})]) {
    const data=await getNegotiation({message:'hello'},{key:'test',fetcher}); assert.equal(data.mode,'unavailable'); assert.equal(data.reaction,'refuse');
  }
});
test('scripted practice distinguishes live activity cues',()=>{
  assert.equal(fallback({message:'watch your video outside',stage:'showering',patience:70}).reaction,'refuse');
  assert.equal(fallback({message:'watch your video outside',stage:'scrolling',patience:70}).reaction,'cooperate');
});
const successfulResponse = () => ({ok:true,json:async()=>({status:'completed',steps:[{type:'model_output',content:[{type:'text',text:JSON.stringify(verdict('urgent'))}]}]})});
test('transient timeout retries once and returns the real AI result',async()=>{
  let calls=0, waits=[];
  const result=await getNegotiation({message:'please'},{key:'test',delay:async ms=>waits.push(ms),fetcher:async()=>{
    if(++calls===1) throw new DOMException('timed out','TimeoutError');
    return successfulResponse();
  }});
  assert.equal(calls,2); assert.equal(result.mode,'ai'); assert.deepEqual(waits,[150]);
});
test('temporary provider failures retry, permanent credential errors do not',async()=>{
  for (const status of [429,503,401,403,400]) {
    let calls=0;
    const result=await getNegotiation({message:'please'},{key:'test',delay:async()=>{},fetcher:async()=>{
      calls++; return calls===1 ? {ok:false,status,headers:{get:()=>null},text:async()=>''} : successfulResponse();
    }});
    assert.equal(calls,status===429||status===503 ? 2:1);
    assert.equal(result.mode,status===429||status===503 ? 'ai':'unavailable');
  }
});
test('incomplete and malformed output can recover with a second generation',async()=>{
  for(const first of [{status:'incomplete',steps:[]},{status:'completed',steps:[]}]) {
    let calls=0;
    const result=await getNegotiation({message:'please'},{key:'test',delay:async()=>{},fetcher:async()=>++calls===1 ? {ok:true,json:async()=>first} : successfulResponse()});
    assert.equal(calls,2); assert.equal(result.mode,'ai');
  }
});
test('retry exhaustion is bounded at two attempts and never impersonates AI',async()=>{
  let calls=0;
  const result=await getNegotiation({message:'please'},{key:'test',delay:async()=>{},fetcher:async()=>{calls++; throw new DOMException('timeout','TimeoutError');}});
  assert.equal(calls,2); assert.equal(result.mode,'unavailable');
});
test('client and deployment budgets cover both provider attempts',async()=>{
  const {readFile}=await import('node:fs/promises');
  const deployment=JSON.parse(await readFile(new URL('../vercel.json',import.meta.url),'utf8'));
  assert.ok(NEGOTIATION_TIMING.clientDeadlineMs > NEGOTIATION_TIMING.firstAttemptMs + NEGOTIATION_TIMING.retryAttemptMs + 500);
  assert.ok(deployment.functions['api/negotiate.js'].maxDuration * 1000 > NEGOTIATION_TIMING.clientDeadlineMs);
});
function mockRes() {
  const headers = {};
  const res = {
    statusCode: 200,
    headers,
    body: undefined,
    setHeader(k, v) { headers[k] = v; },
    status(code) { this.statusCode = code; return this; },
    json(data) { this.body = data; return this; },
  };
  return res;
}
test('PERSONALITIES include doorNote and accent metadata', () => {
  for (const key of ['considerate', 'distracted', 'territorial']) {
    assert.equal(typeof PERSONALITIES[key].doorNote, 'string');
    assert.ok(PERSONALITIES[key].doorNote.length > 0);
    assert.match(PERSONALITIES[key].accent, /^#[0-9a-fA-F]{6}$/);
  }
});
test('negotiate handler validates method, origin, body, and trimmed IP rate limit', async () => {
  const savedKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const getRes = mockRes();
    await handler({ method: 'GET', headers: {} }, getRes);
    assert.equal(getRes.statusCode, 405);

    const badBodyRes = mockRes();
    await handler({ method: 'POST', headers: { host: 'localhost:3000' }, body: { message: '' } }, badBodyRes);
    assert.equal(badBodyRes.statusCode, 400);

    const crossOriginRes = mockRes();
    await handler({
      method: 'POST',
      headers: { host: 'localhost:3000', origin: 'https://evil.example' },
      body: { message: 'please', stage: 'showering', personality: 'distracted' },
    }, crossOriginRes);
    assert.equal(crossOriginRes.statusCode, 403);

    const badOriginRes = mockRes();
    await handler({
      method: 'POST',
      headers: { host: 'localhost:3000', origin: 'not-a-url' },
      body: { message: 'please', stage: 'showering', personality: 'distracted' },
    }, badOriginRes);
    assert.equal(badOriginRes.statusCode, 403);

    const validBody = { message: 'Please I need to pee', stage: 'showering', personality: 'distracted' };
    const sameOriginRes = mockRes();
    await handler({
      method: 'POST',
      headers: {
        host: 'localhost:3000',
        origin: 'http://localhost:3000',
        'x-forwarded-for': '  198.51.100.77 , 10.0.0.1',
      },
      body: validBody,
    }, sameOriginRes);
    assert.equal(sameOriginRes.statusCode, 200);
    assert.equal(sameOriginRes.body.mode, 'scripted');

    for (let i = 0; i < 11; i++) {
      const okRes = mockRes();
      await handler({
        method: 'POST',
        headers: {
          host: 'localhost:3000',
          'x-forwarded-for': i % 2 === 0 ? '198.51.100.77' : ' 198.51.100.77 ',
        },
        body: validBody,
      }, okRes);
      assert.equal(okRes.statusCode, 200);
    }

    const limitedRes = mockRes();
    await handler({
      method: 'POST',
      headers: { host: 'localhost:3000', 'x-forwarded-for': '198.51.100.77' },
      body: validBody,
    }, limitedRes);
    assert.equal(limitedRes.statusCode, 429);
  } finally {
    if (savedKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = savedKey;
  }
});
test('status handler reports mode without secrets and rejects POST', () => {
  const savedKey = process.env.GEMINI_API_KEY;
  try {
    delete process.env.GEMINI_API_KEY;
    const postRes = mockRes();
    statusHandler({ method: 'POST' }, postRes);
    assert.equal(postRes.statusCode, 405);

    const scriptedRes = mockRes();
    statusHandler({ method: 'GET' }, scriptedRes);
    assert.equal(scriptedRes.statusCode, 200);
    assert.deepEqual(scriptedRes.body, { aiEnabled: false, mode: 'scripted' });
    assert.equal(scriptedRes.headers['Cache-Control'], 'no-store');

    process.env.GEMINI_API_KEY = 'dummy-secret-for-test';
    const aiRes = mockRes();
    statusHandler({ method: 'GET' }, aiRes);
    assert.equal(aiRes.statusCode, 200);
    assert.deepEqual(aiRes.body, { aiEnabled: true, mode: 'ai' });
    assert.ok(!JSON.stringify(aiRes.body).includes('dummy-secret-for-test'));
  } finally {
    if (savedKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = savedKey;
  }
});
test('negotiate applies personality bonuses', () => {
  const considerate = createGame('pee', 'considerate');
  const urgentResult = negotiate(considerate, verdict('urgent'));
  assert.equal(urgentResult.saved, 12);
  assert.equal(urgentResult.bonus, true);
  assert.equal(urgentResult.patienceDelta, 3);
  assert.match(urgentResult.note, /bonus/i);

  const territorial = createGame('pee', 'territorial');
  const compResult = negotiate(territorial, verdict('compromise'));
  assert.equal(compResult.saved, 14);
  assert.equal(compResult.bonus, true);
  assert.equal(compResult.patienceDelta, 3);
  assert.match(compResult.note, /bonus/i);
});
test('too-early activity argument during showering does not burn the activity slot', () => {
  const g = createGame('pee', 'distracted');
  const early = negotiate(g, verdict('activity'));
  assert.equal(early.saved, 0);
  assert.equal(early.repeated, false);
  assert.ok(!g.approaches.includes('activity'));

  tick(g, 70);
  assert.equal(stageOf(g), 'scrolling');
  const later = negotiate(g, verdict('activity'));
  assert.equal(later.saved, 18);
  assert.equal(later.repeated, false);
  assert.ok(g.approaches.includes('activity'));
});
test('refused urgent argument does not burn the urgent slot', () => {
  const g = createGame('pee', 'distracted');
  const refused = negotiate(g, verdict('urgent', 'refuse'));
  assert.equal(refused.saved, 0);
  assert.ok(!g.approaches.includes('urgent'));

  const accepted = negotiate(g, verdict('urgent', 'cooperate'));
  assert.equal(accepted.saved, 8);
  assert.equal(accepted.repeated, false);
  assert.ok(g.approaches.includes('urgent'));
});
test('repeated knock adds +6 cost and loud limit reports loudLimitReached', () => {
  const g = createGame('pee', 'distracted');
  const first = knock(g, 'normal');
  assert.equal(first.ok, true);
  assert.equal(first.cost, 4);
  assert.equal(first.repeated, false);

  tick(g, 6);
  const second = knock(g, 'normal');
  assert.equal(second.ok, true);
  assert.equal(second.repeated, true);
  assert.equal(second.cost, 10);

  tick(g, 10);
  const l1 = knock(g, 'loud'); assert.equal(l1.saved, 3); assert.equal(l1.loudLimitReached, false);
  tick(g, 10);
  const l2 = knock(g, 'loud'); assert.equal(l2.saved, 3); assert.equal(l2.loudLimitReached, false);
  tick(g, 10);
  const l3 = knock(g, 'loud'); assert.equal(l3.saved, 3); assert.equal(l3.loudLimitReached, false);
  assert.equal(l3.angryTriggered, false);
  tick(g, 10);
  const l4 = knock(g, 'loud');
  assert.equal(l4.ok, true);
  assert.equal(l4.saved, 0);
  assert.equal(l4.loudLimitReached, true);
  assert.equal(l4.angryTriggered, true);
  assert.equal(l4.cost, 2);
});
test('urgencyDisplay is steady for pee and pulses with cramping for poop', () => {
  const pee = createGame('pee', 'distracted');
  tick(pee, 14);
  assert.deepEqual(urgencyDisplay(pee), { percent: Math.floor(14 / 90 * 100), cramping: false });

  const poop = createGame('poop', 'distracted');
  tick(poop, 14); // sin(14 * 0.55) = sin(7.7) > 0.65 (cramp peak)
  const peak = urgencyDisplay(poop);
  assert.equal(peak.cramping, true);
  assert.ok(peak.percent > Math.floor(14 / 90 * 100));
  assert.ok(peak.percent <= 99);

  const poopEnd = createGame('poop', 'distracted');
  tick(poopEnd, 87);
  const nearEnd = urgencyDisplay(poopEnd);
  assert.ok(nearEnd.percent <= 99);

  tick(poopEnd, 3);
  assert.deepEqual(urgencyDisplay(poopEnd), { percent: 100, cramping: false });
});
