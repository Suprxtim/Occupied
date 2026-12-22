import { createGame, PERSONALITIES, tick, stageOf, knock, negotiate, score, validVerdict, urgencyDisplay } from './game.js';
import { NEGOTIATION_TIMING } from './network.js';
import { GameAudio } from './audio.js';

const $ = id => document.getElementById(id);
const prefersReducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const STAGES = {
  showering: ['01 — SHOWER RUNNING', 'Running water', 'They are showering. Announce yourself, explain your urgency.'],
  getting_ready: ['02 — WATER STOPPED', 'Hair dryer humming', 'The shower stopped. Could they finish getting ready outside?'],
  scrolling: ['03 — STILL SCROLLING', 'Phone video playing', 'They are on their phone. That can happen outside.'],
};

const QUICK_SAY_DEFAULT = {
  urgent: '“Please, it’s an emergency!”',
  compromise: '“I’ll clean the bathroom. Deal?”',
  activity: '“Can you finish that outside?”',
};

let game = createGame();
let running = false;
let busy = false;
let emergency = 'pee';
let generation = 0;
let last = performance.now();
let shownStage = '';
let apiStatusMode = null; // 'ai' | 'scripted' | null

// Synthesized audio (starts muted unless user previously opted in).
const audio = new GameAudio();
try {
  audio.enabled = localStorage.getItem('occupied.sound') === 'on';
} catch {
  audio.enabled = false;
}
let audioBlocked = false;

let records = { best: 0, wins: 0, accidents: 0 };
try {
  const saved = JSON.parse(localStorage.getItem('occupied.records'));
  if (saved && Number.isFinite(saved.best)) records = { ...records, ...saved };
} catch {}

// --- Enhanced Web Audio SFX (zero external assets, reuses GameAudio context/master) ---
function audioReady() {
  return audio.enabled && audio.context?.state === 'running' && audio.master;
}

function playKnockSfx(strength) {
  if (!audioReady()) return;
  const ctx = audio.context;
  const hits = strength === 'loud' ? 3 : strength === 'normal' ? 2 : 1;
  const gap = strength === 'loud' ? 0.14 : 0.17;
  const baseFreq = strength === 'loud' ? 115 : strength === 'normal' ? 148 : 190;
  const endFreq = strength === 'loud' ? 42 : 68;
  const cutoff = strength === 'loud' ? 950 : strength === 'normal' ? 620 : 420;
  const noiseVol = strength === 'loud' ? 0.72 : strength === 'normal' ? 0.42 : 0.24;
  const thudVol = strength === 'loud' ? 0.42 : strength === 'normal' ? 0.24 : 0.14;

  for (let i = 0; i < hits; i++) {
    const at = ctx.currentTime + i * gap;

    // Filtered noise transient (knuckle impact on hollow door)
    if (audio.noise) {
      const src = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();
      src.buffer = audio.noise;
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(cutoff, at);
      filter.Q.value = strength === 'loud' ? 1.1 : 1.8;
      g.gain.setValueAtTime(noiseVol, at);
      g.gain.exponentialRampToValueAtTime(0.001, at + (strength === 'loud' ? 0.14 : 0.09));
      src.connect(filter);
      filter.connect(g);
      g.connect(audio.master);
      src.start(at);
      src.stop(at + 0.16);
      src.onended = () => {
        src.disconnect();
        filter.disconnect();
        g.disconnect();
      };
    }

    // Low pitch-envelope thud (door panel resonance)
    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = strength === 'loud' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(baseFreq, at);
    osc.frequency.exponentialRampToValueAtTime(endFreq, at + 0.1);
    og.gain.setValueAtTime(thudVol, at);
    og.gain.exponentialRampToValueAtTime(0.001, at + 0.12);
    osc.connect(og);
    og.connect(audio.master);
    osc.start(at);
    osc.stop(at + 0.13);
    osc.onended = () => {
      osc.disconnect();
      og.disconnect();
    };
  }
}

function playStageChime(stage) {
  if (!audioReady()) return;
  const ctx = audio.context;
  const notes = stage === 'getting_ready' ? [392, 523.25] : [523.25, 440, 349.23];
  notes.forEach((freq, i) => {
    const at = ctx.currentTime + i * 0.09;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, at);
    g.gain.setValueAtTime(0.001, at);
    g.gain.linearRampToValueAtTime(0.11, at + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.24);
    osc.connect(g);
    g.connect(audio.master);
    osc.start(at);
    osc.stop(at + 0.26);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
    };
  });
}

