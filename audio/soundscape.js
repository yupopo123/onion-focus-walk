/**
 * Procedural 4-Channel Ambient Soundscape Engine (Pure Web Audio API)
 * Zero external audio assets — offline-safe, calm, spatial & weather reactive.
 *
 * Tracks:
 *  - water:  海浪 / 明浩湖水 (brown noise + slow surf LFO)
 *  - rain:   细雨 / 落雪 (bandpass pink noise + soft stochastic droplets)
 *  - wind:   林风 / 青岚稻浪 (dual sweeping resonant lowpass filters)
 *  - chime:  能源塔 / 晶洞谐振 (soft pentatonic harmonic bell tones)
 */

export class SoundscapeEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.isPlaying = false;
    this.volumes = {
      water: 0.45,
      rain: 0.0,
      wind: 0.35,
      chime: 0.25,
    };
    this.proximityBoost = { water: 1.0, wind: 1.0 };
    this.tracks = {};
    this.chimeTimer = null;
    this.dropletTimer = null;
  }

  _ensureContext() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.0001;
    this.masterGain.connect(this.ctx.destination);

    // Create shared noise buffers (4 seconds looping)
    const sr = this.ctx.sampleRate;
    const len = sr * 4;
    const brownBuf = this.ctx.createBuffer(2, len, sr);
    const pinkBuf = this.ctx.createBuffer(2, len, sr);

    for (let ch = 0; ch < 2; ch++) {
      const bOut = brownBuf.getChannelData(ch);
      const pOut = pinkBuf.getChannelData(ch);
      let lastBrown = 0;
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        // Brown noise
        lastBrown = (lastBrown + 0.02 * white) / 1.02;
        bOut[i] = Math.max(-1, Math.min(1, lastBrown * 3.2));
        // Pink noise (Paul Kellet filter)
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        pOut[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.06;
        b6 = white * 0.115926;
      }
    }

    // 1. WATER TRACK (Ocean surf / lake lapping)
    const waterSrc = this.ctx.createBufferSource();
    waterSrc.buffer = brownBuf;
    waterSrc.loop = true;

    const waterFilter = this.ctx.createBiquadFilter();
    waterFilter.type = 'lowpass';
    waterFilter.frequency.value = 380;
    waterFilter.Q.value = 0.8;

    const surfGain = this.ctx.createGain();
    surfGain.gain.value = 0.55;

    const surfLfo = this.ctx.createOscillator();
    surfLfo.frequency.value = 0.11; // ~9 sec gentle ocean wave cycle
    const surfLfoDepth = this.ctx.createGain();
    surfLfoDepth.gain.value = 0.25;
    surfLfo.connect(surfLfoDepth);
    surfLfoDepth.connect(surfGain.gain);

    const surfFreqLfo = this.ctx.createGain();
    surfFreqLfo.gain.value = 180;
    surfLfo.connect(surfFreqLfo);
    surfFreqLfo.connect(waterFilter.frequency);

    const waterTrackGain = this.ctx.createGain();
    waterTrackGain.gain.value = this.volumes.water * 0.65;

    waterSrc.connect(waterFilter);
    waterFilter.connect(surfGain);
    surfGain.connect(waterTrackGain);
    waterTrackGain.connect(this.masterGain);
    waterSrc.start();
    surfLfo.start();
    this.tracks.water = { gain: waterTrackGain };

    // 2. RAIN / SNOW TRACK (Bandpass pink hiss + subtle droplets)
    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = pinkBuf;
    rainSrc.loop = true;

    const rainHP = this.ctx.createBiquadFilter();
    rainHP.type = 'highpass';
    rainHP.frequency.value = 650;

    const rainLP = this.ctx.createBiquadFilter();
    rainLP.type = 'lowpass';
    rainLP.frequency.value = 4200;

    const rainTrackGain = this.ctx.createGain();
    rainTrackGain.gain.value = this.volumes.rain * 0.5;

    rainSrc.connect(rainHP);
    rainHP.connect(rainLP);
    rainLP.connect(rainTrackGain);
    rainTrackGain.connect(this.masterGain);
    rainSrc.start();
    this.tracks.rain = { gain: rainTrackGain };

    // 3. WIND / RICE-FIELD BREEZE TRACK
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = pinkBuf;
    windSrc.loop = true;

    const windFilter = this.ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 520;
    windFilter.Q.value = 2.4;

    const windLfo = this.ctx.createOscillator();
    windLfo.frequency.value = 0.08;
    const windLfoDepth = this.ctx.createGain();
    windLfoDepth.gain.value = 220;
    windLfo.connect(windLfoDepth);
    windLfoDepth.connect(windFilter.frequency);

    const windTrackGain = this.ctx.createGain();
    windTrackGain.gain.value = this.volumes.wind * 0.55;

    windSrc.connect(windFilter);
    windFilter.connect(windTrackGain);
    windTrackGain.connect(this.masterGain);
    windSrc.start();
    windLfo.start();
    this.tracks.wind = { gain: windTrackGain };

    // 4. ENERGY SPIRE / CRYSTAL CHIME BUS
    const chimeTrackGain = this.ctx.createGain();
    chimeTrackGain.gain.value = this.volumes.chime * 0.35;

    const delay = this.ctx.createDelay(1.0);
    delay.delayTime.value = 0.42;
    const fb = this.ctx.createGain();
    fb.gain.value = 0.32;
    const delayFilter = this.ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 1800;

    chimeTrackGain.connect(this.masterGain);
    chimeTrackGain.connect(delay);
    delay.connect(delayFilter);
    delayFilter.connect(fb);
    fb.connect(delay);
    delayFilter.connect(this.masterGain);
    this.tracks.chime = { gain: chimeTrackGain };
  }

  _startLoops() {
    this._stopLoops();
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5]; // C5 D5 E5 G5 A5 C6

    const scheduleChime = () => {
      if (!this.isPlaying || !this.ctx) return;
      if (this.volumes.chime > 0.02) {
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const env = this.ctx.createGain();
        const freq = pentatonic[Math.floor(Math.random() * pentatonic.length)];
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);
        env.gain.setValueAtTime(0.0001, now);
        env.gain.exponentialRampToValueAtTime(0.14, now + 0.06);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 2.8);
        osc.connect(env);
        env.connect(this.tracks.chime.gain);
        osc.start(now);
        osc.stop(now + 2.9);
      }
      this.chimeTimer = setTimeout(scheduleChime, 3200 + Math.random() * 4800);
    };

    const scheduleDrop = () => {
      if (!this.isPlaying || !this.ctx) return;
      if (this.volumes.rain > 0.15 && Math.random() < 0.7) {
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const env = this.ctx.createGain();
        const base = 1100 + Math.random() * 1600;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(base, now);
        osc.frequency.exponentialRampToValueAtTime(base * 1.45, now + 0.045);
        env.gain.setValueAtTime(0.0001, now);
        env.gain.exponentialRampToValueAtTime(0.035, now + 0.006);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
        osc.connect(env);
        env.connect(this.tracks.rain.gain);
        osc.start(now);
        osc.stop(now + 0.07);
      }
      this.dropletTimer = setTimeout(scheduleDrop, 180 + Math.random() * 420);
    };

    this.chimeTimer = setTimeout(scheduleChime, 1200);
    this.dropletTimer = setTimeout(scheduleDrop, 400);
  }

  _stopLoops() {
    if (this.chimeTimer) clearTimeout(this.chimeTimer);
    if (this.dropletTimer) clearTimeout(this.dropletTimer);
    this.chimeTimer = null;
    this.dropletTimer = null;
  }

  async start() {
    this._ensureContext();
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    this.isPlaying = true;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(0.85, now, 0.35);
    this._applyGains();
    this._startLoops();
  }

  stop() {
    this.isPlaying = false;
    this._stopLoops();
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.0001, now, 0.2);
    }
  }

  async toggle() {
    if (this.isPlaying) {
      this.stop();
      return false;
    }
    await this.start();
    return true;
  }

  setVolume(track, value) {
    this.volumes[track] = Math.max(0, Math.min(1, value));
    this._applyGains();
  }

  applyPreset(preset) {
    Object.keys(preset).forEach((k) => {
      if (k in this.volumes) this.volumes[k] = preset[k];
    });
    this._applyGains();
  }

  setProximityBoost(waterMult = 1.0, windMult = 1.0) {
    this.proximityBoost.water = waterMult;
    this.proximityBoost.wind = windMult;
    this._applyGains();
  }

  _applyGains() {
    if (!this.ctx || !this.tracks.water) return;
    const now = this.ctx.currentTime;
    this.tracks.water.gain.gain.setTargetAtTime(
      Math.min(1, this.volumes.water * this.proximityBoost.water) * 0.65,
      now,
      0.25
    );
    this.tracks.rain.gain.gain.setTargetAtTime(this.volumes.rain * 0.5, now, 0.25);
    this.tracks.wind.gain.gain.setTargetAtTime(
      Math.min(1, this.volumes.wind * this.proximityBoost.wind) * 0.55,
      now,
      0.25
    );
    this.tracks.chime.gain.gain.setTargetAtTime(this.volumes.chime * 0.35, now, 0.25);
  }

  playCompletionChime() {
    try {
      this._ensureContext();
      if (this.ctx.state === 'suspended') this.ctx.resume();
      const now = this.ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const env = this.ctx.createGain();
        osc.type = 'triangle';
        const t = now + idx * 0.14;
        osc.frequency.setValueAtTime(freq, t);
        env.gain.setValueAtTime(0.0001, t);
        env.gain.exponentialRampToValueAtTime(0.16, t + 0.03);
        env.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
        osc.connect(env);
        env.connect(this.ctx.destination);
        osc.start(t);
        osc.stop(t + 1.6);
      });
    } catch {
      // Ignore if audio context blocked before user gesture
    }
  }
}
