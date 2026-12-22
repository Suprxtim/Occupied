import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, tick, knock, negotiate, stageOf, score, rankOf, nicknameOf, urgencyDisplay, setHolding, drainEvents, useProp, resolveEvent, waitBeat, listenAtDoor, MAX_ROUND, ROUND_LIMIT, OCCUPANT_BASE, KNOCK_COOLDOWN, PROP_BUDGET, TRAIT_POOL, HALLWAY_PROPS, CRISIS_EVENTS, PERSONALITIES, APPROACHES, VIBES, MEME_PROMPTS, FALLBACK_SCENARIOS, validScenario, validRoast, pickFallbackScenario, quickVerdict, validVerdict, unavailableReply } from '../public/game.js';
import handler, { validateInput, fallback, getNegotiation, resetProviderState } from '../api/negotiate.js';
import scenarioHandler, { validateScenarioInput, getScenario } from '../api/scenario.js';
import roastHandler, { validateRoastInput, getRoast } from '../api/roast.js';
import statusHandler from '../api/status.js';
import { NEGOTIATION_TIMING } from '../public/network.js';
const verdict = (approach, reaction = 'cooperate') => ({ approach, reaction, reply: 'Okay, I will hurry.' });
const fixedOpts = (extra = {}) => ({ weakness: 'humor', peeve: 'bluff', surgeAt: 99, crisisAt: 99, ...extra });
test('waiting alone always loses within 55s with time still on the occupant clock', () => {
  const g = createGame('pee', 'distracted', { crisisAt: 99 });
  tick(g, ROUND_LIMIT);
  assert.equal(g.status,'lost');
  assert.ok(g.urgency >= 100);
  assert.ok(g.remaining > 0);
  assert.equal(score(g),0);
  assert.equal(rankOf(g),'F');
});
test('loud knock spam alone loses and cannot buy more than nine seconds', () => {
  const g = createGame('pee', 'distracted', { weakness: 'humor', peeve: 'bluff', crisisAt: 99 });
  while (g.status === 'playing') { knock(g,'loud'); tick(g, KNOCK_COOLDOWN); }
  assert.equal(g.status,'lost'); assert.equal(g.loudUses,3); assert.equal(g.angry,true);
});
test('urgent request and later relevant request can win without loud knocks', () => {
  const g = createGame('pee', 'distracted', fixedOpts()); knock(g,'gentle');
  assert.equal(negotiate(g,verdict('urgent')).saved,8);
  tick(g,38); assert.equal(stageOf(g),'scrolling');
  assert.equal(negotiate(g,verdict('activity')).saved,16);
  tick(g,10); assert.equal(g.status,'won'); assert.ok(g.elapsed <= ROUND_LIMIT); assert.ok(score(g)>0);
});
test('repeated arguments give no additional time and cooperation caps at 24 seconds', () => {
  const g = createGame('pee', 'distracted', fixedOpts()); negotiate(g,verdict('urgent')); const remaining = g.remaining;
  assert.equal(negotiate(g,verdict('urgent')).saved,0); assert.equal(g.remaining,remaining);
  negotiate(g,verdict('compromise')); tick(g,28); negotiate(g,verdict('activity'));
  assert.equal(g.saved,24);
});
test('an activity argument during the shower saves nothing', () => {
  const g = createGame('pee', 'distracted', fixedOpts()); assert.equal(negotiate(g,verdict('activity')).saved,0);
});
test('knock cooldown rejects rapid clicks without changing state', () => {
  const g = createGame('pee', 'distracted', fixedOpts()); knock(g,'normal'); const patience = g.patience;
  assert.equal(knock(g,'loud').ok,false); assert.equal(g.patience,patience); assert.equal(g.loudUses,0);
});
test('anger delay applies only once (+8s)', () => {
  const g = createGame('pee', 'distracted', fixedOpts()); g.patience=1; const before = g.remaining;
  knock(g,'loud'); assert.equal(g.remaining, before - 3 + 8);
  const afterAnger=g.remaining;
  negotiate(g,verdict('insult','annoyed')); assert.equal(g.remaining,afterAnger);
});
test('completed games ignore further actions and time', () => {
  const g = createGame('pee', 'distracted', fixedOpts()); tick(g,ROUND_LIMIT); const before=JSON.stringify(g);
  tick(g,10); knock(g,'loud'); negotiate(g,verdict('urgent')); setHolding(g,true); useProp(g,'valve'); resolveEvent(g);
  assert.equal(JSON.stringify(g),before);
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
  const considerate = createGame('pee', 'considerate', fixedOpts());
  const urgentResult = negotiate(considerate, verdict('urgent'));
  assert.equal(urgentResult.saved, 12);
  assert.equal(urgentResult.bonus, true);
  assert.equal(urgentResult.patienceDelta, 3);
  assert.match(urgentResult.note, /bonus/i);

  const territorial = createGame('pee', 'territorial', fixedOpts());
  const compResult = negotiate(territorial, verdict('compromise'));
  assert.equal(compResult.saved, 14);
  assert.equal(compResult.bonus, true);
  assert.equal(compResult.patienceDelta, 3);
  assert.match(compResult.note, /bonus/i);
});
test('too-early activity argument during showering does not burn the activity slot', () => {
  const g = createGame('pee', 'distracted', fixedOpts());
  const early = negotiate(g, verdict('activity'));
  assert.equal(early.saved, 0);
  assert.equal(early.repeated, false);
  assert.ok(!g.approaches.includes('activity'));

  tick(g, 47);
  assert.equal(stageOf(g), 'scrolling');
  const later = negotiate(g, verdict('activity'));
  assert.equal(later.saved, 18);
  assert.equal(later.repeated, false);
  assert.ok(g.approaches.includes('activity'));
});
test('refused urgent argument does not burn the urgent slot', () => {
  const g = createGame('pee', 'distracted', fixedOpts());
  const refused = negotiate(g, verdict('urgent', 'refuse'));
  assert.equal(refused.saved, 0);
  assert.ok(!g.approaches.includes('urgent'));

  const accepted = negotiate(g, verdict('urgent', 'cooperate'));
  assert.equal(accepted.saved, 8);
  assert.equal(accepted.repeated, false);
  assert.ok(g.approaches.includes('urgent'));
});
test('repeated knock adds +6 cost and loud limit reports loudLimitReached', () => {
  const g = createGame('pee', 'distracted', fixedOpts());
  const first = knock(g, 'normal');
  assert.equal(first.ok, true);
  assert.equal(first.cost, 4);
  assert.equal(first.repeated, false);

  tick(g, 6);
  const second = knock(g, 'normal');
  assert.equal(second.ok, true);
  assert.equal(second.repeated, true);
  assert.equal(second.cost, 10);

  g.elapsed = 0; g.urgency = 0; g.lastKnock = -100;
  const l1 = knock(g, 'loud'); assert.equal(l1.saved, 3); assert.equal(l1.cost, 16); assert.equal(l1.loudLimitReached, false);
  tick(g, 10);
  const l2 = knock(g, 'loud'); assert.equal(l2.saved, 3); assert.equal(l2.cost, 16); assert.equal(l2.loudLimitReached, false);
  tick(g, 10);
  const l3 = knock(g, 'loud'); assert.equal(l3.saved, 3); assert.equal(l3.cost, 16); assert.equal(l3.loudLimitReached, false);
  assert.equal(l3.angryTriggered, false);
  tick(g, 10);
  const l4 = knock(g, 'loud');
  assert.equal(l4.ok, true);
  assert.equal(l4.saved, 0);
  assert.equal(l4.loudLimitReached, true);
  assert.equal(l4.angryTriggered, true);
  assert.equal(l4.cost, 8);
});
test('urgencyDisplay reports percent and active surge telemetry', () => {
  const g = createGame('pee', 'distracted', { surgeAt: 9, crisisAt: 99 });
  tick(g, 6);
  const calm = urgencyDisplay(g);
  assert.equal(calm.percent, Math.round(6 / ROUND_LIMIT * 100));
  assert.equal(calm.cramping, false);
  assert.equal(calm.surgeProgress, 0);
  assert.equal(calm.surgeRemaining, 0);
  assert.equal(calm.surgeLabel, '');

  tick(g, 4);
  const active = urgencyDisplay(g);
  assert.equal(active.cramping, true);
  assert.ok(active.surgeRemaining > 0);
  assert.ok(active.surgeLabel.length > 0);
});
test('quickVerdict handles personalities, stages, showering refusal, and unknown fallback', () => {
  assert.equal(MEME_PROMPTS.length, 9);
  for (const prompt of MEME_PROMPTS) assert.ok(prompt.length > 0 && prompt.length < 130);
  for (const personality of Object.keys(PERSONALITIES)) {
    const showerAct = quickVerdict('activity', 'showering', personality);
    assert.equal(showerAct.mode, 'local');
    assert.equal(showerAct.reaction, 'refuse');
    assert.equal(showerAct.vibe, 'sus');
    assert.equal(showerAct.wit, 0);
    assert.ok(validVerdict(showerAct));

    for (const stage of ['getting_ready', 'scrolling']) {
      const act = quickVerdict('activity', stage, personality);
      assert.equal(act.mode, 'local');
      assert.equal(act.reaction, 'cooperate');
      assert.equal(act.wit, 0);
      assert.ok(VIBES.includes(act.vibe));
      assert.ok(validVerdict(act));
    }

    const comp = quickVerdict('compromise', 'showering', personality);
    assert.equal(comp.mode, 'local');
    assert.equal(comp.reaction, 'cooperate');
    assert.equal(comp.vibe, 'deal');
    assert.ok(validVerdict(comp));

    const urg = quickVerdict('urgent', 'showering', personality);
    assert.equal(urg.mode, 'local');
    assert.equal(urg.reaction, 'cooperate');
    assert.equal(urg.vibe, personality === 'considerate' ? 'panicked' : 'guilt_tripped');
    assert.ok(validVerdict(urg));
  }
  assert.match(quickVerdict('compromise', 'showering', 'territorial').reply, /Kingdom of Porcelain/);
  const unknown = quickVerdict('nonsense', 'scrolling', 'distracted');
  assert.deepEqual(unknown, { approach: 'other', reaction: 'refuse', reply: 'Tell me what you actually need out there!', wit: 0, vibe: 'unimpressed', mode: 'local' });

  const exc1 = unavailableReply('showering', 'territorial');
  const exc2 = unavailableReply('showering', 'territorial');
  assert.equal(typeof exc1, 'string');
  assert.ok(exc1.length > 0 && exc2.length > 0);
  assert.notEqual(exc1, exc2);
});
test('humor wit rewards sharp jokes and penalizes flat jokes', () => {
  const g1 = createGame('pee', 'distracted', fixedOpts({ weakness: 'urgent', peeve: 'compromise' }));
  assert.equal(g1.highlight, null);
  const great = negotiate(g1, { approach: 'humor', reaction: 'cooperate', wit: 2, vibe: 'laughing', reply: 'Okay that actually killed me.' });
  assert.equal(great.saved, 10);
  assert.equal(great.patienceDelta, 6);
  assert.equal(great.wit, 2);
  assert.equal(great.vibe, 'laughing');
  assert.match(great.note, /cracked|10/);

  const g2 = createGame('pee', 'distracted', fixedOpts({ weakness: 'urgent', peeve: 'compromise' }));
  const mild = negotiate(g2, { approach: 'humor', reaction: 'cooperate', wit: 1, reply: 'Heh, okay.' });
  assert.equal(mild.saved, 6);
  assert.equal(mild.patienceDelta, 4);
  assert.equal(mild.wit, 1);

  const g3 = createGame('pee', 'distracted', fixedOpts({ weakness: 'urgent', peeve: 'compromise' }));
  const flatCoop = negotiate(g3, { approach: 'humor', reaction: 'cooperate', wit: 0, reply: 'Uh, sure.' });
  assert.equal(flatCoop.saved, 0);
  assert.equal(flatCoop.patienceDelta, -3);
  assert.equal(flatCoop.note, 'Joke fell flat (-3 patience). Try something sharper.');
  assert.ok(!g3.approaches.includes('humor'));

  const g4 = createGame('pee', 'distracted', fixedOpts({ weakness: 'urgent', peeve: 'compromise' }));
  const flatRefuse = negotiate(g4, { approach: 'humor', reaction: 'refuse', wit: 0, reply: 'That was painfully bad.' });
  assert.equal(flatRefuse.saved, 0);
  assert.equal(flatRefuse.patienceDelta, -3);
  assert.equal(flatRefuse.note, 'Joke fell flat (-3 patience). Try something sharper.');
});
test('bluff saves 12s on distracted, 6s on considerate, and backfires on territorial', () => {
  const d = createGame('pee', 'distracted', fixedOpts({ weakness: 'urgent', peeve: 'compromise' }));
  const dr = negotiate(d, { approach: 'bluff', reaction: 'cooperate', wit: 1, vibe: 'panicked', reply: 'Free pizza?! Wait!' });
  assert.equal(dr.saved, 12);
  assert.equal(dr.bonus, true);
  assert.equal(dr.vibe, 'panicked');

  const c = createGame('pee', 'considerate', fixedOpts({ weakness: 'urgent', peeve: 'compromise' }));
  const cr = negotiate(c, { approach: 'bluff', reaction: 'cooperate', wit: 1, vibe: 'panicked', reply: 'Oh wait, really?' });
  assert.equal(cr.saved, 6);
  assert.equal(cr.bonus, false);

  const t = createGame('pee', 'territorial', fixedOpts({ weakness: 'urgent', peeve: 'compromise' }));
  const tr = negotiate(t, { approach: 'bluff', reaction: 'cooperate', wit: 0, vibe: 'sus', reply: 'Nice try, peasant.' });
  assert.equal(tr.saved, 0);
  assert.equal(tr.patienceDelta, -4);
  assert.equal(tr.note, 'He saw right through that bluff (-4 patience).');
  assert.ok(!t.approaches.includes('bluff'));
});
test('validVerdict checks optional wit and vibe fields', () => {
  assert.equal(validVerdict({ approach: 'humor', reaction: 'cooperate', reply: 'Haha!' }), true);
  assert.equal(validVerdict({ approach: 'humor', reaction: 'cooperate', reply: 'Haha!', wit: 2, vibe: 'laughing' }), true);
  assert.equal(validVerdict({ approach: 'humor', reaction: 'cooperate', reply: 'Haha!', wit: 3 }), false);
  assert.equal(validVerdict({ approach: 'humor', reaction: 'cooperate', reply: 'Haha!', wit: 1.5 }), false);
  assert.equal(validVerdict({ approach: 'humor', reaction: 'cooperate', reply: 'Haha!', wit: -1 }), false);
  assert.equal(validVerdict({ approach: 'humor', reaction: 'cooperate', reply: 'Haha!', vibe: 'furious' }), false);
  assert.equal(APPROACHES.includes('humor'), true);
  assert.equal(APPROACHES.includes('bluff'), true);
});
test('validateInput bounds comedic context fields and trims history to 4', () => {
  const input = validateInput({
    message: 'free pizza!',
    stage: 'scrolling',
    personality: 'distracted',
    urgency: 43,
    patience: 77,
    emergency: 'poop',
    loudUses: 99,
    angry: 1,
    usedApproaches: ['urgent', 'fake', 'humor', 'urgent', 'bluff', 'compromise', 'activity', 'insult', 'other'],
    history: Array.from({ length: 6 }, (_, i) => ({ role: i % 2 === 0 ? 'player' : 'roommate', text: `msg ${i}` })),
  });
  assert.equal(input.emergency, 'poop');
  assert.equal(input.loudUses, 3);
  assert.equal(input.angry, true);
  assert.deepEqual(input.usedApproaches, ['urgent', 'humor', 'bluff', 'compromise', 'activity', 'insult', 'other']);
  assert.equal(input.history.length, 4);
  assert.equal(input.history[0].text, 'msg 2');
  assert.equal(input.urgency, 43);
  assert.equal(input.patience, 77);

  const defaults = validateInput({ message: 'hi', stage: 'showering', personality: 'considerate', emergency: 'lava', loudUses: -2 });
  assert.equal(defaults.emergency, 'pee');
  assert.equal(defaults.loudUses, 0);
  assert.equal(defaults.angry, false);
  assert.deepEqual(defaults.usedApproaches, []);
});
test('micro-cache avoids duplicate provider calls for identical normalized input', async () => {
  const cache = new Map();
  let calls = 0;
  let clock = 1000;
  let lastSent;
  const fetcher = async (url, opts) => {
    calls++;
    lastSent = JSON.parse(opts.body);
    return {
      ok: true,
      json: async () => ({
        status: 'completed',
        steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify({ approach: 'humor', reaction: 'cooperate', wit: 2, vibe: 'laughing', reply: 'Bro stop I am crying.' }) }] }],
      }),
    };
  };
  const first = await getNegotiation({ message: '  Free   Pizza! ', stage: 'scrolling', personality: 'distracted', urgency: 44, patience: 68, emergency: 'pee', angry: false }, { key: 'test', cache, now: () => clock, fetcher });
  const sentInput = JSON.parse(lastSent.input);
  assert.equal(sentInput.urgency, 40);
  assert.equal(sentInput.patience, 70);
  assert.equal(lastSent.generation_config.max_output_tokens, 384);
  assert.equal(calls, 1);
  assert.equal(first.mode, 'ai');
  assert.equal(first.wit, 2);

  const second = await getNegotiation({ message: 'free pizza!', stage: 'scrolling', personality: 'distracted', urgency: 51, patience: 62, emergency: 'pee', angry: false }, { key: 'test', cache, now: () => clock + 5000, fetcher });
  assert.equal(calls, 1);
  assert.equal(second.mode, 'ai');
  assert.equal(second.reply, first.reply);

  // After 10 min TTL, cache entry expires
  await getNegotiation({ message: 'free pizza!', stage: 'scrolling', personality: 'distracted', urgency: 51, patience: 62, emergency: 'pee', angry: false }, { key: 'test', cache, now: () => clock + 11 * 60 * 1000, fetcher });
  assert.equal(calls, 2);
  resetProviderState();
});
test('circuit breaker opens after 3 consecutive transient failures and recovers after cooldown', async () => {
  const breaker = { failures: 0, openUntil: 0 };
  let clock = 10_000;
  let calls = 0;
  const failFetcher = async () => {
    calls++;
    return { ok: false, status: 503, headers: { get: () => null }, text: async () => '' };
  };
  for (let i = 0; i < 3; i++) {
    const res = await getNegotiation({ message: 'please', stage: 'showering', personality: 'distracted' }, { key: 'test', breaker, now: () => clock, delay: async () => {}, fetcher: failFetcher });
    assert.equal(res.mode, 'unavailable');
    assert.equal(res.reaction, 'refuse');
    assert.equal(res.approach, 'other');
    assert.equal(res.wit, 0);
    assert.equal(res.vibe, 'unimpressed');
  }
  assert.equal(calls, 6); // 3 calls * 2 attempts each
  assert.equal(breaker.failures, 3);

  // Short-circuit while breaker is open
  const shortCircuited = await getNegotiation({ message: 'please', stage: 'showering', personality: 'distracted' }, { key: 'test', breaker, now: () => clock + 5000, delay: async () => {}, fetcher: failFetcher });
  assert.equal(calls, 6);
  assert.equal(shortCircuited.mode, 'unavailable');

  // After 20s cooldown, next call tries provider and resets breaker on success
  const recovered = await getNegotiation({ message: 'please', stage: 'showering', personality: 'distracted' }, { key: 'test', breaker, now: () => clock + 21_000, delay: async () => {}, fetcher: async () => successfulResponse() });
  assert.equal(recovered.mode, 'ai');
  assert.equal(breaker.failures, 0);
  assert.equal(breaker.openUntil, 0);
});
test('scripted fallback recognizes humor and bluff inputs', () => {
  const joke = fallback({ message: 'My bladder is drafting its resignation letter right now.', stage: 'showering', personality: 'distracted', patience: 70 });
  assert.equal(joke.approach, 'humor');
  assert.equal(joke.reaction, 'cooperate');
  assert.equal(joke.wit, 1);
  assert.equal(joke.vibe, 'laughing');

  const maggi = fallback({ message: "I'll share my midnight Maggi and never mention your search history.", stage: 'scrolling', personality: 'distracted', patience: 70 });
  assert.equal(maggi.approach, 'humor');
  assert.equal(maggi.vibe, 'laughing');

  const pizza = fallback({ message: "Pretty sure there's a free pizza delivery at the door.", stage: 'scrolling', personality: 'distracted', patience: 70 });
  assert.equal(pizza.approach, 'bluff');
  assert.equal(pizza.reaction, 'cooperate');
  assert.equal(pizza.vibe, 'panicked');

  const momText = fallback({ message: "Your mom just texted saying 'why isn't Rohan answering?'", stage: 'scrolling', personality: 'territorial', patience: 70 });
  assert.equal(momText.approach, 'bluff');
  assert.equal(momText.vibe, 'sus');
});
test('v2 constants and randomized traits are distinct and bounded', () => {
  assert.equal(ROUND_LIMIT, 55);
  assert.equal(MAX_ROUND, 65);
  assert.equal(OCCUPANT_BASE, 68);
  assert.ok(OCCUPANT_BASE > MAX_ROUND);
  assert.equal(KNOCK_COOLDOWN, 2);
  assert.equal(PROP_BUDGET, 2);
  assert.deepEqual(Object.keys(HALLWAY_PROPS), ['valve', 'bell', 'router']);
  assert.deepEqual(Object.keys(CRISIS_EVENTS), ['tp', 'towel', 'speaker']);
  const peeGame = createGame('pee');
  const poopGame = createGame('poop');
  assert.equal(peeGame.nextSurgeAt, 12);
  assert.equal(poopGame.nextSurgeAt, 10);
  assert.equal(peeGame.crisisAt, 22);
  assert.equal(poopGame.crisisAt, 22);
  assert.equal(peeGame.cluesHeard, 0);
  assert.equal(stageOf({ remaining: 46 }), 'showering');
  assert.equal(stageOf({ remaining: 45 }), 'getting_ready');
  assert.equal(stageOf({ remaining: 23 }), 'getting_ready');
  assert.equal(stageOf({ remaining: 22 }), 'scrolling');
  for (let i = 0; i < 20; i++) {
    const g = createGame();
    assert.ok(TRAIT_POOL.includes(g.weakness));
    assert.ok(TRAIT_POOL.includes(g.peeve));
    assert.notEqual(g.weakness, g.peeve);
    assert.ok(Object.hasOwn(CRISIS_EVENTS, g.crisisType));
  }
});
test('holding a surge clears it for -6% urgency relief; missing spikes +5%', () => {
  const clearGame = createGame('pee', 'distracted', { surgeAt: 5, crisisAt: 99 });
  tick(clearGame, 5.1);
  assert.equal(clearGame.surge?.active, true);
  assert.deepEqual(drainEvents(clearGame).map(e => e.type), ['surge_start']);

  const beforeHold = clearGame.urgency;
  assert.equal(setHolding(clearGame, true), true);
  tick(clearGame, 2.5);
  assert.equal(clearGame.surge, null);
  assert.equal(clearGame.surgesCleared, 1);
  assert.equal(clearGame.surgesMissed, 0);
  assert.ok(clearGame.urgency < beforeHold);
  assert.deepEqual(drainEvents(clearGame), [{ type: 'surge_clear', relief: 6 }]);
  assert.deepEqual(drainEvents(clearGame), []);

  const missGame = createGame('pee', 'distracted', { surgeAt: 5, crisisAt: 99 });
  tick(missGame, 5.1);
  const preMissUrgency = missGame.urgency;
  setHolding(missGame, false);
  tick(missGame, 4.6);
  assert.equal(missGame.surge, null);
  assert.equal(missGame.surgesCleared, 0);
  assert.equal(missGame.surgesMissed, 1);
  assert.ok(missGame.urgency > preMissUrgency + 15);
  assert.deepEqual(drainEvents(missGame), [
    { type: 'surge_start', label: 'Urgency spike! Hold it!' },
    { type: 'surge_miss', spike: 5 },
  ]);
});
test('hallway props hit in ideal stage, partial/miss otherwise, and enforce 1-use limit', () => {
  const g1 = createGame('pee', 'distracted', fixedOpts());
  assert.equal(stageOf(g1), 'showering');
  const bellMiss = useProp(g1, 'bell');
  assert.equal(bellMiss.ok, true);
  assert.equal(bellMiss.hit, false);
  assert.equal(bellMiss.saved, 0);
  assert.equal(bellMiss.patienceDelta, -6);
  assert.equal(useProp(g1, 'bell').ok, false);

  const routerMiss = useProp(createGame('pee','distracted',fixedOpts()), 'router');
  assert.equal(routerMiss.ok, true);
  assert.equal(routerMiss.hit, false);
  assert.equal(routerMiss.saved, 0);

  const valveHit = useProp(g1, 'valve');
  assert.equal(valveHit.ok, true);
  assert.equal(valveHit.hit, true);
  assert.equal(valveHit.saved, 12);
  assert.equal(valveHit.patienceDelta, -12);
  assert.equal(valveHit.vibe, 'panicked');
  assert.equal(g1.propHits, 1);
  assert.equal(useProp(g1, 'valve').ok, false);

  // Bell ideal in getting_ready (non-territorial vs territorial) and partial in scrolling
  const g2 = createGame('pee', 'considerate', fixedOpts());
  tick(g2, 25);
  assert.equal(stageOf(g2), 'getting_ready');
  const bellHit = useProp(g2, 'bell');
  assert.equal(bellHit.saved, 9);
  assert.equal(bellHit.patienceDelta, -6);
  const valveLate = useProp(g2, 'valve');
  assert.equal(valveLate.hit, false);
  assert.equal(valveLate.saved, 0);
  const partialGame = createGame('pee','considerate',fixedOpts()); tick(partialGame,25);
  const routerPartial = useProp(partialGame, 'router');
  assert.equal(routerPartial.hit, true);
  assert.equal(routerPartial.saved, 4);

  const g3 = createGame('pee', 'territorial', fixedOpts());
  tick(g3, 25);
  const bellTerr = useProp(g3, 'bell');
  assert.equal(bellTerr.saved, 4);
  assert.equal(bellTerr.patienceDelta, -8);

  const g4 = createGame('pee', 'distracted', fixedOpts());
  g4.remaining = 22;
  assert.equal(stageOf(g4), 'scrolling');
  const routerCrit = useProp(g4, 'router');
  assert.equal(routerCrit.hit, true);
  assert.equal(routerCrit.saved, 14);
  assert.equal(routerCrit.patienceDelta, -8);
  const g5 = createGame('pee', 'distracted', fixedOpts()); g5.remaining = 22;
  const bellScroll = useProp(g5, 'bell');
  assert.equal(bellScroll.saved, 6);
  assert.equal(bellScroll.patienceDelta, -5);
  assert.equal(g4.propHits, 1);
  assert.equal(g5.propHits, 1);
});
test('crisis events spawn, resolve with rewards/tradeoffs, and penalize on expiry', () => {
  const tpGame = createGame('pee', 'distracted', { surgeAt: 99, crisisAt: 10, crisisType: 'tp' });
  assert.equal(resolveEvent(tpGame).ok, false);
  tick(tpGame, 10.2);
  assert.equal(tpGame.event?.id, 'tp');
  const startEv = drainEvents(tpGame);
  assert.equal(startEv.length, 1);
  assert.equal(startEv[0].type, 'crisis_start');
  const remBefore = tpGame.remaining;
  const solved = resolveEvent(tpGame);
  assert.equal(solved.ok, true);
  assert.equal(solved.saved, 10);
  assert.equal(solved.patienceDelta, 12);
  assert.equal(solved.vibe, 'deal');
  assert.equal(tpGame.eventOutcome, 'solved');
  assert.equal(tpGame.remaining, remBefore - 10);

  const spkGame = createGame('pee', 'distracted', { surgeAt: 99, crisisAt: 10, crisisType: 'speaker' });
  tick(spkGame, 10.2);
  const spkSolved = resolveEvent(spkGame);
  assert.equal(spkSolved.saved, 11);
  assert.equal(spkSolved.patienceDelta, -6);
  assert.equal(spkSolved.vibe, 'panicked');

  const missGame = createGame('pee', 'distracted', { surgeAt: 99, crisisAt: 10, crisisType: 'towel' });
  tick(missGame, 10.2);
  drainEvents(missGame);
  const remBeforeMiss = missGame.remaining;
  const patBeforeMiss = missGame.patience;
  tick(missGame, 8.2);
  assert.equal(missGame.event, null);
  assert.equal(missGame.eventOutcome, 'missed');
  assert.ok(missGame.remaining > remBeforeMiss - 8.2 + 6.9);
  assert.equal(missGame.patience, patBeforeMiss - 8);
  const missEv = drainEvents(missGame);
  assert.equal(missEv.length, 1);
  assert.equal(missEv[0].type, 'crisis_miss');
  assert.equal(missEv[0].id, 'towel');
  assert.equal(missEv[0].penalty, 7);
});
test('hidden weakness grants +6s/+5 patience and reveal; peeve blocks benefit and costs -10 patience', () => {
  const g = createGame('pee', 'distracted', fixedOpts({ weakness: 'compromise', peeve: 'urgent' }));
  const peeveRes = negotiate(g, verdict('urgent'));
  assert.equal(peeveRes.peeveHit, true);
  assert.equal(peeveRes.saved, 0);
  assert.equal(peeveRes.patienceDelta, -10);
  assert.equal(peeveRes.vibe, 'annoyed');
  assert.equal(g.traitRevealed.peeve, true);
  assert.match(peeveRes.note, /PET PEEVE/);
  assert.ok(!g.approaches.includes('urgent'));

  const weakRes = negotiate(g, verdict('compromise'));
  assert.equal(weakRes.weaknessHit, true);
  assert.equal(weakRes.bonus, true);
  assert.equal(weakRes.saved, 16); // 10 base + 6 weakness
  assert.equal(weakRes.patienceDelta, 8); // 3 base + 5 weakness
  assert.equal(g.traitRevealed.weakness, true);
  assert.match(weakRes.note, /WEAKNESS HIT/);
});
test('score and rankOf reward surges, props, crisis, and poop difficulty', () => {
  const mkWon = (overrides = {}) => ({
    status: 'won', urgency: 50, patience: 60, surgesCleared: 0, propHits: 0,
    eventOutcome: 'missed', emergency: 'pee', ...overrides,
  });
  // (100-50)*8 + 60*3 = 400 + 180 = 580 -> B
  assert.equal(score(mkWon()), 580);
  assert.equal(rankOf(mkWon()), 'B');
  // low stats -> C
  assert.equal(rankOf(mkWon({ urgency: 90, patience: 20 })), 'C'); // 80 + 60 = 140
  // +1 surge(75) +1 prop(100) = 755 -> A
  assert.equal(score(mkWon({ surgesCleared: 1, propHits: 1 })), 755);
  assert.equal(rankOf(mkWon({ surgesCleared: 1, propHits: 1 })), 'A');
  // +crisis(120) +poop(150) = 1025 -> S
  assert.equal(score(mkWon({ surgesCleared: 1, propHits: 1, eventOutcome: 'solved', emergency: 'poop' })), 1025);
  assert.equal(rankOf(mkWon({ surgesCleared: 1, propHits: 1, eventOutcome: 'solved', emergency: 'poop' })), 'S');
  // lost -> 0 / F
  assert.equal(score(mkWon({ status: 'lost' })), 0);
  assert.equal(rankOf(mkWon({ status: 'lost' })), 'F');
});
test('validateInput bounds optional v2 trait and activeEvent fields', () => {
  const v = validateInput({
    message: 'toss it!',
    stage: 'scrolling',
    personality: 'distracted',
    weakness: 'humor',
    peeve: 'invalid_trait',
    activeEvent: '  ' + 'x'.repeat(60),
  });
  assert.equal(v.weakness, 'humor');
  assert.equal(v.peeve, null);
  assert.equal(v.activeEvent.length, 40);

  const empty = validateInput({ message: 'hi', stage: 'showering', personality: 'considerate' });
  assert.equal(empty.weakness, null);
  assert.equal(empty.peeve, null);
  assert.equal(empty.activeEvent, null);
});
test('validateInput accepts and bounds roommateName and habit', () => {
  const custom = validateInput({
    message: 'open up!',
    stage: 'scrolling',
    personality: 'distracted',
    roommateName: '  Priya\x00\n' + 'a'.repeat(30),
    habit: '\t' + 'replays one reel forever '.repeat(5),
  });
  assert.equal(custom.roommateName.length, 20);
  assert.ok(custom.roommateName.startsWith('Priya'));
  assert.ok(!/[\u0000-\u001F\u007F]/.test(custom.roommateName));
  assert.equal(custom.habit.length, 60);
  assert.ok(!/[\u0000-\u001F\u007F]/.test(custom.habit));

  const defaults = validateInput({
    message: 'hi',
    stage: 'showering',
    personality: 'considerate',
    roommateName: '   ',
    habit: 12345,
  });
  assert.equal(defaults.roommateName, 'Rohan');
  assert.equal(defaults.habit, '');
});
test('createGame sanitizes roommateName and habit cleanly', () => {
  const def = createGame('pee', 'distracted');
  assert.equal(def.roommateName, 'Rohan');
  assert.equal(def.habit, '');

  const custom = createGame('pee', 'distracted', {
    roommateName: '  Aarav\u0007' + 'x'.repeat(30),
    habit: '  brings snacks inside '.repeat(5),
  });
  assert.equal(custom.roommateName.length, 20);
  assert.ok(custom.roommateName.startsWith('Aarav'));
  assert.ok(!/[\u0000-\u001F\u007F]/.test(custom.roommateName));
  assert.equal(custom.habit.length, 60);

  const blank = createGame('pee', 'distracted', { roommateName: '   ', habit: '   ' });
  assert.equal(blank.roommateName, 'Rohan');
  assert.equal(blank.habit, '');
});
test('listenAtDoor advances up to 2.5s, stops at events, hints weakness/peeve/flavor, and keeps traitRevealed false', () => {
  const g = createGame('pee', 'distracted', fixedOpts({ weakness: 'humor', peeve: 'bluff' }));
  const first = listenAtDoor(g);
  assert.ok(Math.abs(first.advanced - 2.5) < 0.05);
  assert.equal(first.hinted, 'weakness');
  assert.ok(first.clue.length > 0);
  assert.equal(g.traitRevealed.weakness, false);
  assert.equal(g.traitRevealed.peeve, false);
  assert.equal(g.cluesHeard, 1);

  const second = listenAtDoor(g);
  assert.equal(second.hinted, 'peeve');
  assert.ok(second.clue.length > 0);
  assert.equal(g.traitRevealed.weakness, false);
  assert.equal(g.traitRevealed.peeve, false);
  assert.equal(g.cluesHeard, 2);

  const third = listenAtDoor(g);
  assert.equal(third.hinted, 'flavor');
  assert.ok(third.clue.length > 0);
  assert.equal(g.cluesHeard, 3);

  const stopGame = createGame('pee', 'distracted', { surgeAt: 1, crisisAt: 99 });
  const stopped = listenAtDoor(stopGame);
  assert.ok(stopped.advanced >= 1 && stopped.advanced < 1.3);
  assert.equal(stopGame.surge?.active, true);
  assert.deepEqual(listenAtDoor(stopGame), { advanced: 0, clue: '', hinted: null });
});
test('nicknameOf returns The Unfortunate on loss and earned titles on win', () => {
  assert.equal(nicknameOf({ status: 'lost', propsUsed: { router: true }, propHits: 1 }), 'The Unfortunate');
  assert.equal(nicknameOf({ status: 'won', propsUsed: { router: true }, propHits: 1, surgesCleared: 2, patience: 90, angry: true }), 'The Router Assassin');
  assert.equal(nicknameOf({ status: 'won', propsUsed: { valve: true }, propHits: 1, surgesCleared: 2, patience: 90 }), 'The Cold-Water Menace');
  assert.equal(nicknameOf({ status: 'won', propsUsed: { bell: true }, propHits: 1, surgesCleared: 2, patience: 90 }), 'The Delivery Trickster');
  assert.equal(nicknameOf({ status: 'won', propsUsed: {}, propHits: 0, surgesCleared: 2, patience: 80 }), 'Iron Bladder');
  assert.equal(nicknameOf({ status: 'won', propsUsed: {}, propHits: 0, surgesCleared: 1, patience: 75 }), 'Porcelain Diplomat');
  assert.equal(nicknameOf({ status: 'won', propsUsed: {}, propHits: 0, surgesCleared: 0, patience: 0, angry: true }), 'Chaos Negotiator');
  assert.equal(nicknameOf({ status: 'won', propsUsed: {}, propHits: 0, surgesCleared: 0, patience: 50, angry: false }), 'Hallway Survivor');
});
test('FALLBACK_SCENARIOS has 8 distinct valid scenarios and pickFallbackScenario returns fresh local copies', () => {
  assert.equal(FALLBACK_SCENARIOS.length, 8);
  const excuses = new Set();
  for (const s of FALLBACK_SCENARIOS) {
    assert.equal(validScenario(s), true, `invalid fallback scenario: ${s.excuse}`);
    assert.notEqual(s.weakness, s.peeve);
    excuses.add(s.excuse);
  }
  assert.equal(excuses.size, 8);

  const snapshot = JSON.stringify(FALLBACK_SCENARIOS);
  const a = pickFallbackScenario('distracted', 'Priya');
  const b = pickFallbackScenario('distracted', 'Priya');
  assert.equal(a.mode, 'local');
  assert.equal(validScenario(a), true);
  assert.equal(validScenario(b), true);
  assert.notEqual(a.excuse, b.excuse);
  a.excuse = 'mutated!';
  a.quickOptions.urgent = 'mutated!';
  assert.equal(JSON.stringify(FALLBACK_SCENARIOS), snapshot);
});
test('validScenario and validRoast accept valid payloads and reject invalid ones', () => {
  const sampleScenario = {
    excuse: 'Debating soup etiquette in the mirror.',
    stickyNote: 'Soup court',
    introLine: 'Hold on, the gavel is about to drop!',
    overheardClue: 'A decent snack could honestly overturn this whole ruling.',
    weakness: 'compromise',
    peeve: 'urgent',
    quickOptions: {
      urgent: 'I am about to burst right outside!',
      compromise: 'Come out and I will share garlic bread.',
      activity: 'Hold court in the kitchen instead!',
    },
  };
  assert.equal(validScenario(sampleScenario), true);
  assert.equal(validScenario(null), false);
  assert.equal(validScenario({ ...sampleScenario, excuse: '   ' }), false);
  assert.equal(validScenario({ ...sampleScenario, excuse: 'x'.repeat(111) }), false);
  assert.equal(validScenario({ ...sampleScenario, stickyNote: 'x'.repeat(25) }), false);
  assert.equal(validScenario({ ...sampleScenario, introLine: 'x'.repeat(161) }), false);
  assert.equal(validScenario({ ...sampleScenario, overheardClue: 'x'.repeat(161) }), false);
  assert.equal(validScenario({ ...sampleScenario, weakness: 'invalid' }), false);
  assert.equal(validScenario({ ...sampleScenario, peeve: sampleScenario.weakness }), false);
  assert.equal(validScenario({ ...sampleScenario, quickOptions: { ...sampleScenario.quickOptions, urgent: '' } }), false);
  assert.equal(validScenario({ ...sampleScenario, quickOptions: { ...sampleScenario.quickOptions, activity: 'x'.repeat(121) } }), false);
  assert.equal(validScenario({ ...sampleScenario, quickOptions: null }), false);

  const sampleRoast = {
    nickname: 'Porcelain Negotiator',
    chatLines: [
      { sender: 'Rohan', text: 'Next time I am locking the Wi-Fi box too.' },
      { sender: 'You', text: 'Bold talk for someone defeated by garlic bread.' },
    ],
  };
  assert.equal(validRoast(sampleRoast), true);
  assert.equal(validRoast(null), false);
  assert.equal(validRoast({ ...sampleRoast, nickname: '' }), false);
  assert.equal(validRoast({ ...sampleRoast, nickname: 'x'.repeat(37) }), false);
  assert.equal(validRoast({ ...sampleRoast, chatLines: [sampleRoast.chatLines[0]] }), false);
  assert.equal(validRoast({ ...sampleRoast, chatLines: [...sampleRoast.chatLines, sampleRoast.chatLines[0]] }), false);
  assert.equal(validRoast({ ...sampleRoast, chatLines: [{ sender: '', text: 'hi' }, sampleRoast.chatLines[1]] }), false);
  assert.equal(validRoast({ ...sampleRoast, chatLines: [{ sender: 'x'.repeat(25), text: 'hi' }, sampleRoast.chatLines[1]] }), false);
  assert.equal(validRoast({ ...sampleRoast, chatLines: [{ sender: 'Rohan', text: 'x'.repeat(141) }, sampleRoast.chatLines[1]] }), false);
});
test('createGame adopts valid scenario traits and listenAtDoor surfaces overheardClue without revealing', () => {
  const custom = { ...FALLBACK_SCENARIOS[0], weakness: 'humor', peeve: 'bluff', overheardClue: 'Honestly a sharp pun ruins my entire poker face.' };
  const g = createGame('pee', 'considerate', { scenario: custom, surgeAt: 99, crisisAt: 99 });
  assert.equal(g.weakness, 'humor');
  assert.equal(g.peeve, 'bluff');
  assert.equal(g.scenario.excuse, custom.excuse);

  const heard = listenAtDoor(g);
  assert.equal(heard.hinted, 'weakness');
  assert.equal(heard.clue, custom.overheardClue);
  assert.equal(g.traitRevealed.weakness, false);
  assert.equal(g.traitRevealed.peeve, false);

  const overridden = createGame('pee', 'considerate', { scenario: custom, weakness: 'bluff', peeve: 'urgent' });
  assert.equal(overridden.weakness, 'bluff');
  assert.equal(overridden.peeve, 'urgent');

  const noScenario = createGame('pee', 'considerate', { scenario: { excuse: '' } });
  assert.equal(noScenario.scenario, null);
});
test('validateScenarioInput and getScenario handle AI, timeout fallback, keyless scripted, and handler guards', async () => {
  assert.equal(validateScenarioInput(null), null);
  assert.equal(validateScenarioInput({ personality: 'unknown', emergency: 'pee' }), null);
  assert.equal(validateScenarioInput({ personality: 'distracted', emergency: 'lava' }), null);
  const input = validateScenarioInput({
    personality: 'territorial',
    emergency: 'poop',
    roommateName: '  Kabir\x00' + 'x'.repeat(30),
    habit: '  sings opera\n' + 'y'.repeat(70),
  });
  assert.equal(input.roommateName.length, 20);
  assert.ok(!/[\u0000-\u001F\u007F]/.test(input.roommateName));
  assert.equal(input.habit.length, 60);

  const scripted = await getScenario(input, { key: '' });
  assert.equal(scripted.mode, 'scripted');
  assert.equal(validScenario(scripted), true);

  let sent;
  const mockScenario = { ...FALLBACK_SCENARIOS[2] };
  const ai = await getScenario(input, {
    key: 'test-key',
    fetcher: async (url, opts) => {
      assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/interactions');
      assert.equal(opts.headers['x-goog-api-key'], 'test-key');
      assert.equal(opts.headers['Api-Revision'], '2026-05-20');
      sent = JSON.parse(opts.body);
      return {
        ok: true,
        json: async () => ({
          status: 'completed',
          steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(mockScenario) }] }],
        }),
      };
    },
  });
  assert.equal(ai.mode, 'ai');
  assert.equal(sent.store, false);
  assert.equal(sent.generation_config.max_output_tokens, 420);
  assert.equal(sent.generation_config.thinking_level, 'minimal');
  assert.equal(validScenario(ai), true);

  const timedOut = await getScenario(input, {
    key: 'test-key',
    fetcher: async () => { throw new DOMException('timed out', 'TimeoutError'); },
  });
  assert.equal(timedOut.mode, 'fallback');
  assert.equal(validScenario(timedOut), true);

  const badJson = await getScenario(input, {
    key: 'test-key',
    fetcher: async () => ({ ok: true, json: async () => ({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: '{oops' }] }] }) }),
  });
  assert.equal(badJson.mode, 'fallback');
  assert.equal(validScenario(badJson), true);

  const savedKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const getRes = mockRes();
    await scenarioHandler({ method: 'GET', headers: {} }, getRes);
    assert.equal(getRes.statusCode, 405);

    const corsRes = mockRes();
    await scenarioHandler({
      method: 'POST',
      headers: { host: 'localhost:3000', origin: 'https://evil.example' },
      body: { personality: 'distracted', emergency: 'pee' },
    }, corsRes);
    assert.equal(corsRes.statusCode, 403);

    const badRes = mockRes();
    await scenarioHandler({ method: 'POST', headers: { host: 'localhost:3000' }, body: { personality: 'bad' } }, badRes);
    assert.equal(badRes.statusCode, 400);

    const okRes = mockRes();
    await scenarioHandler({
      method: 'POST',
      headers: { host: 'localhost:3000', origin: 'http://localhost:3000', 'x-forwarded-for': '198.51.100.88' },
      body: { personality: 'considerate', emergency: 'pee', roommateName: 'Maya' },
    }, okRes);
    assert.equal(okRes.statusCode, 200);
    assert.equal(okRes.headers['Cache-Control'], 'no-store');
    assert.equal(okRes.body.mode, 'scripted');
    assert.equal(validScenario(okRes.body), true);
  } finally {
    if (savedKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = savedKey;
  }
});
test('validateRoastInput and getRoast handle AI, error fallback, keyless scripted, and handler guards', async () => {
  assert.equal(validateRoastInput(null), null);
  assert.equal(validateRoastInput({ won: 'yes', rank: 'A' }), null);
  assert.equal(validateRoastInput({ won: true, rank: 'Z' }), null);

  const input = validateRoastInput({
    won: true,
    rank: 'S',
    elapsed: 999,
    patience: -10,
    emergency: 'poop',
    roommateName: '  Dev\x07',
    propsHit: 5,
    surgesCleared: 99,
    eventOutcome: 'solved',
    highlightPlayer: 'p'.repeat(200),
    highlightReply: 'r'.repeat(260),
    nicknameFallback: '  ',
  });
  assert.equal(input.elapsed, 120);
  assert.equal(input.patience, 0);
  assert.equal(input.propsHit, 2);
  assert.equal(input.surgesCleared, 10);
  assert.equal(input.roommateName, 'Dev');
  assert.equal(input.highlightPlayer.length, 140);
  assert.equal(input.highlightReply.length, 220);
  assert.equal(input.nicknameFallback, 'Hallway Survivor');

  const scripted = await getRoast(input, { key: '' });
  assert.equal(scripted.mode, 'scripted');
  assert.equal(validRoast(scripted), true);

  const scriptedLoss = await getRoast({ ...input, won: false, rank: 'F', excuse: 'Writing a Yelp review of the soap.' }, { key: '' });
  assert.equal(scriptedLoss.mode, 'scripted');
  assert.equal(validRoast(scriptedLoss), true);

  const mockRoast = {
    nickname: 'Router Menace',
    chatLines: [
      { sender: 'Dev', text: 'Did you really pull the Wi-Fi plug mid-poop?' },
      { sender: 'You', text: 'Desperate times, elite tactics.' },
    ],
  };
  let sent;
  const ai = await getRoast(input, {
    key: 'test-key',
    fetcher: async (url, opts) => {
      sent = JSON.parse(opts.body);
      return {
        ok: true,
        json: async () => ({
          status: 'completed',
          steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(mockRoast) }] }],
        }),
      };
    },
  });
  assert.equal(ai.mode, 'ai');
  assert.equal(sent.store, false);
  assert.equal(sent.generation_config.max_output_tokens, 280);
  assert.equal(sent.generation_config.thinking_level, 'minimal');
  assert.equal(validRoast(ai), true);

  const failed = await getRoast(input, {
    key: 'test-key',
    fetcher: async () => ({ ok: false, status: 503, text: async () => '' }),
  });
  assert.equal(failed.mode, 'fallback');
  assert.equal(validRoast(failed), true);

  const savedKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const getRes = mockRes();
    await roastHandler({ method: 'GET', headers: {} }, getRes);
    assert.equal(getRes.statusCode, 405);

    const corsRes = mockRes();
    await roastHandler({
      method: 'POST',
      headers: { host: 'localhost:3000', origin: 'https://evil.example' },
      body: { won: true, rank: 'A' },
    }, corsRes);
    assert.equal(corsRes.statusCode, 403);

    const badRes = mockRes();
    await roastHandler({ method: 'POST', headers: { host: 'localhost:3000' }, body: { won: true, rank: 'X' } }, badRes);
    assert.equal(badRes.statusCode, 400);

    const okRes = mockRes();
    await roastHandler({
      method: 'POST',
      headers: { host: 'localhost:3000', origin: 'http://localhost:3000', 'x-forwarded-for': '198.51.100.99' },
      body: { won: false, rank: 'F', elapsed: 55, roommateName: 'Dev' },
    }, okRes);
    assert.equal(okRes.statusCode, 200);
    assert.equal(okRes.headers['Cache-Control'], 'no-store');
    assert.equal(okRes.body.mode, 'scripted');
    assert.equal(validRoast(okRes.body), true);
  } finally {
    if (savedKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = savedKey;
  }
});
test('negotiate validateInput accepts, sanitizes, and bounds excuse', () => {
  const withExcuse = validateInput({
    message: 'hurry up please',
    stage: 'scrolling',
    personality: 'distracted',
    excuse: '  Fixing\x00\nmy hair ' + 'z'.repeat(130),
  });
  assert.equal(withExcuse.excuse.length, 110);
  assert.ok(withExcuse.excuse.startsWith('Fixingmy hair'));
  assert.ok(!/[\u0000-\u001F\u007F]/.test(withExcuse.excuse));

  const withoutExcuse = validateInput({
    message: 'hurry up please',
    stage: 'showering',
    personality: 'considerate',
    excuse: 42,
  });
  assert.equal(withoutExcuse.excuse, '');
});