function playNegotiationSting(positive) {
  if (!audioReady()) return;
  const ctx = audio.context;
  const seq = positive
    ? [{ f: 440, d: 0.09 }, { f: 554.37, d: 0.09 }, { f: 659.25, d: 0.2 }]
    : [{ f: 247, d: 0.12 }, { f: 185, d: 0.22 }];
  let t = ctx.currentTime;
  for (const step of seq) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = positive ? 'triangle' : 'sawtooth';
    osc.frequency.setValueAtTime(step.f, t);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = positive ? 1800 : 700;
    g.gain.setValueAtTime(positive ? 0.14 : 0.08, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + step.d);
    osc.connect(filter);
    filter.connect(g);
    g.connect(audio.master);
    osc.start(t);
    osc.stop(t + step.d + 0.02);
    osc.onended = () => {
      osc.disconnect();
      filter.disconnect();
      g.disconnect();
    };
    t += step.d * 0.85;
  }
}

function playEndingSfx(won) {
  audio.stopScene();
  if (!audioReady()) return;
  const ctx = audio.context;
  if (won) {
    // Door creak + triumphant chime
    if (audio.noise) {
      const src = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();
      src.buffer = audio.noise;
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(320, ctx.currentTime);
      filter.frequency.linearRampToValueAtTime(640, ctx.currentTime + 0.28);
      filter.Q.value = 5;
      g.gain.setValueAtTime(0.08, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
      src.connect(filter);
      filter.connect(g);
      g.connect(audio.master);
      src.start();
      src.stop(ctx.currentTime + 0.32);
      src.onended = () => {
        src.disconnect();
        filter.disconnect();
        g.disconnect();
      };
    }
    [392, 493.88, 587.33, 783.99].forEach((freq, i) => {
      audio.tone(freq, 0.24, 0.15, 0.14 + i * 0.11);
    });
  } else {
    // Comedic sad trombone-ish descending slide
    const notes = [
      { f: 293.66, d: 0.22, slide: 280 },
      { f: 277.18, d: 0.22, slide: 264 },
      { f: 261.63, d: 0.24, slide: 248 },
      { f: 246.94, d: 0.62, slide: 185 },
    ];
    let t = ctx.currentTime;
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(n.f, t);
      osc.frequency.exponentialRampToValueAtTime(n.slide, t + n.d);
      filter.type = 'lowpass';
      filter.frequency.value = 620;
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.11, t + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, t + n.d);
      osc.connect(filter);
      filter.connect(g);
      g.connect(audio.master);
      osc.start(t);
      osc.stop(t + n.d + 0.02);
      osc.onended = () => {
        osc.disconnect();
        filter.disconnect();
        g.disconnect();
      };
      t += n.d + 0.02;
    }
  }
}

// --- UI Helpers ---
function soundLabel() {
  const active = audio.enabled && !audioBlocked;
  $('sound').textContent = active ? 'Mute sound' : 'Enable sound';
  $('sound').setAttribute('aria-pressed', String(active));
  $('sound').setAttribute('aria-label', active ? 'Mute game audio' : 'Enable game audio');
}

function setModeBadge(text, variant = '') {
  const badge = $('mode-badge');
  badge.textContent = text;
  badge.classList.remove('is-ai', 'is-fallback');
  if (variant) badge.classList.add(variant);
}

function applyStatusBadge() {
  if (apiStatusMode === 'ai') setModeBadge('AI READY', 'is-ai');
  else if (apiStatusMode === 'scripted') setModeBadge('SCRIPTED PRACTICE');
  else setModeBadge('READY TO PLAY');
}

function applyPersonalityVisuals(key) {
  const p = PERSONALITIES[key] || PERSONALITIES.distracted;
  $('personality-name').textContent = p.name;
  const note = p.doorNote || '';
  $('door-note').textContent = note;
  $('lobby-note').innerHTML = note
    ? `Sticky note on the door: <em>${escapeHtml(note)}</em>`
    : '';
  if (p.accent) {
    document.documentElement.style.setProperty('--door-accent', p.accent);
  }
}

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function speak(line) {
  $('speech').textContent = `“${line}”`;
}

