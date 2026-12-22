import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, useProp, activeOpening, takeOpening, nextConsequence, rivalrySnapshot, negotiate } from '../public/game.js';
import { validateInput, getNegotiation } from '../api/negotiate.js';

test('timed tricks create a bounded one-use opening', () => {
  for (const [id, remaining] of [['valve', 68], ['bell', 40], ['router', 22]]) {
    const g = createGame(); g.remaining = remaining;
    assert.equal(useProp(g, id).hit, true);
    assert.equal(activeOpening(g).id, id);
    assert.equal(takeOpening(g).saved, 4);
    assert.equal(takeOpening(g).ok, false);
  }
});
test('expired openings and finished games cannot grant rewards', () => {
  const g = createGame(); useProp(g, 'valve'); g.elapsed = 8;
  assert.equal(activeOpening(g), null);
  assert.equal(takeOpening(g).ok, false);
  g.elapsed = 0; g.status = 'lost';
  assert.equal(takeOpening(g).ok, false);
});
test('router memory blocks without spending a trick and does not perpetuate itself', () => {
  const g = createGame('pee', 'distracted', { consequence: 'router' });
  assert.equal(useProp(g, 'router').ok, false);
  assert.deepEqual(g.propsUsed, {});
  assert.equal(nextConsequence(g), null);
});
test('only one consequence is selected and rematches preserve setup', () => {
  const g = createGame('poop', 'territorial', { consequence: 'favor' });
  const setup = rivalrySnapshot(g);
  g.remaining = 22; useProp(g, 'router'); g.eventOutcome = 'solved';
  assert.equal(nextConsequence(g), 'router');
  const retry = createGame(setup.emergency, setup.personality, setup);
  assert.equal(retry.patience, 82);
  assert.equal(retry.weakness, g.weakness);
  assert.equal(retry.peeve, g.peeve);
  assert.equal(retry.crisisType, g.crisisType);
  assert.deepEqual(retry.propsUsed, {});
});

test('accepted custom trades consume the same opening as the button', () => {
  const g = createGame(); useProp(g, 'valve');
  const result = negotiate(g, { reply: 'Deal.', approach: 'compromise', reaction: 'cooperate' });
  assert.equal(result.saved, 4);
  assert.equal(activeOpening(g), null);
  assert.equal(takeOpening(g).ok, false);
});

test('Gemini receives bounded rivalry facts and cache separates remembered states', async () => {
  const input = validateInput({ message: 'Bathroom first, Wi-Fi second.', personality: 'distracted', stage: 'scrolling', opening: 'router', consequence: 'favor' });
  let calls = 0;
  const cache = new Map();
  const fetcher = async (_url, options) => {
    calls++;
    const payload = JSON.parse(options.body);
    assert.equal(JSON.parse(payload.input).opening, 'router');
    return { ok: true, json: async () => ({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify({ reply: 'Fine. Deal.', approach: 'compromise', reaction: 'cooperate', wit: 0, vibe: 'deal' }) }] }] }) };
  };
  await getNegotiation(input, { key: 'test', cache, fetcher });
  await getNegotiation(input, { key: 'test', cache, fetcher });
  await getNegotiation({ ...input, consequence: 'noise' }, { key: 'test', cache, fetcher });
  assert.equal(calls, 2);
  assert.equal(validateInput({ ...input, opening: 'anything else' }).opening, null);
});
