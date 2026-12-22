import {
  CONSEQUENCES, activeOpening, takeOpening, nextConsequence, rivalrySnapshot,
  ROUND_LIMIT,
  MAX_ROUND,
  PROP_BUDGET,
  OCCUPANT_BASE,
  KNOCK_COOLDOWN,
  HALLWAY_PROPS,
  createGame,
  PERSONALITIES,
  MEME_PROMPTS,
  tick,
  stageOf,
  knock,
  negotiate,
  quickVerdict,
  score,
  rankOf,
  validVerdict,
  urgencyDisplay,
  setHolding,
  drainEvents,
  useProp,
  resolveEvent,
  listenAtDoor,
  nicknameOf,
  pickFallbackScenario,
  validScenario,
  validRoast,
} from './game.js';
import { NEGOTIATION_TIMING } from './network.js';
import { GameAudio } from './audio.js';
import { RohanVoice } from './voice.js';

const $ = id => document.getElementById(id);
let rematchSetup = null;
function memoryKey(name, habit) { return `occupied.rivalry.${JSON.stringify([name, habit])}`; }
function readMemory(name, habit) {
  try { const value = localStorage.getItem(memoryKey(name, habit)); return Object.hasOwn(CONSEQUENCES, value) ? value : null; } catch { return null; }
}
function renderRivalry() {
  const opening = activeOpening(game);
  const button = $('opening-action');
  button.hidden = !opening;
  button.disabled = busy || !running;
  if (opening) button.textContent = `${opening.label}  · −4s${opening.cost ? ' / −6 patience' : ''} · ${Math.ceil(opening.expires - game.elapsed)}s`;
  const banner = $('rivalry-memory');
  banner.hidden = !game.consequence;
  banner.textContent = CONSEQUENCES[game.consequence] || '';
  $('scene').dataset.opening = opening?.id || '';
  $('trick-effect').hidden = !opening;
  $('trick-effect').textContent = opening?.effect || '';
}
const prefersReducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const STAGES = {
  showering: ['01 — SHOWER RUNNING', 'Running water', 'The cold valve can hurry his shower.'],
  getting_ready: ['02 — SHOWER STOPPED', 'Dryer hum', 'He can finish outside. Or try the doorbell.'],
  scrolling: ['03 — JUST SCROLLING', 'Phone video playing', 'He is done. Ask him out—or cut the Wi-Fi.'],
};

const QUICK_SAY_DEFAULT = {
  urgent: '“Please, it’s an emergency!”',
  compromise: '“I’ll clean the bathroom. Deal?”',
  activity: '“Can you finish that outside?”',
};

const VIBE_LABELS = {
  laughing: '🤣 LAUGHING',
  guilt_tripped: '🫠 GUILT-TRIPPED',
  deal: '🤝 DEAL',
  sus: '🤨 SUS',
  unimpressed: '😐 UNIMPRESSED',
  panicked: '😱 PANICKED',
  annoyed: '😠 ANNOYED',
};

const PROP_ORDER = ['valve', 'bell', 'router'];
const DEFAULT_PROPS = {
  valve: { id: 'valve', label: 'Cold Valve', icon: '🥶', key: 'Q', desc: 'Cut hot water' },
  bell: { id: 'bell', label: 'Doorbell', icon: '🔔', key: 'W', desc: 'Fake delivery' },
  router: { id: 'router', label: 'Kill Wi-Fi', icon: '📶', key: 'E', desc: 'Pull the plug' },
};

function cleanRoommateName(raw) {
  return String(raw || '').trim().slice(0, 20) || 'Rohan';
}

function cleanRoommateHabit(raw) {
  return String(raw || '').trim().slice(0, 60);
}

function loadRoommatePrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem('occupied.roommate'));
    if (saved && typeof saved === 'object') {
      return {
        name: String(saved.name || '').trim().slice(0, 20),
        habit: cleanRoommateHabit(saved.habit),
      };
    }
  } catch {}
  return { name: '', habit: '' };
}

function saveRoommatePrefs(name, habit) {
  try {
    localStorage.setItem('occupied.roommate', JSON.stringify({
      name: String(name || '').trim().slice(0, 20),
      habit: cleanRoommateHabit(habit),
    }));
  } catch {}
}

function roommateName() {
  return cleanRoommateName(game?.roommateName || $('roommate-name')?.value);
}

const initialRoommate = loadRoommatePrefs();
let game = createGame('pee', 'distracted', {
  roommateName: cleanRoommateName(initialRoommate.name),
  habit: initialRoommate.habit,
});
let running = false;
let busy = false;
let emergency = 'pee';
let generation = 0;
let last = performance.now();
let shownStage = '';
let apiStatusMode = null; // 'ai' | 'scripted' | null
let inspireIdx = 0;
let isHolding = false;
let propOutcomes = {};
let shownWeakness = false;
let shownPeeve = false;
let lastShareText = '';
let latestShareData = null;
let copyResetTimer = 0;
let startingRound = false;
let roastRound = 0;
let scenarioController = null;
let roastController = null;

const SCENARIO_TIMEOUT_MS = 3800;
const ROAST_TIMEOUT_MS = 5000;

// Synthesized audio (starts muted unless user previously opted in).
const audio = new GameAudio();
try {
  audio.enabled = localStorage.getItem('occupied.sound') === 'on';
} catch {
  audio.enabled = false;
}
let audioBlocked = false;
let lastReply = '';
const voice = new RohanVoice({
  onSpeaking: speaking => {
    $('scene').classList.toggle('rohan-speaking', speaking);
    if (audio.master) audio.master.gain.value = audio.enabled ? speaking ? .16 : .7 : 0;
    if (speaking) $('sound').title = `${roommateName()}’s voice and game sounds are enabled.`;
  },
  onUnavailable: () => { $('sound').title = `Your browser could not play the voice. ${roommateName()}’s captions are still shown.`; },
});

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

function playPropSfx(propId) {
  if (!audioReady()) return;
  const ctx = audio.context;
  const now = ctx.currentTime;
  if (propId === 'valve') {
    // Rushing cold hiss (filtered noise sweep) + pipe clank
    if (audio.noise) {
      const src = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();
      src.buffer = audio.noise;
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2800, now);
      filter.frequency.exponentialRampToValueAtTime(620, now + 0.48);
      filter.Q.value = 0.9;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.32, now + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.54);
      src.connect(filter);
      filter.connect(g);
      g.connect(audio.master);
      src.start(now);
      src.stop(now + 0.56);
      src.onended = () => { src.disconnect(); filter.disconnect(); g.disconnect(); };
    }
    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(310, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.09);
    og.gain.setValueAtTime(0.18, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(og);
    og.connect(audio.master);
    osc.start(now);
    osc.stop(now + 0.12);
    osc.onended = () => { osc.disconnect(); og.disconnect(); };
  } else if (propId === 'bell') {
    // Cheerful two-tone ding-dong
    const notes = [
      { f: 659.25, at: 0, d: 0.42 },
      { f: 523.25, at: 0.22, d: 0.56 },
    ];
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const over = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      over.type = 'triangle';
      osc.frequency.setValueAtTime(n.f, now + n.at);
      over.frequency.setValueAtTime(n.f * 2, now + n.at);
      const og = ctx.createGain();
      og.gain.value = 0.22;
      g.gain.setValueAtTime(0.001, now + n.at);
      g.gain.linearRampToValueAtTime(0.24, now + n.at + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, now + n.at + n.d);
      osc.connect(g);
      over.connect(og);
      og.connect(g);
      g.connect(audio.master);
      osc.start(now + n.at);
      over.start(now + n.at);
      osc.stop(now + n.at + n.d + 0.02);
      over.stop(now + n.at + n.d + 0.02);
      osc.onended = () => { osc.disconnect(); over.disconnect(); og.disconnect(); g.disconnect(); };
    }
  } else if (propId === 'router') {
    // Descending Wi-Fi power-down beep
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'square';
    filter.type = 'lowpass';
    filter.frequency.value = 1400;
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.42);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.16, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
    osc.connect(filter);
    filter.connect(g);
    g.connect(audio.master);
    osc.start(now);
    osc.stop(now + 0.48);
    osc.onended = () => { osc.disconnect(); filter.disconnect(); g.disconnect(); };
  }
}

