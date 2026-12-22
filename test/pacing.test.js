import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,tick,waitBeat,drainEvents,setHolding,MAX_ROUND,knock,useProp,negotiate,quickVerdict} from '../public/game.js';
test('waiting beats advance pressure and stop at a new reaction window',()=>{
  const g=createGame('pee','distracted',{surgeAt:2,crisisAt:99});
  const advanced=waitBeat(g);
  assert.ok(advanced>=2 && advanced<2.3); assert.ok(g.urgency>0);assert.equal(g.surge.active,true);
  assert.equal(waitBeat(g),0);assert.equal(drainEvents(g)[0].type,'surge_start');
});
test('waiting cannot skip a bathroom request',()=>{
  const g=createGame('pee','distracted',{surgeAt:99,crisisAt:1});
  assert.ok(waitBeat(g)<1.3);assert.ok(g.event);assert.equal(waitBeat(g),0);
});
test('holding alone cannot prolong a passive round indefinitely',()=>{
  const g=createGame('pee','distracted',{crisisAt:99});setHolding(g,true);
  while(g.status==='playing')tick(g,.1);
  assert.equal(g.status,'lost');assert.ok(g.elapsed<=MAX_ROUND+.1);assert.ok(g.remaining>0);
});
test('a timed tool and a useful argument beat passive play with observable effects',()=>{
  const options={weakness:'humor',peeve:'bluff',surgeAt:99,crisisAt:99};
  const active=createGame('pee','distracted',options),passive=createGame('pee','distracted',options);
  knock(active,'gentle');const prop=useProp(active,'valve');const argument=negotiate(active,quickVerdict('urgent','showering','distracted'));
  assert.equal(prop.saved,12);assert.equal(prop.patienceDelta,-12);assert.equal(argument.saved,8);
  tick(active,48);tick(passive,48);assert.equal(active.status,'won');assert.equal(passive.status,'playing');
  tick(passive,7);assert.equal(passive.status,'lost');
});
test('two-trick budget prevents winning by mashing every prop',()=>{
  const g=createGame('pee','distracted',{surgeAt:99,crisisAt:99});
  useProp(g,'valve');g.remaining=25;useProp(g,'bell');
  const before=JSON.stringify(g);assert.equal(useProp(g,'router').ok,false);assert.equal(JSON.stringify(g),before);
});
test('surges and crisis events are mutually exclusive and never overlap',()=>{
  const surgeFirst=createGame('pee','distracted',{surgeAt:5,crisisAt:6,crisisType:'tp'});
  tick(surgeFirst,6.5);
  assert.equal(surgeFirst.surge?.active,true);
  assert.equal(surgeFirst.event,null);
  setHolding(surgeFirst,true);
  while(surgeFirst.surge) tick(surgeFirst,0.1);
  assert.equal(surgeFirst.surge,null);
  assert.ok(surgeFirst.nextSurgeAt>=surgeFirst.elapsed+13.9);
  tick(surgeFirst,0.2);
  assert.equal(surgeFirst.event?.id,'tp');

  const crisisFirst=createGame('pee','distracted',{surgeAt:10,crisisAt:5,crisisType:'towel'});
  tick(crisisFirst,5.2);
  assert.equal(crisisFirst.event?.id,'towel');
  assert.equal(crisisFirst.surge,null);
  tick(crisisFirst,5);
  assert.equal(crisisFirst.event?.id,'towel');
  assert.equal(crisisFirst.surge,null);
  assert.ok(crisisFirst.nextSurgeAt>crisisFirst.elapsed);
});