function feedback(line, type = '') {
  $('feedback').textContent = line;
  $('feedback').className = `feedback ${type}`.trim();
}

function spawnToast(text, type = 'neutral', offsetIndex = 0) {
  const layer = $('toast-layer');
  if (!layer) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = text;
  el.style.top = `${36 + offsetIndex * 9}%`;
  layer.appendChild(el);
  const ttl = prefersReducedMotion() ? 1400 : 1700;
  setTimeout(() => el.remove(), ttl);
}

function clearToasts() {
  const layer = $('toast-layer');
  if (layer) layer.replaceChildren();
}

function renderTranscript() {
  const wrap = $('transcript');
  const list = $('transcript-list');
  const history = game.history || [];
  if (!running && history.length === 0) {
    wrap.hidden = true;
    list.replaceChildren();
    return;
  }
  const recent = history.slice(-6); // Last 3 exchanges (player + roommate)
  if (recent.length === 0) {
    wrap.hidden = true;
    list.replaceChildren();
    return;
  }
  wrap.hidden = false;
  const exchanges = Math.ceil(history.length / 2);
  $('transcript-count').textContent = `${exchanges} ${exchanges === 1 ? 'turn' : 'turns'}`;
  list.replaceChildren(
    ...recent.map(entry => {
      const li = document.createElement('li');
      const isRoommate = entry.role === 'roommate';
      li.className = isRoommate ? 'is-roommate' : 'is-player';
      const who = document.createElement('strong');
      who.textContent = isRoommate ? 'Rohan' : 'You';
      li.append(who, document.createTextNode(entry.text));
      return li;
    }),
  );
}

function activityPromptForStage(stage) {
  return stage === 'scrolling'
    ? 'I can hear your phone video in there. Can you scroll outside for two minutes?'
    : 'The shower stopped. Can you finish getting ready outside? I really need to go.';
}

