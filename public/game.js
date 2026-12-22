export const PERSONALITIES = {
  considerate: { name: 'The decent roommate', line: 'Oh! Someone out there? Give me a moment.', tip: 'Explain what you need. No need to start a war.', doorNote: 'Be right out!', accent: '#5e7d5a' },
  distracted: { name: 'The serial scroller', line: 'Yeah, I’m here. Wait, what time is it?', tip: 'A distraction needs a reality check.', doorNote: 'brb scrolling', accent: '#5a6e82' },
  territorial: { name: 'The bathroom monarch', line: 'I live here too, you know.', tip: 'Try a compromise. Orders will not land well.', doorNote: 'MY domain.', accent: '#8c523e' },
};
export function createGame(emergency = 'pee', personality = 'distracted') {
  return { emergency, personality, elapsed: 0, remaining: 105, patience: 70, messages: 3, requests: 0,
    saved: 0, loudUses: 0, lastKnock: -100, angry: false, heard: false, approaches: [], history: [], status: 'playing' };
}
export function stageOf(g) { return g.remaining > 70 ? 'showering' : g.remaining > 38 ? 'getting_ready' : 'scrolling'; }
export function urgencyDisplay(g) {
  const base = Math.min(100, Math.floor(g.elapsed / 90 * 100));
  if (g.emergency !== 'poop' || g.status !== 'playing' || g.elapsed <= 5 || g.elapsed >= 88) {
    return { percent: base, cramping: false };
  }
  const wave = Math.sin(g.elapsed * 0.55);
  const boost = Math.max(0, wave) * 8;
  return { percent: Math.min(99, Math.round(base + boost)), cramping: wave > 0.65 };
}
export function finish(g) {
  if (g.elapsed >= 90) g.status = 'lost';
  else if (g.remaining <= 0) g.status = 'won';
  return g;
}
export function tick(g, seconds) {
  if (g.status !== 'playing') return g;
  const step = Math.max(0, Math.min(seconds, 90 - g.elapsed, g.remaining));
  g.elapsed += step; g.remaining -= step;
  return finish(g);
}
export function knock(g, strength) {
  if (g.status !== 'playing' || !['gentle','normal','loud'].includes(strength)) return { ok: false, saved: 0, cost: 0, repeated: false, angryTriggered: false, loudLimitReached: false };
  if (g.elapsed - g.lastKnock < 5) return { ok: false, line: 'Give them a moment. Knocks need 5 seconds between them.', saved: 0, cost: 0, repeated: false, angryTriggered: false, loudLimitReached: false };
  const prevLastKnock = g.lastKnock;
  const repeated = g.elapsed - prevLastKnock < 10;
  g.lastKnock = g.elapsed; g.heard = true;
  let rawCost = strength === 'gentle' ? 1 : strength === 'normal' ? 4 : 18;
  if (repeated) rawCost += 6;
  let saved = 0;
  if (strength === 'loud' && g.loudUses < 3) { g.remaining -= 3; g.loudUses++; saved = 3; }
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
function anger(g) { if (g.patience === 0 && !g.angry) { g.remaining += 10; g.angry = true; } }
export const APPROACHES = ['urgent','activity','compromise','insult','other'];
export function validVerdict(v) {
  return !!v && ['cooperate','negotiate','refuse','annoyed'].includes(v.reaction) && APPROACHES.includes(v.approach) && typeof v.reply === 'string' && v.reply.trim().length > 0 && v.reply.length <= 220;
}
export function negotiate(g, v) {
  if (g.status !== 'playing' || !validVerdict(v)) return { saved: 0, patienceDelta: 0, angryTriggered: false, repeated: false, bonus: false, note: 'No change.' };
  const repeated = g.approaches.includes(v.approach);
  const prevPatience = g.patience;
  const wasAngry = g.angry;
  const stage = stageOf(g);
  let benefit = 0;
  let bonus = false;
  if (v.approach === 'insult') g.patience = Math.max(0, g.patience - 20);
  else if (v.reaction === 'annoyed') g.patience = Math.max(0, g.patience - 8);
  else if (!repeated && v.reaction === 'cooperate' && v.approach !== 'other' && g.patience > 0) {
    benefit = v.approach === 'activity' ? (stage === 'scrolling' ? 18 : stage === 'getting_ready' ? 10 : 0) : v.approach === 'compromise' ? 10 : 8;
    if (benefit > 0) {
      if (g.personality === 'territorial' && v.approach === 'compromise') { benefit += 4; bonus = true; }
      if (g.personality === 'considerate' && v.approach === 'urgent') { benefit += 4; bonus = true; }
      benefit = Math.min(benefit, 24 - g.saved);
      if (benefit > 0) {
        g.approaches.push(v.approach);
        g.saved += benefit; g.remaining -= benefit;
        g.patience = Math.min(100, g.patience + 3);
      } else {
        bonus = false;
      }
    }
  }
  anger(g);
  const angryTriggered = !wasAngry && g.angry;
  finish(g);
  const patienceDelta = g.patience - prevPatience;
  const note = benefit > 0
    ? (bonus ? `They really responded to that. ${benefit} seconds saved (personality bonus).` : `They are hurrying. ${benefit} seconds saved.`)
    : v.approach === 'insult'
      ? (patienceDelta < 0 ? `Insulting them backfired. ${Math.abs(patienceDelta)} patience lost.` : 'Insulting them backfired. No patience left.')
      : v.reaction === 'annoyed'
        ? (patienceDelta < 0 ? `They sounded annoyed. ${Math.abs(patienceDelta)} patience lost.` : 'They sounded annoyed. No patience left.')
        : repeated ? 'You already tried that approach. No extra time saved.'
        : v.approach === 'activity' && stage === 'showering' ? 'The shower is still running. Save that argument for later.'
        : g.patience === 0 ? 'They are out of patience and ignoring requests. No time saved.'
        : g.saved >= 24 && v.reaction === 'cooperate' && v.approach !== 'other' ? 'They are already hurrying as much as they will. 24-second cap reached.'
        : 'No time saved. Watch the clues and change your approach.';
  return { saved: benefit, patienceDelta, angryTriggered, repeated, bonus, note };
}
export function score(g) { return g.status === 'won' ? Math.round((90 - g.elapsed) * 10 + g.patience * 2) : 0; }
