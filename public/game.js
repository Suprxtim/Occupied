export const PERSONALITIES = {
  considerate: { name: 'The decent roommate', line: 'Oh! Someone out there? Give me a moment.', tip: 'Explain what you need. No need to start a war.', doorNote: 'Be right out!', accent: '#5e7d5a' },
  distracted: { name: 'The serial scroller', line: 'Yeah, I’m here. Wait, what time is it?', tip: 'A distraction needs a reality check.', doorNote: 'brb scrolling', accent: '#5a6e82' },
  territorial: { name: 'The bathroom monarch', line: 'I live here too, you know.', tip: 'Try a compromise. Orders will not land well.', doorNote: 'MY domain.', accent: '#8c523e' },
};
export const APPROACHES = ['urgent','activity','compromise','humor','bluff','insult','other'];
export const VIBES = ['laughing','guilt_tripped','deal','sus','unimpressed','panicked','annoyed','neutral'];
export const MEME_PROMPTS = [
  'My bladder is drafting its resignation letter right now.',
  "It's not a want, it's a need. Bathroom speedrun any% please.",
  "Pretty sure there's a free pizza delivery at the door.",
  'The Wi-Fi router just died. I repeat, Wi-Fi is DOWN.',
  "I'll share my midnight Maggi and never mention your search history.",
  'I am fighting actual demons in this hallway, brother.',
  "Your mom just texted saying 'why isn't Rohan answering?'",
  'Treat this like a hostage negotiation and release the toilet.',
  "I'll do dishes for 3 days if you unlock in the next 5 seconds.",
];
const UNAVAILABLE_LINES = {
  showering: {
    considerate: [
      'Sorry, the shower is roaring—say that again louder?',
      'Soap in my eyes and fan on full blast! One sec!',
    ],
    distracted: [
      'Wait what? The showerhead is basically screaming at me.',
      'Hold on, acoustic interference from shampoo mountain.',
    ],
    territorial: [
      'The royal rainstorm drowned out your petition. Try again.',
      'Cannot hear peasant murmurs over peak water pressure.',
    ],
  },
  getting_ready: {
    considerate: [
      'Oops, the hairdryer ate your sentence—what was that?',
      'Brushing my teeth, didn’t catch that! Say it once more?',
    ],
    distracted: [
      'Missed that, my sink concert was peaking. Repeat?',
      'Audio buffered harder than my brain right there.',
    ],
    territorial: [
      'Speak up through the oak! The exhaust fan takes no orders.',
      'My grooming ritual refuses to be interrupted by static.',
    ],
  },
  scrolling: {
    considerate: [
      'Oh gosh, the fan drowned you out—say that again?',
      'Sorry, muffled audio! I’m right here, try one more time.',
    ],
    distracted: [
      'My phone volume is loud and my brain is buffering. Huh?',
      'Wait, a reel auto-played over you. Run that back?',
    ],
    territorial: [
      'Your decree arrived garbled. Submit it again properly.',
      'The bathroom acoustics vetoed that message.',
    ],
  },
};
let unavailableSeq = 0;
export function unavailableReply(stage = 'showering', personality = 'distracted') {
  const stagePool = UNAVAILABLE_LINES[stage] || UNAVAILABLE_LINES.showering;
  const lines = stagePool[personality] || stagePool.distracted;
  return lines[unavailableSeq++ % lines.length];
}
export function quickVerdict(approach, stage = 'showering', personality = 'distracted') {
  if (approach === 'activity') {
    if (stage === 'showering') {
      const replies = {
        considerate: 'I wish I could move this outside, but the shower is still running!',
        distracted: 'Bro, I am literally covered in soap. Where am I supposed to go?',
        territorial: 'You expect me to abandon the shower mid-rinse? Bold and wrong.',
      };
      return { approach, reaction: 'refuse', reply: replies[personality] || replies.distracted, wit: 0, vibe: 'sus', mode: 'local' };
    }
    const replies = {
      getting_ready: {
        considerate: 'Fair point! I can finish my hair at the bedroom mirror.',
        distracted: 'Oh right, I have a whole bedroom mirror for this. Moving!',
        territorial: 'Fine, I will relocate my grooming council out of sympathy.',
      },
      scrolling: {
        considerate: 'Busted—I definitely got distracted on my phone. Coming out!',
        distracted: 'Caught in 4K doomscrolling. Fine, taking this reel to the couch.',
        territorial: 'The throne room wifi is superior, yet I yield this one round.',
      },
    };
    const stageReplies = replies[stage] || replies.scrolling;
    const vibe = personality === 'distracted' ? 'laughing' : personality === 'territorial' ? 'sus' : 'guilt_tripped';
    return { approach, reaction: 'cooperate', reply: stageReplies[personality] || stageReplies.distracted, wit: 0, vibe, mode: 'local' };
  }
  if (approach === 'compromise') {
    const replies = {
      considerate: 'That sounds really fair! Give me a second and it is all yours.',
      distracted: 'Solid trade deal, zero ads. Respect—speeding this up now.',
      territorial: 'A worthy tribute for the Kingdom of Porcelain. I shall expedite.',
    };
    return { approach, reaction: 'cooperate', reply: replies[personality] || replies.distracted, wit: 0, vibe: 'deal', mode: 'local' };
  }
  if (approach === 'urgent') {
    const replies = {
      considerate: 'Oh no, hold on! I am hurrying as fast as I possibly can!',
      distracted: 'Okay okay, code brown/yellow respected. Wrapping up!',
      territorial: 'Urgency noted, commoner. I grant you a slight royal speedup.',
    };
    const vibe = personality === 'considerate' ? 'panicked' : 'guilt_tripped';
    return { approach, reaction: 'cooperate', reply: replies[personality] || replies.distracted, wit: 0, vibe, mode: 'local' };
  }
  return { approach: 'other', reaction: 'refuse', reply: 'Tell me what you actually need out there!', wit: 0, vibe: 'unimpressed', mode: 'local' };
}
export const ROUND_LIMIT = 55;
export const MAX_ROUND = 65; // Kept below OCCUPANT_BASE (68) so holding alone still loses.
export const OCCUPANT_BASE = 68;
export const KNOCK_COOLDOWN = 2;
export const PROP_BUDGET = 2;
export const TRAIT_POOL = ['urgent', 'compromise', 'activity', 'humor', 'bluff'];
export const FALLBACK_SCENARIOS = [
  {
    excuse: 'Trying to fix a crooked eyeliner wing before my video call.',
    stickyNote: 'Eyeliner crisis!!',
    introLine: 'I swear one eye is sharper than the other—give me five minutes!',
    overheardClue: 'If someone actually has an emergency I will literally drop the brush.',
    weakness: 'urgent',
    peeve: 'bluff',
    quickOptions: {
      urgent: 'My bladder is filing a formal grievance right now, please!',
      compromise: 'Finish the other wing at my desk lamp and I will make you chai.',
      activity: 'Your mirror can travel! You have a phone camera and sunlight.',
    },
  },
  {
    excuse: 'Accidentally dyed my fringe bright tangerine with expired toner.',
    stickyNote: 'Do not perceive me',
    introLine: 'Look, it was supposed to be honey blonde. I am negotiating with a towel.',
    overheardClue: 'Honestly if they promise not to photograph my hair I will fold.',
    weakness: 'compromise',
    peeve: 'humor',
    quickOptions: {
      urgent: 'I am literally crossing my legs like a pretzel—I need the toilet!',
      compromise: 'Zero photos, I swear on the fridge leftovers. Swap for two minutes?',
      activity: 'Wrap a towel around it and let me in before disaster strikes!',
    },
  },
  {
    excuse: 'Practicing a calm resignation speech at the foggy mirror.',
    stickyNote: 'Rehearsing speech',
    introLine: 'Okay, hi, sorry—I just need to nail the tone so I do not cry on Zoom.',
    overheardClue: 'I cannot stay mad if someone makes me laugh through the fog.',
    weakness: 'humor',
    peeve: 'urgent',
    quickOptions: {
      urgent: 'Please, my stomach is rehearsing its own exit speech right now!',
      compromise: 'Unlock now and I will play your evil boss for a mock call later.',
      activity: 'Deliver your TED Talk to the toaster—I need porcelain!',
    },
  },
  {
    excuse: 'Fell into a 14-part conspiracy thread about missing left socks.',
    stickyNote: 'brb solving lore',
    introLine: 'Wait—hear me out, the washing machine is definitely running a racket.',
    overheardClue: 'Wait… did the pizza guy text or is someone knocking downstairs?',
    weakness: 'bluff',
    peeve: 'activity',
    quickOptions: {
      urgent: 'Real emergency in the hallway—put the sock lore on pause!',
      compromise: 'Unlock now and I will help interrogate the dryer with you.',
      activity: 'You can doomscroll that thread on the couch, brother!',
    },
  },
  {
    excuse: 'Refusing to leave until I beat level 412 of a block-matching game.',
    stickyNote: 'One more level',
    introLine: 'Just two moves left! I had a five-win streak before you knocked!',
    overheardClue: 'Bro I know I do not even need the sink for this stupid puzzle.',
    weakness: 'activity',
    peeve: 'compromise',
    quickOptions: {
      urgent: 'My urgency meter is at level 999—let me in before I lose!',
      compromise: 'Give me the bathroom and I will watch the extra-lives ad for you.',
      activity: 'Your thumbs work in the living room too! Take the streak outside.',
    },
  },
  {
    excuse: 'Listening to a voice note that is somehow eleven minutes long.',
    stickyNote: '11-min voice note',
    introLine: "She started with 'long story short' nine minutes ago. I am trapped.",
    overheardClue: 'If I hear one actually good roast I am going to lose my composure.',
    weakness: 'humor',
    peeve: 'bluff',
    quickOptions: {
      urgent: 'Stop the podcast and unlock—this hallway situation is real!',
      compromise: 'Come out and we will listen on 2x speed together over snacks.',
      activity: 'Bluetooth exists! Play the trilogy in your bedroom please.',
    },
  },
  {
    excuse: 'Hosting a mandatory skincare summit with seven expired serums.',
    stickyNote: 'SPA IN SESSION',
    introLine: 'Do not rush glass-skin science. The vitamin C is currently contemplating.',
    overheardClue: 'A proper midnight snack tribute could sway the court, perhaps.',
    weakness: 'compromise',
    peeve: 'urgent',
    quickOptions: {
      urgent: 'Your skincare empire can wait—my insides are staging a coup!',
      compromise: 'I offer freshly toasted garlic bread for immediate treaty rights.',
      activity: 'Carry the seven bottles to your dresser and let the sheet mask walk.',
    },
  },
  {
    excuse: 'Refusing to vacate because the bathroom acoustics suit my opera.',
    stickyNote: 'No encore requests',
    introLine: 'Stand back, commoner—I am hitting the high note the hallway deserves.',
    overheardClue: 'Wait… did someone leave my speaker charging near the front door?',
    weakness: 'bluff',
    peeve: 'humor',
    quickOptions: {
      urgent: 'Bravo maestro, now vacate before I provide percussive regret!',
      compromise: 'Step out and I will applaud your final note with zero sarcasm.',
      activity: 'Sing into a stainless-steel bowl in the kitchen, Pavarotti!',
    },
  },
];
const isNonEmptyBounded = (value, maxLen) => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= maxLen;
export function validScenario(s) {
  if (!s || typeof s !== 'object' || Array.isArray(s)) return false;
  if (!isNonEmptyBounded(s.excuse, 110)) return false;
  if (!isNonEmptyBounded(s.stickyNote, 24)) return false;
  if (!isNonEmptyBounded(s.introLine, 160)) return false;
  if (!isNonEmptyBounded(s.overheardClue, 160)) return false;
  if (!TRAIT_POOL.includes(s.weakness) || !TRAIT_POOL.includes(s.peeve) || s.weakness === s.peeve) return false;
  if (!s.quickOptions || typeof s.quickOptions !== 'object' || Array.isArray(s.quickOptions)) return false;
  for (const k of ['urgent', 'compromise', 'activity']) {
    if (!isNonEmptyBounded(s.quickOptions[k], 120)) return false;
  }
  return true;
}
export function validRoast(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return false;
  if (!isNonEmptyBounded(r.nickname, 36)) return false;
  if (!Array.isArray(r.chatLines) || r.chatLines.length !== 2) return false;
  for (const line of r.chatLines) {
    if (!line || typeof line !== 'object' || Array.isArray(line)) return false;
    if (!isNonEmptyBounded(line.sender, 24) || !isNonEmptyBounded(line.text, 140)) return false;
  }
  return true;
}
const SCENARIO_POOLS = {
  considerate: [0, 1, 2],
  distracted: [3, 4, 5],
  territorial: [6, 7],
};
let scenarioCursor = 0;
export function pickFallbackScenario(personality = 'distracted', roommateName = 'Rohan') {
  const pool = SCENARIO_POOLS[personality] || [0, 1, 2, 3, 4, 5, 6, 7];
  const idx = pool[scenarioCursor++ % pool.length];
  const base = FALLBACK_SCENARIOS[idx];
  return {
    excuse: base.excuse,
    stickyNote: base.stickyNote,
    introLine: base.introLine,
    overheardClue: base.overheardClue,
    weakness: base.weakness,
    peeve: base.peeve,
    quickOptions: { ...base.quickOptions },
    roommateName: sanitizeField(roommateName, 20, 'Rohan'),
    mode: 'local',
  };
}
export const HALLWAY_PROPS = {
  valve: { id: 'valve', label: 'Cold Valve', icon: '🥶', key: 'Q', bestStage: 'showering', desc: 'Cut hot water' },
  bell: { id: 'bell', label: 'Doorbell', icon: '🔔', key: 'W', bestStage: 'getting_ready', desc: 'Fake delivery' },
  router: { id: 'router', label: 'Kill Wi-Fi', icon: '📶', key: 'E', bestStage: 'scrolling', desc: 'Pull the plug' },
};
export const CRISIS_EVENTS = {
  tp: { id: 'tp', icon: '🧻', prompt: '“Uh… we are OUT of toilet paper. Slide me a roll!”', actionLabel: 'Toss TP Roll!', duration: 8, solvedSaved: 10, solvedPatience: 12, missedPenalty: 8, solvedLine: 'LIFESAVER! Coming right out!', missedLine: 'Guess I am improvising in here…' },
  towel: { id: 'towel', icon: '🧺', prompt: '“Forgot my towel on the hook outside. Pass it!”', actionLabel: 'Pass Towel!', duration: 8, solvedSaved: 8, solvedPatience: 10, missedPenalty: 7, solvedLine: 'You are a saint. Unlocking shortly!', missedLine: 'Great, now I am air-drying.' },
  speaker: { id: 'speaker', icon: '📣', prompt: '“My Bluetooth speaker is outside—do NOT play an alarm!”', actionLabel: 'Blast Alarm!', duration: 7, solvedSaved: 11, solvedPatience: -6, missedPenalty: 6, solvedLine: 'WHOA TURN IT OFF! I am coming out!', missedLine: 'Phew, thought you were going to blast it.' },
};
const pickRandom = list => list[Math.floor(Math.random() * list.length)];
const sanitizeField = (value, maxLen, fallbackValue = '') => {
  if (typeof value !== 'string') return fallbackValue;
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
  return cleaned || fallbackValue;
};
const WEAKNESS_CLUES = {
  urgent: '“Ugh, if someone actually has an emergency I feel terrible…”',
  compromise: '“I would literally give up this mirror for a decent snack trade.”',
  activity: '“Honestly I could totally do this outside, I just hate admitting it.”',
  humor: '“Nothing breaks my concentration faster than someone being actually funny.”',
  bluff: '“Wait—did I leave something important happening out in the hallway?”',
};
const PEEVE_CLUES = {
  urgent: '“I hate when people whine about how urgent it is. Everybody waits!”',
  compromise: '“Do not try to bribe me with weird chores. Drives me crazy.”',
  activity: '“If one more person tells me to go use the living room I swear…”',
  humor: '“Ugh, I am NOT in the mood for hallway stand-up comedy today.”',
  bluff: '“People always lie about stuff happening outside. Instant mood killer.”',
};
const STAGE_CLUES = {
  showering: ['*Aggressive singing slightly off-key*', '*Shampoo bottle hits the tub floor — thud!*', '*Shower water hisses loudly*'],
  getting_ready: ['*Hair dryer blasts, then clicks off*', '*Aggressive flossing noises*', '*Cabinet door slams shut*'],
  scrolling: ['*Muffled short-video audio loops three times*', '*Snort-laugh echoes from behind the door*', '*Tiny sigh, then another reel starts*'],
};
export const CONSEQUENCES = {
  router: '“I moved the router after your last stunt.” Router unavailable this encounter.',
  favor: '“You helped me last time. I owe you.” Start with +12 patience.',
  noise: '“No more hammering on my door.” Start with −10 patience.',
};
export const OPENINGS = {
  valve: { label: '“Towel’s outside. Finish out here!”', effect: 'COLD SHOWER! Offer an exit', reply: 'Fine! Pass the towel. I am getting out.', cost: 0 },
  bell: { label: '“I’ll get the delivery. You unlock.”', effect: 'DING DONG! Strike a deal', reply: 'Deal. Do not let my food get cold!', cost: 0 },
  router: { label: '“Bathroom first. Wi-Fi second.”', effect: 'WI-FI CUT! Make your demand', reply: 'You win. But I am moving that router.', cost: 6 },
};
export function activeOpening(g) {
  return g.status === 'playing' && g.opening && g.elapsed < g.opening.expires ? { ...OPENINGS[g.opening.id], ...g.opening } : null;
}
export function takeOpening(g) {
  const opening = activeOpening(g);
  if (!opening) return { ok: false };
  g.opening = null;
  g.connectedTricks.push(opening.id);
  const saved = Math.min(4, g.remaining);
  g.remaining -= saved;
  g.patience = Math.max(0, g.patience - opening.cost);
  anger(g);
  finish(g);
  return { ok: true, saved, ...opening };
}
export function nextConsequence(g) {
  if (g.routerHit) return 'router';
  if (g.eventOutcome === 'solved') return 'favor';
  return g.loudUses >= 2 ? 'noise' : null;
}
export function rivalrySnapshot(g) {
  return structuredClone({ emergency: g.emergency, personality: g.personality, roommateName: g.roommateName, habit: g.habit, scenario: g.scenario, weakness: g.weakness, peeve: g.peeve, crisisType: g.crisisType, crisisAt: g.crisisAt, consequence: g.consequence });
}
export function createGame(emergency = 'pee', personality = 'distracted', options = {}) {
  const hasScenario = Boolean(options.scenario && validScenario(options.scenario));
  const scenario = hasScenario
    ? { ...options.scenario, quickOptions: { ...options.scenario.quickOptions } }
    : null;
  const explicitWeakness = TRAIT_POOL.includes(options.weakness) ? options.weakness : null;
  const explicitPeeve = TRAIT_POOL.includes(options.peeve) ? options.peeve : null;
  const weakness = explicitWeakness
    || (scenario && scenario.weakness !== explicitPeeve ? scenario.weakness : null)
    || pickRandom(TRAIT_POOL.filter(t => t !== (explicitPeeve ?? scenario?.peeve)));
  const peeve = (explicitPeeve && explicitPeeve !== weakness)
    ? explicitPeeve
    : (scenario && scenario.peeve !== weakness ? scenario.peeve : pickRandom(TRAIT_POOL.filter(t => t !== weakness)));
  const crisisKeys = Object.keys(CRISIS_EVENTS);
  const crisisType = Object.hasOwn(CRISIS_EVENTS, options.crisisType)
    ? options.crisisType
    : pickRandom(crisisKeys);
  const roommateName = sanitizeField(options.roommateName, 20, 'Rohan');
  const habit = sanitizeField(options.habit, 60, '');
  return {
    emergency, personality, roommateName, habit, scenario, cluesHeard: 0,
    elapsed: 0, remaining: OCCUPANT_BASE, urgency: 0, patience: options.consequence === 'favor' ? 82 : options.consequence === 'noise' ? 60 : 70, messages: 3, requests: 0,
    consequence: Object.hasOwn(CONSEQUENCES, options.consequence) ? options.consequence : null,
    opening: null, connectedTricks: [],
    saved: 0, loudUses: 0, lastKnock: -100, angry: false, heard: false, approaches: [], history: [], highlight: null, status: 'playing',
    holding: false,
    surge: null,
    nextSurgeAt: Number.isFinite(options.surgeAt) ? options.surgeAt : (emergency === 'poop' ? 10 : 12),
    surgesCleared: 0,
    surgesMissed: 0,
    propsUsed: {},
    propHits: 0,
    weakness,
    peeve,
    traitRevealed: { weakness: false, peeve: false },
    crisisType,
    crisisAt: Number.isFinite(options.crisisAt) ? options.crisisAt : 22,
    event: null,
    eventOutcome: 'pending',
    eventsQueue: [],
  };
}
export function stageOf(g) { return g.remaining > 45 ? 'showering' : g.remaining > 22 ? 'getting_ready' : 'scrolling'; }
export function urgencyDisplay(g) {
  return {
    percent: Math.min(100, Math.round(g.urgency)),
    cramping: Boolean(g.surge?.active),
    surgeProgress: g.surge?.progress || 0,
    surgeRemaining: g.surge?.remaining || 0,
    surgeLabel: g.surge?.label || '',
  };
}
export function finish(g) {
  if (g.urgency >= 100 - 1e-9 || g.elapsed >= MAX_ROUND - 1e-9) { g.urgency = 100; g.status = 'lost'; }
  else if (g.remaining <= 1e-9) { g.remaining = 0; g.status = 'won'; }
  return g;
}
export function setHolding(g, isHolding) {
  if (g.status !== 'playing') return false;
  g.holding = Boolean(isHolding);
  return g.holding;
}
export function drainEvents(g) {
  const drained = Array.isArray(g.eventsQueue) ? g.eventsQueue.slice() : [];
  g.eventsQueue = [];
  return drained;
}
export function tick(g, seconds) {
  if (g.status !== 'playing' || !Number.isFinite(seconds) || seconds <= 0) return g;
  if (!Array.isArray(g.eventsQueue)) g.eventsQueue = [];
  const baseRate = 100 / ROUND_LIMIT;
  let left = seconds;
  while (left > 1e-9 && g.status === 'playing') {
    const dt = Math.min(0.1, left);
    left = Math.max(0, left - dt);
    if (!g.surge && !g.event && g.elapsed + 1e-9 >= g.nextSurgeAt) {
      const duration = g.emergency === 'poop' ? 4.2 : 4.5;
      const labels = g.emergency === 'poop'
        ? ['Cramp wave! Hold it!', 'Code brown tremor!', 'Emergency clench!']
        : ['Urgency spike! Hold it!', 'Bladder alert! Breathe!', 'Hold the line!'];
      g.surge = {
        active: true,
        remaining: duration,
        duration,
        progress: 0,
        label: labels[g.surgesCleared % labels.length],
      };
      g.eventsQueue.push({ type: 'surge_start', label: g.surge.label });
    } else if (!g.surge && g.event && g.elapsed + 1e-9 >= g.nextSurgeAt) {
      g.nextSurgeAt = g.elapsed + 4;
    }
    let rate = baseRate;
    if (g.surge?.active) {
      if (g.holding) {
        rate = baseRate * 0.45;
        g.surge.progress = Math.min(100, g.surge.progress + dt * 44);
      } else {
        rate = baseRate * (g.emergency === 'poop' ? 2.8 : 2.3);
      }
      g.surge.remaining -= dt;
      if (g.surge.progress >= 100) {
        g.surge = null;
        g.surgesCleared++;
        g.urgency = Math.max(0, g.urgency - 6);
        g.nextSurgeAt = g.elapsed + 14;
        g.eventsQueue.push({ type: 'surge_clear', relief: 6 });
      } else if (g.surge.remaining <= 0) {
        g.surge = null;
        g.surgesMissed++;
        g.urgency = Math.min(100, g.urgency + 5);
        g.nextSurgeAt = g.elapsed + 14;
        g.eventsQueue.push({ type: 'surge_miss', spike: 5 });
      }
    }
    g.elapsed += dt;
    g.remaining = Math.max(0, g.remaining - dt);
    g.urgency = Math.min(100, g.urgency + rate * dt);
    if (g.eventOutcome === 'pending' && !g.event && !g.surge && g.elapsed + 1e-9 >= g.crisisAt && g.remaining > 10 && g.urgency < 88) {
      const tpl = CRISIS_EVENTS[g.crisisType] || CRISIS_EVENTS.tp;
      g.event = { ...tpl, remaining: tpl.duration };
      g.eventsQueue.push({ type: 'crisis_start', event: { ...g.event } });
    }
    if (g.event) {
      g.event.remaining -= dt;
      if (g.event.remaining <= 0) {
        const tpl = g.event;
        g.event = null;
        g.eventOutcome = 'missed';
        g.remaining += tpl.missedPenalty;
        g.patience = Math.max(0, g.patience - (tpl.id === 'speaker' ? 0 : 8));
        anger(g);
        g.eventsQueue.push({ type: 'crisis_miss', penalty: tpl.missedPenalty, line: tpl.missedLine, id: tpl.id });
      }
    }
    finish(g);
  }
  return g;
}
export function waitBeat(g) {
  if (g.status !== 'playing' || g.surge?.active || g.event) return 0;
  const start = g.elapsed;
  const stage = stageOf(g);
  // Stop at the next decision, rather than skipping through a reaction window.
  while (g.elapsed - start < 3 - 1e-9 && g.status === 'playing') {
    tick(g, Math.min(.1, 3 - (g.elapsed - start)));
    if (g.surge?.active || g.event || stageOf(g) !== stage) break;
  }
  return g.elapsed - start;
}
export function listenAtDoor(g) {
  if (g.status !== 'playing' || g.surge?.active || g.event) {
    return { advanced: 0, clue: '', hinted: null };
  }
  const start = g.elapsed;
  const stage = stageOf(g);
  while (g.elapsed - start < 2.5 - 1e-9 && g.status === 'playing') {
    tick(g, Math.min(0.1, 2.5 - (g.elapsed - start)));
    if (g.surge?.active || g.event || stageOf(g) !== stage) break;
  }
  const advanced = g.elapsed - start;
  const heard = g.cluesHeard || 0;
  let clue = '';
  let hinted = 'flavor';
  if (heard === 0) {
    hinted = 'weakness';
    clue = g.scenario?.overheardClue || WEAKNESS_CLUES[g.weakness] || WEAKNESS_CLUES.compromise;
  } else if (heard === 1) {
    hinted = 'peeve';
    clue = PEEVE_CLUES[g.peeve] || PEEVE_CLUES.urgent;
  } else {
    const pool = STAGE_CLUES[stageOf(g)] || STAGE_CLUES.scrolling;
    clue = pool[(heard - 2) % pool.length];
  }
  g.cluesHeard = heard + 1;
  return { advanced, clue, hinted };
}
export function useProp(g, propId) {
  if (g.consequence === 'router' && propId === 'router') return { ok: false, note: 'Router moved. Try another opening.' };
  if (g.status !== 'playing' || !Object.hasOwn(HALLWAY_PROPS, propId) || g.propsUsed?.[propId] || Object.keys(g.propsUsed || {}).length >= PROP_BUDGET) {
    return {
      ok: false,
      hit: false,
      propId,
      saved: 0,
      patienceDelta: 0,
      angryTriggered: false,
      vibe: 'neutral',
      line: '',
      note: g.propsUsed?.[propId] ? 'Already used.' : Object.keys(g.propsUsed || {}).length >= PROP_BUDGET ? 'Both tricks used. Negotiate or hold on.' : 'Cannot use that prop right now.',
    };
  }
  if (!g.propsUsed) g.propsUsed = {};
  g.propsUsed[propId] = true;
  const stage = stageOf(g);
  let saved = 0;
  let patienceRaw = -6;
  let vibe = 'unimpressed';
  let line = '';
  let note = '';
  if (propId === 'valve') {
    if (stage === 'showering') {
      saved = 12; patienceRaw = -12; vibe = 'panicked';
      line = 'AAH! Freezing cold water! Okay okay I am rinsing fast!';
      note = 'CLUTCH! Cold water cut 12s (-12 patience).';
    } else {
      saved = 0; patienceRaw = -6; vibe = 'sus';
      line = 'Why are you messing with the water pipes? I am not even showering!';
      note = 'Wrong timing — shower is already off (-6 patience).';
    }
  } else if (propId === 'bell') {
    if (stage === 'getting_ready') {
      if (g.personality === 'territorial') {
        saved = 4; patienceRaw = -8; vibe = 'panicked';
        line = 'Nice try, I did not order anything—but fine, checking.';
        note = 'Fake doorbell saved 4s (-8 patience).';
      } else {
        saved = 9; patienceRaw = -6; vibe = 'panicked';
        line = 'Is that my order?! Hold on, wrapping up!';
        note = 'GOT HIM! Fake doorbell saved 9s (-6 patience).';
      }
    } else if (stage === 'scrolling') {
      saved = 6; patienceRaw = -5; vibe = 'sus';
      line = 'Wait who is at the door? Okay give me a sec.';
      note = 'Bell rattled him: 6s saved (-5 patience).';
    } else {
      saved = 0; patienceRaw = -6; vibe = 'unimpressed';
      line = 'I am literally soaked, tell them to leave it at the door!';
      note = 'Too early — he cannot answer while showering (-6 patience).';
    }
  } else if (propId === 'router') {
    if (stage === 'scrolling') {
      saved = 14; patienceRaw = -8; vibe = 'panicked';
      line = 'WHO KILLED THE WI-FI?! My video froze! I am coming out!';
      note = 'CRITICAL HIT! Wi-Fi dead — 14s saved (-8 patience)!';
    } else if (stage === 'getting_ready') {
      saved = 4; patienceRaw = -5; vibe = 'annoyed';
      line = 'Did the Wi-Fi just blink? Stop touching the router!';
      note = 'Partial hit: 4s saved (-5 patience).';
    } else {
      saved = 0; patienceRaw = -6; vibe = 'unimpressed';
      line = 'Bro the Wi-Fi does not turn off the shower.';
      note = 'Wrong timing — wait until he starts scrolling (-6 patience).';
    }
  }
  if (saved > 0) {
    g.propHits++;
    g.remaining = Math.max(0, g.remaining - saved);
  }
  if ((propId === 'valve' && stage === 'showering') || (propId === 'bell' && stage === 'getting_ready') || (propId === 'router' && stage === 'scrolling')) {
    g.opening = { id: propId, expires: g.elapsed + 8 };
    if (propId === 'router') g.routerHit = true;
  }
  const prevPatience = g.patience;
  const wasAngry = g.angry;
  g.patience = Math.max(0, Math.min(100, g.patience + patienceRaw));
  const patienceDelta = g.patience - prevPatience;
  anger(g);
  const angryTriggered = !wasAngry && g.angry;
  finish(g);
  return { ok: true, hit: saved > 0, propId, saved, patienceDelta, angryTriggered, vibe, line, note };
}
export function resolveEvent(g) {
  if (g.status !== 'playing' || !g.event) {
    return { ok: false, saved: 0, patienceDelta: 0, angryTriggered: false, line: '', vibe: 'neutral', note: 'No active event.' };
  }
  const ev = g.event;
  g.event = null;
  g.eventOutcome = 'solved';
  g.remaining = Math.max(0, g.remaining - ev.solvedSaved);
  const prevPatience = g.patience;
  const wasAngry = g.angry;
  g.patience = Math.max(0, Math.min(100, g.patience + ev.solvedPatience));
  const patienceDelta = g.patience - prevPatience;
  anger(g);
  const angryTriggered = !wasAngry && g.angry;
  finish(g);
  return {
    ok: true,
    id: ev.id,
    saved: ev.solvedSaved,
    patienceDelta,
    angryTriggered,
    line: ev.solvedLine,
    vibe: ev.id === 'speaker' ? 'panicked' : 'deal',
    note: `${ev.actionLabel} ${ev.solvedSaved}s saved (${ev.solvedPatience >= 0 ? '+' : ''}${ev.solvedPatience} patience).`,
  };
}
export function knock(g, strength) {
  if (g.status !== 'playing' || !['gentle','normal','loud'].includes(strength)) return { ok: false, saved: 0, cost: 0, repeated: false, angryTriggered: false, loudLimitReached: false };
  if (g.elapsed - g.lastKnock < KNOCK_COOLDOWN - 1e-9) return { ok: false, line: `Give them a moment. Knocks need ${KNOCK_COOLDOWN} seconds between them.`, saved: 0, cost: 0, repeated: false, angryTriggered: false, loudLimitReached: false };
  const prevLastKnock = g.lastKnock;
  const repeated = g.elapsed - prevLastKnock < 10 - 1e-9;
  g.lastKnock = g.elapsed; g.heard = true;
  let rawCost = strength === 'gentle' ? 1 : strength === 'normal' ? 4 : 16;
  if (repeated) rawCost += 6;
  let saved = 0;
  if (strength === 'loud' && g.loudUses < 3) { g.remaining = Math.max(0, g.remaining - 3); g.loudUses++; saved = 3; }
  const loudLimitReached = strength === 'loud' && saved === 0;
  const prevPatience = g.patience;
  g.patience = Math.max(0, g.patience - rawCost);
  const cost = prevPatience - g.patience;
  const wasAngry = g.angry;
  anger(g);
  const angryTriggered = !wasAngry && g.angry;
  finish(g);
  const line = loudLimitReached ? 'Banging again is not going to make this go any faster.'
    : strength === 'loud' ? 'I HEARD you. The door is not going to open faster if you break it.'
    : repeated ? 'Yes, still here. You knocked ten seconds ago.'
    : strength === 'gentle' ? PERSONALITIES[g.personality].line
    : 'Someone is in here! Give me a minute.';
  return { ok: true, line, saved, cost, repeated, angryTriggered, loudLimitReached };
}
function anger(g) { if (g.patience === 0 && !g.angry) { g.remaining += 8; g.angry = true; } }
export function validVerdict(v) {
  if (!v || !['cooperate','negotiate','refuse','annoyed'].includes(v.reaction) || !APPROACHES.includes(v.approach) || typeof v.reply !== 'string' || v.reply.trim().length === 0 || v.reply.length > 220) return false;
  if (v.wit !== undefined && (!Number.isInteger(v.wit) || v.wit < 0 || v.wit > 2)) return false;
  if (v.vibe !== undefined && !VIBES.includes(v.vibe)) return false;
  return true;
}
export function negotiate(g, v) {
  if (g.status !== 'playing' || !validVerdict(v)) return { saved: 0, patienceDelta: 0, angryTriggered: false, repeated: false, bonus: false, weaknessHit: false, peeveHit: false, wit: 0, vibe: 'neutral', note: 'No change.' };
  if (activeOpening(g) && v.approach === 'compromise' && v.reaction === 'cooperate') {
    const before = g.patience;
    const wasAngry = g.angry;
    const connected = takeOpening(g);
    return { saved: connected.saved, patienceDelta: g.patience - before, angryTriggered: !wasAngry && g.angry, repeated: false, bonus: true, weaknessHit: false, peeveHit: false, wit: 0, vibe: 'deal', note: `CONNECTED! Your trick made the deal possible. ${connected.saved}s saved.` };
  }
  const repeated = g.approaches.includes(v.approach);
  const prevPatience = g.patience;
  const wasAngry = g.angry;
  const stage = stageOf(g);
  const wit = Number.isInteger(v.wit) ? v.wit : 0;
  let vibe = VIBES.includes(v.vibe)
    ? v.vibe
    : (v.approach === 'insult' || v.reaction === 'annoyed' ? 'annoyed'
      : v.approach === 'compromise' && v.reaction === 'cooperate' ? 'deal'
      : v.reaction === 'cooperate' ? 'guilt_tripped'
      : 'unimpressed');
  let benefit = 0;
  let bonus = false;
  let weaknessHit = false;
  let peeveHit = false;
  let flatJoke = false;
  let bluffCaught = false;
  if (v.approach === 'insult') g.patience = Math.max(0, g.patience - 20);
  else if (!repeated && g.patience > 0 && v.approach === g.peeve && v.approach !== 'insult' && v.approach !== 'other') {
    if (!g.traitRevealed) g.traitRevealed = { weakness: false, peeve: false };
    g.traitRevealed.peeve = true;
    g.patience = Math.max(0, g.patience - 10);
    benefit = 0;
    peeveHit = true;
    vibe = 'annoyed';
  } else if (v.reaction === 'annoyed') g.patience = Math.max(0, g.patience - 8);
  else if (!repeated && v.approach === 'humor' && wit === 0 && g.patience > 0) {
    g.patience = Math.max(0, g.patience - 3);
    flatJoke = true;
  } else if (!repeated && v.approach === 'bluff' && v.reaction === 'cooperate' && g.personality === 'territorial' && g.patience > 0) {
    g.patience = Math.max(0, g.patience - 4);
    bluffCaught = true;
  } else if (!repeated && v.reaction === 'cooperate' && v.approach !== 'other' && g.patience > 0) {
    let patienceGain = 3;
    if (v.approach === 'activity') benefit = stage === 'scrolling' ? 18 : stage === 'getting_ready' ? 10 : 0;
    else if (v.approach === 'compromise') benefit = 10;
    else if (v.approach === 'humor') { benefit = wit >= 2 ? 10 : 6; patienceGain = wit >= 2 ? 6 : 4; }
    else if (v.approach === 'bluff') {
      if (g.personality === 'distracted') { benefit = 12; bonus = true; }
      else benefit = 6;
    } else benefit = 8;
    if (benefit > 0) {
      if (g.personality === 'territorial' && v.approach === 'compromise') { benefit += 4; bonus = true; }
      if (g.personality === 'considerate' && v.approach === 'urgent') { benefit += 4; bonus = true; }
      benefit = Math.min(benefit, 24 - g.saved);
      if (benefit > 0 && v.approach === g.weakness) {
        if (!g.traitRevealed) g.traitRevealed = { weakness: false, peeve: false };
        g.traitRevealed.weakness = true;
        const extra = Math.min(6, 24 - g.saved - benefit);
        benefit += extra;
        bonus = true;
        weaknessHit = true;
        patienceGain += 5;
      }
      if (benefit > 0) {
        g.approaches.push(v.approach);
        g.saved += benefit; g.remaining = Math.max(0, g.remaining - benefit);
        g.patience = Math.min(100, g.patience + patienceGain);
      } else {
        bonus = false;
      }
    }
  }
  anger(g);
  const angryTriggered = !wasAngry && g.angry;
  finish(g);
  const patienceDelta = g.patience - prevPatience;
  const note = peeveHit ? 'PET PEEVE! He HATES that approach (-10 patience).'
    : benefit > 0
      ? (weaknessHit ? `WEAKNESS HIT! That landed huge. ${benefit} seconds saved (+${patienceDelta} patience).`
        : v.approach === 'humor'
          ? (wit >= 2 ? `You cracked him up! ${benefit} seconds saved (+${patienceDelta} patience).` : `Got a chuckle out of him. ${benefit} seconds saved (+${patienceDelta} patience).`)
        : v.approach === 'bluff' && bonus
          ? `He fell for that bluff! ${benefit} seconds saved (personality bonus).`
        : bonus ? `They really responded to that. ${benefit} seconds saved (personality bonus).`
        : `They are hurrying. ${benefit} seconds saved.`)
    : flatJoke ? 'Joke fell flat (-3 patience). Try something sharper.'
    : bluffCaught ? 'He saw right through that bluff (-4 patience).'
    : v.approach === 'insult'
      ? (patienceDelta < 0 ? `Insulting them backfired. ${Math.abs(patienceDelta)} patience lost.` : 'Insulting them backfired. No patience left.')
      : v.reaction === 'annoyed'
        ? (patienceDelta < 0 ? `They sounded annoyed. ${Math.abs(patienceDelta)} patience lost.` : 'They sounded annoyed. No patience left.')
        : repeated ? 'You already tried that approach. No extra time saved.'
        : v.approach === 'activity' && stage === 'showering' ? 'The shower is still running. Save that argument for later.'
        : g.patience === 0 ? 'They are out of patience and ignoring requests. No time saved.'
        : g.saved >= 24 && v.reaction === 'cooperate' && v.approach !== 'other' ? 'They are already hurrying as much as they will. 24-second cap reached.'
        : 'No time saved. Watch the clues and change your approach.';
  return { saved: benefit, patienceDelta, angryTriggered, repeated, bonus, weaknessHit, peeveHit, wit, vibe, note };
}
export function score(g) {
  if (g.status !== 'won') return 0;
  return Math.round((100 - g.urgency) * 8 + g.patience * 3 + g.surgesCleared * 75 + g.propHits * 100 + (g.eventOutcome === 'solved' ? 120 : 0) + (g.emergency === 'poop' ? 150 : 0));
}
export function rankOf(g) {
  if (g.status !== 'won') return 'F';
  const s = score(g);
  return s >= 1000 ? 'S' : s >= 750 ? 'A' : s >= 500 ? 'B' : 'C';
}
export function nicknameOf(g) {
  if (g.status !== 'won') return 'The Unfortunate';
  if (g.propsUsed?.router && g.propHits > 0) return 'The Router Assassin';
  if (g.propsUsed?.valve && g.propHits > 0) return 'The Cold-Water Menace';
  if (g.propsUsed?.bell && g.propHits > 0) return 'The Delivery Trickster';
  if (g.surgesCleared >= 2) return 'Iron Bladder';
  if (g.patience >= 75) return 'Porcelain Diplomat';
  if (g.angry) return 'Chaos Negotiator';
  return 'Hallway Survivor';
}