function render() {
  const seconds = Math.max(0, Math.ceil(90 - game.elapsed));
  const clockText = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  $('time').textContent = clockText;
  $('mobile-time').textContent = clockText;
  $('mobile-hud').hidden = !running;
  $('mobile-patience').textContent = `Patience ${game.patience}`;

  const display = typeof urgencyDisplay === 'function'
    ? urgencyDisplay(game)
    : { percent: Math.min(100, Math.floor(game.elapsed / 90 * 100)), cramping: game.emergency === 'poop' && game.elapsed > 50 };
  const urgency = Math.max(0, Math.min(100, Math.round(display.percent)));
  const cramping = Boolean(display.cramping);

  $('urgency-value').textContent = `${urgency}%`;
  $('urgency-label').textContent = cramping ? 'Urgency (cramping!)' : 'Urgency';
  $('urgency-fill').style.width = `${urgency}%`;
  $('urgency-fill').parentElement.setAttribute('aria-valuenow', String(urgency));

  $('patience-value').textContent = String(game.patience);
  $('patience-fill').style.width = `${game.patience}%`;
  $('patience-fill').classList.toggle('low', game.patience <= 25);
  $('patience-fill').parentElement.setAttribute('aria-valuenow', String(game.patience));
  $('patience-label').textContent = game.patience > 45
    ? 'Rohan: calm'
    : game.patience > 15
      ? 'Rohan: irritated'
      : 'Rohan: furious';

  $('messages-left').textContent = `${game.messages} left`;
  $('mission').hidden = !running;

  const stage = stageOf(game);
  const [label, cue, hint] = STAGES[stage];
  $('scene').dataset.stage = stage;
  document.documentElement.style.setProperty('--clock-angle', `${(game.elapsed / 90) * 360}deg`);

  audio.setScene(stage, running && !busy && !document.hidden && game.status === 'playing');
  $('mobile-stage').textContent = busy ? 'LISTENING · PAUSED' : label.slice(5);
  $('stage-label').textContent = label;
  $('cue-text').textContent = cue;
  $('stage-hint').textContent = hint;

  $('exit-fill').style.width = `${Math.min(100, Math.max(0, (105 - game.remaining) / 105 * 100))}%`;
  $('exit-label').textContent = game.saved
    ? `Rohan is hurrying (${game.saved}s saved so far).`
    : 'Rohan is taking his time. Give him a reason to hurry.';

  if (!game.heard) {
    $('action-prompt').textContent = 'First: knock so he knows you’re here.';
  } else if (game.messages === 0) {
    $('action-prompt').textContent = 'Now hold on. He’s on his way.';
  } else if (stage === 'showering') {
    $('action-prompt').textContent = game.approaches.includes('urgent')
      ? (game.approaches.includes('compromise') ? 'Listen for the shower to stop.' : 'Offer a deal, or listen for the shower to stop.')
      : 'Tell him it’s urgent, or offer a deal.';
  } else if (stage === 'getting_ready') {
    $('action-prompt').textContent = 'Water stopped! Ask him to finish outside.';
  } else {
    $('action-prompt').textContent = 'He’s watching videos. Ask him to scroll outside.';
  }

  if (running && shownStage && stage !== shownStage && game.status === 'playing') {
    feedback(hint);
    spawnToast(stage === 'getting_ready' ? 'Shower stopped!' : 'Phone video started!', 'warn');
    playStageChime(stage);
  }
  shownStage = stage;

  $('scene').classList.toggle('paused', busy);
  $('scene').classList.toggle('critical', urgency > 70);
  $('door').classList.toggle('door-almost', running && game.remaining <= 15 && game.status === 'playing');
  $('player').classList.toggle('desperate', running && urgency > 55 && game.status === 'playing');
  $('player').classList.toggle('cramping', running && cramping && game.status === 'playing');
  $('pause-banner').hidden = !busy;

  const cooldown = Math.max(0, Math.ceil(5 - (game.elapsed - game.lastKnock)));
  $('knock-cooldown').textContent = cooldown ? `Wait ${cooldown}s` : '5s between knocks';
  document.querySelectorAll('[data-knock]').forEach(b => {
    b.disabled = !running || busy || game.status !== 'playing' || cooldown > 0;
  });

  $('message').disabled = !running || busy || !game.heard || game.messages <= 0 || game.requests >= 5 || game.status !== 'playing';
  document.querySelectorAll('[data-say]').forEach(b => {
    const type = b.dataset.say;
    const used = game.approaches.includes(type);
    b.disabled = $('message').disabled || used;
    b.hidden = type === 'activity' && stage === 'showering';
    b.classList.toggle('used', used);
    const labelSpan = b.querySelector('span');
    if (labelSpan) {
      if (type === 'activity') {
        labelSpan.textContent = stage === 'scrolling'
          ? '“Can you scroll outside for two minutes?”'
          : '“Can you finish getting ready outside?”';
      } else {
        labelSpan.textContent = QUICK_SAY_DEFAULT[type];
      }
    }
  });

  $('send').disabled = $('message').disabled || !$('message').value.trim();
  const sendLabel = $('send').querySelector('span');
  if (sendLabel) sendLabel.textContent = busy ? 'Listening…' : 'Say it';

  $('record').textContent = `LOCAL BEST: ${records.best || '—'}  /  ${records.wins} WINS`;
  renderTranscript();
}

function start() {
  audio.unlock().then(ok => {
    audioBlocked = audio.enabled && !ok;
    soundLabel();
    render();
  });
  generation++;
  busy = false;
  running = true;
  document.body.classList.remove('is-lobby');
  document.body.classList.add('is-playing');
  game = createGame(emergency, $('personality').value);
  last = performance.now();
  shownStage = '';
  clearToasts();

  $('lobby').hidden = true;
  $('restart').hidden = false;
  $('custom-speech').open = false;
  $('door').classList.remove('open', 'door-almost');
  $('player').classList.remove('accident', 'desperate', 'cramping');
  $('scene-status').innerHTML = '<i></i> OCCUPIED';
  $('door-tag').textContent = 'IN USE';
  applyPersonalityVisuals(game.personality);

  const emergencyEl = $('emergency-label');
  emergencyEl.textContent = emergency === 'pee' ? 'SMALL EMERGENCY' : 'BIG EMERGENCY';
  emergencyEl.classList.toggle('is-big', emergency === 'poop');

  $('message').value = '';
  $('char-count').textContent = '0 / 140';
  applyStatusBadge();
  speak(PERSONALITIES[game.personality].line);
  feedback('Rohan doesn’t know you’re waiting. Knock first.');
  render();
  $('mission').scrollIntoView({
    block: 'start',
    behavior: prefersReducedMotion() ? 'instant' : 'smooth',
  });
}

