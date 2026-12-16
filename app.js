import {
  CONTINENTS,
  TRAVELERS,
  BUDDIES,
  ENCOUNTERS,
  COLLECTOR_TIERS,
  STAR_RANKS,
  TIME_LABELS,
  WEATHER_LABELS,
  renderTravelerSvg,
} from './data/worldview.js';
import { SoundscapeEngine } from './audio/soundscape.js';

const STORAGE_KEY = 'onion_focus_walk_state_v1';

const DEFAULT_STATE = {
  viewMode: 'planet', // 'planet' | 'continent'
  activeContinentId: 'fanyi',
  sandboxUnlocked: false,
  selectedTravelerId: 'goudan',
  selectedBuddyId: 'bunini',
  timerMode: 'countdown', // 'countdown' | 'freewalk'
  selectedDurationSec: 1500, // 25 min default
  selectedCategory: '数学/理科',
  goalText: '',
  timeSetting: 'auto', // 'auto' | 'day' | 'dusk' | 'night'
  weatherSetting: 'clear', // 'clear' | 'rain' | 'snow' | 'aurora'
  totalFocusSec: 0,
  totalDistanceKm: 0,
  totalEnergy: 0,
  bestSingleSessionSec: 0,
  continentProgress: {
    fanyi: 0.06,
    qinglan: 0.04,
    yawa: 0.04,
    snowland: 0.04,
    thunder: 0.04,
  },
  visitedLandmarks: ['fanyi_linze'],
  unlockedEncounters: [],
  postcards: [],
};

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_STATE);
    const parsed = JSON.parse(raw);
    return {
      ...structuredClone(DEFAULT_STATE),
      ...parsed,
      continentProgress: {
        ...DEFAULT_STATE.continentProgress,
        ...(parsed.continentProgress || {}),
      },
    };
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

class OnionWalkApp {
  constructor() {
    this.state = loadState();
    this.sound = new SoundscapeEngine();

    // Live session runtime state
    this.session = {
      running: false,
      paused: false,
      wasPaused: false,
      startEpochMs: 0,
      accumulatedSec: 0,
      targetSec: 1500,
      mode: 'countdown',
      startProgress: 0,
      sessionDistanceKm: 0,
      isDemo15s: false,
      rafId: null,
      tickTimer: null,
    };

    this.pendingPostcard = null;
    this.weatherParticles = [];
    this.weatherCanvas = document.getElementById('weatherCanvas');
    this.weatherCtx = this.weatherCanvas.getContext('2d');

    this._cacheDom();
    this._bindEvents();
    this._initWeatherCanvas();
    this._renderAll();
  }

  saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Ignore quota errors in private browsing
    }
  }

  _cacheDom() {
    this.el = {
      planetView: document.getElementById('planetView'),
      continentView: document.getElementById('continentView'),
      planetPins: document.getElementById('planetPins'),
      continentImg: document.getElementById('continentImg'),
      landmarkPins: document.getElementById('landmarkPins'),
      routeBasePath: document.getElementById('routeBasePath'),
      routeWalkedPath: document.getElementById('routeWalkedPath'),
      travelerMarker: document.getElementById('travelerMarker'),
      travelerBubble: document.getElementById('travelerBubble'),
      travelerAvatar: document.getElementById('travelerAvatar'),
      buddyAvatar: document.getElementById('buddyAvatar'),

      // HUD
      btnPlanetView: document.getElementById('btnPlanetView'),
      btnContinentView: document.getElementById('btnContinentView'),
      activeContinentLabel: document.getElementById('activeContinentLabel'),
      sandboxToggle: document.getElementById('sandboxToggle'),
      btnZenMode: document.getElementById('btnZenMode'),
      btnExitZen: document.getElementById('btnExitZen'),
      btnCollectorPill: document.getElementById('btnCollectorPill'),
      collectorTierText: document.getElementById('collectorTierText'),
      energyCountText: document.getElementById('energyCountText'),
      btnAlbumPill: document.getElementById('btnAlbumPill'),
      starRankText: document.getElementById('starRankText'),
      stampCountBadge: document.getElementById('stampCountBadge'),

      // Docks
      planetDockHint: document.getElementById('planetDockHint'),
      planetSummarySub: document.getElementById('planetSummarySub'),
      btnQuickEnter: document.getElementById('btnQuickEnter'),
      setupDock: document.getElementById('setupDock'),
      focusDock: document.getElementById('focusDock'),
      durationPicker: document.getElementById('durationPicker'),
      freewalkHint: document.getElementById('freewalkHint'),
      categoryPills: document.getElementById('categoryPills'),
      goalInput: document.getElementById('goalInput'),
      dockTravelerBadge: document.getElementById('dockTravelerBadge'),
      dockAtmosBadge: document.getElementById('dockAtmosBadge'),
      btnOpenRoster: document.getElementById('btnOpenRoster'),
      btnOpenAtmosphere: document.getElementById('btnOpenAtmosphere'),
      btnStartFocus: document.getElementById('btnStartFocus'),

      // Focus HUD
      focusTimerDisplay: document.getElementById('focusTimerDisplay'),
      focusCatTag: document.getElementById('focusCatTag'),
      focusGoalText: document.getElementById('focusGoalText'),
      focusRouteLine: document.getElementById('focusRouteLine'),
      btnFocusAudio: document.getElementById('btnFocusAudio'),
      focusAudioIcon: document.getElementById('focusAudioIcon'),
      btnPauseResume: document.getElementById('btnPauseResume'),
      btnFinishEarly: document.getElementById('btnFinishEarly'),

      // Lore popover
      lorePopover: document.getElementById('lorePopover'),
      loreCloseBtn: document.getElementById('loreCloseBtn'),
      loreTag: document.getElementById('loreTag'),
      loreTitle: document.getElementById('loreTitle'),
      loreDesc: document.getElementById('loreDesc'),
      loreSpecies: document.getElementById('loreSpecies'),

      // Modals
      rosterModal: document.getElementById('rosterModal'),
      travelerGrid: document.getElementById('travelerGrid'),
      buddyGrid: document.getElementById('buddyGrid'),
      atmosphereModal: document.getElementById('atmosphereModal'),
      timeChips: document.getElementById('timeChips'),
      weatherChips: document.getElementById('weatherChips'),
      btnToggleSound: document.getElementById('btnToggleSound'),
      volWater: document.getElementById('volWater'),
      volRain: document.getElementById('volRain'),
      volWind: document.getElementById('volWind'),
      volChime: document.getElementById('volChime'),
      valWater: document.getElementById('valWater'),
      valRain: document.getElementById('valRain'),
      valWind: document.getElementById('valWind'),
      valChime: document.getElementById('valChime'),

      // Settlement
      settlementModal: document.getElementById('settlementModal'),
      settlementKicker: document.getElementById('settlementKicker'),
      postcardImg: document.getElementById('postcardImg'),
      postcardTrail: document.getElementById('postcardTrail'),
      postcardEndDot: document.getElementById('postcardEndDot'),
      postcardWeatherBadge: document.getElementById('postcardWeatherBadge'),
      postcardGoal: document.getElementById('postcardGoal'),
      postcardNumbers: document.getElementById('postcardNumbers'),
      postcardEnergy: document.getElementById('postcardEnergy'),
      postcardDate: document.getElementById('postcardDate'),
      postalStamp: document.getElementById('postalStamp'),
      stampTop: document.getElementById('stampTop'),
      stampIcon: document.getElementById('stampIcon'),
      stampName: document.getElementById('stampName'),
      encounterAvatar: document.getElementById('encounterAvatar'),
      encounterTag: document.getElementById('encounterTag'),
      encounterNewBadge: document.getElementById('encounterNewBadge'),
      encounterTitle: document.getElementById('encounterTitle'),
      encounterStory: document.getElementById('encounterStory'),
      encounterQuote: document.getElementById('encounterQuote'),
      btnDownloadPostcard: document.getElementById('btnDownloadPostcard'),
      btnSavePostcard: document.getElementById('btnSavePostcard'),

      // Album
      albumModal: document.getElementById('albumModal'),
      albumKpiGrid: document.getElementById('albumKpiGrid'),
      albumProgressionGrid: document.getElementById('albumProgressionGrid'),
      stampCalendar: document.getElementById('stampCalendar'),
      historyList: document.getElementById('historyList'),
      codexProgressBar: document.getElementById('codexProgressBar'),
      codexGrid: document.getElementById('codexGrid'),
      landmarksCodex: document.getElementById('landmarksCodex'),

      toast: document.getElementById('toast'),
    };
  }

  _bindEvents() {
    this.el.btnPlanetView.addEventListener('click', () => this.setViewMode('planet'));
    this.el.btnContinentView.addEventListener('click', () => this.setViewMode('continent'));
    this.el.btnQuickEnter.addEventListener('click', () => this.setViewMode('continent'));

    this.el.sandboxToggle.addEventListener('change', (e) => {
      this.state.sandboxUnlocked = e.target.checked;
      this.saveState();
      this._renderPlanetPins();
      this.showToast(
        this.state.sandboxUnlocked
          ? '🧪 内部沙盒已开启：全部五大陆与雷暴岛已解锁，随时体验！'
          : '已切回常规成长解锁模式'
      );
    });

    this.el.btnZenMode.addEventListener('click', () => this.toggleZenMode(true));
    this.el.btnExitZen.addEventListener('click', () => this.toggleZenMode(false));

    this.el.btnCollectorPill.addEventListener('click', () => this.openAlbum('stats'));
    this.el.btnAlbumPill.addEventListener('click', () => this.openAlbum('stats'));

    // Timer Mode switcher
    document.querySelectorAll('[data-timer-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.timerMode = btn.dataset.timerMode;
        this.saveState();
        this._renderSetupDock();
      });
    });

    // Duration presets
    this.el.durationPicker.querySelectorAll('.dur-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.selectedDurationSec = Number(btn.dataset.seconds);
        this.saveState();
        this._renderSetupDock();
      });
    });

    // Category pills
    this.el.categoryPills.querySelectorAll('.cat-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.selectedCategory = btn.dataset.cat;
        this.saveState();
        this._renderSetupDock();
      });
    });

    this.el.goalInput.addEventListener('input', (e) => {
      this.state.goalText = e.target.value;
      this.saveState();
    });

    this.el.btnOpenRoster.addEventListener('click', () => {
      this._renderRosterModal();
      this.openModal('rosterModal');
    });

    this.el.btnOpenAtmosphere.addEventListener('click', () => {
      this._renderAtmosphereModal();
      this.openModal('atmosphereModal');
    });

    this.el.btnFocusAudio.addEventListener('click', () => {
      this._renderAtmosphereModal();
      this.openModal('atmosphereModal');
    });

    this.el.btnStartFocus.addEventListener('click', () => this.startFocusSession());
    this.el.btnPauseResume.addEventListener('click', () => this.togglePauseSession());
    this.el.btnFinishEarly.addEventListener('click', () => this.finishSession(true));

    this.el.loreCloseBtn.addEventListener('click', () => this.el.lorePopover.classList.add('hidden'));

    // Close modal buttons & backdrop clicks
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => this.closeModal(btn.dataset.close));
    });
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop && backdrop.id !== 'settlementModal') {
          this.closeModal(backdrop.id);
        }
      });
    });

    // Atmosphere controls
    this.el.timeChips.querySelectorAll('[data-time]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.timeSetting = btn.dataset.time;
        this.saveState();
        this._applyAtmosphere();
        this._renderAtmosphereModal();
      });
    });

    this.el.weatherChips.querySelectorAll('[data-weather]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.weatherSetting = btn.dataset.weather;
        this._syncWeatherAudioPreset();
        this.saveState();
        this._applyAtmosphere();
        this._renderAtmosphereModal();
      });
    });

    this.el.btnToggleSound.addEventListener('click', async () => {
      const playing = await this.sound.toggle();
      this._renderAtmosphereModal();
      this._renderDockBadges();
      this.showToast(playing ? '🎧 自然声景已开启' : '🔇 自然声景已静音');
    });

    const bindVol = (input, label, track) => {
      input.addEventListener('input', () => {
        const pct = Number(input.value);
        label.textContent = `${pct}%`;
        this.sound.setVolume(track, pct / 100);
      });
    };
    bindVol(this.el.volWater, this.el.valWater, 'water');
    bindVol(this.el.volRain, this.el.valRain, 'rain');
    bindVol(this.el.volWind, this.el.valWind, 'wind');
    bindVol(this.el.volChime, this.el.valChime, 'chime');

    // Settlement actions
    this.el.btnSavePostcard.addEventListener('click', () => this.confirmSavePostcard());
    this.el.btnDownloadPostcard.addEventListener('click', () => this.downloadPostcardPng());

    // Album tabs
    document.querySelectorAll('[data-album-tab]').forEach((btn) => {
      btn.addEventListener('click', () => this.switchAlbumTab(btn.dataset.albumTab));
    });
  }

  /* ---------------- Helpers ---------------- */

  getActiveContinent() {
    return CONTINENTS.find((c) => c.id === this.state.activeContinentId) || CONTINENTS[0];
  }

  getTraveler() {
    return TRAVELERS.find((t) => t.id === this.state.selectedTravelerId) || TRAVELERS[0];
  }

  getBuddy() {
    return BUDDIES.find((b) => b.id === this.state.selectedBuddyId) || BUDDIES[0];
  }

  isContinentUnlocked(c) {
    if (this.state.sandboxUnlocked) return true;
    const totalMins = Math.floor(this.state.totalFocusSec / 60);
    if (c.id === 'thunder') {
      return totalMins >= c.unlockMinutes || this.state.bestSingleSessionSec >= 2700;
    }
    return totalMins >= c.unlockMinutes;
  }

  getEffectiveTime() {
    if (this.state.timeSetting !== 'auto') return this.state.timeSetting;
    const h = new Date().getHours();
    if (h >= 6 && h < 17) return 'day';
    if (h >= 17 && h < 20) return 'dusk';
    return 'night';
  }

  getCollectorTier() {
    let tier = COLLECTOR_TIERS[0];
    for (const t of COLLECTOR_TIERS) {
      if (this.state.totalEnergy >= t.minEnergy) tier = t;
    }
    return tier;
  }

  getStarRank() {
    const mins = Math.floor(this.state.totalFocusSec / 60);
    let rank = STAR_RANKS[0];
    for (const r of STAR_RANKS) {
      if (mins >= r.minMinutes) rank = r;
    }
    return rank;
  }

  showToast(msg) {
    this.el.toast.textContent = msg;
    this.el.toast.classList.remove('hidden');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      this.el.toast.classList.add('hidden');
    }, 2600);
  }

  openModal(id) {
    this.el.toast.classList.add('hidden');
    document.getElementById(id)?.classList.remove('hidden');
  }

  closeModal(id) {
    document.getElementById(id)?.classList.add('hidden');
  }

  toggleZenMode(enable) {
    document.body.classList.toggle('zen-mode', enable);
    this.el.btnExitZen.classList.toggle('hidden', !enable);
  }

  setViewMode(mode) {
    if (this.session.running && mode === 'planet') {
      this.showToast('专注漫步进行中，可随时查看当前大陆沙盘或先结束本次漫步');
      return;
    }
    this.state.viewMode = mode;
    this.saveState();
    this.el.lorePopover.classList.add('hidden');
    this._renderViewMode();
  }

  enterContinent(continentId) {
    const c = CONTINENTS.find((x) => x.id === continentId);
    if (!c) return;
    if (!this.isContinentUnlocked(c)) {
      this.showToast(`🔒 ${c.name}需累计专注 ${c.unlockMinutes} 分钟解锁（也可开启左上角「内部体验：全大陆解锁」）`);
      return;
    }
    this.state.activeContinentId = c.id;
    this.state.viewMode = 'continent';
    // Apply continent's signature soundscape balance gently
    this.sound.applyPreset(c.soundPreset);
    this.saveState();
    this._renderAll();
    this.showToast(`已降落 ${c.name} · 从上次停靠点继续漫步`);
  }

  /* ---------------- Rendering ---------------- */

  _renderAll() {
    this.el.sandboxToggle.checked = this.state.sandboxUnlocked;
    this.el.goalInput.value = this.state.goalText || '';
    this._applyAtmosphere();
    this._renderHudStats();
    this._renderPlanetPins();
    this._renderContinentStage();
    this._renderSetupDock();
    this._renderDockBadges();
    this._renderViewMode();
  }

  _renderViewMode() {
    const isPlanet = this.state.viewMode === 'planet';
    document.body.classList.toggle('mode-planet', isPlanet);
    document.body.classList.toggle('mode-continent', !isPlanet);

    this.el.planetView.classList.toggle('active', isPlanet);
    this.el.continentView.classList.toggle('active', !isPlanet);

    this.el.btnPlanetView.classList.toggle('active', isPlanet);
    this.el.btnPlanetView.setAttribute('aria-selected', String(isPlanet));
    this.el.btnContinentView.classList.toggle('active', !isPlanet);
    this.el.btnContinentView.setAttribute('aria-selected', String(!isPlanet));

    const c = this.getActiveContinent();
    this.el.activeContinentLabel.textContent = c.name;

    if (this.session.running) {
      this.el.planetDockHint.classList.add('hidden');
      this.el.setupDock.classList.add('hidden');
      this.el.focusDock.classList.remove('hidden');
    } else if (isPlanet) {
      this.el.planetDockHint.classList.remove('hidden');
      this.el.setupDock.classList.add('hidden');
      this.el.focusDock.classList.add('hidden');
      const mins = Math.floor(this.state.totalFocusSec / 60);
      this.el.planetSummarySub.textContent = `AI「晨」已就绪 · 当前驻留：${c.name} · 累计专注 ${mins} 分钟 · 总里程 ${this.state.totalDistanceKm.toFixed(2)} km`;
    } else {
      this.el.planetDockHint.classList.add('hidden');
      this.el.setupDock.classList.remove('hidden');
      this.el.focusDock.classList.add('hidden');
    }
  }

  _renderHudStats() {
    const collector = this.getCollectorTier();
    const rank = this.getStarRank();
    this.el.collectorTierText.textContent = collector.shortName;
    this.el.energyCountText.textContent = `${this.state.totalEnergy} 葱能`;
    this.el.starRankText.textContent = `星阶·${rank.name}`;
    this.el.stampCountBadge.textContent = `${this.state.postcards.length} 章`;
  }

  _renderPlanetPins() {
    this.el.planetPins.innerHTML = '';
    CONTINENTS.forEach((c) => {
      const unlocked = this.isContinentUnlocked(c);
      const isCurrent = c.id === this.state.activeContinentId;
      const btn = document.createElement('button');
      btn.className = `continent-pin ${unlocked ? 'unlocked' : 'locked'} ${isCurrent ? 'current' : ''}`;
      btn.style.left = `${c.planetPin.x}%`;
      btn.style.top = `${c.planetPin.y}%`;
      btn.dataset.continentId = c.id;

      const badgeText = !unlocked
        ? `🔒 ${c.unlockHint}`
        : isCurrent
          ? '📍 当前驻留'
          : c.badge;

      btn.innerHTML = `
        <span class="continent-pill">
          <span>${c.icon} ${c.name}</span>
          <span class="continent-badge">${badgeText}</span>
        </span>
        <span class="continent-stem"></span>
      `;
      btn.addEventListener('click', () => this.enterContinent(c.id));
      this.el.planetPins.appendChild(btn);
    });
  }

  _buildSmoothPathD(points) {
    // Convert percentage waypoints into SVG 1000x562.5 smooth Catmull-Rom cubic curves
    const pts = points.map((p) => ({ x: p.x * 10, y: p.y * 5.625 }));
    if (pts.length < 2) return '';
    let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(pts.length - 1, i + 2)];
      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;
      d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
    return d;
  }

  _renderContinentStage() {
    const c = this.getActiveContinent();
    this.el.continentImg.src = c.image;
    this.el.continentImg.alt = `${c.name}微缩沙盘`;

    // Build curved route connecting landmarks
    const d = this._buildSmoothPathD(c.landmarks);
    this.el.routeBasePath.setAttribute('d', d);
    this.el.routeWalkedPath.setAttribute('d', d);

    // Render interactive landmark pins
    this.el.landmarkPins.innerHTML = '';
    c.landmarks.forEach((lm, idx) => {
      const visited = this.state.visitedLandmarks.includes(lm.id);
      const pin = document.createElement('button');
      pin.className = `landmark-pin ${visited ? 'visited' : ''}`;
      pin.style.left = `${lm.x}%`;
      pin.style.top = `${lm.y}%`;
      pin.dataset.landmarkId = lm.id;
      pin.innerHTML = `
        <span class="landmark-label">
          <span>${lm.icon}</span>
          <span>${lm.name}</span>
        </span>
        <span class="landmark-dot"></span>
      `;
      pin.addEventListener('click', () => this.showLandmarkLore(c, lm, idx));
      this.el.landmarkPins.appendChild(pin);
    });

    // Update traveler avatar & position
    const traveler = this.getTraveler();
    const buddy = this.getBuddy();
    this.el.travelerAvatar.innerHTML = renderTravelerSvg(traveler);
    this.el.travelerAvatar.style.background = traveler.gradient;
    this.el.buddyAvatar.textContent = buddy.icon;
    this.el.travelerBubble.textContent = `${traveler.shortName}：${traveler.quote}`;

    const prog = this.state.continentProgress[c.id] ?? 0.05;
    this._positionTravelerAtProgress(prog);
  }

  _positionTravelerAtProgress(progress) {
    const clamped = ((progress % 1) + 1) % 1;
    const pathEl = this.el.routeBasePath;
    const totalLen = pathEl.getTotalLength();
    if (!totalLen) return;

    const walkedLen = Math.max(8, totalLen * clamped);
    this.el.routeWalkedPath.style.strokeDasharray = `${walkedLen} ${totalLen}`;
    this.el.routeWalkedPath.style.strokeDashoffset = '0';

    const pt = pathEl.getPointAtLength(walkedLen);
    const xPct = pt.x / 10;
    const yPct = pt.y / 5.625;
    this.el.travelerMarker.style.left = `${xPct.toFixed(2)}%`;
    this.el.travelerMarker.style.top = `${yPct.toFixed(2)}%`;
    this.el.travelerMarker.classList.toggle('edge-left', xPct < 36);
    this.el.travelerMarker.classList.toggle('edge-right', xPct > 64);

    // Spatial soundscape modulation near water landmarks
    const c = this.getActiveContinent();
    const nearest = this._getSegmentInfo(c, clamped);
    const nearWater = nearest.current.nearWater ? 1.35 : 0.9;
    this.sound.setProximityBoost(nearWater, 1.0);
  }

  _getSegmentInfo(continent, progress) {
    const count = continent.landmarks.length;
    const scaled = progress * (count - 1);
    const idx = Math.min(count - 2, Math.floor(scaled));
    const current = continent.landmarks[Math.min(count - 1, Math.round(scaled))];
    return {
      from: continent.landmarks[idx],
      to: continent.landmarks[idx + 1],
      current,
    };
  }

  showLandmarkLore(continent, lm) {
    this.el.loreTag.textContent = `${continent.name} · ${lm.zone}`;
    this.el.loreTitle.textContent = `${lm.icon} ${lm.name}`;
    this.el.loreDesc.textContent = lm.lore;
    this.el.loreSpecies.innerHTML = (lm.species || [])
      .map((s) => `<span class="species-chip">✦ ${s}</span>`)
      .join('');
    this.el.lorePopover.classList.remove('hidden');
  }

  _renderSetupDock() {
    document.querySelectorAll('[data-timer-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.timerMode === this.state.timerMode);
    });
    const isCountdown = this.state.timerMode === 'countdown';
    this.el.durationPicker.classList.toggle('hidden', !isCountdown);
    this.el.freewalkHint.classList.toggle('hidden', isCountdown);

    this.el.durationPicker.querySelectorAll('.dur-btn').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.seconds) === this.state.selectedDurationSec);
    });

    this.el.categoryPills.querySelectorAll('.cat-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.cat === this.state.selectedCategory);
    });
  }

  _renderDockBadges() {
    const t = this.getTraveler();
    const b = this.getBuddy();
    this.el.dockTravelerBadge.textContent = `🧑‍🚀 ${t.shortName} + ${b.name}`;

    const effTime = this.getEffectiveTime();
    const soundTxt = this.sound.isPlaying ? '声景开' : '静音';
    this.el.dockAtmosBadge.textContent = `${TIME_LABELS[effTime]} · ${WEATHER_LABELS[this.state.weatherSetting]} · ${soundTxt}`;
    this.el.focusAudioIcon.textContent = this.sound.isPlaying ? '🔊' : '🔇';
  }

  _renderRosterModal() {
    this.el.travelerGrid.innerHTML = '';
    TRAVELERS.forEach((t) => {
      const card = document.createElement('button');
      card.className = `roster-card ${t.id === this.state.selectedTravelerId ? 'selected' : ''}`;
      card.innerHTML = `
        <div class="roster-top">
          <div class="roster-ava" style="background:${t.gradient}">${renderTravelerSvg(t)}</div>
          <div>
            <div class="roster-name">${t.name}</div>
            <div class="roster-role">${t.role}</div>
          </div>
        </div>
        <div class="roster-bio">${t.bio}</div>
      `;
      card.addEventListener('click', () => {
        this.state.selectedTravelerId = t.id;
        this.saveState();
        this._renderContinentStage();
        this._renderDockBadges();
        this._renderRosterModal();
      });
      this.el.travelerGrid.appendChild(card);
    });

    this.el.buddyGrid.innerHTML = '';
    BUDDIES.forEach((b) => {
      const card = document.createElement('button');
      card.className = `roster-card ${b.id === this.state.selectedBuddyId ? 'selected' : ''}`;
      card.innerHTML = `
        <div class="roster-top">
          <div class="roster-ava" style="background:rgba(255,255,255,0.12)">${b.icon}</div>
          <div>
            <div class="roster-name">${b.name}</div>
            <div class="roster-role">${b.origin}</div>
          </div>
        </div>
        <div class="roster-bio">${b.bio}</div>
      `;
      card.addEventListener('click', () => {
        this.state.selectedBuddyId = b.id;
        this.saveState();
        this._renderContinentStage();
        this._renderDockBadges();
        this._renderRosterModal();
      });
      this.el.buddyGrid.appendChild(card);
    });
  }

  _renderAtmosphereModal() {
    this.el.timeChips.querySelectorAll('[data-time]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.time === this.state.timeSetting);
    });
    this.el.weatherChips.querySelectorAll('[data-weather]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.weather === this.state.weatherSetting);
    });

    this.el.btnToggleSound.textContent = this.sound.isPlaying ? '🔊 自然声景播放中（点击静音）' : '🔇 点击开启自然声景';
    this.el.btnToggleSound.classList.toggle('playing', this.sound.isPlaying);

    const syncSlider = (input, label, val) => {
      const pct = Math.round(val * 100);
      input.value = String(pct);
      label.textContent = `${pct}%`;
    };
    syncSlider(this.el.volWater, this.el.valWater, this.sound.volumes.water);
    syncSlider(this.el.volRain, this.el.valRain, this.sound.volumes.rain);
    syncSlider(this.el.volWind, this.el.valWind, this.sound.volumes.wind);
    syncSlider(this.el.volChime, this.el.valChime, this.sound.volumes.chime);
  }

  _syncWeatherAudioPreset() {
    const w = this.state.weatherSetting;
    if (w === 'rain') {
      this.sound.setVolume('rain', 0.65);
      this.sound.setVolume('wind', 0.35);
    } else if (w === 'snow') {
      this.sound.setVolume('rain', 0.2);
      this.sound.setVolume('wind', 0.52);
      this.sound.setVolume('chime', 0.45);
    } else if (w === 'aurora') {
      this.sound.setVolume('rain', 0.15);
      this.sound.setVolume('wind', 0.48);
      this.sound.setVolume('chime', 0.6);
    } else {
      const c = this.getActiveContinent();
      this.sound.applyPreset(c.soundPreset);
    }
  }

  _applyAtmosphere() {
    const effTime = this.getEffectiveTime();
    document.body.classList.remove('time-day', 'time-dusk', 'time-night');
    document.body.classList.add(`time-${effTime}`);

    document.body.classList.remove('weather-clear', 'weather-rain', 'weather-snow', 'weather-aurora');
    document.body.classList.add(`weather-${this.state.weatherSetting}`);

    this._seedWeatherParticles();
    this._renderDockBadges();
  }

  /* ---------------- Focus Pomodoro Engine ---------------- */

  startFocusSession() {
    const c = this.getActiveContinent();
    const isDemo = this.state.timerMode === 'countdown' && this.state.selectedDurationSec === 15;

    this.session = {
      running: true,
      paused: false,
      wasPaused: false,
      startEpochMs: Date.now(),
      accumulatedSec: 0,
      targetSec: this.state.selectedDurationSec,
      mode: this.state.timerMode,
      startProgress: this.state.continentProgress[c.id] ?? 0.05,
      sessionDistanceKm: 0,
      isDemo15s: isDemo,
      tickTimer: null,
    };

    document.body.classList.add('is-focusing');
    this.el.lorePopover.classList.add('hidden');
    this.el.focusCatTag.textContent = this.state.selectedCategory;
    this.el.focusGoalText.textContent = this.state.goalText.trim() || `${c.name}专注漫步`;
    this.el.btnPauseResume.textContent = '⏸ 暂停';

    const t = this.getTraveler();
    this.el.travelerBubble.textContent = `${t.shortName}正在专心前行…`;

    this._renderViewMode();
    this._tickSession();
    this.session.tickTimer = setInterval(() => this._tickSession(), 250);
  }

  togglePauseSession() {
    if (!this.session.running) return;
    if (!this.session.paused) {
      this.session.accumulatedSec += (Date.now() - this.session.startEpochMs) / 1000;
      this.session.paused = true;
      this.session.wasPaused = true;
      document.body.classList.remove('is-focusing');
      this.el.btnPauseResume.textContent = '▶ 继续';
      this.el.travelerBubble.textContent = '原地歇脚中，等你回来继续走~';
    } else {
      this.session.startEpochMs = Date.now();
      this.session.paused = false;
      document.body.classList.add('is-focusing');
      this.el.btnPauseResume.textContent = '⏸ 暂停';
      this.el.travelerBubble.textContent = `${this.getTraveler().shortName}重新出发！`;
    }
  }

  _getElapsedSec() {
    if (!this.session.running) return 0;
    if (this.session.paused) return this.session.accumulatedSec;
    return this.session.accumulatedSec + (Date.now() - this.session.startEpochMs) / 1000;
  }

  _formatTime(sec) {
    const s = Math.max(0, Math.ceil(sec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    if (h > 0) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
    }
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  _tickSession() {
    if (!this.session.running) return;
    const elapsed = this._getElapsedSec();
    const c = this.getActiveContinent();

    // Calculate virtual walking distance:
    // Normal: 1 min focus = 0.08 km (25 min = 2.0 km); 15s demo simulates a crisp 1.2 km scenic hop!
    const distKm = this.session.isDemo15s
      ? Math.min(1.2, (elapsed / 15) * 1.2)
      : (elapsed / 60) * 0.08;
    this.session.sessionDistanceKm = distKm;

    const deltaProg = distKm / c.loopKm;
    const newProg = (this.session.startProgress + deltaProg) % 1;
    this.state.continentProgress[c.id] = newProg;
    this._positionTravelerAtProgress(newProg);

    // Update timer & segment text
    if (this.session.mode === 'countdown') {
      const rem = Math.max(0, this.session.targetSec - elapsed);
      this.el.focusTimerDisplay.textContent = this._formatTime(rem);
      if (rem <= 0) {
        this.finishSession(false);
        return;
      }
    } else {
      this.el.focusTimerDisplay.textContent = this._formatTime(elapsed);
    }

    const seg = this._getSegmentInfo(c, newProg);
    this.el.focusRouteLine.textContent = `正从 ${seg.from.name} 走向 ${seg.to.name} · 本次已漫步 ${distKm.toFixed(2)} km`;
  }

  finishSession(endedEarly) {
    if (!this.session.running) return;
    const elapsedSec = this._getElapsedSec();
    clearInterval(this.session.tickTimer);
    this.session.running = false;
    this.session.paused = false;
    document.body.classList.remove('is-focusing');

    const c = this.getActiveContinent();
    const prog = this.state.continentProgress[c.id] ?? 0.1;
    const seg = this._getSegmentInfo(c, prog);

    // Guilt-free accounting: even short/early stops record truthfully!
    const creditedMins = this.session.isDemo15s
      ? Math.max(1, Math.round((elapsedSec / 15) * 15)) // 15s demo credits 15m equivalent for rich stamp preview
      : Math.max(1, Math.round(elapsedSec / 60));
    const creditedSec = this.session.isDemo15s ? creditedMins * 60 : Math.max(60, Math.round(elapsedSec));
    const distKm = Number(Math.max(0.08, this.session.sessionDistanceKm).toFixed(2));
    const energyEarned = creditedMins * 10;

    // Mark reached landmark visited
    if (!this.state.visitedLandmarks.includes(seg.current.id)) {
      this.state.visitedLandmarks.push(seg.current.id);
    }

    // Pick condition-matched encounter (teacher or magical species)
    const effTime = this.getEffectiveTime();
    const weather = this.state.weatherSetting;
    const isRareCondition = effTime === 'night' || effTime === 'dusk' || weather !== 'clear';
    const encounter = this._pickEncounter(c.id, effTime, weather, this.session.wasPaused, creditedMins >= 45);
    const isNewEncounter = !this.state.unlockedEncounters.includes(encounter.id);

    const now = new Date();
    const dateKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    this.pendingPostcard = {
      id: `pc_${Date.now()}`,
      dateKey,
      timeStr: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
      continentId: c.id,
      continentName: c.name,
      continentImage: c.image,
      landmarkName: seg.current.name,
      landmarkIcon: seg.current.icon,
      category: this.state.selectedCategory,
      goal: this.state.goalText.trim() || `${c.name}专注漫步`,
      durationMins: creditedMins,
      creditedSec,
      distanceKm: distKm,
      energyEarned,
      travelerName: this.getTraveler().shortName,
      buddyName: this.getBuddy().name,
      effTime,
      weather,
      isRareStamp: isRareCondition,
      endedEarly,
      isDemo15s: this.session.isDemo15s,
      startProgress: this.session.startProgress,
      endProgress: prog,
      encounterId: encounter.id,
      encounter,
      isNewEncounter,
    };

    this.sound.playCompletionChime();
    this._renderSettlementModal(this.pendingPostcard);
    this.openModal('settlementModal');
    this._renderViewMode();
    this._renderContinentStage();
  }

  _pickEncounter(continentId, effTime, weather, wasPaused, isLongFocus) {
    // Special easter egg if user paused mid-session (gentle & funny Yan Li cameo)
    if (wasPaused && Math.random() < 0.45) {
      const yanli = ENCOUNTERS.find((e) => e.id === 'enc_yanli');
      if (yanli) return yanli;
    }

    const candidates = ENCOUNTERS.filter((e) => {
      if (e.continent !== 'any' && e.continent !== continentId) return false;
      if (e.condition === 'night' && effTime !== 'night') return false;
      if (e.condition === 'dusk' && effTime !== 'dusk') return false;
      if (e.condition === 'rain' && weather !== 'rain') return false;
      if (e.condition === 'snow' && weather !== 'snow') return false;
      if (e.condition === 'aurora' && weather !== 'aurora') return false;
      if (e.condition === 'long_focus' && !isLongFocus) return false;
      if (e.condition === 'paused') return false;
      return true;
    });

    // Prefer condition-specific & not-yet-unlocked encounters for delight
    const specialNew = candidates.filter(
      (e) => e.condition !== 'any' && !this.state.unlockedEncounters.includes(e.id)
    );
    if (specialNew.length) return specialNew[Math.floor(Math.random() * specialNew.length)];

    const anyNew = candidates.filter((e) => !this.state.unlockedEncounters.includes(e.id));
    if (anyNew.length) return anyNew[Math.floor(Math.random() * anyNew.length)];

    const pool = candidates.length ? candidates : ENCOUNTERS;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  _renderSettlementModal(pc) {
    this.el.settlementKicker.textContent = pc.endedEarly
      ? '✦ 已如实记录本次漫步足迹，AI「晨」已上传葱能（无任何惩罚） ✦'
      : '✦ 漫步完成！AI「晨」已将本次葱能上传至星球内核 ✦';

    this.el.postcardImg.src = pc.continentImage;
    const c = CONTINENTS.find((x) => x.id === pc.continentId) || CONTINENTS[0];
    const d = this._buildSmoothPathD(c.landmarks);
    this.el.postcardTrail.setAttribute('d', d);

    // Position end dot on postcard SVG
    const tempPath = this.el.routeBasePath;
    if (tempPath && tempPath.getTotalLength()) {
      const pt = tempPath.getPointAtLength(tempPath.getTotalLength() * ((pc.endProgress % 1 + 1) % 1));
      this.el.postcardEndDot.setAttribute('cx', pt.x.toFixed(1));
      this.el.postcardEndDot.setAttribute('cy', pt.y.toFixed(1));
    }

    this.el.postcardWeatherBadge.textContent = `${pc.continentName} · ${TIME_LABELS[pc.effTime]} · ${WEATHER_LABELS[pc.weather]}`;
    this.el.postcardGoal.textContent = `${pc.category} · ${pc.goal}`;
    this.el.postcardNumbers.textContent = `${pc.durationMins} 分钟 · ${pc.distanceKm.toFixed(2)} km`;
    this.el.postcardEnergy.textContent = `收集葱能 +${pc.energyEarned} · ${pc.travelerName} & ${pc.buddyName}`;
    this.el.postcardDate.textContent = `平衡纪元 · ${pc.dateKey} ${pc.timeStr}${pc.isDemo15s ? '（15秒体验模式）' : ''}`;

    this.el.postalStamp.classList.toggle('rare', Boolean(pc.isRareStamp));
    this.el.stampTop.textContent = pc.isRareStamp ? '稀有天象章' : '洋葱星球';
    this.el.stampIcon.textContent = pc.landmarkIcon;
    this.el.stampName.textContent = pc.landmarkName.slice(0, 6);

    const enc = pc.encounter;
    this.el.encounterAvatar.textContent = enc.icon;
    this.el.encounterTag.textContent = `路上偶遇 · ${enc.category}`;
    this.el.encounterNewBadge.classList.toggle('hidden', !pc.isNewEncounter);
    this.el.encounterTitle.textContent = enc.title;
    this.el.encounterStory.textContent = enc.story;
    this.el.encounterQuote.textContent = enc.quote ? `“${enc.quote}”` : '';
  }

  confirmSavePostcard() {
    if (!this.pendingPostcard) {
      this.closeModal('settlementModal');
      return;
    }
    const pc = this.pendingPostcard;
    const prevRank = this.getStarRank().id;

    this.state.totalFocusSec += pc.creditedSec;
    this.state.totalDistanceKm = Number((this.state.totalDistanceKm + pc.distanceKm).toFixed(2));
    this.state.totalEnergy += pc.energyEarned;
    if (pc.creditedSec > this.state.bestSingleSessionSec) {
      this.state.bestSingleSessionSec = pc.creditedSec;
    }
    if (!this.state.unlockedEncounters.includes(pc.encounterId)) {
      this.state.unlockedEncounters.push(pc.encounterId);
    }

    // Store slim postcard record
    const { encounter, ...slim } = pc;
    this.state.postcards.unshift(slim);
    if (this.state.postcards.length > 100) this.state.postcards.pop();

    this.pendingPostcard = null;
    this.saveState();
    this.closeModal('settlementModal');
    this._renderHudStats();
    this._renderPlanetPins();
    this._renderContinentStage();

    const newRank = this.getStarRank();
    if (newRank.id !== prevRank) {
      this.showToast(`🎉 星阶晋升【${newRank.name}】！明信片与印章已收入册`);
    } else {
      this.showToast(`✨ 已收入星阶印章册！葱能 +${pc.energyEarned}`);
    }
  }

  downloadPostcardPng() {
    const pc = this.pendingPostcard;
    if (!pc) return;
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 820;
    const ctx = canvas.getContext('2d');

    // Cream paper card background
    ctx.fillStyle = '#faf6ec';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle paper border
    ctx.strokeStyle = '#d6cbb8';
    ctx.lineWidth = 4;
    ctx.strokeRect(20, 20, canvas.width - 40, canvas.height - 40);

    const img = this.el.postcardImg;
    if (img && img.complete && img.naturalWidth) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(44, 44, 992, 558, 22);
      ctx.clip();
      ctx.drawImage(img, 44, 44, 992, 558);
      ctx.restore();
    }

    // Footer text
    ctx.fillStyle = '#64748b';
    ctx.font = '600 24px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText(`${pc.continentName} · ${pc.category} · ${pc.goal}`, 52, 652);

    ctx.fillStyle = '#1e293b';
    ctx.font = '800 42px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText(`${pc.durationMins} 分钟 · ${pc.distanceKm.toFixed(2)} km`, 52, 706);

    ctx.fillStyle = '#b45309';
    ctx.font = '700 26px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText(`葱能 +${pc.energyEarned} · ${pc.travelerName} & ${pc.buddyName} · 偶遇 ${pc.encounter.title}`, 52, 752);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 20px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText(`葱星漫步 OnionWalk · 平衡纪元 ${pc.dateKey} ${pc.timeStr}`, 52, 788);

    // Vermilion or Rare Gold Postal Stamp
    ctx.save();
    ctx.translate(935, 700);
    ctx.rotate(-0.16);
    const stampColor = pc.isRareStamp ? '#c98a1c' : '#c83e37';
    ctx.strokeStyle = stampColor;
    ctx.fillStyle = stampColor;
    ctx.lineWidth = 5;
    ctx.setLineDash([10, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, 76, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 66, 0, Math.PI * 2);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.font = '700 18px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText(pc.isRareStamp ? '稀有天象章' : '洋葱星球', 0, -24);
    ctx.font = '32px sans-serif';
    ctx.fillText(pc.landmarkIcon, 0, 12);
    ctx.font = '800 19px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText(pc.landmarkName.slice(0, 6), 0, 44);
    ctx.restore();

    const a = document.createElement('a');
    a.download = `onionwalk-${pc.continentId}-${pc.dateKey}.png`;
    a.href = canvas.toDataURL('image/png');
    a.click();
    this.showToast('📥 勘探明信片 PNG 已开始下载');
  }

  /* ---------------- Album & Worldview Codex ---------------- */

  openAlbum(tabName = 'stats') {
    this._renderAlbum();
    this.switchAlbumTab(tabName);
    this.openModal('albumModal');
  }

  switchAlbumTab(tabName) {
    document.querySelectorAll('[data-album-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.albumTab === tabName);
    });
    document.getElementById('albumTabStats').classList.toggle('active', tabName === 'stats');
    document.getElementById('albumTabCodex').classList.toggle('active', tabName === 'codex');
    document.getElementById('albumTabLandmarks').classList.toggle('active', tabName === 'landmarks');
  }

  _renderAlbum() {
    const totalMins = Math.floor(this.state.totalFocusSec / 60);
    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const todayMins = this.state.postcards
      .filter((p) => p.dateKey === todayKey)
      .reduce((acc, p) => acc + p.durationMins, 0);

    this.el.albumKpiGrid.innerHTML = `
      <div class="kpi-card"><div class="kpi-label">今日专注</div><div class="kpi-val">${todayMins} 分钟</div></div>
      <div class="kpi-card"><div class="kpi-label">累计专注</div><div class="kpi-val">${totalMins} 分钟</div></div>
      <div class="kpi-card"><div class="kpi-label">勘探总里程</div><div class="kpi-val">${this.state.totalDistanceKm.toFixed(2)} km</div></div>
      <div class="kpi-card"><div class="kpi-label">明信片印章</div><div class="kpi-val">${this.state.postcards.length} 枚</div></div>
    `;

    // Progression cards: Collector + Star Rank
    const col = this.getCollectorTier();
    const nextCol = COLLECTOR_TIERS[COLLECTOR_TIERS.indexOf(col) + 1];
    const colPct = nextCol
      ? Math.min(100, Math.round(((this.state.totalEnergy - col.minEnergy) / (nextCol.minEnergy - col.minEnergy)) * 100))
      : 100;

    const rank = this.getStarRank();
    const nextRank = STAR_RANKS[STAR_RANKS.indexOf(rank) + 1];
    const rankPct = nextRank
      ? Math.min(100, Math.round(((totalMins - rank.minMinutes) / (nextRank.minMinutes - rank.minMinutes)) * 100))
      : 100;

    this.el.albumProgressionGrid.innerHTML = `
      <div class="prog-card">
        <div class="prog-title">🔋 葱能收集器：${col.name}</div>
        <div class="prog-desc">${col.desc}（当前 ${this.state.totalEnergy} 葱能${nextCol ? ` / 距 ${nextCol.shortName} 还需 ${nextCol.minEnergy - this.state.totalEnergy}` : ' · 已达顶阶'}）</div>
        <div class="prog-bar"><div class="prog-bar-fill" style="width:${colPct}%"></div></div>
      </div>
      <div class="prog-card">
        <div class="prog-title">⭐ 星阶工会：${rank.name}（${rank.subtitle}）</div>
        <div class="prog-desc">${rank.message}</div>
        <div class="prog-bar"><div class="prog-bar-fill" style="width:${rankPct}%"></div></div>
      </div>
    `;

    // Monthly Stamp Calendar
    const year = now.getFullYear();
    const month = now.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const stampsByDay = {};
    this.state.postcards.forEach((p) => {
      stampsByDay[p.dateKey] = (stampsByDay[p.dateKey] || 0) + 1;
    });

    let calHtml = ['日', '一', '二', '三', '四', '五', '六'].map((d) => `<div class="cal-head">${d}</div>`).join('');
    for (let i = 0; i < firstDay; i++) calHtml += `<div></div>`;
    for (let day = 1; day <= daysInMonth; day++) {
      const key = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const count = stampsByDay[key] || 0;
      const isToday = key === todayKey;
      calHtml += `
        <div class="cal-day ${isToday ? 'today' : ''} ${count ? 'stamped' : ''}">
          <span>${day}</span>
          ${count ? `<span style="font-size:10px">💮${count}</span>` : ''}
        </div>
      `;
    }
    this.el.stampCalendar.innerHTML = calHtml;

    // History list
    if (!this.state.postcards.length) {
      this.el.historyList.innerHTML = `<div class="modal-sub">还没有明信片记录，回到大陆点击「⚡ 15秒体验」或开始专注即可收获第一枚印章！</div>`;
    } else {
      this.el.historyList.innerHTML = this.state.postcards
        .slice(0, 12)
        .map((p) => {
          const enc = ENCOUNTERS.find((e) => e.id === p.encounterId);
          return `
            <div class="history-item">
              <div>
                <div style="font-size:13.5px;font-weight:700">${p.landmarkIcon} ${p.continentName} · ${p.landmarkName}（${p.durationMins}分钟 / ${p.distanceKm}km）</div>
                <div style="font-size:11.5px;color:#94a3b8;margin-top:2px">${p.dateKey} ${p.timeStr} · ${p.category} · ${p.travelerName} &amp; ${p.buddyName} · 偶遇：${enc ? enc.title : ''}</div>
              </div>
              <span class="pill-badge">${p.isRareStamp ? '✨ 稀有章' : '💮 纪念章'}</span>
            </div>
          `;
        })
        .join('');
    }

    // Tab 2: Encounters Codex
    const unlockedCount = this.state.unlockedEncounters.length;
    this.el.codexProgressBar.textContent = `已点亮奇遇图鉴：${unlockedCount} / ${ENCOUNTERS.length}（切换不同大陆、时段与天气可邂逅限定名师与神奇物种）`;
    this.el.codexGrid.innerHTML = ENCOUNTERS.map((e) => {
      const unlocked = this.state.unlockedEncounters.includes(e.id);
      return `
        <div class="codex-card ${unlocked ? '' : 'locked'}">
          <div class="codex-head">
            <span class="codex-ico">${unlocked ? e.icon : '❓'}</span>
            <div>
              <div class="codex-title">${unlocked ? e.title : '未邂逅奇遇'}</div>
              <div class="codex-sub">${e.category} · ${e.hint}</div>
            </div>
          </div>
          <div class="codex-body">${unlocked ? `${e.story}${e.quote ? `<br/><em style="color:#fde68a">“${e.quote}”</em>` : ''}` : '漫步满足条件后自动点亮此条洋葱世界观图鉴'}</div>
        </div>
      `;
    }).join('');

    // Tab 3: Landmarks Codex
    this.el.landmarksCodex.innerHTML = CONTINENTS.map((c) => {
      const items = c.landmarks
        .map((lm) => {
          const visited = this.state.visitedLandmarks.includes(lm.id);
          return `
            <div class="codex-card ${visited ? '' : 'locked'}">
              <div class="codex-head">
                <span class="codex-ico">${lm.icon}</span>
                <div>
                  <div class="codex-title">${lm.name}</div>
                  <div class="codex-sub">${lm.zone} · ${visited ? '已踏足' : '待探索'}</div>
                </div>
              </div>
              <div class="codex-body">${lm.lore}</div>
            </div>
          `;
        })
        .join('');
      return `
        <div>
          <div class="landmark-group-title">${c.icon} ${c.name}（${c.subtitle}）</div>
          <div class="codex-grid">${items}</div>
        </div>
      `;
    }).join('');
  }

  /* ---------------- 60fps Canvas Weather Particles ---------------- */

  _initWeatherCanvas() {
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.weatherCanvas.width = window.innerWidth * dpr;
      this.weatherCanvas.height = window.innerHeight * dpr;
      this.weatherCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this._seedWeatherParticles();
    };
    window.addEventListener('resize', resize);
    resize();

    const loop = (t) => {
      this._drawWeatherFrame(t);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  _seedWeatherParticles() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const mode = this.state.weatherSetting;
    const count = mode === 'rain' ? 110 : mode === 'snow' ? 80 : mode === 'aurora' ? 45 : 22;
    this.weatherParticles = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: mode === 'snow' ? 1.5 + Math.random() * 3.2 : 1 + Math.random() * 2,
      vx: mode === 'rain' ? -2.2 : (Math.random() - 0.5) * 0.8,
      vy: mode === 'rain' ? 10 + Math.random() * 7 : mode === 'snow' ? 0.9 + Math.random() * 1.4 : -0.25 - Math.random() * 0.35,
      alpha: 0.25 + Math.random() * 0.55,
      phase: Math.random() * Math.PI * 2,
    }));
  }

  _drawWeatherFrame(ts) {
    const ctx = this.weatherCtx;
    const w = window.innerWidth;
    const h = window.innerHeight;
    ctx.clearRect(0, 0, w, h);

    const mode = this.state.weatherSetting;

    if (mode === 'aurora') {
      // Shimmering polar aurora ribbons along the upper sky
      ctx.save();
      for (let i = 0; i < 3; i++) {
        const grad = ctx.createLinearGradient(0, 0, w, h * 0.42);
        grad.addColorStop(0, 'rgba(52, 211, 153, 0)');
        grad.addColorStop(0.35, i % 2 === 0 ? 'rgba(52, 211, 153, 0.16)' : 'rgba(139, 92, 246, 0.18)');
        grad.addColorStop(0.7, 'rgba(56, 189, 248, 0.14)');
        grad.addColorStop(1, 'rgba(139, 92, 246, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        const baseY = 55 + i * 44;
        ctx.moveTo(0, baseY);
        for (let x = 0; x <= w; x += 60) {
          const y = baseY + Math.sin(x * 0.004 + ts * 0.0008 + i * 1.7) * 28;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(w, baseY + 110);
        ctx.lineTo(0, baseY + 110);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    for (const p of this.weatherParticles) {
      p.x += p.vx + (mode === 'snow' ? Math.sin(ts * 0.001 + p.phase) * 0.45 : 0);
      p.y += p.vy;

      if (p.y > h + 10) {
        p.y = -10;
        p.x = Math.random() * w;
      } else if (p.y < -10) {
        p.y = h + 10;
        p.x = Math.random() * w;
      }
      if (p.x < -10) p.x = w + 10;
      if (p.x > w + 10) p.x = -10;

      if (mode === 'rain') {
        ctx.strokeStyle = `rgba(191, 219, 254, ${p.alpha * 0.65})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - 4, p.y + 16);
        ctx.stroke();
      } else if (mode === 'snow') {
        ctx.fillStyle = `rgba(255, 255, 255, ${p.alpha})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      } else if (mode === 'aurora') {
        ctx.fillStyle = `rgba(196, 181, 253, ${p.alpha * (0.5 + 0.5 * Math.sin(ts * 0.003 + p.phase))})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r + 0.6, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Clear: subtle floating sunlit Onion-energy motes
        ctx.fillStyle = `rgba(254, 240, 138, ${p.alpha * 0.42})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__onionWalk = new OnionWalkApp();
});
