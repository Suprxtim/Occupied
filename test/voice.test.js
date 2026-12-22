import test from 'node:test';
import assert from 'node:assert/strict';
import { RohanVoice } from '../public/voice.js';
function setup() {
  const spoken=[], changes=[];let canceled=0, unavailable=0;
  const synth={getVoices:()=>[{name:'Remote',lang:'en-IN',localService:false},{name:'Microsoft David',lang:'en-US',localService:true}],cancel:()=>canceled++,speak:u=>spoken.push(u)};
  const voice=new RohanVoice({synth,Utterance:class{constructor(text){this.text=text;}},onSpeaking:x=>changes.push(x),onUnavailable:()=>unavailable++});
  return {voice,spoken,changes,get canceled(){return canceled;},get unavailable(){return unavailable;}};
}
test('Rohan speaks the exact reply using a local English voice',()=>{
  const s=setup();s.voice.say('Fine, I will hurry.');
  const u=s.spoken[0];assert.equal(u.text,'Fine, I will hurry.');assert.equal(u.voice.name,'Microsoft David');
  u.onstart();assert.equal(s.changes.at(-1),true);u.onend();assert.equal(s.changes.at(-1),false);s.voice.stop();
});
test('new replies replace old speech, and old callbacks cannot unduck a new reply',()=>{
  const s=setup();s.voice.say('Old');const old=s.spoken[0];s.voice.say('New');const current=s.spoken[1];current.onstart();
  old.onend();assert.equal(s.changes.at(-1),true);assert.equal(s.canceled,2);current.onend();s.voice.stop();
});
test('muting or leaving stops speech without queueing another utterance',()=>{
  const s=setup();s.voice.say('Hello');s.voice.say('Muted',false);assert.equal(s.spoken.length,1);assert.equal(s.changes.at(-1),false);s.voice.stop();
});
test('speech failures preserve caption fallback and release audio ducking',()=>{
  const s=setup();s.voice.say('Hello');s.spoken[0].onstart();s.spoken[0].onerror({error:'synthesis-unavailable'});
  assert.equal(s.unavailable,1);assert.equal(s.changes.at(-1),false);s.voice.stop();
});
test('unsupported speech APIs fail gracefully',()=>{
  let failed=false;const voice=new RohanVoice({synth:null,Utterance:null,onUnavailable:()=>failed=true});voice.say('Hello');assert.equal(failed,true);voice.stop();
});