function playSurgeSfx(type) {
  if (!audioReady()) return;
  const ctx = audio.context;
  const now = ctx.currentTime;
  if (type === 'surge_start') {
    [0, 0.14].forEach(delay => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      osc.frequency.setValueAtTime(138, now + delay);
      osc.frequency.exponentialRampToValueAtTime(96, now + delay + 0.1);
      g.gain.setValueAtTime(0.16, now + delay);
      g.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.12);
      osc.connect(filter);
      filter.connect(g);
      g.connect(audio.master);
      osc.start(now + delay);
      osc.stop(now + delay + 0.13);
      osc.onended = () => { osc.disconnect(); filter.disconnect(); g.disconnect(); };
    });
  } else if (type === 'surge_clear') {
    audio.tone(523.25, 0.11, 0.14, 0);
    audio.tone(783.99, 0.22, 0.16, 0.08);
  } else if (type === 'surge_miss') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(185, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.3);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    osc.connect(g);
    g.connect(audio.master);
    osc.start(now);
    osc.stop(now + 0.34);
    osc.onended = () => { osc.disconnect(); g.disconnect(); };
  }
}

function playCrisisSfx(type) {
  if (!audioReady()) return;
  if (type === 'crisis_start') {
    audio.tone(880, 0.09, 0.12, 0);
    audio.tone(1046.5, 0.12, 0.13, 0.1);
  } else if (type === 'crisis_resolve') {
    audio.tone(587.33, 0.09, 0.13, 0);
    audio.tone(783.99, 0.1, 0.14, 0.07);
    audio.tone(1046.5, 0.22, 0.15, 0.14);
  } else if (type === 'crisis_miss') {
    audio.tone(240, 0.14, 0.14, 0);
    audio.tone(170, 0.28, 0.16, 0.11);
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
  const aiPill = $('custom-ai-pill');
  if (aiPill) aiPill.hidden = apiStatusMode !== 'ai';
  if (apiStatusMode === 'ai') setModeBadge('AI READY · CUSTOM', 'is-ai');
  else if (apiStatusMode === 'scripted') setModeBadge('SCRIPTED PRACTICE');
  else setModeBadge('READY TO PLAY');
}

function showVibeStamp(vibe) {
  const stamp = $('vibe-stamp');
  if (!stamp) return;
  const label = VIBE_LABELS[vibe];
  if (!label) {
    stamp.hidden = true;
    stamp.textContent = '';
    stamp.removeAttribute('data-vibe');
    stamp.classList.remove('is-pop');
    return;
  }
  stamp.textContent = label;
  stamp.dataset.vibe = vibe;
  stamp.hidden = false;
  stamp.classList.remove('is-pop');
  void stamp.offsetWidth;
  stamp.classList.add('is-pop');
}

function clearVibeStamp() {
  showVibeStamp('neutral');
}

function updateHighlight(playerLine, verdict, result, isCustom) {
  const candidate = {
    player: playerLine,
    reply: verdict.reply,
    saved: result.saved || 0,
    wit: result.wit ?? verdict.wit ?? 0,
    vibe: result.vibe || verdict.vibe || 'neutral',
    isCustom: Boolean(isCustom),
  };
  const current = game.highlight;
  if (!current) {
    game.highlight = candidate;
    return;
  }
  const better =
    candidate.saved > current.saved ||
    (candidate.saved === current.saved && candidate.wit > current.wit) ||
    (candidate.saved === 0 && current.saved === 0 && candidate.wit === current.wit && candidate.isCustom && !current.isCustom);
  if (better) game.highlight = candidate;
}

function applyRoommateCopy() {
  const name = roommateName();
  const upper = name.toUpperCase();
  const lobbySub = $('lobby-subtitle');
  if (lobbySub) lobbySub.textContent = `${name} is in the only bathroom. Get them out before you have an accident.`;
  const missionText = $('mission-text');
  if (missionText) missionText.textContent = `Get ${name} out before you have an accident.`;
  const sides = $('scene-sides');
  if (sides) sides.textContent = `YOU → OUTSIDE · ${upper} → INSIDE`;
  const avatar = $('roommate-avatar');
  if (avatar) avatar.textContent = upper.charAt(0) || 'R';
  const msgInput = $('message');
  if (msgInput) msgInput.placeholder = `Meme, bluff, or plead with ${name}… (Enter to send)`;
}

function setStartButtonsLoading(loading) {
  const startBtn = $('start');
  const againBtn = $('again');
  if (startBtn) {
    startBtn.disabled = loading;
    startBtn.classList.toggle('is-loading', loading);
    startBtn.setAttribute('aria-busy', String(loading));
    if (loading) {
      startBtn.replaceChildren(document.createTextNode('Peeking under the door…'));
    } else {
      const arrow = document.createElement('span');
      arrow.textContent = '→';
      startBtn.replaceChildren(document.createTextNode("I can't hold it! "), arrow);
    }
  }
  if (againBtn) {
    againBtn.disabled = loading;
    againBtn.classList.toggle('is-loading', loading);
    againBtn.setAttribute('aria-busy', String(loading));
    if (loading) {
      againBtn.replaceChildren(document.createTextNode('Peeking under the door…'));
    } else {
      const icon = document.createElement('span');
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = '↻';
      againBtn.replaceChildren(document.createTextNode('Rematch · same situation '), icon);
    }
  }
}

function rawQuickOptionText(approach, stage = stageOf(game)) {
  const custom = game.scenario?.quickOptions?.[approach];
  if (typeof custom === 'string' && custom.trim()) {
    return custom.trim().replace(/^[“"]+|[”"]+$/g, '').trim();
  }
  if (approach === 'urgent') return `Please hurry! I desperately need to ${game.emergency === 'pee' ? 'pee' : 'poop'}.`;
  if (approach === 'compromise') return 'I will clean the bathroom tonight if you let me in now. Deal?';
  return activityPromptForStage(stage);
}

function displayQuickOptionText(approach) {
  const custom = game.scenario?.quickOptions?.[approach];
  if (typeof custom === 'string' && custom.trim()) {
    const trimmed = custom.trim();
    return /^[“"].*[”"]$/.test(trimmed) ? trimmed : `“${trimmed}”`;
  }
  return QUICK_SAY_DEFAULT[approach];
}

function applyScenarioVisuals(scenario) {
  const p = PERSONALITIES[game.personality] || PERSONALITIES.distracted;
  const sticky = typeof scenario?.stickyNote === 'string' && scenario.stickyNote.trim()
    ? scenario.stickyNote.trim()
    : (p.doorNote || '');
  $('door-note').textContent = sticky;

  const lineEl = $('scenario-line');
  if (lineEl) {
    const excuse = typeof scenario?.excuse === 'string' ? scenario.excuse.trim() : '';
    if (excuse) {
      const lead = document.createElement('strong');
      lead.textContent = "Today's excuse: ";
      lineEl.replaceChildren(lead, document.createTextNode(excuse));
      lineEl.hidden = false;
    } else {
      lineEl.replaceChildren();
      lineEl.hidden = true;
    }
  }

  const badgeEl = $('scenario-badge');
  if (badgeEl) {
    badgeEl.hidden = scenario?.mode !== 'ai';
  }
}

function clearScenarioVisuals() {
  const lineEl = $('scenario-line');
  if (lineEl) {
    lineEl.replaceChildren();
    lineEl.hidden = true;
  }
  const badgeEl = $('scenario-badge');
  if (badgeEl) badgeEl.hidden = true;
}

function cancelScenarioFetch() {
  if (scenarioController) {
    try { scenarioController.abort(); } catch {}
    scenarioController = null;
  }
}

function cancelRoastFetch() {
  if (roastController) {
    try { roastController.abort(); } catch {}
    roastController = null;
  }
}

async function fetchScenarioForStart(personality, emergencyType, name, habit, round) {
  const fallback = () => pickFallbackScenario(personality, name);
  if (apiStatusMode !== 'ai') return fallback();

  cancelScenarioFetch();
  const controller = new AbortController();
  scenarioController = controller;
  const timer = setTimeout(() => controller.abort(), SCENARIO_TIMEOUT_MS);

  try {
    const res = await fetch('/api/scenario', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        personality,
        emergency: emergencyType,
        roommateName: name,
        habit,
      }),
    });
    if (round !== generation) return null;
    if (!res.ok) return fallback();
    const data = await res.json();
    if (round !== generation) return null;
    if (!validScenario(data)) return fallback();
    return data;
  } catch {
    if (round !== generation) return null;
    return fallback();
  } finally {
    clearTimeout(timer);
    if (scenarioController === controller) scenarioController = null;
  }
}

