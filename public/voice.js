// Use the browser's installed voices; Gemini still writes the dialogue.
export class RohanVoice {
  constructor({ synth = globalThis.speechSynthesis, Utterance = globalThis.SpeechSynthesisUtterance, onSpeaking = () => {}, onUnavailable = () => {} } = {}) {
    this.synth = synth; this.Utterance = Utterance; this.onSpeaking = onSpeaking; this.onUnavailable = onUnavailable;
    this.sequence = 0; this.timer = null;
    try { synth?.getVoices(); } catch {}
  }
  stop() {
    this.sequence++; clearTimeout(this.timer);
    this.current = null;
    try { this.synth?.cancel(); } catch {}
    this.onSpeaking(false);
  }
  say(text, enabled = true) {
    this.stop();
    if (!enabled || !text?.trim()) return;
    if (!this.synth || !this.Utterance) { this.onUnavailable(); return; }
    const sequence = this.sequence;
    try {
      const utterance = new this.Utterance(text);
      const voices = this.synth.getVoices().filter(v => /^en\b/i.test(v.lang));
      const local = voices.filter(v => v.localService);
      const pool = local.length ? local : voices;
      const voice = pool.find(v => /ravi|rishi|david|mark|daniel|george/i.test(v.name)) || pool.find(v => /^en-IN/i.test(v.lang)) || pool[0];
      if (voice) utterance.voice = voice;
      utterance.lang = voice?.lang || 'en-US'; utterance.rate = 1.06; utterance.pitch = .9; utterance.volume = 1;
      const finish = failed => {
        if (sequence !== this.sequence) return;
        clearTimeout(this.timer); this.onSpeaking(false);
        if (failed) this.onUnavailable();
      };
      utterance.onstart = () => { if (sequence === this.sequence) this.onSpeaking(true); };
      utterance.onend = () => finish(false);
      utterance.onerror = event => finish(!['canceled','interrupted'].includes(event.error));
      // Prevent a stalled browser speech service from leaving ambience ducked forever.
      this.timer = setTimeout(() => { if (sequence === this.sequence) { this.stop(); this.onUnavailable(); } },15000);
      this.synth.speak(utterance);
      // Retain until the next reply; some browsers otherwise drop utterances early.
      this.current = utterance;
    } catch { this.stop(); this.onUnavailable(); }
  }
}
