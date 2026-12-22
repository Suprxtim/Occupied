import { createGame, PERSONALITIES, tick, stageOf, knock, negotiate, score, validVerdict } from './game.js';
import { NEGOTIATION_TIMING } from './network.js';
const $ = id => document.getElementById(id);
document.querySelector('.heading').after($('lobby'));
document.body.classList.add('is-lobby');
let game = createGame(), running = false, busy = false, emergency = 'pee', generation = 0, last = performance.now(), shownStage = '', sound = false, audio;
let records = { best: 0, wins: 0, accidents: 0 };
try { const r = JSON.parse(localStorage.getItem('occupied.records')); if (r && Number.isFinite(r.best)) records = { ...records, ...r }; } catch {}
const stages = {
  showering: ['01 — SHOWER RUNNING','Running water','They are showering. Announce yourself, explain your urgency.'],
  getting_ready: ['02 — WATER STOPPED','Hair dryer humming','The shower stopped. Could they finish getting ready outside?'],
  scrolling: ['03 — STILL SCROLLING','Phone video playing','They are on their phone. That can happen outside.'],
};
function speak(line) { $('speech').textContent = `“${line}”`; }
function feedback(line, type = '') { $('feedback').textContent = line; $('feedback').className = `feedback ${type}`; }
function beep(freq = 240, duration = .08) {
  if (!sound) return;
  try { audio ||= new AudioContext(); audio.resume(); const o = audio.createOscillator(), gain = audio.createGain(); o.connect(gain); gain.connect(audio.destination); o.frequency.value = freq; gain.gain.setValueAtTime(.035,audio.currentTime); gain.gain.exponentialRampToValueAtTime(.001,audio.currentTime+duration); o.start(); o.stop(audio.currentTime+duration); } catch {}
}
function render() {
  const seconds = Math.max(0,Math.ceil(90-game.elapsed));
  $('time').textContent = `${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
  $('mobile-time').textContent = $('time').textContent;
  $('mobile-hud').hidden = !running;
  $('mobile-patience').textContent = `Patience ${game.patience}`;
  const urgency = Math.min(100, Math.floor(game.elapsed / 90 * 100));
  $('urgency-value').textContent = urgency + '%'; $('urgency-fill').style.width = urgency + '%';
  $('urgency-fill').parentElement.setAttribute('aria-valuenow',urgency);
  $('patience-value').textContent = game.patience; $('patience-fill').style.width = game.patience + '%';
  document.querySelector('.patience-row > span').textContent = game.patience > 45 ? 'Rohan: calm' : game.patience > 15 ? 'Rohan: irritated' : 'Rohan: furious';
  $('patience-fill').parentElement.setAttribute('aria-valuenow',game.patience);
  $('messages-left').textContent = `${game.messages} left`;
  $('mission').hidden = !running;
  const stage = stageOf(game), [label,cue,hint] = stages[stage];
  $('mobile-stage').textContent = busy ? 'LISTENING · PAUSED' : label.slice(5);
  $('stage-label').textContent = label; $('cue-text').textContent = cue; $('stage-hint').textContent = hint;
  $('exit-fill').style.width = `${Math.min(100,Math.max(0,(105-game.remaining)/105*100))}%`;
  $('exit-label').textContent = game.saved ? 'Rohan is getting closer to leaving.' : 'Rohan is taking his time. Give him a reason to hurry.';
  $('action-prompt').textContent = !game.heard ? 'First: knock so he knows you’re here.' : game.messages === 0 ? 'Now hold on. He’s on his way.' : stage === 'showering' ? 'Tell him it’s urgent, or offer a deal.' : stage === 'getting_ready' ? 'Water stopped! Ask him to finish outside.' : 'He’s watching videos. Ask him to leave.';
  if (game.heard && stage === 'showering' && game.approaches.includes('urgent')) $('action-prompt').textContent = game.approaches.includes('compromise') ? 'Listen for the shower to stop.' : 'Offer a deal, or listen for the shower to stop.';
  if (running && shownStage && stage !== shownStage && game.status === 'playing') { feedback(hint); beep(470,.15); }
  shownStage = stage;
  $('scene').classList.toggle('paused',busy); $('scene').classList.toggle('critical',urgency > 70);
  $('player').classList.toggle('desperate',running && urgency > 55 && game.status === 'playing');
  $('pause-banner').hidden = !busy;
  const cooldown = Math.max(0,Math.ceil(5 - (game.elapsed-game.lastKnock)));
  $('knock-cooldown').textContent = cooldown ? `Wait ${cooldown}s` : 'Knock, don’t demolish.';
  document.querySelectorAll('[data-knock]').forEach(b => { b.disabled = !running || busy || game.status !== 'playing' || cooldown > 0; });
  $('message').disabled = !running || busy || !game.heard || game.messages <= 0 || game.requests >= 5 || game.status !== 'playing';
  document.querySelectorAll('[data-say]').forEach(b => {
    const used = game.approaches.includes(b.dataset.say);
    b.disabled = $('message').disabled || used;
    b.hidden = b.dataset.say === 'activity' && stage === 'showering';
    b.classList.toggle('used',used);
  });
  $('send').disabled = $('message').disabled || !$('message').value.trim();
  $('send').firstChild.textContent = busy ? 'Listening… ' : 'Say it ';
  $('record').textContent = `LOCAL BEST: ${records.best || '—'}  /  ${records.wins} WINS`;
}
function start() {
  generation++; busy = false; running = true;
  document.body.classList.remove('is-lobby'); document.body.classList.add('is-playing');
  game = createGame(emergency,$('personality').value); last = performance.now(); shownStage = '';
  $('lobby').hidden = true; $('restart').hidden = false;
  $('door').classList.remove('open'); $('player').classList.remove('accident');
  $('scene-status').innerHTML = '<i></i> OCCUPIED'; $('door-tag').textContent = 'IN USE';
  $('personality-name').textContent = PERSONALITIES[game.personality].name;
  $('emergency-label').textContent = emergency === 'pee' ? 'SMALL EMERGENCY' : 'BIG EMERGENCY';
  $('message').value = ''; $('char-count').textContent = '0 / 140';
  $('mode-badge').textContent = 'READY TO NEGOTIATE';
  speak(PERSONALITIES[game.personality].line);
  feedback('Rohan doesn’t know you’re waiting. Knock first.');
  render();
  const target = $('mission');
  target.scrollIntoView({ block: 'start',behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
}
function end() {
  if (!running || game.status === 'playing') return;
  running = false; const won = game.status === 'won';
  if (won) { records.wins++; records.best = Math.max(records.best, score(game)); $('door').classList.add('open'); $('door-tag').textContent = 'FINALLY'; $('scene-status').textContent = 'VACANT. FINALLY.'; speak('Bathroom’s free. What’s the rush?'); beep(600,.2); }
  else { records.accidents++; $('player').classList.add('accident'); speak('Bathroom’s free. …Oh.'); beep(100,.3); }
  try { localStorage.setItem('occupied.records',JSON.stringify(records)); } catch {}
  $('result-stamp').textContent = won ? 'JUST IN TIME.' : 'OH, NO.'; $('result-stamp').classList.toggle('win',won);
  $('result-eyebrow').textContent = won ? 'A SMALL VICTORY FOR HUMANITY' : 'A VERY PERSONAL DISASTER';
  $('result-title').textContent = won ? game.patience > 40 ? 'Made it. Friendship intact.' : 'Made it. Group chat ruined.' : game.emergency === 'pee' ? 'You pissed yourself.' : 'You shat yourself.';
  $('result-line').textContent = won ? 'You slip through the door. Some things are worth negotiating for.' : 'The door finally opens. “Bathroom’s free.”';
  $('result-time').textContent = `${Math.floor(game.elapsed)}s`; $('result-patience').textContent = `${game.patience}%`; $('result-score').textContent = score(game);
  $('result-tip').textContent = won ? 'New emergency. Different roommate. Same very human problem.' : game.saved === 0 ? 'Waiting alone loses. Explain your urgency, then use the activity clues to make a different argument.' : game.angry ? 'The loud approach bought seconds and cost goodwill. An angry roommate adds a delay.' : 'Try a different approach: explain your urgency, make a deal, or ask them to finish outside.';
  render(); $('result').showModal();
}
document.querySelectorAll('[data-emergency]').forEach(b => b.addEventListener('click',() => { emergency = b.dataset.emergency; document.querySelectorAll('[data-emergency]').forEach(x => { const selected = x === b; x.classList.toggle('selected',selected); x.setAttribute('aria-pressed',String(selected)); }); }));
$('start').addEventListener('click',start);
$('restart').addEventListener('click',() => { generation++; running = false; busy = false; backToLobby(); });
$('again').addEventListener('click',() => { $('result').close(); start(); });
function backToLobby() { document.body.classList.remove('is-playing'); document.body.classList.add('is-lobby'); $('lobby').hidden = false; $('restart').hidden = true; render(); $('start').focus(); }
$('close-result').addEventListener('click',() => { $('result').close(); backToLobby(); });
$('result').addEventListener('cancel',() => { backToLobby(); });
document.querySelectorAll('[data-knock]').forEach(b => b.addEventListener('click',() => {
  if (!running || busy) return;
  const result = knock(game,b.dataset.knock);
  if (result.line) speak(result.line);
  if (result.ok) { beep(b.dataset.knock === 'loud' ? 95 : 180); $('scene').classList.remove('knocking'); void $('scene').offsetWidth; $('scene').classList.add('knocking'); feedback(b.dataset.knock === 'loud' ? 'He heard that. Faster, but angrier.' : 'He heard you. Choose what to say below.'); }
  render(); end();
}));
$('sound').addEventListener('click',() => { sound = !sound; $('sound').textContent = sound ? 'Sound on' : 'Sound off'; $('sound').setAttribute('aria-pressed',String(sound)); beep(); });
$('message').addEventListener('input',() => { $('char-count').textContent = `${$('message').value.length} / 140`; render(); });
document.querySelectorAll('[data-say]').forEach(b => b.addEventListener('click',() => {
  if (b.disabled) return;
  const lines = {urgent: `Please hurry! I desperately need to ${game.emergency === 'pee' ? 'pee' : 'poop'}.`, compromise: 'I will clean the bathroom tonight if you let me in now. Deal?', activity: 'The shower stopped. Can you finish getting ready or watching videos outside? I really need to go.'};
  $('message').value = lines[b.dataset.say]; render(); $('negotiation-form').requestSubmit();
}));
$('negotiation-form').addEventListener('submit',async e => {
  e.preventDefault(); const message = $('message').value.trim();
  if (!message || !running || busy || game.messages <= 0 || game.requests >= 5) return;
  const round = generation; busy = true; game.messages--; game.requests++; render();
  const controller = new AbortController(), timeout = setTimeout(() => controller.abort(),NEGOTIATION_TIMING.clientDeadlineMs);
  const slowNotice = setTimeout(() => {
    if (round === generation && busy) {
      $('pause-banner').textContent = 'Your roommate is replying… urgency and patience are paused.';
      feedback('Still listening. No game time is passing.');
    }
  },NEGOTIATION_TIMING.slowNoticeMs);
  try {
    const response = await fetch('/api/negotiate',{ method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,body:JSON.stringify({ message,stage:stageOf(game),personality:game.personality,urgency:game.elapsed/90*100,patience:game.patience,history:game.history }) });
    if (!response.ok) throw new Error(response.status === 429 ? 'Too many requests. Wait a minute before trying again.' : 'The roommate could not hear you. Try again.');
    const verdict = await response.json();
    if (round !== generation || !running) return;
    if (!validVerdict(verdict)) throw new Error('The roommate could not hear you. Try again.');
    if (verdict.mode === 'unavailable') throw new Error('Gemini could not finish this reply. Message restored; no game penalty.');
    const result = negotiate(game,verdict);
    game.history.push({role:'player',text:message},{role:'roommate',text:verdict.reply});
    speak(verdict.reply); feedback(result.saved ? `He’s hurrying! The door opens ${result.saved}s sooner.` : 'That didn’t help. Try a different approach.',result.saved ? 'positive' : 'negative');
    $('mode-badge').textContent = verdict.mode === 'ai' ? 'AI ROOMMATE' : 'SCRIPTED PRACTICE';
    $('message').value = ''; $('char-count').textContent = '0 / 140'; beep(result.saved ? 520 : 160);
  } catch (error) {
    if (round !== generation || !running) return;
    game.messages++; speak('One second! I couldn’t hear you over the fan.');
    $('mode-badge').textContent = 'CONNECTION FALLBACK';
    feedback(game.requests >= 5 ? 'Connection retry limit reached. Finish with knocks, or start a new round.' : error.name === 'AbortError' ? 'Response timed out. Message restored; no game penalty.' : error.message,'negative');
  } finally {
    clearTimeout(timeout);
    clearTimeout(slowNotice);
    if (round === generation) { busy = false; $('pause-banner').textContent = 'Listening… the entire round is paused.'; last = performance.now(); render(); end(); }
  }
});
document.addEventListener('visibilitychange',() => { last = performance.now(); });
function frame(now) {
  const dt = (now-last)/1000; last = now;
  if (running && !busy && !document.hidden) { tick(game,dt); render(); end(); }
  requestAnimationFrame(frame);
}
speak(PERSONALITIES[game.personality].line);
render(); requestAnimationFrame(frame);