function renderGroupChatBubbles(lines) {
  const body = $('group-chat-body');
  if (!body) return;
  const nodes = (Array.isArray(lines) ? lines : []).slice(0, 2).map(item => {
    const senderRaw = String(item?.sender || '').trim();
    const isMe = senderRaw.toUpperCase() === 'YOU';
    const bubble = document.createElement('div');
    bubble.className = `chat-bubble ${isMe ? 'chat-bubble-me' : 'chat-bubble-them'}`;
    const sender = document.createElement('span');
    sender.className = 'chat-sender';
    sender.textContent = senderRaw ? senderRaw.toUpperCase() : (isMe ? 'YOU' : roommateName().toUpperCase());
    const text = document.createElement('p');
    text.textContent = String(item?.text || '');
    bubble.append(sender, text);
    return bubble;
  });
  body.replaceChildren(...nodes);
}

function buildShareText(data) {
  if (!data) return '';
  const statusIcon = data.won ? '🚪 Unlocked!' : '💦 Occupied!';
  const summaryParts = [...(data.propTokens || []), `🌊${data.surgesCleared ?? 0}`, statusIcon];
  const lines = [
    `OCCUPIED! — Rank ${data.rank} (${data.elapsed}s vs ${data.roommateName})`,
    `“${data.nickname}”`,
    summaryParts.join('  '),
  ];
  if (Array.isArray(data.leakLines) && data.leakLines.length > 0) {
    for (const entry of data.leakLines.slice(0, 2)) {
      if (entry?.text) lines.push(`${String(entry.sender || '').toUpperCase()}: ${entry.text}`);
    }
  } else if (data.highlightPlayer) {
    lines.push(`"${data.highlightPlayer}"`);
  }
  return lines.join('\n');
}

async function fetchRoastAsync(round, payload) {
  const statusEl = $('roast-status');
  if (statusEl) {
    statusEl.textContent = 'Writing leak…';
    statusEl.className = 'roast-status is-loading';
    statusEl.hidden = false;
  }

  cancelRoastFetch();
  const controller = new AbortController();
  roastController = controller;
  const timer = setTimeout(() => controller.abort(), ROAST_TIMEOUT_MS);

  try {
    const res = await fetch('/api/roast', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify(payload),
    });
    if (round !== generation || round !== roastRound || !$('result')?.open) return;
    if (!res.ok) {
      if (statusEl) statusEl.hidden = true;
      return;
    }
    const data = await res.json();
    if (round !== generation || round !== roastRound || !$('result')?.open) return;
    if (!validRoast(data)) {
      if (statusEl) statusEl.hidden = true;
      return;
    }

    const nicknameEl = $('result-nickname');
    if (nicknameEl) {
      nicknameEl.textContent = data.nickname;
      nicknameEl.classList.remove('is-updated');
      void nicknameEl.offsetWidth;
      nicknameEl.classList.add('is-updated');
    }

    const lines = data.chatLines.slice(0, 2);
    renderGroupChatBubbles(lines);

    if (latestShareData) {
      latestShareData = {
        ...latestShareData,
        nickname: data.nickname,
        leakLines: lines,
      };
      lastShareText = buildShareText(latestShareData);
    }

    if (statusEl) {
      if (data.mode === 'ai') {
        statusEl.textContent = 'AI ROAST';
        statusEl.className = 'roast-status is-ai';
        statusEl.hidden = false;
      } else {
        statusEl.hidden = true;
      }
    }
  } catch {
    if (round === generation && round === roastRound && statusEl) {
      statusEl.hidden = true;
    }
  } finally {
    clearTimeout(timer);
    if (roastController === controller) roastController = null;
  }
}

function applyPersonalityVisuals(key) {
  const p = PERSONALITIES[key] || PERSONALITIES.distracted;
  $('personality-name').textContent = p.name;
  const note = p.doorNote || '';
  $('door-note').textContent = note;
  const lobbyNote = $('lobby-note');
  if (note) {
    const em = document.createElement('em');
    em.textContent = note;
    lobbyNote.replaceChildren(document.createTextNode('Sticky note on the door: '), em);
  } else {
    lobbyNote.replaceChildren();
  }
  if (p.accent) {
    document.documentElement.style.setProperty('--door-accent', p.accent);
  }
}

function speak(line) {
  lastReply = line;
  const name = roommateName();
  const body = $('speech-body') || $('speech');
  const caption = document.createElement('span'); caption.textContent = `“${line}”`;
  body.replaceChildren(caption);
  if (running || game.status !== 'playing') {
    const replay = document.createElement('button'); replay.id = 'replay-voice'; replay.className = 'voice-replay'; replay.type = 'button';
    replay.textContent = `▶ Hear ${name}`; replay.setAttribute('aria-label', `Hear ${name}’s reply again`);
    replay.addEventListener('click', () => { if (!audio.enabled || audioBlocked) $('sound').click(); else voice.say(lastReply); });
    body.append(replay);
  }
  voice.say(line, audio.enabled && !document.hidden && (running || game.status !== 'playing'));
}

function feedback(line, type = '') {
  $('feedback').textContent = line;
  $('feedback').className = `feedback ${type}`.trim();
}

function spawnToast(text, type = 'neutral', offsetIndex = 0, extraClass = '') {
  const layer = $('toast-layer');
  if (!layer) return;
  const el = document.createElement('div');
  el.className = `toast ${type} ${extraClass}`.trim();
  el.textContent = text;
  el.style.top = `${36 + offsetIndex * 9}%`;
  layer.appendChild(el);
  const ttl = prefersReducedMotion() ? 1500 : extraClass.includes('toast-clue') ? 2600 : 1700;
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
      who.textContent = isRoommate ? roommateName() : 'You';
      li.append(who, document.createTextNode(entry.text));
      return li;
    }),
  );
}

function formatTrait(trait) {
  if (!trait) return '—';
  return String(trait).replaceAll('_', ' ').replaceAll('-', ' ').toUpperCase();
}

function getPropDef(id) {
  return (HALLWAY_PROPS && HALLWAY_PROPS[id]) || DEFAULT_PROPS[id];
}

function initPropsBar() {
  for (const id of PROP_ORDER) {
    const def = getPropDef(id);
    const btn = document.querySelector(`[data-prop="${id}"]`);
    if (!btn || !def) continue;
    const iconEl = btn.querySelector('.prop-icon');
    const titleEl = btn.querySelector('.prop-meta strong');
    const descEl = btn.querySelector('.prop-meta small');
    const kbdEl = btn.querySelector('kbd');
    if (iconEl) iconEl.textContent = def.icon;
    if (titleEl) titleEl.textContent = def.label;
    if (descEl) descEl.textContent = def.desc;
    if (kbdEl) kbdEl.textContent = def.key;
  }
}