function backToLobby() {
  generation++;
  running = false;
  busy = false;
  const selectedPersonality = $('personality').value;
  game = createGame(emergency, selectedPersonality);
  shownStage = '';
  clearToasts();

  document.body.classList.remove('is-playing');
  document.body.classList.add('is-lobby');
  $('lobby').hidden = false;
  $('restart').hidden = true;
  $('custom-speech').open = false;
  $('door').classList.remove('open', 'door-almost');
  $('player').classList.remove('accident', 'desperate', 'cramping');
  $('scene-status').innerHTML = '<i></i> OCCUPIED';
  $('door-tag').textContent = 'IN USE';
  $('message').value = '';
  $('char-count').textContent = '0 / 140';
  applyPersonalityVisuals(selectedPersonality);
  applyStatusBadge();
  speak(PERSONALITIES[selectedPersonality].line);
  feedback('Knock first. Then choose what to say.');
  render();
  $('start').focus();
}

function end() {
  if (!running || game.status === 'playing') return;
  running = false;
  const won = game.status === 'won';
  if (won) {
    records.wins++;
    records.best = Math.max(records.best, score(game));
    $('door').classList.remove('door-almost');
    $('door').classList.add('open');
    $('door-tag').textContent = 'FINALLY';
    $('scene-status').textContent = 'VACANT. FINALLY.';
    speak('Bathroom’s free. What’s the rush?');
  } else {
    records.accidents++;
    $('player').classList.remove('desperate', 'cramping');
    $('player').classList.add('accident');
    speak('Bathroom’s free. …Oh.');
  }
  try {
    localStorage.setItem('occupied.records', JSON.stringify(records));
  } catch {}

  $('result-stamp').textContent = won ? 'JUST IN TIME.' : 'OH, NO.';
  $('result-stamp').classList.toggle('win', won);
  $('result-eyebrow').textContent = won ? 'A SMALL VICTORY FOR HUMANITY' : 'A VERY PERSONAL DISASTER';
  $('result-title').textContent = won
    ? (game.patience > 40 ? 'Made it. Friendship intact.' : 'Made it. Group chat ruined.')
    : (game.emergency === 'pee' ? 'You pissed yourself.' : 'You shat yourself.');
  $('result-line').textContent = won
    ? 'You slip through the door. Some things are worth negotiating for.'
    : 'The door finally opens. “Bathroom’s free.”';
  $('result-time').textContent = `${Math.floor(game.elapsed)}s`;
  $('result-patience').textContent = `${game.patience}%`;
  $('result-score').textContent = String(score(game));
  $('result-tip').textContent = won
    ? 'New emergency. Different roommate. Same very human problem.'
    : game.saved === 0
      ? 'Waiting alone loses. Explain your urgency, then use the activity clues to make a different argument.'
      : game.angry
        ? 'The loud approach bought seconds and cost goodwill. An angry roommate adds a delay.'
        : 'Try a different approach: explain your urgency, make a deal, or ask them to finish outside.';

  render();
  playEndingSfx(won);
  $('result').showModal();
}

// --- Event Listeners ---
document.querySelectorAll('[data-emergency]').forEach(b => {
  b.addEventListener('click', () => {
    emergency = b.dataset.emergency;
    document.querySelectorAll('[data-emergency]').forEach(x => {
      const selected = x === b;
      x.classList.toggle('selected', selected);
      x.setAttribute('aria-pressed', String(selected));
    });
  });
});

$('personality').addEventListener('change', () => {
  const key = $('personality').value;
  applyPersonalityVisuals(key);
  if (!running) speak(PERSONALITIES[key].line);
});

$('shuffle-personality').addEventListener('click', () => {
  const keys = Object.keys(PERSONALITIES);
  const current = $('personality').value;
  const others = keys.filter(k => k !== current);
  const next = others[Math.floor(Math.random() * others.length)] || current;
  $('personality').value = next;
  applyPersonalityVisuals(next);
  if (!running) speak(PERSONALITIES[next].line);
});

$('start').addEventListener('click', start);
$('restart').addEventListener('click', backToLobby);
$('again').addEventListener('click', () => {
  $('result').close();
  start();
});
$('close-result').addEventListener('click', () => {
  $('result').close();
  backToLobby();
});
$('result').addEventListener('cancel', () => backToLobby());

