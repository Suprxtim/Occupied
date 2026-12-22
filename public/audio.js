// All effects are synthesized locally: no downloads, autoplay, or API calls.
export class GameAudio {
  constructor() { this.enabled = true; this.context = null; this.master = null; this.scene = ''; this.nodes = []; this.interval = null; }
  async unlock() {
    if (!this.enabled) return false;
    try {
      const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Context) return false;
      if (!this.context) {
        this.context = new Context();
        this.master = this.context.createGain(); this.master.gain.value = .7; this.master.connect(this.context.destination);
        this.noise = this.context.createBuffer(1,this.context.sampleRate * 2,this.context.sampleRate);
        const samples = this.noise.getChannelData(0);
        for (let i=0;i<samples.length;i++) samples[i]=Math.random()*2-1;
      }
      if (this.context.state === 'suspended') await this.context.resume();
      return this.context.state === 'running';
    } catch { return false; }
  }
  async setEnabled(enabled) {
    this.enabled = enabled;
    if (this.master) this.master.gain.value = enabled ? .7 : 0;
    this.stopScene();
    return enabled ? this.unlock() : false;
  }
  stopScene() {
    clearInterval(this.interval); this.interval = null;
    for (const node of this.nodes) { try { node.stop?.(); node.disconnect(); } catch {} }
    this.nodes = []; this.scene = '';
  }
  setScene(stage, active) {
    const next = this.enabled && active && this.context?.state === 'running' ? stage : '';
    if (next === this.scene) return;
    this.stopScene(); this.scene = next;
    if (!next) return;
    if (next === 'scrolling') {
      const phone = () => { this.tone(620,.09,.08); this.tone(780,.12,.06,.16); this.tone(520,.08,.06,.35); };
      phone(); this.interval = setInterval(phone,1800); return;
    }
    const source = this.context.createBufferSource(); source.buffer = this.noise; source.loop = true;
    const filter = this.context.createBiquadFilter(); filter.type = next === 'showering' ? 'highpass' : 'lowpass'; filter.frequency.value = next === 'showering' ? 700 : 1300;
    const gain = this.context.createGain(); gain.gain.value = next === 'showering' ? .10 : .14;
    source.connect(filter); filter.connect(gain); gain.connect(this.master); source.start();
    this.nodes.push(source,filter,gain);
    if (next === 'getting_ready') {
      const motor = this.context.createOscillator(); motor.type = 'sawtooth'; motor.frequency.value = 115;
      const hum = this.context.createGain(); hum.gain.value = .018; motor.connect(hum); hum.connect(this.master); motor.start(); this.nodes.push(motor,hum);
    }
  }
  tone(frequency=440,duration=.12,volume=.15,delay=0) {
    if (!this.enabled || this.context?.state !== 'running') return;
    const at = this.context.currentTime+delay, o = this.context.createOscillator(), g = this.context.createGain();
    o.type='sine'; o.frequency.value=frequency; g.gain.setValueAtTime(volume,at); g.gain.exponentialRampToValueAtTime(.001,at+duration);
    o.connect(g); g.connect(this.master); o.start(at); o.stop(at+duration);
    o.onended = () => {o.disconnect();g.disconnect();};
  }
  knock(loud=false) {
    if (!this.enabled || this.context?.state !== 'running') return;
    for(let i=0;i<(loud?3:2);i++) {
      const at=this.context.currentTime+i*.16, source=this.context.createBufferSource(), filter=this.context.createBiquadFilter(), g=this.context.createGain();
      source.buffer=this.noise; filter.type='lowpass'; filter.frequency.value=loud?800:450;
      g.gain.setValueAtTime(loud?.8:.45,at); g.gain.exponentialRampToValueAtTime(.001,at+.13);
      source.connect(filter);filter.connect(g);g.connect(this.master);source.start(at);source.stop(at+.14);
      source.onended=()=>{source.disconnect();filter.disconnect();g.disconnect();};
      this.tone(loud?100:150,.09,loud?.28:.15,i*.16);
    }
  }
  ending(won) {
    this.stopScene();
    (won?[392,494,587,784]:[220,175,110]).forEach((frequency,i)=>this.tone(frequency,.2,.16,i*.15));
  }
}