function updateHolding(next) {
  const active = Boolean(next) && running && !busy && game.status === 'playing';
  isHolding = active;
  setHolding(game, active);
  const btn = $('hold-btn');
  if (btn) {
    btn.classList.toggle('is-holding', active);
    btn.setAttribute('aria-pressed', String(active));
  }
}

function renderPropsBar() {
  renderRivalry();
  const usedMap = game.propsUsed && typeof game.propsUsed === 'object' ? game.propsUsed : {};
  const tricksLeft = Math.max(0,PROP_BUDGET - Object.keys(usedMap).length);
  $('props-left').textContent = `Tricks: ${tricksLeft} left. Timing matters.`;
  for (const id of PROP_ORDER) {
    const btn = document.querySelector(`[data-prop="${id}"]`);
    if (!btn) continue;
    const outcome = propOutcomes[id];
    const used = Boolean(outcome?.used || usedMap[id]);
    const hit = Boolean(outcome?.hit);
    const blocked = id === 'router' && game.consequence === 'router';
    btn.disabled = !running || busy || game.status !== 'playing' || used || tricksLeft === 0 || blocked;
    btn.classList.toggle('is-blocked', blocked);
    btn.classList.toggle('is-used', used);
    btn.classList.toggle('is-hit', used && hit);
    btn.classList.toggle('is-miss', used && outcome && !hit);
    const badge = btn.querySelector('.prop-badge');
    if (badge) {
      if (blocked) {
        badge.hidden = false;
        badge.textContent = 'MOVED';
      } else if (used) {
        badge.hidden = false;
        badge.textContent = outcome ? (hit ? 'HIT!' : 'MISS') : 'USED';
      } else {
        badge.hidden = true;
        badge.textContent = '';
      }
    }
  }
}

function renderTraits() {
  const wEl = $('trait-weakness');
  const pEl = $('trait-peeve');
  const revW = Boolean(game.traitRevealed?.weakness && game.weakness);
  const revP = Boolean(game.traitRevealed?.peeve && game.peeve);

  if (wEl) {
    wEl.textContent = revW ? `🎯 ${formatTrait(game.weakness)}` : 'Weakness: ???';
    wEl.className = `trait-pill ${revW ? 'trait-revealed-good' : 'trait-hidden'}`;
    if (revW && !shownWeakness) {
      wEl.classList.add('is-flip');
      spawnToast(`Weakness found: ${formatTrait(game.weakness)}!`, 'good');
    }
    shownWeakness = revW;
  }

  if (pEl) {
    pEl.textContent = revP ? `⚡ ${formatTrait(game.peeve)}` : 'Pet Peeve: ???';
    pEl.className = `trait-pill ${revP ? 'trait-revealed-bad' : 'trait-hidden'}`;
    if (revP && !shownPeeve) {
      pEl.classList.add('is-flip');
      spawnToast(`Pet peeve found: ${formatTrait(game.peeve)}!`, 'bad');
    }
    shownPeeve = revP;
  }
}

function renderCrisisCard() {
  const card = $('crisis-card');
  if (!card) return;
  const ev = game.event;
  const show = Boolean(running && ev && game.status === 'playing');
  card.hidden = !show;
  if (!show) return;
  $('crisis-icon').textContent = ev.icon || '🆘';
  $('crisis-prompt').textContent = ev.prompt || `${roommateName()} needs help!`;
  $('crisis-action-label').textContent = ev.actionLabel || 'Handle it!';
  const pct = ev.duration > 0 ? Math.max(0, Math.min(100, (ev.remaining / ev.duration) * 100)) : 0;
  $('crisis-fill').style.width = `${pct}%`;
  $('crisis-btn').disabled = busy;
}

function handleEvents() {
  const events = drainEvents(game);
  if (!Array.isArray(events) || events.length === 0) return;
  for (const ev of events) {
    if (ev.type === 'surge_start') {
      spawnToast(`⚡ ${ev.label || 'CRAMP WAVE! Hold Space!'}`, 'bad');
      playSurgeSfx('surge_start');
      feedback('Wave hitting! Hold Space (or HOLD IT) to stabilize!', 'negative');
    } else if (ev.type === 'surge_clear') {
      const relief = Number.isFinite(ev.relief) ? ev.relief : 6;
      spawnToast(`-${relief}% urgency!`, 'good');
      playSurgeSfx('surge_clear');
      feedback('Wave cleared! Nice breathing.', 'positive');
    } else if (ev.type === 'surge_miss') {
      const spike = Number.isFinite(ev.spike) ? ev.spike : 5;
      spawnToast(`+${spike}% cramp!`, 'bad');
      playSurgeSfx('surge_miss');
      feedback('Cramp hit! Hold Space when the next wave rolls in.', 'negative');
    } else if (ev.type === 'crisis_start') {
      spawnToast('🆘 Door emergency! Press F!', 'warn');
      playCrisisSfx('crisis_start');
      feedback(ev.event?.prompt || `${roommateName()} needs something — act fast!`, 'negative');
    } else if (ev.type === 'crisis_miss') {
      spawnToast(ev.penalty ? `MISSED! +${ev.penalty}s delay!` : 'Missed crisis!', 'bad');
      playCrisisSfx('crisis_miss');
      if (ev.line) {
        speak(ev.line);
        game.history.push({ role: 'roommate', text: ev.line });
      }
      showVibeStamp('annoyed');
      feedback(`Too slow! Missed request (+${ev.penalty || 0}s delay).`, 'negative');
    }
  }
}

function activityPromptForStage(stage) {
  return stage === 'scrolling'
    ? 'Can you scroll outside for two minutes?'
    : 'Can you finish that outside? I really need to go.';
}