document.querySelectorAll('[data-knock]').forEach(b => {
  b.addEventListener('click', () => {
    if (!running || busy) return;
    const strength = b.dataset.knock;
    const result = knock(game, strength);
    if (result.line) speak(result.line);
    if (result.ok) {
      playKnockSfx(strength);
      $('scene').classList.remove('knocking');
      void $('scene').offsetWidth;
      $('scene').classList.add('knocking');

      let toastIdx = 0;
      if (result.saved > 0) {
        spawnToast(`-${result.saved}s saved!`, 'good', toastIdx++);
      }
      if (result.cost > 0) {
        spawnToast(`-${result.cost} patience`, strength === 'loud' ? 'bad' : 'warn', toastIdx++);
      }
      if (result.angryTriggered) {
        spawnToast('+10s ANGER DELAY!', 'bad', toastIdx++);
      }

      if (result.loudLimitReached) {
        feedback(
          result.angryTriggered
            ? 'Too late — banging won’t save more time. Now he’s furious (+10s delay)!'
            : 'Too late — banging won’t save more time.',
          'negative',
        );
      } else if (result.angryTriggered) {
        feedback(
          result.saved > 0
            ? `Saved ${result.saved}s, but he snapped! +10s anger delay.`
            : 'He snapped! Patience hit zero (+10s anger delay).',
          'negative',
        );
      } else if (strength === 'loud') {
        feedback(
          result.saved > 0
            ? `BANG! Saved ${result.saved}s, cost ${result.cost} patience${result.repeated ? ' (repeated knock penalty)' : ''}.`
            : `Loud knock cost ${result.cost} patience.`,
          'negative',
        );
      } else if (result.repeated) {
        feedback(`He heard you again — repeated knock cost ${result.cost} patience.`, 'negative');
      } else {
        feedback(`He heard you (-${result.cost} patience). Choose what to say below.`);
      }
    }
    render();
    end();
  });
});

$('sound').addEventListener('click', async () => {
  const enable = !audio.enabled || audioBlocked;
  const ok = await audio.setEnabled(enable);
  audioBlocked = enable && !ok;
  try {
    localStorage.setItem('occupied.sound', enable ? 'on' : 'off');
  } catch {}
  soundLabel();
  render();
  if (ok) audio.tone(440, 0.14, 0.12);
});

$('message').addEventListener('input', () => {
  $('char-count').textContent = `${$('message').value.length} / 140`;
  render();
});

$('message').addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    if (!$('send').disabled) $('negotiation-form').requestSubmit();
  }
});

document.querySelectorAll('[data-say]').forEach(b => {
  b.addEventListener('click', () => {
    if (b.disabled || b.hidden) return;
    const stage = stageOf(game);
    const lines = {
      urgent: `Please hurry! I desperately need to ${game.emergency === 'pee' ? 'pee' : 'poop'}.`,
      compromise: 'I will clean the bathroom tonight if you let me in now. Deal?',
      activity: activityPromptForStage(stage),
    };
    $('message').value = lines[b.dataset.say];
    $('char-count').textContent = `${$('message').value.length} / 140`;
    render();
    $('negotiation-form').requestSubmit();
  });
});

