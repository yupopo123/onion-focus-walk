/**
 * 6-Track 3D-Coordinate Spatial Ambient Soundscape Engine (Pure Web Audio API)
 *
 * Implements FocusWalk's signature acoustic realism:
 *  - "走到水边，水声就近了。下起雨来，鸟也不叫了。"
 *  - Tracks:
 *      birds : 林间鸟鸣 (auto-silenced when weather === 'rain' or 'aurora')
 *      water : 海浪 / 明浩湖流水 (louder near water emitters)
 *      wind  : 松竹微风 / 稻浪
 *      rain  : 细雨 / 雪落沙沙声
 *      bell  : 远方学园钟声 / 寺钟谐音 (louder near spires/temples)
 *      chime : 晶魄洞穴 / 能源塔空灵谐振
 */

export class SoundscapeEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.isPlaying = false;
    this.volumes = {
      birds: 0.45,
      water: 0.45,
      wind: 0.32,
      rain: 0.0,
      bell: 0.35,
      chime: 0.25,
    };
    this.spatialMult = {
      birds: 1.0,
      water: 1.0,
      bell: 1.0,
      chime: 1.0,
    };
    this.rainSilencesBirds = false;
    this.tracks = {};
    this.timers = [];
  }

  _ensureContext() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.0001;
    this.masterGain.connect(this.ctx.destination);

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
        const w = Math.random() * 2 - 1;
        lastBrown = (lastBrown + 0.02 * w) / 1.02;
        bOut[i] = Math.max(-1, Math.min(1, lastBrown * 3.2));
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.96900 * b2 + w * 0.1538520;
        b3 = 0.86650 * b3 + w * 0.3104856;
        b4 = 0.55000 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.0168980;
        pOut[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.06;
        b6 = w * 0.115926;
      }
    }

    // 1. Water surf
    const waterSrc = this.ctx.createBufferSource();
    waterSrc.buffer = brownBuf;
    waterSrc.loop = true;
    const waterFilter = this.ctx.createBiquadFilter();
    waterFilter.type = 'lowpass';
    waterFilter.frequency.value = 390;
    const surfGain = this.ctx.createGain();
    surfGain.gain.value = 0.55;
    const surfLfo = this.ctx.createOscillator();
    surfLfo.frequency.value = 0.11;
    const surfDepth = this.ctx.createGain();
    surfDepth.gain.value = 0.25;
    surfLfo.connect(surfDepth);
    surfDepth.connect(surfGain.gain);
    const waterGain = this.ctx.createGain();
    waterSrc.connect(waterFilter);
    waterFilter.connect(surfGain);
    surfGain.connect(waterGain);
    waterGain.connect(this.masterGain);
    waterSrc.start();
    surfLfo.start();
    this.tracks.water = waterGain;

    // 2. Wind
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = pinkBuf;
    windSrc.loop = true;
    const windFilter = this.ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 520;
    windFilter.Q.value = 2.3;
    const windGain = this.ctx.createGain();
    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(this.masterGain);
    windSrc.start();
    this.tracks.wind = windGain;

    // 3. Rain
    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = pinkBuf;
    rainSrc.loop = true;
    const rainHP = this.ctx.createBiquadFilter();
    rainHP.type = 'highpass';
    rainHP.frequency.value = 700;
    const rainLP = this.ctx.createBiquadFilter();
    rainLP.type = 'lowpass';
    rainLP.frequency.value = 4200;
    const rainGain = this.ctx.createGain();
    rainSrc.connect(rainHP);
    rainHP.connect(rainLP);
    rainLP.connect(rainGain);
    rainGain.connect(this.masterGain);
    rainSrc.start();
    this.tracks.rain = rainGain;

    // 4. Birds bus
    const birdsGain = this.ctx.createGain();
    birdsGain.connect(this.masterGain);
    this.tracks.birds = birdsGain;

    // 5. Bell bus
    const bellGain = this.ctx.createGain();
    bellGain.connect(this.masterGain);
    this.tracks.bell = bellGain;

    // 6. Chime bus with warm delay
    const chimeGain = this.ctx.createGain();
    const delay = this.ctx.createDelay(1.0);
    delay.delayTime.value = 0.42;
    const fb = this.ctx.createGain();
    fb.gain.value = 0.3;
    chimeGain.connect(this.masterGain);
    chimeGain.connect(delay);
    delay.connect(fb);
    fb.connect(delay);
    delay.connect(this.masterGain);
    this.tracks.chime = chimeGain;
  }

  _startLoops() {
    this._stopLoops();

    const birdLoop = () => {
      if (!this.isPlaying || !this.ctx) return;
      if (!this.rainSilencesBirds && this.volumes.birds > 0.03) {
        const now = this.ctx.currentTime;
        const chirps = 2 + Math.floor(Math.random() * 2);
        for (let i = 0; i < chirps; i++) {
          const t = now + i * 0.14;
          const osc = this.ctx.createOscillator();
          const env = this.ctx.createGain();
          const f = 2100 + Math.random() * 1400;
          osc.type = 'sine';
          osc.frequency.setValueAtTime(f, t);
          osc.frequency.exponentialRampToValueAtTime(f * 1.28, t + 0.06);
          env.gain.setValueAtTime(0.0001, t);
          env.gain.exponentialRampToValueAtTime(0.045, t + 0.015);
          env.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
          osc.connect(env);
          env.connect(this.tracks.birds);
          osc.start(t);
          osc.stop(t + 0.12);
        }
      }
      this.timers.push(setTimeout(birdLoop, 1800 + Math.random() * 3400));
    };

    const bellLoop = () => {
      if (!this.isPlaying || !this.ctx) return;
      if (this.volumes.bell > 0.03) {
        const now = this.ctx.currentTime;
        [220, 440, 660].forEach((f, idx) => {
          const osc = this.ctx.createOscillator();
          const env = this.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(f, now);
          env.gain.setValueAtTime(0.0001, now);
          env.gain.exponentialRampToValueAtTime(0.06 / (idx + 1), now + 0.04);
          env.gain.exponentialRampToValueAtTime(0.0001, now + 4.2);
          osc.connect(env);
          env.connect(this.tracks.bell);
          osc.start(now);
          osc.stop(now + 4.3);
        });
      }
      this.timers.push(setTimeout(bellLoop, 6500 + Math.random() * 6000));
    };

    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
    const chimeLoop = () => {
      if (!this.isPlaying || !this.ctx) return;
      if (this.volumes.chime > 0.03) {
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const env = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(pentatonic[Math.floor(Math.random() * pentatonic.length)], now);
        env.gain.setValueAtTime(0.0001, now);
        env.gain.exponentialRampToValueAtTime(0.12, now + 0.05);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 2.6);
        osc.connect(env);
        env.connect(this.tracks.chime);
        osc.start(now);
        osc.stop(now + 2.7);
      }
      this.timers.push(setTimeout(chimeLoop, 3200 + Math.random() * 4200));
    };

    this.timers.push(setTimeout(birdLoop, 700));
    this.timers.push(setTimeout(bellLoop, 1800));
    this.timers.push(setTimeout(chimeLoop, 1200));
  }

  _stopLoops() {
    this.timers.forEach((id) => clearTimeout(id));
    this.timers = [];
  }

  async start() {
    this._ensureContext();
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    this.isPlaying = true;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(0.9, now, 0.3);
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

  setVolume(track, val) {
    this.volumes[track] = Math.max(0, Math.min(1, val));
    this._applyGains();
  }

  applyPreset(preset) {
    Object.keys(preset).forEach((k) => {
      if (k in this.volumes) this.volumes[k] = preset[k];
    });
    this._applyGains();
  }

  /**
   * 2.5D Diorama Coordinate Distance Spatial Mixing (0..100% coordinates):
   * - Water gets louder as traveler walks near lakes/harbors/bridges
   * - Rain / Storm automatically silences forest birds
   */
  updateSpatial(pos, emitters, weather) {
    this.rainSilencesBirds = weather === 'rain' || weather === 'aurora';
    if (!emitters || !pos) return;
    const py = pos.y !== undefined ? pos.y : pos.z;

    const minDist = (pts) => {
      if (!pts?.length) return 45;
      let m = 999;
      for (const [ex, ey] of pts) {
        const d = Math.hypot(pos.x - ex, py - ey);
        if (d < m) m = d;
      }
      return m;
    };

    const prox = (d) => Math.max(0.35, Math.min(1.5, 1.5 - d / 42));
    this.spatialMult.water = prox(minDist(emitters.water));
    this.spatialMult.birds = this.rainSilencesBirds ? 0 : prox(minDist(emitters.forest));
    this.spatialMult.bell = prox(minDist(emitters.bell));
    this.spatialMult.chime = prox(minDist(emitters.chime));
    this._applyGains();
  }

  _applyGains() {
    if (!this.ctx || !this.tracks.water) return;
    const now = this.ctx.currentTime;
    this.tracks.water.gain.setTargetAtTime(Math.min(1, this.volumes.water * this.spatialMult.water) * 0.65, now, 0.25);
    this.tracks.wind.gain.setTargetAtTime(this.volumes.wind * 0.52, now, 0.25);
    this.tracks.rain.gain.setTargetAtTime(this.volumes.rain * 0.55, now, 0.25);
    this.tracks.birds.gain.setTargetAtTime(Math.min(1, this.volumes.birds * this.spatialMult.birds) * 0.75, now, 0.25);
    this.tracks.bell.gain.setTargetAtTime(Math.min(1, this.volumes.bell * this.spatialMult.bell) * 0.55, now, 0.25);
    this.tracks.chime.gain.setTargetAtTime(Math.min(1, this.volumes.chime * this.spatialMult.chime) * 0.38, now, 0.25);
  }

  playTickClick() {
    try {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1180, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.016);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.exponentialRampToValueAtTime(0.035, now + 0.002);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.018);
      osc.connect(env);
      env.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.02);
    } catch {
      // ignore audio context block
    }
  }

  playStampPress() {
    try {
      this._ensureContext();
      if (this.ctx.state === 'suspended') this.ctx.resume();
      const now = this.ctx.currentTime;
      // Soft wooden rubber-stamp press thump
      const thump = this.ctx.createOscillator();
      const thumpEnv = this.ctx.createGain();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(145, now);
      thump.frequency.exponentialRampToValueAtTime(46, now + 0.085);
      thumpEnv.gain.setValueAtTime(0.0001, now);
      thumpEnv.gain.exponentialRampToValueAtTime(0.24, now + 0.008);
      thumpEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
      thump.connect(thumpEnv);
      thumpEnv.connect(this.ctx.destination);
      thump.start(now);
      thump.stop(now + 0.12);

      // Subtle paper-contact wood click
      const tap = this.ctx.createOscillator();
      const tapEnv = this.ctx.createGain();
      tap.type = 'triangle';
      tap.frequency.setValueAtTime(680, now);
      tap.frequency.exponentialRampToValueAtTime(240, now + 0.022);
      tapEnv.gain.setValueAtTime(0.0001, now);
      tapEnv.gain.exponentialRampToValueAtTime(0.08, now + 0.003);
      tapEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);
      tap.connect(tapEnv);
      tapEnv.connect(this.ctx.destination);
      tap.start(now);
      tap.stop(now + 0.032);
    } catch {
      // ignore audio context block before gesture
    }
  }

  playCompletionChime() {
    try {
      this._ensureContext();
      if (this.ctx.state === 'suspended') this.ctx.resume();
      const now = this.ctx.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const env = this.ctx.createGain();
        osc.type = 'triangle';
        const t = now + idx * 0.14;
        osc.frequency.setValueAtTime(freq, t);
        env.gain.setValueAtTime(0.0001, t);
        env.gain.exponentialRampToValueAtTime(0.15, t + 0.03);
        env.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
        osc.connect(env);
        env.connect(this.ctx.destination);
        osc.start(t);
        osc.stop(t + 1.5);
      });
    } catch {
      // ignore audio context block before gesture
    }
  }
}