function render() {
  const display = urgencyDisplay(game);
  const urgency = Math.max(0, Math.min(100, Math.round(display.percent)));
  const cramping = Boolean(display.cramping);
  const surgeActive = Boolean(game.surge?.active);
  const surgeProgress = Math.max(0, Math.min(100, Math.round(display.surgeProgress ?? game.surge?.progress ?? 0)));

  const rawUrgency = Number.isFinite(game.urgency) ? game.urgency : urgency;
  const seconds = Math.max(0, Math.ceil(Math.min(MAX_ROUND - game.elapsed, (100 - rawUrgency) / (100 / ROUND_LIMIT))));
  const clockText = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  $('time').textContent = clockText;
  $('mobile-time').textContent = clockText;
  $('mobile-hud').hidden = !running;
  $('mobile-patience').textContent = `Patience ${game.patience}`;

  $('urgency-value').textContent = `${urgency}%`;
  $('urgency-label').textContent = surgeActive ? 'Urgency (WAVE HITTING!)' : cramping ? 'Urgency (cramping!)' : 'Urgency';
  $('urgency-fill').style.width = `${urgency}%`;
  $('urgency-fill').parentElement.setAttribute('aria-valuenow', String(urgency));

  // Surge / Hold It control
  const pressureCard = $('pressure-card');
  const holdBtn = $('hold-btn');
  const holdLabel = $('hold-btn-label');
  const surgeFill = $('surge-fill');
  const surgeLabel = $('surge-label');
  if (!surgeActive && isHolding) updateHolding(false);
  if (holdBtn?.closest('.hold-control')) holdBtn.closest('.hold-control').hidden = !surgeActive;
  if (pressureCard) pressureCard.classList.toggle('is-surging', running && surgeActive && game.status === 'playing');
  if (holdBtn) {
    holdBtn.disabled = !running || busy || !surgeActive || game.status !== 'playing';
    holdBtn.classList.toggle('is-surging', running && surgeActive && game.status === 'playing');
    holdBtn.classList.toggle('is-holding', isHolding);
    holdBtn.setAttribute('aria-pressed', String(isHolding));
  }
  if (holdLabel) {
    holdLabel.textContent = surgeActive
      ? (isHolding ? 'HOLDING! STABILIZING…' : 'HOLD TO STABILIZE! (Space)')
      : (isHolding ? 'BREATHING… HOLD STEADY' : 'HOLD IT / BREATHE');
  }
  if (surgeFill) surgeFill.style.width = `${surgeProgress}%`;
  if (surgeLabel) {
    surgeLabel.textContent = surgeActive
      ? (display.surgeLabel || `Hold Space! ${surgeProgress}% stabilized`)
      : (isHolding ? 'Steady breathing keeps tension low.' : 'Brace when a wave hits.');
  }

  $('patience-value').textContent = String(game.patience);
  $('patience-fill').style.width = `${game.patience}%`;
  $('patience-fill').classList.toggle('low', game.patience <= 25);
  $('patience-fill').parentElement.setAttribute('aria-valuenow', String(game.patience));
  const name = roommateName();
  $('patience-label').textContent = game.patience > 45
    ? `${name}: calm`
    : game.patience > 15
      ? `${name}: irritated`
      : `${name}: furious`;

  $('messages-left').textContent = `${game.messages} left`;
  $('mission').hidden = !running;

  const stage = stageOf(game);
  const [label, cue, hint] = STAGES[stage];
  $('scene').dataset.stage = stage;
  document.documentElement.style.setProperty('--clock-angle', `${(urgency / 100) * 360}deg`);

  audio.setScene(stage, running && !busy && !document.hidden && game.status === 'playing' && !['router', 'valve'].includes(activeOpening(game)?.id));
  $('mobile-stage').textContent = busy ? 'LISTENING · PAUSED' : surgeActive ? 'HOLD IT! (SPACE)' : label.slice(5);
  $('stage-label').textContent = label;
  $('cue-text').textContent = cue;
  $('stage-hint').textContent = hint;

  $('exit-fill').style.width = `${Math.min(100, Math.max(0, (OCCUPANT_BASE - game.remaining) / OCCUPANT_BASE * 100))}%`;
  $('exit-label').textContent = game.saved
    ? `${name} is hurrying (${game.saved}s saved so far).`
    : `${name} is taking their time. Read the cues and make a move.`;

  if (!game.heard) {
    $('action-prompt').textContent = 'First: knock so they know you’re here.';
  } else if (game.event) {
    $('action-prompt').textContent = `${name} needs something! Tap the request above.`;
  } else if (surgeActive) {
    $('action-prompt').textContent = 'Wave hitting! Hold Space or the Hold button.';
  } else if (game.messages === 0) {
    $('action-prompt').textContent = game.remaining <= 3 ? 'Almost there! Hold on.' : 'No arguments left. Time a prop, or listen at the door.';
  } else {
    $('action-prompt').textContent = hint;
  }

  if (running && shownStage && stage !== shownStage && game.status === 'playing') {
    spawnToast(stage === 'getting_ready' ? 'Shower stopped → new opening!' : 'He’s scrolling → cut Wi-Fi or call him out!', 'warn');
    playStageChime(stage);
  }
  shownStage = stage;

  $('scene').classList.toggle('paused', busy);
  $('scene').classList.toggle('critical', urgency > 70);
  $('scene').classList.toggle('cramping', running && (surgeActive || cramping) && game.status === 'playing');
  $('door').classList.toggle('door-almost', running && game.remaining <= 15 && game.status === 'playing');
  $('player').classList.toggle('desperate', running && urgency > 55 && game.status === 'playing');
  $('player').classList.toggle('cramping', running && (surgeActive || cramping) && game.status === 'playing');
  $('pause-banner').hidden = !busy;

  const cooldown = Math.max(0, Math.ceil(KNOCK_COOLDOWN - (game.elapsed - game.lastKnock)));
  $('knock-cooldown').textContent = cooldown ? `Wait ${cooldown}s` : `${KNOCK_COOLDOWN}s between knocks`;
  document.querySelectorAll('[data-knock]').forEach(b => {
    b.hidden = b.dataset.knock === 'normal';
    b.disabled = !running || busy || game.status !== 'playing' || cooldown > 0;
  });

  $('message').disabled = !running || busy || !game.heard || game.messages <= 0 || game.requests >= 5 || game.status !== 'playing';
  $('inspire').disabled = $('message').disabled;
  // Keep ALL 3 quick-say buttons visible & clickable at ALL times so timing matters!
  document.querySelectorAll('[data-say]').forEach(b => {
    const type = b.dataset.say;
    const used = game.approaches.includes(type);
    b.disabled = !running || busy || !game.heard || game.messages <= 0 || game.status !== 'playing' || used;
    b.hidden = false;
    b.classList.toggle('used', used);
    const labelSpan = b.querySelector('span');
    if (labelSpan) {
      labelSpan.textContent = displayQuickOptionText(type);
    }
  });

  $('send').disabled = $('message').disabled || !$('message').value.trim();
  const sendLabel = $('send').querySelector('span');
  if (sendLabel) sendLabel.textContent = busy ? 'Listening…' : 'Say it';

  renderPropsBar();
  renderTraits();
  renderCrisisCard();
  $('wait-beat').disabled = !running || busy || surgeActive || Boolean(game.event) || game.status !== 'playing';

  $('record').textContent = `LOCAL BEST: ${records.best || '—'}  /  ${records.wins} WINS`;
  renderTranscript();
}

async function start(mode) {
  if (startingRound) return;
  const replay = mode === 'rematch' && rematchSetup ? structuredClone(rematchSetup) : null;
  voice.stop();
  audio.unlock().then(ok => {
    audioBlocked = audio.enabled && !ok;
    soundLabel();
    render();
  });
  cancelScenarioFetch();
  cancelRoastFetch();
  generation++;
  const round = generation;
  busy = false;
  startingRound = true;
  setStartButtonsLoading(true);

  const selectedPersonality = replay?.personality || $('personality').value;
  if (replay) emergency = replay.emergency;
  const rawName = $('roommate-name')?.value || '';
  const rawHabit = $('roommate-habit')?.value || '';
  const cleanName = replay?.roommateName || cleanRoommateName(rawName);
  const cleanHabit = replay ? replay.habit : cleanRoommateHabit(rawHabit);
  saveRoommatePrefs(rawName, rawHabit);

  let scenario = null;
  try {
    scenario = replay?.scenario || await fetchScenarioForStart(selectedPersonality, emergency, cleanName, cleanHabit, round);
  } finally {
    if (round === generation) {
      startingRound = false;
      setStartButtonsLoading(false);
    }
  }
  if (round !== generation || !scenario) return;

  if ($('result')?.open) $('result').close();
  running = true;
  isHolding = false;
  propOutcomes = {};
  shownWeakness = false;
  shownPeeve = false;
  document.body.classList.remove('is-lobby');
  document.body.classList.add('is-playing');
  game = createGame(emergency, selectedPersonality, {
    ...(replay || {}),
    roommateName: cleanName,
    habit: cleanHabit,
    scenario,
    consequence: replay ? replay.consequence : readMemory(cleanName, cleanHabit),
  });
  rematchSetup = rivalrySnapshot(game);
  if (!replay) { try { localStorage.removeItem(memoryKey(cleanName, cleanHabit)); } catch {} }
  setHolding(game, false);
  last = performance.now();
  shownStage = '';
  clearToasts();
  clearVibeStamp();
  $('speech').classList.remove('thinking');

  $('lobby').hidden = true;
  $('restart').hidden = false;
  $('door').classList.remove('open', 'door-almost');
  $('player').classList.remove('accident', 'desperate', 'cramping', 'listening');
  $('scene').classList.remove('listening-door');
  $('scene-status').innerHTML = '<i></i> OCCUPIED';
  $('door-tag').textContent = 'IN USE';
  applyPersonalityVisuals(game.personality);
  applyScenarioVisuals(game.scenario || scenario);
  applyRoommateCopy();

  const emergencyEl = $('emergency-label');
  emergencyEl.textContent = emergency === 'pee' ? 'SMALL EMERGENCY' : 'BIG EMERGENCY';
  emergencyEl.classList.toggle('is-big', emergency === 'poop');

  $('message').value = '';
  $('char-count').textContent = '0 / 140';
  applyStatusBadge();
  const introLine = game.scenario?.introLine || scenario.introLine || PERSONALITIES[game.personality].line;
  speak(game.consequence ? CONSEQUENCES[game.consequence].split('”')[0].replace('“', '') : introLine);
  feedback(`${roommateName()} doesn’t know you’re waiting. Knock first.`);
  render();
  $('mission').scrollIntoView({
    block: 'start',
    behavior: prefersReducedMotion() ? 'instant' : 'smooth',
  });
}