$('negotiation-form').addEventListener('submit', async e => {
  e.preventDefault();
  const message = $('message').value.trim();
  if (!message || !running || busy || game.messages <= 0 || game.requests >= 5) return;

  const round = generation;
  busy = true;
  game.messages--;
  game.requests++;
  render();

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), NEGOTIATION_TIMING.clientDeadlineMs);
  const slowNotice = setTimeout(() => {
    if (round === generation && busy) {
      $('pause-banner').textContent = 'Your roommate is replying… urgency and patience are paused.';
      feedback('Still listening. No game time is passing.');
    }
  }, NEGOTIATION_TIMING.slowNoticeMs);

  try {
    const response = await fetch('/api/negotiate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        message,
        stage: stageOf(game),
        personality: game.personality,
        urgency: game.elapsed / 90 * 100,
        patience: game.patience,
        history: game.history,
      }),
    });
    if (!response.ok) {
      throw new Error(
        response.status === 429
          ? 'Too many requests. Wait a minute before trying again.'
          : 'The roommate could not hear you. Try again.',
      );
    }
    const verdict = await response.json();
    if (round !== generation || !running) return;
    if (!validVerdict(verdict)) throw new Error('The roommate could not hear you. Try again.');
    if (verdict.mode === 'unavailable') {
      throw new Error('Gemini could not finish this reply. Message restored; no game penalty.');
    }

    const result = negotiate(game, verdict);
    game.history.push({ role: 'player', text: message }, { role: 'roommate', text: verdict.reply });
    speak(verdict.reply);
    feedback(result.note || (result.saved ? `${result.saved} seconds saved.` : 'No change.'), result.saved > 0 ? 'positive' : 'negative');

    let toastIdx = 0;
    if (result.saved > 0) {
      spawnToast(result.bonus ? `Bonus! -${result.saved}s saved!` : `-${result.saved}s saved!`, 'good', toastIdx++);
    } else if (verdict.approach === 'activity' && stageOf(game) === 'showering') {
      spawnToast('Shower still running', 'warn', toastIdx++);
    }
    if (result.patienceDelta < 0) {
      spawnToast(`${result.patienceDelta} patience`, 'bad', toastIdx++);
    }
    if (result.angryTriggered) {
      spawnToast('+10s ANGER DELAY!', 'bad', toastIdx++);
    }

    if (verdict.mode === 'ai') setModeBadge('AI ROOMMATE', 'is-ai');
    else setModeBadge('SCRIPTED PRACTICE');

    $('message').value = '';
    $('char-count').textContent = '0 / 140';
    playNegotiationSting(result.saved > 0);
  } catch (error) {
    if (round !== generation || !running) return;
    game.messages++;
    speak('One second! I couldn’t hear you over the fan.');
    setModeBadge('CONNECTION FALLBACK', 'is-fallback');
    feedback(
      game.requests >= 5
        ? 'Connection retry limit reached. Finish with knocks, or start a new round.'
        : error.name === 'AbortError'
          ? 'Response timed out. Message restored; no game penalty.'
          : error.message,
      'negative',
    );
    playNegotiationSting(false);
  } finally {
    clearTimeout(timeout);
    clearTimeout(slowNotice);
    if (round === generation) {
      busy = false;
      $('pause-banner').textContent = 'Listening… the entire round is paused.';
      last = performance.now();
      render();
      end();
    }
  }
});

// Keyboard shortcuts during active play
document.addEventListener('keydown', e => {
  if (!running || busy || game.status !== 'playing' || $('result').open) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const tag = e.target?.tagName;
  if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') return;

  const key = e.key.toLowerCase();
  const knockMap = { k: 'gentle', n: 'normal', b: 'loud' };
  if (knockMap[key]) {
    const btn = document.querySelector(`[data-knock="${knockMap[key]}"]`);
    if (btn && !btn.disabled) {
      e.preventDefault();
      btn.click();
    }
    return;
  }

  const sayMap = { 1: 'urgent', 2: 'compromise', 3: 'activity' };
  if (sayMap[key]) {
    const btn = document.querySelector(`[data-say="${sayMap[key]}"]`);
    if (btn && !btn.hidden && !btn.disabled) {
      e.preventDefault();
      btn.click();
    }
  }
});

document.addEventListener('visibilitychange', () => {
  last = performance.now();
  render();
});

async function checkApiStatus() {
  try {
    const res = await fetch('/api/status', { headers: { Accept: 'application/json' } });
    if (!res.ok) return;
    const data = await res.json();
    if (data && (data.mode === 'ai' || data.mode === 'scripted')) {
      apiStatusMode = data.mode;
      if ($('mode-badge').textContent === 'CHECKING MODE' || $('mode-badge').textContent === 'READY TO PLAY') {
        applyStatusBadge();
      }
    }
  } catch {
    // Fail silently if /api/status is unavailable.
  }
}

function frame(now) {
  const dt = Math.min(0.25, Math.max(0, (now - last) / 1000));
  last = now;
  if (running && !busy && !document.hidden) {
    tick(game, dt);
    render();
    end();
  }
  requestAnimationFrame(frame);
}

// Initial boot
applyPersonalityVisuals(game.personality);
speak(PERSONALITIES[game.personality].line);
soundLabel();
render();
checkApiStatus();
requestAnimationFrame(frame);
