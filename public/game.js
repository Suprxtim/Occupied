export const PERSONALITIES = {
  considerate: { name: 'The decent roommate', line: 'Oh! Someone out there? Give me a moment.', tip: 'Explain what you need. No need to start a war.' },
  distracted: { name: 'The serial scroller', line: 'Yeah, I’m here. Wait, what time is it?', tip: 'A distraction needs a reality check.' },
  territorial: { name: 'The bathroom monarch', line: 'I live here too, you know.', tip: 'Try a compromise. Orders will not land well.' },
};
export function createGame(emergency = 'pee', personality = 'distracted') {
  return { emergency, personality, elapsed: 0, remaining: 105, patience: 70, messages: 3, requests: 0,
    saved: 0, loudUses: 0, lastKnock: -100, angry: false, heard: false, approaches: [], history: [], status: 'playing' };
}
export function stageOf(g) { return g.remaining > 70 ? 'showering' : g.remaining > 38 ? 'getting_ready' : 'scrolling'; }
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
  if (g.status !== 'playing' || !['gentle','normal','loud'].includes(strength)) return { ok: false };
  if (g.elapsed - g.lastKnock < 5) return { ok: false, line: 'Give them a moment. Knocks need 5 seconds between them.' };
  const repeated = g.elapsed - g.lastKnock < 10;
  g.lastKnock = g.elapsed; g.heard = true;
  let cost = strength === 'gentle' ? 1 : strength === 'normal' ? 4 : 18;
  if (repeated) cost += 6;
  if (strength === 'loud' && g.loudUses < 3) { g.remaining -= 3; g.loudUses++; }
  g.patience = Math.max(0, g.patience - cost);
  anger(g); finish(g);
  return { ok: true, line: strength === 'loud' ? 'I HEARD you. The door is not going to open faster if you break it.' : repeated ? 'Yes, still here. You knocked ten seconds ago.' : strength === 'gentle' ? PERSONALITIES[g.personality].line : 'Someone is in here! Give me a minute.' };
}
function anger(g) { if (g.patience === 0 && !g.angry) { g.remaining += 10; g.angry = true; } }
export const APPROACHES = ['urgent','activity','compromise','insult','other'];
export function validVerdict(v) {
  return !!v && ['cooperate','negotiate','refuse','annoyed'].includes(v.reaction) && APPROACHES.includes(v.approach) && typeof v.reply === 'string' && v.reply.trim().length > 0 && v.reply.length <= 220;
}
export function negotiate(g, v) {
  if (g.status !== 'playing' || !validVerdict(v)) return { saved: 0, note: 'No change.' };
  const repeated = g.approaches.includes(v.approach);
  g.approaches.push(v.approach);
  let benefit = 0;
  if (v.approach === 'insult') g.patience = Math.max(0, g.patience - 20);
  else if (v.reaction === 'annoyed') g.patience = Math.max(0, g.patience - 8);
  else if (!repeated && v.reaction === 'cooperate' && v.approach !== 'other' && g.patience > 0) {
    benefit = v.approach === 'activity' ? (stageOf(g) === 'scrolling' ? 18 : stageOf(g) === 'getting_ready' ? 10 : 0) : v.approach === 'compromise' ? 10 : 8;
    if (g.personality === 'territorial' && v.approach === 'compromise') benefit += 4;
    if (g.personality === 'considerate' && v.approach === 'urgent') benefit += 4;
    benefit = Math.min(benefit, 24 - g.saved);
    g.saved += benefit; g.remaining -= benefit;
    g.patience = Math.min(100, g.patience + 3);
  }
  anger(g); finish(g);
  return { saved: benefit, note: benefit ? `They are hurrying. ${benefit} seconds saved.` : repeated ? 'You already tried that approach. No extra time saved.' : v.approach === 'activity' && stageOf(g) === 'showering' ? 'The shower is still running. That argument is too early.' : 'No time saved. Watch the clues and change your approach.' };
}
export function score(g) { return g.status === 'won' ? Math.round((90 - g.elapsed) * 10 + g.patience * 2) : 0; }