function backToLobby() {
  voice.stop();
  cancelScenarioFetch();
  cancelRoastFetch();
  generation++;
  roastRound = generation;
  startingRound = false;
  setStartButtonsLoading(false);
  running = false;
  busy = false;
  isHolding = false;
  propOutcomes = {};
  shownWeakness = false;
  shownPeeve = false;
  const selectedPersonality = $('personality').value;
  const rawName = $('roommate-name')?.value || '';
  const rawHabit = $('roommate-habit')?.value || '';
  game = createGame(emergency, selectedPersonality, {
    roommateName: cleanRoommateName(rawName),
    habit: cleanRoommateHabit(rawHabit),
  });
  setHolding(game, false);
  shownStage = '';
  clearToasts();
  clearVibeStamp();
  clearScenarioVisuals();
  const roastStatusEl = $('roast-status');
  if (roastStatusEl) roastStatusEl.hidden = true;
  $('speech').classList.remove('thinking');

  document.body.classList.remove('is-playing');
  document.body.classList.add('is-lobby');
  $('lobby').hidden = false;
  $('restart').hidden = true;
  $('door').classList.remove('open', 'door-almost');
  $('player').classList.remove('accident', 'desperate', 'cramping', 'listening');
  $('scene').classList.remove('listening-door');
  $('scene-status').innerHTML = '<i></i> OCCUPIED';
  $('door-tag').textContent = 'IN USE';
  $('message').value = '';
  $('char-count').textContent = '0 / 140';
  applyPersonalityVisuals(selectedPersonality);
  applyRoommateCopy();
  applyStatusBadge();
  speak(PERSONALITIES[selectedPersonality].line);
  feedback('Knock first. Then choose what to say.');
  render();
  $('start').focus();
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {}
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.left = '-9999px';
  ta.style.top = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}

function end() {
  if (!running || game.status === 'playing') return;
  updateHolding(false);
  running = false;
  const consequence = nextConsequence(game);
  try {
    const key = memoryKey(game.roommateName, game.habit);
    if (consequence) localStorage.setItem(key, consequence);
    else localStorage.removeItem(key);
  } catch {}
  $('rivalry-result').textContent = consequence ? `Next encounter: ${CONSEQUENCES[consequence]}` : 'Rematch keeps the same clues and weakness. Next encounter brings a new situation.';
  const won = game.status === 'won';
  const name = roommateName();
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
    $('player').classList.remove('desperate', 'cramping', 'listening');
    $('player').classList.add('accident');
    speak('Wait… are you okay out there? I’m still not done.');
  }
  try {
    localStorage.setItem('occupied.records', JSON.stringify(records));
  } catch {}

  const rank = rankOf(game);
  const title = nicknameOf(game);
  $('result-stamp').textContent = won ? 'JUST IN TIME.' : 'OH, NO.';
  $('result-stamp').classList.toggle('win', won);
  const rankEl = $('result-rank');
  if (rankEl) {
    rankEl.textContent = rank;
    rankEl.dataset.rank = rank;
    rankEl.setAttribute('aria-label', `Rank ${rank}`);
  }
  $('result-eyebrow').textContent = won ? 'A SMALL VICTORY FOR HUMANITY' : 'A VERY PERSONAL DISASTER';
  $('result-title').textContent = won
    ? (game.patience > 40 ? 'Made it. Friendship intact.' : 'Made it. Group chat ruined.')
    : (game.emergency === 'pee' ? 'You pissed yourself.' : 'You shat yourself.');
  $('result-line').textContent = won
    ? 'You slip through the door. Some things are worth negotiating for.'
    : `Too late — ${name} hadn’t even unlocked the door yet.`;
  $('result-time').textContent = `${Math.floor(game.elapsed)}s`;
  $('result-patience').textContent = `${game.patience}%`;
  $('result-score').textContent = String(score(game));

  const propsHit = game.propHits ?? Object.values(propOutcomes).filter(p => p.hit).length;
  const propsTotal = PROP_BUDGET;
  $('result-props').textContent = `Props hit: ${propsHit}/${propsTotal}`;
  $('result-surges').textContent = `Waves cleared: ${game.surgesCleared ?? 0}`;

  $('result-weakness').textContent = formatTrait(game.weakness);
  $('result-peeve').textContent = formatTrait(game.peeve);

  const nicknameEl = $('result-nickname');
  if (nicknameEl) {
    nicknameEl.textContent = title;
    nicknameEl.classList.remove('is-updated');
  }

  const highlight = game.highlight;
  const vibeEl = $('chat-vibe-pill');
  const metaEl = $('chat-meta-tag');
  const localLines = highlight && highlight.player && highlight.reply
    ? [
        { sender: 'YOU', text: `“${highlight.player}”` },
        { sender: name.toUpperCase(), text: `“${highlight.reply}”` },
      ]
    : [
        {
          sender: 'YOU',
          text: won
            ? `*silently survives ${Math.floor(game.elapsed)}s outside the door*`
            : `*loses dignity after ${Math.floor(game.elapsed)}s*`,
        },
        {
          sender: name.toUpperCase(),
          text: won
            ? '“Bathroom’s free. What’s the rush?”'
            : '“Wait… are you okay out there? I’m still not done.”',
        },
      ];
  renderGroupChatBubbles(localLines);

  if (highlight && highlight.player && highlight.reply) {
    const vibeLabel = VIBE_LABELS[highlight.vibe];
    if (vibeLabel) {
      vibeEl.textContent = vibeLabel;
      vibeEl.dataset.vibe = highlight.vibe;
      vibeEl.hidden = false;
    } else {
      vibeEl.hidden = true;
      vibeEl.removeAttribute('data-vibe');
    }
    if (metaEl) metaEl.textContent = highlight.saved > 0 ? `MVP quote · -${highlight.saved}s` : 'Best attempt';
  } else {
    vibeEl.hidden = true;
    vibeEl.removeAttribute('data-vibe');
    if (metaEl) metaEl.textContent = `${propsHit}/${propsTotal} props · ${game.surgesCleared ?? 0} waves`;
  }

  const usedMap = game.propsUsed && typeof game.propsUsed === 'object' ? game.propsUsed : {};
  const propTokens = [];
  for (const id of PROP_ORDER) {
    const def = getPropDef(id);
    const outcome = propOutcomes[id];
    if (outcome?.used || usedMap[id]) {
      propTokens.push(`${def.icon}${outcome?.hit ? '✓' : '×'}`);
    }
  }
  latestShareData = {
    won,
    rank,
    elapsed: Math.floor(game.elapsed),
    roommateName: name,
    nickname: title,
    propTokens,
    surgesCleared: game.surgesCleared ?? 0,
    highlightPlayer: highlight?.player || '',
    leakLines: null,
  };
  lastShareText = buildShareText(latestShareData);

  const roastStatusEl = $('roast-status');
  if (roastStatusEl) roastStatusEl.hidden = true;

  const copyBtn = $('copy-result');
  if (copyBtn) {
    clearTimeout(copyResetTimer);
    copyBtn.textContent = '📋 Copy Result';
    copyBtn.classList.remove('is-copied');
  }

  $('result-tip').textContent = won
    ? 'Beat your time with the same setup, or face the next encounter.'
    : game.saved === 0
      ? 'Time your hallway props to the door cues and hold Space through cramp waves.'
      : game.angry
        ? 'The loud approach bought seconds and cost goodwill. An angry roommate adds a delay.'
        : `Now you know ${name}’s weakness and pet peeve — go again and hit S-rank!`;

  render();
  playEndingSfx(won);
  $('result').showModal();

  cancelRoastFetch();
  roastRound = generation;
  if (apiStatusMode === 'ai') {
    fetchRoastAsync(roastRound, {
      won,
      elapsed: Math.floor(game.elapsed),
      patience: game.patience,
      rank,
      emergency: game.emergency,
      roommateName: name,
      habit: game.habit || '',
      excuse: game.scenario?.excuse || '',
      propsHit,
      surgesCleared: game.surgesCleared ?? 0,
      eventOutcome: game.eventOutcome || null,
      highlightPlayer: highlight?.player || '',
      highlightReply: highlight?.reply || '',
      nicknameFallback: title,
    });
  }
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
  start('rematch');
});
$('next-encounter').addEventListener('click', () => start('next'));
$('opening-action').addEventListener('click', () => {
  if (!running || busy) return;
  const result = takeOpening(game);
  if (!result.ok) return;
  game.history.push({ role: 'player', text: result.label }, { role: 'roommate', text: result.reply });
  speak(result.reply);
  playNegotiationSting(true);
  spawnToast(`CONNECTED! Door ${result.saved}s sooner`, 'good');
  feedback(`Trick + deal: ${result.saved}s saved${result.cost ? ', −6 patience' : ''}.`, 'positive');
  render(); end();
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
        spawnToast(`Door ${result.saved}s sooner!`, 'good', toastIdx++);
      }
      if (result.cost > 0) {
        spawnToast(`-${result.cost} patience`, strength === 'loud' ? 'bad' : 'warn', toastIdx++);
      }
      if (result.angryTriggered) {
        spawnToast('+8s ANGER DELAY!', 'bad', toastIdx++);
      }

      if (result.loudLimitReached) {
        feedback(
          result.angryTriggered
            ? 'Too late — banging won’t save more time. Now he’s furious (+8s delay)!'
            : 'Too late — banging won’t save more time.',
          'negative',
        );
      } else if (result.angryTriggered) {
        feedback(
          result.saved > 0
            ? `Saved ${result.saved}s, but he snapped! +8s anger delay.`
            : 'He snapped! Patience hit zero (+8s anger delay).',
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
  if (!enable) voice.stop();
  const ok = await audio.setEnabled(enable);
  audioBlocked = enable && !ok;
  try {
    localStorage.setItem('occupied.sound', enable ? 'on' : 'off');
  } catch {}
  soundLabel();
  render();
  if (ok) audio.tone(440, 0.14, 0.12);
  if (enable && (running || game.status !== 'playing')) voice.say(lastReply);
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

$('inspire').addEventListener('click', () => {
  if ($('inspire').disabled || !Array.isArray(MEME_PROMPTS) || MEME_PROMPTS.length === 0) return;
  const prompt = MEME_PROMPTS[inspireIdx % MEME_PROMPTS.length];
  inspireIdx = (inspireIdx + 1) % MEME_PROMPTS.length;
  $('message').value = prompt;
  $('char-count').textContent = `${prompt.length} / 140`;
  $('message').focus();
  render();
});

$('roommate-name')?.addEventListener('input', () => {
  const name = $('roommate-name').value;
  const habit = $('roommate-habit')?.value || '';
  saveRoommatePrefs(name, habit);
  if (!running) {
    game.roommateName = cleanRoommateName(name);
    applyRoommateCopy();
    render();
  }
});

$('roommate-habit')?.addEventListener('input', () => {
  const name = $('roommate-name')?.value || '';
  const habit = $('roommate-habit').value;
  saveRoommatePrefs(name, habit);
  if (!running) game.habit = cleanRoommateHabit(habit);
});

$('copy-result')?.addEventListener('click', async () => {
  const btn = $('copy-result');
  if (!btn || !lastShareText) return;
  const ok = await copyText(lastShareText);
  clearTimeout(copyResetTimer);
  btn.textContent = ok ? '✓ Copied!' : 'Couldn’t copy';
  btn.classList.toggle('is-copied', ok);
  copyResetTimer = setTimeout(() => {
    btn.textContent = '📋 Copy Result';
    btn.classList.remove('is-copied');
  }, 1800);
});

$('wait-beat').addEventListener('click', () => {
  if ($('wait-beat').disabled) return;
  updateHolding(false);
  const beforeStage = stageOf(game);
  const res = listenAtDoor(game) || {};
  const advanced = Number.isFinite(res.advanced) ? res.advanced : 0;
  const clue = res.clue ? String(res.clue).trim() : '';
  const hinted = res.hinted || null;

  const sceneEl = $('scene');
  const playerEl = $('player');
  sceneEl.classList.remove('listening-door');
  playerEl.classList.remove('listening');
  void sceneEl.offsetWidth;
  sceneEl.classList.add('listening-door');
  playerEl.classList.add('listening');
  setTimeout(() => {
    sceneEl.classList.remove('listening-door');
    playerEl.classList.remove('listening');
  }, 900);

  if (clue) {
    const formattedClue = /^[“"].*[”"]$/.test(clue) ? clue : `“${clue}”`;
    const toastType = hinted === 'weakness' ? 'good' : hinted === 'peeve' ? 'warn' : 'neutral';
    spawnToast(`👂 ${formattedClue}`, toastType, 0, 'toast-clue');
    feedback(`👂 Overheard: ${formattedClue} (${advanced.toFixed(1)}s passed)`, hinted === 'weakness' ? 'positive' : '');
    game.history.push({ role: 'roommate', text: `[Overheard] ${formattedClue}` });
  } else {
    feedback(`You leaned in (${advanced.toFixed(1)}s passed). Nothing new from behind the door.`);
  }

  handleEvents();
  if (stageOf(game) !== beforeStage && game.status === 'playing') {
    shownStage = beforeStage;
  }
  last = performance.now();
  render();
  end();
});

document.querySelectorAll('[data-prop]').forEach(b => {
  b.addEventListener('click', () => {
    if (!running || busy || game.status !== 'playing') return;
    const propId = b.dataset.prop;
    const result = useProp(game, propId);
    if (!result || !result.ok) return;

    propOutcomes[propId] = { used: true, hit: Boolean(result.hit) };
    playPropSfx(propId);
    const def = getPropDef(propId);
    const actionLabel = def ? `[Used ${def.label}]` : `[Used ${propId}]`;
    if (result.line) {
      speak(result.line);
      game.history.push({ role: 'player', text: actionLabel }, { role: 'roommate', text: result.line });
    } else {
      game.history.push({ role: 'player', text: actionLabel });
    }
    if (result.vibe) showVibeStamp(result.vibe);

    let toastIdx = 0;
    if (result.hit) {
      spawnToast(result.saved > 0 ? `Door ${result.saved}s sooner!` : 'PROP HIT!', 'good', toastIdx++);
    } else {
      spawnToast('MISS! Wrong timing!', 'warn', toastIdx++);
    }
    if (result.patienceDelta < 0) {
      spawnToast(`${result.patienceDelta} patience`, 'bad', toastIdx++);
    } else if (result.patienceDelta > 0) {
      spawnToast(`+${result.patienceDelta} patience`, 'good', toastIdx++);
    }
    if (result.angryTriggered) {
      spawnToast('+8s ANGER DELAY!', 'bad', toastIdx++);
    }

    feedback(result.note || (result.hit ? 'Direct hit!' : 'Bad timing — wasted prop!'), result.hit ? 'positive' : 'negative');
    render();
    end();
  });
});

const holdBtn = $('hold-btn');
if (holdBtn) {
  holdBtn.addEventListener('pointerdown', e => {
    if (!running || busy || game.status !== 'playing') return;
    e.preventDefault();
    try { holdBtn.setPointerCapture?.(e.pointerId); } catch {}
    updateHolding(true);
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(evt => {
    holdBtn.addEventListener(evt, () => updateHolding(false));
  });
}

$('crisis-btn')?.addEventListener('click', () => {
  if (!running || busy || !game.event || game.status !== 'playing') return;
  const evPrompt = game.event.actionLabel || `Helped ${roommateName()}`;
  const result = resolveEvent(game);
  if (!result || !result.ok) return;

  playCrisisSfx('crisis_resolve');
  if (result.line) {
    speak(result.line);
    game.history.push({ role: 'player', text: `[${evPrompt}]` }, { role: 'roommate', text: result.line });
  } else {
    game.history.push({ role: 'player', text: `[${evPrompt}]` });
  }
  if (result.vibe) showVibeStamp(result.vibe);

  let toastIdx = 0;
  spawnToast(result.saved > 0 ? `CLUTCH! -${result.saved}s!` : 'Crisis handled!', 'good', toastIdx++);
  if (result.patienceDelta > 0) spawnToast(`+${result.patienceDelta} patience`, 'good', toastIdx++);
  else if (result.patienceDelta < 0) spawnToast(`${result.patienceDelta} patience`, 'bad', toastIdx++);
  if (result.angryTriggered) spawnToast('+8s ANGER DELAY!', 'bad', toastIdx++);
  feedback(result.note || 'Crisis resolved!', 'positive');
  render();
  end();
});

document.querySelectorAll('[data-say]').forEach(b => {
  b.addEventListener('click', () => {
    if (b.disabled || b.hidden || busy || !running || !game.heard || game.messages <= 0 || game.status !== 'playing') return;
    const approach = b.dataset.say;
    const stage = stageOf(game);
    const message = rawQuickOptionText(approach, stage);
    const verdict = quickVerdict(approach, stage, game.personality);
    if (!validVerdict(verdict)) return;

    game.messages--;
    const result = negotiate(game, verdict);
    game.history.push({ role: 'player', text: message }, { role: 'roommate', text: verdict.reply });
    updateHighlight(message, verdict, result, false);
    speak(verdict.reply);
    showVibeStamp(result.vibe || verdict.vibe);
    feedback(result.note || (result.saved ? `${result.saved} seconds saved.` : 'No change.'), result.saved > 0 ? 'positive' : 'negative');

    let toastIdx = 0;
    if (result.weaknessHit) spawnToast('🎯 WEAKNESS HIT!', 'good', toastIdx++);
    if (result.peeveHit) spawnToast('⚡ PET PEEVE!', 'bad', toastIdx++);
    if (result.saved > 0) {
      spawnToast(result.bonus ? `Bonus: ${result.saved}s sooner!` : `Door ${result.saved}s sooner!`, 'good', toastIdx++);
    } else if (verdict.approach === 'activity' && stage === 'showering') {
      spawnToast('Wrong timing!', 'warn', toastIdx++);
    }
    if (result.patienceDelta < 0) {
      spawnToast(`${result.patienceDelta} patience`, 'bad', toastIdx++);
    }
    if (result.angryTriggered) {
      spawnToast('+8s ANGER DELAY!', 'bad', toastIdx++);
    }

    if (apiStatusMode === 'ai') setModeBadge('AI READY · CUSTOM', 'is-ai');
    else setModeBadge('SCRIPTED PRACTICE');

    playNegotiationSting(result.saved > 0);
    render();
    end();
  });
});

$('negotiation-form').addEventListener('submit', async e => {
  e.preventDefault();
  const message = $('message').value.trim();
  if (!message || !running || busy || game.messages <= 0 || game.requests >= 5) return;

  const round = generation;
  updateHolding(false);
  voice.stop();
  busy = true;
  game.messages--;
  game.requests++;
  clearVibeStamp();
  $('speech').classList.add('thinking');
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
        urgency: Number.isFinite(game.urgency) ? game.urgency : (game.elapsed / ROUND_LIMIT * 100),
        patience: game.patience,
        emergency: game.emergency,
        loudUses: game.loudUses,
        angry: game.angry,
        usedApproaches: game.approaches,
        history: game.history,
        weakness: game.traitRevealed?.weakness ? game.weakness : null,
        peeve: game.traitRevealed?.peeve ? game.peeve : null,
        activeEvent: game.event?.id || null,
        opening: activeOpening(game)?.id || null,
        consequence: game.consequence,
        roommateName: game.roommateName,
        habit: game.habit,
        excuse: game.scenario?.excuse || '',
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
    updateHighlight(message, verdict, result, true);
    speak(verdict.reply);
    showVibeStamp(result.vibe || verdict.vibe);
    feedback(result.note || (result.saved ? `${result.saved} seconds saved.` : 'No change.'), result.saved > 0 ? 'positive' : 'negative');

    let toastIdx = 0;
    if (result.weaknessHit) spawnToast('🎯 WEAKNESS HIT!', 'good', toastIdx++);
    if (result.peeveHit) spawnToast('⚡ PET PEEVE!', 'bad', toastIdx++);
    if (result.saved > 0) {
      spawnToast(result.bonus ? `Bonus: ${result.saved}s sooner!` : `Door ${result.saved}s sooner!`, 'good', toastIdx++);
    } else if (verdict.approach === 'activity' && stageOf(game) === 'showering') {
      spawnToast('Wrong timing!', 'warn', toastIdx++);
    }
    if (result.patienceDelta < 0) {
      spawnToast(`${result.patienceDelta} patience`, 'bad', toastIdx++);
    }
    if (result.angryTriggered) {
      spawnToast('+8s ANGER DELAY!', 'bad', toastIdx++);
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
      $('speech').classList.remove('thinking');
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

  if (e.code === 'Space' || e.key === ' ') {
    e.preventDefault();
    if (!e.repeat) updateHolding(true);
    return;
  }

  const key = e.key.toLowerCase();
  if (key === 'f' && game.event) {
    const crisisBtn = $('crisis-btn');
    if (crisisBtn && !crisisBtn.disabled) {
      e.preventDefault();
      crisisBtn.click();
    }
    return;
  }

  const propMap = { q: 'valve', w: 'bell', e: 'router' };
  if (propMap[key]) {
    const btn = document.querySelector(`[data-prop="${propMap[key]}"]`);
    if (btn && !btn.disabled) {
      e.preventDefault();
      btn.click();
    }
    return;
  }

  const knockMap = { k: 'gentle', b: 'loud' };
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

document.addEventListener('keyup', e => {
  if (e.code === 'Space' || e.key === ' ') {
    updateHolding(false);
  }
});

window.addEventListener('blur', () => updateHolding(false));

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    voice.stop();
    updateHolding(false);
  }
  last = performance.now();
  render();
});
window.addEventListener('pagehide', () => {
  voice.stop();
  updateHolding(false);
});

async function checkApiStatus() {
  try {
    const res = await fetch('/api/status', { headers: { Accept: 'application/json' } });
    if (!res.ok) return;
    const data = await res.json();
    if (data && (data.mode === 'ai' || data.mode === 'scripted')) {
      apiStatusMode = data.mode;
      const aiPill = $('custom-ai-pill');
      if (aiPill) aiPill.hidden = apiStatusMode !== 'ai';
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
    handleEvents();
    render();
    end();
  }
  requestAnimationFrame(frame);
}

// Initial boot
if ($('roommate-name')) $('roommate-name').value = initialRoommate.name;
if ($('roommate-habit')) $('roommate-habit').value = initialRoommate.habit;
initPropsBar();
applyPersonalityVisuals(game.personality);
applyRoommateCopy();
speak(PERSONALITIES[game.personality].line);
soundLabel();
render();
checkApiStatus();
requestAnimationFrame(frame);
