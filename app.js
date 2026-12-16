import {
  CONTINENTS,
  TRAVELERS,
  BUDDIES,
  ENCOUNTERS,
  HATS,
  COATS,
  SEASONS,
  WEATHER_OPTIONS,
  COLLECTOR_TIERS,
  STAR_RANKS,
  CATEGORY_COLORS,
  renderTravelerSvg,
} from './data/worldview.js';
import {
  OnionDiorama25D,
  buildTravelerFigurineSvg,
  buildBuddyFigurineSvg,
} from './scene/diorama25d.js';
import { drawCartographicMap, drawStampCanvas } from './ui/cartography.js';
import { SoundscapeEngine } from './audio/soundscape.js';

const STORAGE_KEY = 'onion_focus_walk_v2_state';

function renderFloralSealSvg(filled = false) {
  const petalPath =
    'M6 1.1 C6.8 1.1, 7.2 2.2, 7.9 2.6 C8.7 2.2, 9.7 2.5, 9.8 3.4 C10.6 3.8, 10.9 4.8, 10.2 5.5 C10.8 6.2, 10.6 7.3, 9.8 7.6 C9.7 8.5, 8.7 8.9, 7.9 8.5 C7.2 9.1, 6.8 10.1, 6 10.1 C5.2 10.1, 4.8 9.1, 4.1 8.5 C3.3 8.9, 2.3 8.5, 2.2 7.6 C1.4 7.3, 1.2 6.2, 1.8 5.5 C1.1 4.8, 1.4 3.8, 2.2 3.4 C2.3 2.5, 3.3 2.2, 4.1 2.6 C4.8 2.2, 5.2 1.1, 6 1.1 Z';
  return `<span class="floral-seal-ico"><svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="${petalPath}" fill="${filled ? '#d94336' : 'none'}" stroke="#d94336" stroke-width="${filled ? '0.6' : '1.15'}" stroke-linejoin="round"/></svg></span>`;
}

function calcPlannedKm(seconds, isDemo15s = false) {
  if (isDemo15s || seconds === 15) return 1.8;
  return Number(((seconds / 60) * 0.11).toFixed(2));
}

const DEFAULT_CATEGORIES = ['学习', '工作', '阅读', '数学理科', '写作业'];
const CUSTOM_CAT_SWATCHES = ['#c43b33', '#d99b26', '#2d7a64', '#2e5c9a', '#6f62ff', '#db2777'];

// Continuous physical ruler snap slots: ∞ (Free), ⚡15s (Quick Test), and every 5 min from 5..120
const RULER_SLOTS = (() => {
  const slots = [
    { seconds: 0, major: true, label: '∞', sub: '不限', isFree: true },
    { seconds: 15, major: true, label: '⚡', sub: '', isDemo: true },
  ];
  const majorMins = new Set([15, 30, 45, 60, 90, 120]);
  for (let m = 5; m <= 120; m += 5) {
    slots.push({
      seconds: m * 60,
      major: majorMins.has(m),
      label: majorMins.has(m) ? String(m) : '',
      sub: '',
    });
  }
  return slots;
})();

const DEFAULT_STATE = {
  activeContinentId: 'fanyi',
  sandboxUnlocked: false,
  selectedTravelerId: 'goudan',
  selectedBuddyId: 'bunini',
  selectedHatId: 'straw',
  selectedCoatId: 'violet',
  plannedSeconds: 1500, // 0 = Free Walk
  selectedCategory: '学习',
  customCategories: [], // [{ name, color }]
  goalText: '',
  focusGuard: false,
  followRealTime: true,
  hour: new Date().getHours() + new Date().getMinutes() / 60,
  season: 'spring',
  weather: 'clear',
  totalFocusSec: 0,
  totalDistanceKm: 0,
  totalEnergy: 0,
  bestSingleSessionSec: 0,
  continentProgress: {
    fanyi: 0.0,
    qinglan: 0.0,
    yawa: 0.0,
    snowland: 0.0,
    thunder: 0.0,
  },
  visitedStops: ['fanyi_spire'],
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

class OnionWalkV2 {
  constructor() {
    this.state = loadState();
    this.sound = new SoundscapeEngine();

    if (this.state.followRealTime) {
      const now = new Date();
      this.state.hour = now.getHours() + now.getMinutes() / 60;
    }

    this.session = {
      active: false,
      isFreeWalk: false,
      paused: false,
      wasPaused: false,
      isDemo15s: false,
      startEpochMs: 0,
      accumulatedSec: 0,
      targetSec: 1500,
      startProgress: 0,
      sessionKm: 0,
      distractions: 0,
      tickTimer: null,
    };

    // Free-roam guided walk & HUD picture-frame immersion state
    this.hudHideTimer = null;
    this._lastTimelineSig = '';
    this._greetedNpcIds = new Set();
    this._lastFreeTickMs = 0;
    this._freeWalkHoldUntil = 0;

    this.calendarYear = new Date().getFullYear();
    this.calendarMonth = new Date().getMonth();
    this.codexFilter = 'all';
    this.pendingPostcard = null;
    this.activeViewedPostcard = null;
    this.stampThumbCache = {};
    this._plannerHitStops = [];
    this._customCatColor = CUSTOM_CAT_SWATCHES[0];
    this._rulerDragging = false;

    this._cacheDom();
    this._init3DWorld();
    this._bindEvents();
    this._renderAll();
  }

  saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // ignore private storage limits
    }
  }

  _cacheDom() {
    this.el = {
      dioramaViewport: document.getElementById('dioramaViewport'),
      weatherCanvas: document.getElementById('weatherCanvas'),
      overlayLabels: document.getElementById('overlayLabels'),
      mainTimerText: document.getElementById('mainTimerText'),
      mainPlaceSub: document.getElementById('mainPlaceSub'),
      focusGoalPill: document.getElementById('focusGoalPill'),

      btnOpenPlanet: document.getElementById('btnOpenPlanet'),
      btnContinentName: document.getElementById('btnContinentName'),
      btnCameraMode: document.getElementById('btnCameraMode'),
      cameraModeIcon: document.getElementById('cameraModeIcon'),
      cameraModeText: document.getElementById('cameraModeText'),
      btnRecenter: document.getElementById('btnRecenter'),
      sandboxToggle: document.getElementById('sandboxToggle'),

      btnOpenWardrobe: document.getElementById('btnOpenWardrobe'),
      wardrobeChipText: document.getElementById('wardrobeChipText'),
      btnOpenAtmosphere: document.getElementById('btnOpenAtmosphere'),
      atmosChipIcon: document.getElementById('atmosChipIcon'),
      atmosChipText: document.getElementById('atmosChipText'),
      btnOpenJournal: document.getElementById('btnOpenJournal'),
      journalCountBadge: document.getElementById('journalCountBadge'),

      idleActions: document.getElementById('idleActions'),
      activeActions: document.getElementById('activeActions'),
      btnOpenPlanner: document.getElementById('btnOpenPlanner'),
      btnFreeRoam: document.getElementById('btnFreeRoam'),
      btnToggleAudioQuick: document.getElementById('btnToggleAudioQuick'),
      quickAudioIco: document.getElementById('quickAudioIco'),
      quickAudioTxt: document.getElementById('quickAudioTxt'),
      btnPauseResume: document.getElementById('btnPauseResume'),
      btnFinishSession: document.getElementById('btnFinishSession'),

      stopTimeline: document.getElementById('stopTimeline'),

      lorePopover: document.getElementById('lorePopover'),
      loreCloseBtn: document.getElementById('loreCloseBtn'),
      loreTag: document.getElementById('loreTag'),
      loreTitle: document.getElementById('loreTitle'),
      loreDesc: document.getElementById('loreDesc'),
      loreSpecies: document.getElementById('loreSpecies'),
      loreActionRow: document.getElementById('loreActionRow'),
      btnWalkToLandmark: document.getElementById('btnWalkToLandmark'),

      // Planner
      plannerModal: document.getElementById('plannerModal'),
      btnPlannerContinents: document.getElementById('btnPlannerContinents'),
      plannerMapCanvas: document.getElementById('plannerMapCanvas'),
      plannerDurationNum: document.getElementById('plannerDurationNum'),
      plannerDurationUnit: document.getElementById('plannerDurationUnit'),
      plannerRouteSummary: document.getElementById('plannerRouteSummary'),
      rulerSliderWrap: document.getElementById('rulerSliderWrap'),
      rulerRangeLine: document.getElementById('rulerRangeLine'),
      rulerNeedle: document.getElementById('rulerNeedle'),
      rulerTrack: document.getElementById('rulerTrack'),
      plannerCatSelect: document.getElementById('plannerCatSelect'),
      plannerGoalInput: document.getElementById('plannerGoalInput'),
      customCatCreator: document.getElementById('customCatCreator'),
      customCatNameInput: document.getElementById('customCatNameInput'),
      customCatColors: document.getElementById('customCatColors'),
      btnSaveCustomCat: document.getElementById('btnSaveCustomCat'),
      btnCancelCustomCat: document.getElementById('btnCancelCustomCat'),
      btnFocusGuard: document.getElementById('btnFocusGuard'),
      guardStatusText: document.getElementById('guardStatusText'),
      btnStartPlanned: document.getElementById('btnStartPlanned'),

      // Planet switcher
      planetModal: document.getElementById('planetModal'),
      planetProgressPill: document.getElementById('planetProgressPill'),
      planetOverlayPins: document.getElementById('planetOverlayPins'),
      continentCardsGrid: document.getElementById('continentCardsGrid'),

      // Wardrobe
      wardrobeModal: document.getElementById('wardrobeModal'),
      wardrobePreviewStage: document.getElementById('wardrobePreviewStage'),
      hatGrid: document.getElementById('hatGrid'),
      coatGrid: document.getElementById('coatGrid'),
      buddyGrid: document.getElementById('buddyGrid'),
      travelerGrid: document.getElementById('travelerGrid'),

      // Atmosphere
      atmosphereModal: document.getElementById('atmosphereModal'),
      hourSlider: document.getElementById('hourSlider'),
      hourReadout: document.getElementById('hourReadout'),
      btnFollowRealTime: document.getElementById('btnFollowRealTime'),
      seasonChips: document.getElementById('seasonChips'),
      weatherChips: document.getElementById('weatherChips'),
      btnMasterAudio: document.getElementById('btnMasterAudio'),
      volBirds: document.getElementById('volBirds'),
      volWater: document.getElementById('volWater'),
      volWind: document.getElementById('volWind'),
      volRain: document.getElementById('volRain'),
      volBell: document.getElementById('volBell'),
      volChime: document.getElementById('volChime'),
      valBirds: document.getElementById('valBirds'),
      valWater: document.getElementById('valWater'),
      valWind: document.getElementById('valWind'),
      valRain: document.getElementById('valRain'),
      valBell: document.getElementById('valBell'),
      valChime: document.getElementById('valChime'),

      // Settlement Postcard (3D Flip Front & Back)
      settlementModal: document.getElementById('settlementModal'),
      postcardFlipInner: document.getElementById('postcardFlipInner'),
      postcardMapCanvas: document.getElementById('postcardMapCanvas'),
      postcardStampCanvas: document.getElementById('postcardStampCanvas'),
      pcCatLine: document.getElementById('pcCatLine'),
      pcTitleLine: document.getElementById('pcTitleLine'),
      pcSubLine: document.getElementById('pcSubLine'),
      pcEnergyPill: document.getElementById('pcEnergyPill'),
      btnFlipToBack: document.getElementById('btnFlipToBack'),
      btnFlipToFront: document.getElementById('btnFlipToFront'),
      pcFrontEncIco: document.getElementById('pcFrontEncIco'),
      pcFrontEncName: document.getElementById('pcFrontEncName'),
      pcBackPlace: document.getElementById('pcBackPlace'),
      pcBackContinentIco: document.getElementById('pcBackContinentIco'),
      pcBackDate: document.getElementById('pcBackDate'),
      pcBackHint: document.getElementById('pcBackHint'),
      pcBackSignoff: document.getElementById('pcBackSignoff'),
      pcEncIcon: document.getElementById('pcEncIcon'),
      pcEncTitle: document.getElementById('pcEncTitle'),
      pcEncNew: document.getElementById('pcEncNew'),
      pcEncStory: document.getElementById('pcEncStory'),
      pcEncQuote: document.getElementById('pcEncQuote'),
      btnDownloadPostcard: document.getElementById('btnDownloadPostcard'),
      btnCollectPostcard: document.getElementById('btnCollectPostcard'),
      btnCollectPostcardBack: document.getElementById('btnCollectPostcardBack'),

      // Journal
      journalModal: document.getElementById('journalModal'),
      journalStreakBadge: document.getElementById('journalStreakBadge'),
      journalOnionRibbon: document.getElementById('journalOnionRibbon'),
      calMonthTitle: document.getElementById('calMonthTitle'),
      btnPrevMonth: document.getElementById('btnPrevMonth'),
      btnNextMonth: document.getElementById('btnNextMonth'),
      journalCalendar: document.getElementById('journalCalendar'),
      journalStatsHeader: document.getElementById('journalStatsHeader'),
      journalStackedBar: document.getElementById('journalStackedBar'),
      journalCatRows: document.getElementById('journalCatRows'),
      journalHistoryList: document.getElementById('journalHistoryList'),
      rankContent: document.getElementById('rankContent'),
      codexFilterBar: document.getElementById('codexFilterBar'),
      codexProgress: document.getElementById('codexProgress'),
      codexCards: document.getElementById('codexCards'),

      toast: document.getElementById('toast'),
    };
  }

  _init3DWorld() {
    this.world = new OnionDiorama25D(this.el.dioramaViewport, this.el.weatherCanvas);
    this.world.onFrameOverlay = () => this._syncProjectedLabels();
    this.world.onSelectNpc = (enc) => this._openNpcLore(enc);

    const c = this.getActiveContinent();
    const prog = this.state.continentProgress[c.id] || 0;
    this.world.loadContinent(c, {
      progress: prog,
      sessionStartProgress: prog,
      travelerCfg: {
        travelerId: this.state.selectedTravelerId,
        hatId: this.state.selectedHatId,
        coatId: this.state.selectedCoatId,
        buddyId: this.state.selectedBuddyId,
      },
      encounters: ENCOUNTERS,
    });
    this.world.updateAtmosphere({
      hour: this.state.hour,
      season: this.state.season,
      weather: this.state.weather,
    });
  }

  _bindEvents() {
    this.el.btnOpenPlanet.addEventListener('click', () => {
      if (this.session.active) {
        this.showToast('请先结束当前漫步，再切换大陆');
        return;
      }
      this._renderPlanetModal();
      this.openModal('planetModal');
    });

    this.el.btnCameraMode.addEventListener('click', () => {
      const next = this.world.cameraMode === 'follow' ? 'island' : 'follow';
      this.world.setCameraMode(next);
      this.el.cameraModeIcon.textContent = next === 'follow' ? '🎥' : '🏝️';
      this.el.cameraModeText.textContent = next === 'follow' ? '跟拍' : '全岛';
    });

    this.el.btnRecenter.addEventListener('click', () => {
      this.world.setCameraMode('follow');
      this.world.snapCameraToTraveler();
      this.el.cameraModeIcon.textContent = '🎥';
      this.el.cameraModeText.textContent = '跟拍';
    });

    this.el.sandboxToggle.addEventListener('change', (e) => {
      this.state.sandboxUnlocked = e.target.checked;
      this.saveState();
      this.showToast(e.target.checked ? '🧪 内部全解锁已开启：五大陆与全装扮已开放' : '已切回常规成长解锁模式');
    });

    this.el.btnOpenWardrobe.addEventListener('click', () => {
      this._renderWardrobeModal();
      this.openModal('wardrobeModal');
    });

    this.el.btnOpenAtmosphere.addEventListener('click', () => {
      this._renderAtmosphereModal();
      this.openModal('atmosphereModal');
    });

    this.el.btnOpenJournal.addEventListener('click', () => {
      this._renderJournalModal();
      this.openModal('journalModal');
    });

    this.el.btnOpenPlanner.addEventListener('click', () => {
      this._renderPlannerModal();
      this.openModal('plannerModal');
    });

    this.el.btnFreeRoam.addEventListener('click', () => {
      this.state.plannedSeconds = 0;
      this.startFocusSession(true);
    });

    this.el.btnStartPlanned.addEventListener('click', () => {
      this.closeModal('plannerModal');
      this.startFocusSession(this.state.plannedSeconds === 0);
    });

    this.el.btnPauseResume.addEventListener('click', () => this.togglePause());
    this.el.btnFinishSession.addEventListener('click', () => this.finishSession(true));

    this.el.btnToggleAudioQuick.addEventListener('click', async () => {
      await this.sound.toggle();
      this._renderQuickAudio();
    });

    this.el.loreCloseBtn.addEventListener('click', () => this.el.lorePopover.classList.add('hidden'));

    // Close modals
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => this.closeModal(btn.dataset.close));
    });
    document.querySelectorAll('.modal-backdrop').forEach((bd) => {
      bd.addEventListener('click', (e) => {
        if (e.target === bd && bd.id !== 'settlementModal') this.closeModal(bd.id);
      });
    });

    // Planner inputs, continent menu shortcut, map click-to-pick-start, draggable ruler & custom categories
    this.el.btnPlannerContinents.addEventListener('click', () => {
      this.closeModal('plannerModal');
      this._renderPlanetModal();
      this.openModal('planetModal');
    });

    this.el.plannerMapCanvas.addEventListener('click', (e) => {
      if (!this._plannerHitStops.length) return;
      const rect = this.el.plannerMapCanvas.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      let hit = null;
      let bestD = 26;
      for (const s of this._plannerHitStops) {
        const d = Math.hypot(cx - s.x, cy - s.y);
        if (d < bestD) {
          bestD = d;
          hit = s;
        }
      }
      if (!hit) return;
      const c = this.getActiveContinent();
      const arcTs = this.world.getStopArcTs();
      const newT = arcTs.length === c.stops.length ? arcTs[hit.idx] : hit.idx / c.stops.length;
      this.state.continentProgress[c.id] = newT;
      this.world.setTravelerProgress(newT, newT, false);
      this.world.snapCameraToTraveler();
      this.saveState();
      this._renderPlannerModal();
      this.showToast(`📍 已将起点切换至：${hit.stop.name}`);
    });

    const scrubRulerFromClientX = (clientX) => {
      const rect = this.el.rulerTrack.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const slotIdx = Math.round(ratio * (RULER_SLOTS.length - 1));
      const targetSec = RULER_SLOTS[slotIdx].seconds;
      if (targetSec !== this.state.plannedSeconds) {
        this.state.plannedSeconds = targetSec;
        this.sound.playTickClick();
        this.saveState();
        this._updatePlannerRouteView();
        this._renderHeader();
      }
    };

    this.el.rulerSliderWrap.addEventListener('pointerdown', (e) => {
      this._rulerDragging = true;
      this.el.rulerSliderWrap.setPointerCapture?.(e.pointerId);
      scrubRulerFromClientX(e.clientX);
    });
    this.el.rulerSliderWrap.addEventListener('pointermove', (e) => {
      if (!this._rulerDragging) return;
      scrubRulerFromClientX(e.clientX);
    });
    const endRulerDrag = () => {
      this._rulerDragging = false;
    };
    this.el.rulerSliderWrap.addEventListener('pointerup', endRulerDrag);
    this.el.rulerSliderWrap.addEventListener('pointercancel', endRulerDrag);
    this.el.rulerSliderWrap.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const curIdx = this._getCurrentRulerSlotIdx();
        const nextIdx = Math.max(0, Math.min(RULER_SLOTS.length - 1, curIdx + (e.deltaY > 0 || e.deltaX > 0 ? 1 : -1)));
        if (nextIdx !== curIdx) {
          this.state.plannedSeconds = RULER_SLOTS[nextIdx].seconds;
          this.sound.playTickClick();
          this.saveState();
          this._updatePlannerRouteView();
          this._renderHeader();
        }
      },
      { passive: false }
    );

    this.el.plannerCatSelect.addEventListener('change', (e) => {
      if (e.target.value === '__add_custom__') {
        this.el.customCatCreator.classList.remove('hidden');
        this.el.customCatNameInput.value = '';
        this._renderCustomCatColors();
        this.el.customCatNameInput.focus();
        // Keep previous selection displayed until user confirms
        this.el.plannerCatSelect.value = this.state.selectedCategory;
        return;
      }
      this.state.selectedCategory = e.target.value;
      this.saveState();
    });

    this.el.btnSaveCustomCat.addEventListener('click', () => this._saveCustomCategory());
    this.el.customCatNameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this._saveCustomCategory();
    });
    this.el.btnCancelCustomCat.addEventListener('click', () => {
      this.el.customCatCreator.classList.add('hidden');
    });

    this.el.plannerGoalInput.addEventListener('input', (e) => {
      this.state.goalText = e.target.value;
      this.saveState();
    });
    this.el.btnFocusGuard.addEventListener('click', () => {
      this.state.focusGuard = !this.state.focusGuard;
      this.saveState();
      this._renderPlannerGuard();
    });

    // Atmosphere controls
    this.el.hourSlider.addEventListener('input', (e) => {
      this.state.followRealTime = false;
      this.state.hour = Number(e.target.value);
      this.saveState();
      this._applyAtmosphere();
      this._renderAtmosphereModal();
    });
    this.el.btnFollowRealTime.addEventListener('click', () => {
      const now = new Date();
      this.state.followRealTime = true;
      this.state.hour = now.getHours() + now.getMinutes() / 60;
      this.saveState();
      this._applyAtmosphere();
      this._renderAtmosphereModal();
    });

    this.el.btnMasterAudio.addEventListener('click', async () => {
      await this.sound.toggle();
      this._renderAtmosphereModal();
      this._renderQuickAudio();
    });

    const bindVol = (inp, lbl, track) => {
      inp.addEventListener('input', () => {
        const pct = Number(inp.value);
        lbl.textContent = `${pct}%`;
        this.sound.setVolume(track, pct / 100);
      });
    };
    bindVol(this.el.volBirds, this.el.valBirds, 'birds');
    bindVol(this.el.volWater, this.el.valWater, 'water');
    bindVol(this.el.volWind, this.el.valWind, 'wind');
    bindVol(this.el.volRain, this.el.valRain, 'rain');
    bindVol(this.el.volBell, this.el.valBell, 'bell');
    bindVol(this.el.volChime, this.el.valChime, 'chime');

    // Postcard actions & 3D flip
    this.el.btnCollectPostcard.addEventListener('click', () => this.collectPostcard());
    this.el.btnCollectPostcardBack.addEventListener('click', () => this.collectPostcard());
    this.el.btnDownloadPostcard.addEventListener('click', () => this.downloadPostcardPng());
    this.el.btnFlipToBack.addEventListener('click', () => {
      this.el.postcardFlipInner.classList.add('is-flipped');
    });
    this.el.btnFlipToFront.addEventListener('click', () => {
      this.el.postcardFlipInner.classList.remove('is-flipped');
    });

    // Journal tabs, ribbon shortcut & month switch
    document.querySelectorAll('[data-jtab]').forEach((btn) => {
      btn.addEventListener('click', () => this.switchJournalTab(btn.dataset.jtab));
    });
    this.el.journalOnionRibbon.addEventListener('click', () => this.switchJournalTab('rank'));
    this.el.btnPrevMonth.addEventListener('click', () => {
      this.calendarMonth--;
      if (this.calendarMonth < 0) {
        this.calendarMonth = 11;
        this.calendarYear--;
      }
      this._renderJournalCalendar();
      this._renderJournalStats();
    });
    this.el.btnNextMonth.addEventListener('click', () => {
      this.calendarMonth++;
      if (this.calendarMonth > 11) {
        this.calendarMonth = 0;
        this.calendarYear++;
      }
      this._renderJournalCalendar();
      this._renderJournalStats();
    });

    // Focus Guard tab-switch detection
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.session.active && this.state.focusGuard) {
        this.session.distractions++;
      } else if (!document.hidden && this.session.active && this.state.focusGuard && this.session.distractions > 0) {
        this.showToast(`🔒 欢迎回来专注！小旅人一直陪着你前行（本次切出 ${this.session.distractions} 次）`);
      }
    });

    // FocusWalk Picture-Frame HUD wake + direct road click-to-walk in Free Walk
    this.el.dioramaViewport.addEventListener('click', (e) => {
      if (this.world.dragMoved) return;
      const wasImmersed = document.body.classList.contains('focus-immersed');
      if (this.session.active) {
        this._wakeHud();
      }
      // If tap was only waking immersed HUD, don't accidentally redirect an active walk
      if (!wasImmersed && this.session.active && this.session.isFreeWalk && !this.session.paused) {
        const pt = this.world.screenToDioramaPct(e.clientX, e.clientY);
        this._guideFreeWalkToPoint(pt.x, pt.y);
      }
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.session.active || this.session.paused) return;
      if (e.clientY < 76 || e.clientY > window.innerHeight - 135) {
        this._wakeHud();
      }
    });
    window.addEventListener('keydown', (e) => {
      if (!this.session.active) return;
      if (e.key === ' ' || e.key === 'Escape') {
        this._wakeHud();
      }
    });
  }

  _scheduleHudHide(delayMs = 2400) {
    clearTimeout(this.hudHideTimer);
    if (!this.session.active || this.session.paused) return;
    this.hudHideTimer = setTimeout(() => {
      if (this.session.active && !this.session.paused) {
        document.body.classList.add('focus-immersed');
      }
    }, delayMs);
  }

  _wakeHud() {
    document.body.classList.remove('focus-immersed');
    if (this.session.active && !this.session.paused) {
      this._scheduleHudHide(3600);
    }
  }

  _clearHudImmersion() {
    clearTimeout(this.hudHideTimer);
    document.body.classList.remove('focus-immersed');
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

  getCategoryColor(cat) {
    if (CATEGORY_COLORS[cat]) return CATEGORY_COLORS[cat];
    const custom = (this.state.customCategories || []).find((x) => x.name === cat);
    return custom ? custom.color : '#6f62ff';
  }

  isContinentUnlocked(c) {
    if (this.state.sandboxUnlocked) return true;
    const mins = Math.floor(this.state.totalFocusSec / 60);
    if (c.id === 'thunder') return mins >= c.unlockMinutes || this.state.bestSingleSessionSec >= 2700;
    return mins >= c.unlockMinutes;
  }

  formatClockHour(h) {
    const hh = Math.floor(h);
    const mm = Math.round((h - hh) * 60);
    const period = hh < 6 ? '凌晨' : hh < 12 ? '上午' : hh < 17 ? '下午' : hh < 19 ? '黄昏' : '夜晚';
    const dispH = hh > 12 ? hh - 12 : hh === 0 ? 12 : hh;
    return `${period} ${dispH}:${String(mm).padStart(2, '0')}`;
  }

  showToast(msg) {
    this.el.toast.textContent = msg;
    this.el.toast.classList.remove('hidden');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => this.el.toast.classList.add('hidden'), 2600);
  }

  openModal(id) {
    this.el.toast.classList.add('hidden');
    document.getElementById(id)?.classList.remove('hidden');
  }

  closeModal(id) {
    document.getElementById(id)?.classList.add('hidden');
  }

  /* ---------------- Rendering ---------------- */

  _renderAll() {
    this.el.sandboxToggle.checked = this.state.sandboxUnlocked;
    this._renderHeader();
    this._renderCornerChips();
    this._renderStopTimeline();
    this._renderQuickAudio();
    this._applyAtmosphere();
  }

  _renderHeader() {
    const c = this.getActiveContinent();
    const wName = WEATHER_OPTIONS.find((w) => w.id === this.state.weather)?.name.replace(/^[^\s]+\s/, '') || '晴';
    // FocusWalk zh_01 / zh_02 clean 3-part subtitle: Place · Time · Weather
    this.el.mainPlaceSub.textContent = `${c.name} · ${this.formatClockHour(this.state.hour)} · ${wName}`;

    if (!this.session.active) {
      if (this.state.plannedSeconds === 0) {
        this.el.mainTimerText.textContent = '00:00';
      } else {
        this.el.mainTimerText.textContent = this._formatClock(this.state.plannedSeconds);
      }
      this.el.focusGoalPill.classList.add('hidden');
    } else {
      const customGoal = this.state.goalText.trim();
      if (customGoal) {
        this.el.focusGoalPill.classList.remove('hidden');
        this.el.focusGoalPill.textContent = `${this.state.selectedCategory} · ${customGoal}`;
      } else {
        this.el.focusGoalPill.classList.add('hidden');
      }
    }
  }

  _renderCornerChips() {
    const c = this.getActiveContinent();
    const t = this.getTraveler();
    const hat = HATS.find((h) => h.id === this.state.selectedHatId) || HATS[0];
    this.el.btnContinentName.textContent = c.name;
    this.el.wardrobeChipText.textContent = `${t.shortName} · ${hat.name.slice(0, 4)}`;
    this.el.journalCountBadge.textContent = String(this.state.postcards.length);

    const wOpt = WEATHER_OPTIONS.find((w) => w.id === this.state.weather) || WEATHER_OPTIONS[0];
    const isNight = this.state.hour < 6 || this.state.hour >= 19.5;
    this.el.atmosChipIcon.textContent = isNight ? '🌙' : wOpt.name.split(' ')[0];
  }

  _renderQuickAudio() {
    this.el.quickAudioIco.textContent = this.sound.isPlaying ? '🔊' : '🔇';
    this.el.quickAudioTxt.textContent = this.sound.isPlaying ? '声景开' : '静音';
  }

  _computeSegmentData() {
    const c = this.getActiveContinent();
    const n = c.stops.length;
    const arcTs = this.world.getStopArcTs();
    const getStopT = (idx) => (arcTs.length === n ? arcTs[idx] : idx / n);
    const norm = (v) => ((v % 1) + 1) % 1;

    const startT = norm(this.session.active ? this.session.startProgress : (this.state.continentProgress[c.id] || 0));
    const curT = norm(this.state.continentProgress[c.id] || 0);
    const isFree = this.session.active ? this.session.isFreeWalk : this.state.plannedSeconds === 0;

    let spanT;
    if (isFree) {
      const targetKm = Math.max(2.6, (this.session.sessionKm || 0) + 2.2);
      spanT = Math.min(0.96, Math.max(2.5 / n, targetKm / c.loopKm));
    } else {
      const secs = this.session.active ? this.session.targetSec : this.state.plannedSeconds;
      const isDemo = this.session.active ? this.session.isDemo15s : secs === 15;
      const km = calcPlannedKm(secs, isDemo);
      spanT = Math.min(0.96, Math.max(2.1 / n, km / c.loopKm));
    }

    // Pick starting stop closest to startT
    const startIdx = this.world.getNearestStopIndex(startT);
    const startStopArc = getStopT(startIdx);

    // Collect 3..min(n, 7) consecutive stops spanning this session's route
    const segStops = [];
    const maxStops = Math.min(n, 7);
    for (let k = 0; k < maxStops; k++) {
      const idx = (startIdx + k) % n;
      const stopT = getStopT(idx);
      const rel = k === 0 ? 0 : norm(stopT - startStopArc) || 1;
      segStops.push({ idx, stop: c.stops[idx], rel });
      if (k >= 2 && rel >= spanT) break;
    }
    if (segStops.length < Math.min(3, n)) {
      for (let k = segStops.length; k < Math.min(3, n); k++) {
        const idx = (startIdx + k) % n;
        const rel = norm(getStopT(idx) - startStopArc) || 1;
        segStops.push({ idx, stop: c.stops[idx], rel });
      }
    }

    // Piecewise-linear continuous cursor ratio along segStops[0..m-1]
    const walkedRel = this.session.active ? norm(curT - startStopArc) : 0;
    const m = segStops.length;
    let cursorRatio = 0;
    let passedCount = 1;
    if (m > 1 && this.session.active) {
      // Handle tiny negative wrap right at session start
      const effRel = walkedRel > 0.96 ? 0 : walkedRel;
      let segIdx = 0;
      for (let j = 0; j < m - 1; j++) {
        if (effRel >= segStops[j].rel) {
          segIdx = j;
          passedCount = j + 1;
        }
      }
      if (effRel >= segStops[m - 1].rel) {
        cursorRatio = 1;
        passedCount = m;
      } else {
        const a = segStops[segIdx].rel;
        const b = Math.max(a + 0.001, segStops[segIdx + 1].rel);
        const localAlpha = Math.max(0, Math.min(1, (effRel - a) / (b - a)));
        cursorRatio = (segIdx + localAlpha) / (m - 1);
      }
    }

    return { continent: c, segStops, cursorRatio, passedCount, startIdx };
  }

  _renderStopTimeline() {
    const { continent: c, segStops, cursorRatio, passedCount, startIdx } = this._computeSegmentData();
    this.world.setSegmentMeta({ startStopIdx: startIdx });

    const sig = `${c.id}:${segStops.map((x) => x.idx).join(',')}`;
    if (sig !== this._lastTimelineSig) {
      this._lastTimelineSig = sig;
      let html = `
        <div class="timeline-track-bg"></div>
        <div class="timeline-track-fill" id="timelineFill"></div>
        <div class="timeline-cursor-dot" id="timelineCursor"></div>
      `;
      segStops.forEach((item, posIdx) => {
        const isStart = posIdx === 0;
        const isDest = posIdx === segStops.length - 1;
        html += `
          <div class="timeline-node ${isStart ? 'is-start' : ''} ${isDest ? 'is-dest' : ''}" data-pos-idx="${posIdx}" data-stop-idx="${item.idx}" title="点击查看或漫步到 ${item.stop.name}">
            <span class="timeline-station-label">${item.stop.name}</span>
            <span class="timeline-dot"></span>
          </div>
        `;
      });
      this.el.stopTimeline.innerHTML = html;

      this.el.stopTimeline.querySelectorAll('.timeline-node').forEach((node) => {
        node.addEventListener('click', () => {
          const idx = Number(node.dataset.stopIdx);
          this._onLandmarkClicked(c, c.stops[idx], idx);
        });
      });
    }

    // Update smooth fill bar, continuous cursor dot, and reached states in place
    const fillEl = this.el.stopTimeline.querySelector('#timelineFill');
    const cursorEl = this.el.stopTimeline.querySelector('#timelineCursor');
    const pct = Math.max(0, Math.min(1, cursorRatio));
    if (fillEl) fillEl.style.width = `calc((100% - 52px) * ${pct.toFixed(4)})`;
    if (cursorEl) {
      cursorEl.style.left = `calc(26px + (100% - 52px) * ${pct.toFixed(4)})`;
      cursorEl.style.opacity = this.session.active ? '1' : '0';
    }
    this.el.stopTimeline.querySelectorAll('.timeline-node').forEach((node) => {
      const posIdx = Number(node.dataset.posIdx);
      node.classList.toggle('reached', posIdx < passedCount);
    });
  }

  _syncProjectedLabels() {
    const anchors = this.world.projectAnchors();
    const existing = new Map();
    Array.from(this.el.overlayLabels.children).forEach((el) => existing.set(el.dataset.key, el));

    const activeKeys = new Set();
    const c = this.getActiveContinent();
    const curIdx = this.world.getNearestStopIndex(this.state.continentProgress[c.id] || 0);

    // Show clean FocusWalk-style floral seal pills & roadside NPC tags
    for (const a of anchors) {
      if (a.screenX < 36 || a.screenX > window.innerWidth - 36 || a.screenY < 86 || a.screenY > window.innerHeight - 86) {
        continue;
      }
      const key = `${a.type}_${a.id}`;
      activeKeys.add(key);

      let btn = existing.get(key);
      if (!btn) {
        btn = document.createElement('button');
        btn.className = `proj-pill ${a.type === 'npc' ? 'npc-pill' : 'landmark-pill'}`;
        btn.dataset.key = key;
        if (a.type === 'landmark') {
          btn.innerHTML = `${renderFloralSealSvg(a.isStartStop)}<span class="pill-label-txt">${a.isStartStop ? `起点 · ${a.title}` : a.title}</span>`;
          btn.dataset.isStart = a.isStartStop ? '1' : '0';
        } else {
          btn.innerHTML = `<span class="npc-dot"></span><span class="pill-label-txt">${a.title}</span>`;
        }
        btn.addEventListener('click', () => {
          if (a.type === 'landmark') this._onLandmarkClicked(c, a.stop, a.stopIdx);
          else this._openNpcLore(a.enc);
        });
        this.el.overlayLabels.appendChild(btn);
      }

      if (a.type === 'landmark') {
        const wantStart = a.isStartStop ? '1' : '0';
        if (btn.dataset.isStart !== wantStart) {
          btn.dataset.isStart = wantStart;
          btn.innerHTML = `${renderFloralSealSvg(a.isStartStop)}<span class="pill-label-txt">${a.isStartStop ? `起点 · ${a.title}` : a.title}</span>`;
        }
        btn.classList.toggle('start-stop', Boolean(a.isStartStop));
        btn.classList.toggle('current-stop', a.stopIdx === curIdx);
        btn.classList.toggle('tucked-below', Boolean(a.tuckedBelow));
      } else if (a.type === 'npc') {
        // Proximity greeting speech bubble when walking past a teacher/species!
        let bubble = btn.querySelector('.npc-speech-bubble');
        if (a.isNearby && a.quote) {
          if (!bubble) {
            bubble = document.createElement('span');
            bubble.className = 'npc-speech-bubble';
            bubble.textContent = `“${a.quote}”`;
            btn.appendChild(bubble);
          }
          bubble.classList.toggle('align-left', Boolean(a.bubbleAlignLeft));
          if (!this._greetedNpcIds.has(a.id)) {
            this._greetedNpcIds.add(a.id);
            if (!this.state.unlockedEncounters.includes(a.id)) {
              this.state.unlockedEncounters.push(a.id);
              this.saveState();
            }
          }
        } else if (bubble) {
          bubble.remove();
        }
      }

      btn.style.left = `${a.screenX.toFixed(1)}px`;
      btn.style.top = `${a.screenY.toFixed(1)}px`;
    }

    existing.forEach((el, k) => {
      if (!activeKeys.has(k)) el.remove();
    });

    this.el.btnRecenter.classList.toggle('hidden', !this.world.pannedAway);
  }

  _onLandmarkClicked(continent, stop, idx) {
    this._openLandmarkLore(continent, stop, idx);
    // In Free Walk mode, clicking any landmark immediately walks the traveler there along real painted roads!
    if (this.session.active && this.session.isFreeWalk && !this.session.paused) {
      this._roamToStop(continent, idx, { keepTrail: true });
    }
  }

  _openLandmarkLore(continent, stop, idx) {
    this.el.loreTag.textContent = `${continent.name} · ${stop.zone}`;
    this.el.loreTitle.textContent = `${stop.icon} ${stop.name}`;
    this.el.loreDesc.textContent = stop.lore;
    this.el.loreSpecies.innerHTML = (stop.species || []).map((s) => `<span class="species-chip">✦ ${s}</span>`).join('');

    if (!this.session.active || this.session.isFreeWalk) {
      this.el.loreActionRow.classList.remove('hidden');
      this.el.btnWalkToLandmark.onclick = () => {
        this.el.lorePopover.classList.add('hidden');
        this._roamToStop(continent, idx, { keepTrail: this.session.active && this.session.isFreeWalk });
      };
    } else {
      this.el.loreActionRow.classList.add('hidden');
    }
    this.el.lorePopover.classList.remove('hidden');
  }

  _openNpcLore(enc) {
    this.el.loreTag.textContent = `街角偶遇 · ${enc.category}`;
    this.el.loreTitle.textContent = `${enc.icon} ${enc.title}`;
    this.el.loreDesc.textContent = `${enc.story}「${enc.quote}」`;
    this.el.loreSpecies.innerHTML = `<span class="species-chip">✨ 触发条件：${enc.hint}</span>`;
    this.el.loreActionRow.classList.add('hidden');
    this.el.lorePopover.classList.remove('hidden');

    if (!this.state.unlockedEncounters.includes(enc.id)) {
      this.state.unlockedEncounters.push(enc.id);
      this.saveState();
      this.showToast(`🎉 在街边发现新图鉴：${enc.title}`);
    }
  }

  _roamToStop(continent, targetIdx, { keepTrail = false } = {}) {
    const stop = continent.stops[targetIdx];
    if (!stop) return;
    const totalTourUnits = Math.max(1, this.world.roadNet?.totalDist || 120);
    const ok = this.world.walkToStop(targetIdx, {
      keepTrail,
      onProgress: (deltaUnits) => {
        if (this.session.active && this.session.isFreeWalk) {
          this.session.sessionKm += (deltaUnits / totalTourUnits) * continent.loopKm;
        }
      },
      onArrive: ({ tourT }) => {
        this.state.continentProgress[continent.id] = tourT;
        if (!this.state.visitedStops.includes(stop.id)) {
          this.state.visitedStops.push(stop.id);
        }
        this._freeWalkHoldUntil = Date.now() + 5000;
        this._lastFreeTickMs = Date.now();
        this.saveState();
        this._renderStopTimeline();
        this.showToast(`📍 已抵达 ${stop.name}`);
      },
    });
    if (ok) {
      this.showToast(`🚶 正沿实景石板路前往 ${stop.name}…`);
    }
  }

  _guideFreeWalkToPoint(xPct, yPct) {
    const c = this.getActiveContinent();
    const totalTourUnits = Math.max(1, this.world.roadNet?.totalDist || 120);
    const ok = this.world.walkToRoadNear(xPct, yPct, {
      keepTrail: true,
      maxSnapDist: 10.5,
      onProgress: (deltaUnits) => {
        if (this.session.active && this.session.isFreeWalk) {
          this.session.sessionKm += (deltaUnits / totalTourUnits) * c.loopKm;
        }
      },
      onArrive: ({ stopIdx, tourT }) => {
        this.state.continentProgress[c.id] = tourT;
        if (stopIdx >= 0 && c.stops[stopIdx] && !this.state.visitedStops.includes(c.stops[stopIdx].id)) {
          this.state.visitedStops.push(c.stops[stopIdx].id);
        }
        this._freeWalkHoldUntil = Date.now() + 5000;
        this._lastFreeTickMs = Date.now();
        this.saveState();
        this._renderStopTimeline();
      },
    });
    if (ok) {
      this.el.lorePopover.classList.add('hidden');
    }
  }

  /* ---------------- Pre-Walk Route Planner (zh_04 1:1) ---------------- */

  _getCurrentRulerSlotIdx() {
    const exact = RULER_SLOTS.findIndex((s) => s.seconds === this.state.plannedSeconds);
    if (exact >= 0) return exact;
    // Nearest 5-minute slot fallback
    let best = 0;
    let bestDiff = Infinity;
    RULER_SLOTS.forEach((s, i) => {
      const d = Math.abs(s.seconds - this.state.plannedSeconds);
      if (d < bestDiff) {
        bestDiff = d;
        best = i;
      }
    });
    return best;
  }

  _renderPlannerCategories() {
    const customs = this.state.customCategories || [];
    const allNames = [...DEFAULT_CATEGORIES, ...customs.map((c) => c.name)];
    if (!allNames.includes(this.state.selectedCategory)) {
      this.state.selectedCategory = DEFAULT_CATEGORIES[0];
    }
    this.el.plannerCatSelect.innerHTML =
      allNames.map((name) => `<option value="${name}">${name}</option>`).join('') +
      `<option value="__add_custom__">＋ 自定义分类…</option>`;
    this.el.plannerCatSelect.value = this.state.selectedCategory;
  }

  _renderCustomCatColors() {
    this.el.customCatColors.innerHTML = CUSTOM_CAT_SWATCHES.map(
      (col) =>
        `<button type="button" class="cat-color-dot ${col === this._customCatColor ? 'active' : ''}" data-cat-col="${col}" style="background:${col}" aria-label="选择颜色"></button>`
    ).join('');
    this.el.customCatColors.querySelectorAll('[data-cat-col]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._customCatColor = btn.dataset.catCol;
        this._renderCustomCatColors();
      });
    });
  }

  _saveCustomCategory() {
    const name = this.el.customCatNameInput.value.trim();
    if (!name) {
      this.showToast('请输入自定义分类名称');
      return;
    }
    const customs = this.state.customCategories || [];
    const exists = DEFAULT_CATEGORIES.includes(name) || customs.some((c) => c.name === name);
    if (!exists) {
      customs.push({ name, color: this._customCatColor });
      this.state.customCategories = customs;
    }
    this.state.selectedCategory = name;
    this.saveState();
    this.el.customCatCreator.classList.add('hidden');
    this._renderPlannerCategories();
    this.showToast(`✨ 已添加分类「${name}」`);
  }

  _renderPlannerModal() {
    this._renderPlannerCategories();
    this.el.customCatCreator.classList.add('hidden');
    this.el.plannerGoalInput.value = this.state.goalText || '';
    this._renderPlannerGuard();

    // Build continuous ruler tick marks once if empty (absolute % positions matching #rulerNeedle 1:1)
    if (!this.el.rulerTrack.children.length) {
      this.el.rulerTrack.innerHTML = '';
      RULER_SLOTS.forEach((st, idx) => {
        const slot = document.createElement('div');
        slot.className = `ruler-slot ${st.major ? 'major' : ''}`;
        slot.style.left = `${((idx / (RULER_SLOTS.length - 1)) * 100).toFixed(4)}%`;
        slot.dataset.slotIdx = String(idx);
        slot.dataset.seconds = String(st.seconds);
        slot.innerHTML = `
          <span class="ruler-slot-bar"></span>
          ${st.label ? `<span class="ruler-slot-lbl">${st.label}</span>` : ''}
          ${st.sub ? `<span class="ruler-slot-sub">${st.sub}</span>` : ''}
        `;
        this.el.rulerTrack.appendChild(slot);
      });
    }

    this._updatePlannerRouteView();
  }

  _updatePlannerRouteView() {
    const slotIdx = this._getCurrentRulerSlotIdx();
    const pct = (slotIdx / (RULER_SLOTS.length - 1)) * 100;
    this.el.rulerRangeLine.style.width = `${pct.toFixed(2)}%`;
    this.el.rulerNeedle.style.left = `${pct.toFixed(2)}%`;

    Array.from(this.el.rulerTrack.children).forEach((el, idx) => {
      el.classList.toggle('active', idx === slotIdx);
    });

    const c = this.getActiveContinent();
    const startT = this.state.continentProgress[c.id] || 0;
    const isFree = this.state.plannedSeconds === 0;
    const isDemo = this.state.plannedSeconds === 15;
    const estMins = isFree ? 30 : isDemo ? 15 : Math.round(this.state.plannedSeconds / 60);
    const estKm = isFree ? 3.3 : calcPlannedKm(this.state.plannedSeconds, isDemo);
    const endT = startT + Math.min(0.98, estKm / c.loopKm);

    if (isFree) {
      this.el.plannerDurationNum.textContent = '不限';
      this.el.plannerDurationUnit.textContent = '自由漫步';
    } else if (isDemo) {
      this.el.plannerDurationNum.textContent = '15';
      this.el.plannerDurationUnit.textContent = '秒极速体验';
    } else {
      this.el.plannerDurationNum.textContent = String(estMins);
      this.el.plannerDurationUnit.textContent = '分钟';
    }

    const startIdx = this.world.getNearestStopIndex(startT);
    const endIdx = this.world.getNearestStopIndex(endT);
    this.el.plannerRouteSummary.textContent = `${c.stops[startIdx].name} → ${c.stops[endIdx].name}，${estKm.toFixed(1)} 公里`;
    this._renderStopTimeline();

    requestAnimationFrame(() => {
      const res = drawCartographicMap(this.el.plannerMapCanvas, c, startT, endT, {
        compact: false,
        stopArcTs: this.world.getStopArcTs(),
      });
      this._plannerHitStops = res?.stopScreenPts || [];
    });
  }

  _renderPlannerGuard() {
    this.el.btnFocusGuard.classList.toggle('active', this.state.focusGuard);
    this.el.guardStatusText.textContent = this.state.focusGuard ? '已开启守护' : '专注守护 · 关';
  }

  /* ---------------- Focus Timer Engine ---------------- */

  startFocusSession(isFreeWalk = false) {
    this.world.cancelGuidedWalk();
    this.world.clearCustomTrail();
    const c = this.getActiveContinent();
    const startT = this.state.continentProgress[c.id] || 0;
    const isDemo = !isFreeWalk && this.state.plannedSeconds === 15;

    this.session = {
      active: true,
      isFreeWalk,
      paused: false,
      wasPaused: false,
      isDemo15s: isDemo,
      startEpochMs: Date.now(),
      accumulatedSec: 0,
      targetSec: isFreeWalk ? 0 : this.state.plannedSeconds,
      startProgress: startT,
      sessionKm: 0,
      distractions: 0,
      tickTimer: null,
    };
    this._lastFreeTickMs = Date.now();
    this._freeWalkHoldUntil = 0;

    if (this.state.focusGuard && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {});
    }

    this.el.idleActions.classList.add('hidden');
    this.el.activeActions.classList.remove('hidden');
    this.el.btnPauseResume.textContent = '⏸ 暂停';
    this.el.lorePopover.classList.add('hidden');

    if (this.world.cameraMode !== 'follow') {
      this.world.setCameraMode('follow');
      this.el.cameraModeIcon.textContent = '🎥';
      this.el.cameraModeText.textContent = '跟拍';
    } else {
      this.world.snapCameraToTraveler();
    }

    if (isFreeWalk) {
      this.showToast('🚶 自由漫步已开启：点击任意地标或石板路即可引导小旅人前往');
    }

    this._renderHeader();
    this._renderStopTimeline();
    this._tickSession();
    this.session.tickTimer = setInterval(() => this._tickSession(), 200);
    this._scheduleHudHide(2600);
  }

  togglePause() {
    if (!this.session.active) return;
    if (!this.session.paused) {
      this.session.accumulatedSec += (Date.now() - this.session.startEpochMs) / 1000;
      this.session.paused = true;
      this.session.wasPaused = true;
      this.el.btnPauseResume.textContent = '▶ 继续';
      this._clearHudImmersion();
      this.world.setGuidedPaused(true);
      if (!this.world.isGuidedWalking()) {
        const c = this.getActiveContinent();
        this.world.setTravelerProgress(this.state.continentProgress[c.id] || 0, this.session.startProgress, false);
      }
    } else {
      this.session.startEpochMs = Date.now();
      this._lastFreeTickMs = Date.now();
      this.session.paused = false;
      this.el.btnPauseResume.textContent = '⏸ 暂停';
      this.world.setGuidedPaused(false);
      this._scheduleHudHide(2200);
    }
  }

  _getElapsed() {
    if (!this.session.active) return 0;
    if (this.session.paused) return this.session.accumulatedSec;
    return this.session.accumulatedSec + (Date.now() - this.session.startEpochMs) / 1000;
  }

  _formatClock(sec) {
    const s = Math.max(0, Math.ceil(sec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  _tickSession() {
    if (!this.session.active) return;
    const elapsed = this._getElapsed();
    const c = this.getActiveContinent();

    if (this.session.isFreeWalk) {
      const now = Date.now();
      const dtSec = Math.min(1, Math.max(0, (now - (this._lastFreeTickMs || now)) / 1000));
      this._lastFreeTickMs = now;

      // Never overwrite traveler position while guided-walking or resting at clicked destination!
      if (!this.world.isGuidedWalking() && !this.session.paused) {
        if (now > (this._freeWalkHoldUntil || 0)) {
          const dKm = (dtSec / 60) * 0.11;
          this.session.sessionKm += dKm;
          const curT = ((this.state.continentProgress[c.id] || 0) + dKm / c.loopKm) % 1;
          this.state.continentProgress[c.id] = curT;
          this.world.setTravelerProgress(curT, this.session.startProgress, true);
        } else {
          this.world.setTravelerProgress(this.state.continentProgress[c.id] || 0, this.session.startProgress, false);
        }
      }
      this.el.mainTimerText.textContent = this._formatClock(elapsed);
    } else {
      const km = this.session.isDemo15s
        ? Math.min(1.8, (elapsed / 15) * 1.8)
        : (elapsed / 60) * 0.11;
      this.session.sessionKm = km;

      const curT = (this.session.startProgress + km / c.loopKm) % 1;
      this.state.continentProgress[c.id] = curT;
      this.world.setTravelerProgress(curT, this.session.startProgress, !this.session.paused);

      const rem = Math.max(0, this.session.targetSec - elapsed);
      this.el.mainTimerText.textContent = this._formatClock(rem);
      if (rem <= 0) {
        this.finishSession(false);
        return;
      }
    }

    // Update 2.5D coordinate spatial audio!
    this.sound.updateSpatial(this.world.getTravelerPosition(), c.emitters, this.state.weather);
    this._renderStopTimeline();
  }

  finishSession(endedEarly) {
    if (!this.session.active) return;
    const elapsed = this._getElapsed();
    clearInterval(this.session.tickTimer);
    this.world.cancelGuidedWalk();
    this._clearHudImmersion();
    this.session.active = false;
    this.session.paused = false;

    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }

    const c = this.getActiveContinent();
    const endT = this.state.continentProgress[c.id] || 0;
    this.world.setTravelerProgress(endT, this.session.startProgress, false);

    this.el.idleActions.classList.remove('hidden');
    this.el.activeActions.classList.add('hidden');

    const creditedMins = this.session.isDemo15s
      ? Math.max(1, Math.round((elapsed / 15) * 15))
      : Math.max(1, Math.round(elapsed / 60));
    const creditedSec = this.session.isDemo15s ? creditedMins * 60 : Math.max(60, Math.round(elapsed));
    const distKm = Number(Math.max(0.1, this.session.sessionKm).toFixed(2));
    const energy = creditedMins * 10;

    const stopIdx = this.world.getNearestStopIndex(endT);
    const reachedStop = c.stops[stopIdx];
    if (!this.state.visitedStops.includes(reachedStop.id)) {
      this.state.visitedStops.push(reachedStop.id);
    }

    const isNight = this.state.hour < 6 || this.state.hour >= 19.5;
    const isDusk = (this.state.hour >= 17 && this.state.hour < 19.5) || (this.state.hour >= 5.5 && this.state.hour < 7);
    const effTime = isNight ? 'night' : isDusk ? 'dusk' : 'day';
    const isRare = isNight || isDusk || this.state.weather !== 'clear';

    const encounter = this._pickEncounter(c.id, effTime, this.state.weather, this.session.wasPaused, creditedMins >= 45);
    const isNewEnc = !this.state.unlockedEncounters.includes(encounter.id);

    const now = new Date();
    const dateKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    this.pendingPostcard = {
      id: `pc_${Date.now()}`,
      dateKey,
      dateDot: dateKey.replace(/-/g, '.'),
      timeStr: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
      continentId: c.id,
      continentName: c.name,
      continentEn: c.enName,
      stopName: reachedStop.name,
      stopIcon: reachedStop.icon,
      stopKind: reachedStop.kind || 'spire',
      stampShape: reachedStop.stampShape || 'circle',
      stampColor: isRare ? '#b57b16' : (reachedStop.stampColor || '#c43b33'),
      category: this.state.selectedCategory,
      goal: this.state.goalText.trim() || `${c.name}漫步`,
      durationMins: creditedMins,
      creditedSec,
      distanceKm: distKm,
      energyEarned: energy,
      travelerName: this.getTraveler().shortName,
      buddyName: this.getBuddy().name,
      startT: this.session.startProgress,
      endT,
      isRare,
      endedEarly,
      encounterId: encounter.id,
      encounter,
      isNewEnc,
    };

    this.sound.playCompletionChime();
    this._renderSettlementModal(this.pendingPostcard, { animateStamp: true });
    this.openModal('settlementModal');
    this._renderHeader();
  }

  _pickEncounter(continentId, effTime, weather, wasPaused, isLong) {
    if (wasPaused && Math.random() < 0.45) {
      const yl = ENCOUNTERS.find((e) => e.id === 'enc_yanli');
      if (yl) return yl;
    }
    const pool = ENCOUNTERS.filter((e) => {
      if (e.continent !== 'any' && e.continent !== continentId) return false;
      if (e.condition === 'night' && effTime !== 'night') return false;
      if (e.condition === 'dusk' && effTime !== 'dusk') return false;
      if (e.condition === 'rain' && weather !== 'rain') return false;
      if (e.condition === 'snow' && weather !== 'snow') return false;
      if (e.condition === 'aurora' && weather !== 'aurora') return false;
      if (e.condition === 'long_focus' && !isLong) return false;
      if (e.condition === 'paused') return false;
      return true;
    });
    const unseen = pool.filter((e) => !this.state.unlockedEncounters.includes(e.id));
    const list = unseen.length ? unseen : pool.length ? pool : ENCOUNTERS;
    return list[Math.floor(Math.random() * list.length)];
  }

  _resolveStopKind(pc) {
    if (pc?.stopKind) return pc.stopKind;
    for (const c of CONTINENTS) {
      const s = c.stops.find((x) => x.name === pc?.stopName);
      if (s?.kind) return s.kind;
    }
    return 'spire';
  }

  _renderSettlementModal(pc, { animateStamp = false } = {}) {
    this.activeViewedPostcard = pc;
    this.el.postcardFlipInner.classList.remove('is-flipped');

    const c = CONTINENTS.find((x) => x.id === pc.continentId) || CONTINENTS[0];
    const hasCustomGoal = pc.goal && pc.goal !== `${pc.continentName}漫步`;
    this.el.pcCatLine.textContent = hasCustomGoal ? `${pc.category} · ${pc.goal}` : pc.category;
    this.el.pcTitleLine.textContent = `已专注 ${pc.durationMins} 分钟`;
    this.el.pcSubLine.textContent = `${pc.continentName} · ${pc.distanceKm} 公里`;
    this.el.pcEnergyPill.textContent = `⚡ 葱能 +${pc.energyEarned}`;

    const ctaLabel = this.pendingPostcard ? '收下明信片' : '收好明信片';
    this.el.btnCollectPostcard.textContent = ctaLabel;
    this.el.btnCollectPostcardBack.textContent = ctaLabel;

    const enc = pc.encounter;
    const shortEncName = enc.title.split('·')[0].trim();
    this.el.pcFrontEncIco.textContent = enc.icon;
    this.el.pcFrontEncName.textContent = shortEncName;
    this.el.pcEncNew.classList.toggle('hidden', !pc.isNewEnc);

    // Back face postal content
    this.el.pcBackPlace.textContent = `${pc.continentName} · ${pc.stopName}`;
    this.el.pcBackContinentIco.textContent = c.icon;
    this.el.pcBackDate.textContent = pc.dateDot;
    this.el.pcEncIcon.textContent = enc.icon;
    this.el.pcEncTitle.textContent = enc.title;
    this.el.pcBackHint.textContent = `${enc.category} · ${enc.hint}`;
    this.el.pcEncStory.textContent = enc.story;
    this.el.pcEncQuote.textContent = `“${enc.quote}”`;
    this.el.pcBackSignoff.textContent = `—— 旅人 ${pc.travelerName || '狗蛋'} & ${pc.buddyName || '布尼尼'} 记于 ${pc.stopName}`;

    // Re-trigger stamp slam ceremony on fresh completion
    this.el.postcardStampCanvas.classList.remove('stamp-slam');
    if (animateStamp) {
      void this.el.postcardStampCanvas.offsetWidth;
      this.el.postcardStampCanvas.classList.add('stamp-slam');
      setTimeout(() => this.sound.playStampPress(), 180);
    }

    const stopKind = this._resolveStopKind(pc);
    requestAnimationFrame(() => {
      drawCartographicMap(this.el.postcardMapCanvas, c, pc.startT, pc.endT, {
        compact: false,
        reserveStampCorner: true,
        stopArcTs: c.id === this.state.activeContinentId ? this.world.getStopArcTs() : undefined,
      });
      drawStampCanvas(this.el.postcardStampCanvas, {
        shape: pc.stampShape,
        color: pc.stampColor,
        header: (pc.continentEn || 'ONION PLANET').split('·')[0].trim(),
        kind: stopKind,
        title: pc.stopName,
        dateStr: pc.dateDot,
        isRare: Boolean(pc.isRare),
      });
    });
  }

  collectPostcard() {
    if (!this.pendingPostcard) {
      this.closeModal('settlementModal');
      return;
    }
    const pc = this.pendingPostcard;
    this.state.totalFocusSec += pc.creditedSec;
    this.state.totalDistanceKm = Number((this.state.totalDistanceKm + pc.distanceKm).toFixed(2));
    this.state.totalEnergy += pc.energyEarned;
    if (pc.creditedSec > this.state.bestSingleSessionSec) {
      this.state.bestSingleSessionSec = pc.creditedSec;
    }
    if (!this.state.unlockedEncounters.includes(pc.encounterId)) {
      this.state.unlockedEncounters.push(pc.encounterId);
    }
    const { encounter, ...slim } = pc;
    this.state.postcards.unshift(slim);
    this.pendingPostcard = null;
    this.saveState();
    this.closeModal('settlementModal');
    this._renderCornerChips();
    this.showToast(`💮 已收下「${pc.stopName}」明信片！葱能 +${pc.energyEarned}`);
  }

  downloadPostcardPng() {
    const out = document.createElement('canvas');
    out.width = 920;
    out.height = 760;
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#faf7f0';
    ctx.fillRect(0, 0, out.width, out.height);

    ctx.drawImage(this.el.postcardMapCanvas, 0, 0, 920, 520);
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(this.el.postcardStampCanvas, 650, 26, 236, 236);
    ctx.restore();

    const pc = this.activeViewedPostcard || this.pendingPostcard;
    if (pc) {
      const hasCustomGoal = pc.goal && pc.goal !== `${pc.continentName}漫步`;
      ctx.fillStyle = '#6e6a73';
      ctx.font = '600 22px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(hasCustomGoal ? `${pc.category} · ${pc.goal}` : pc.category, 44, 578);
      ctx.fillStyle = '#1f1d24';
      ctx.font = '800 44px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(`已专注 ${pc.durationMins} 分钟`, 44, 636);
      ctx.fillStyle = '#7c766d';
      ctx.font = '600 22px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(`${pc.continentName} · ${pc.distanceKm} 公里 · ⚡ 葱能 +${pc.energyEarned}`, 44, 682);
      if (pc.encounter?.quote) {
        ctx.fillStyle = '#9a3412';
        ctx.font = 'italic 600 20px -apple-system, "PingFang SC", sans-serif';
        ctx.fillText(`“${pc.encounter.quote}” —— ${pc.encounter.title.split('·')[0].trim()}`, 44, 724);
      }
    }

    const a = document.createElement('a');
    a.download = `onionwalk-postcard-${Date.now()}.png`;
    a.href = out.toDataURL('image/png');
    a.click();
    this.showToast('📥 路线明信片 PNG 已导出');
  }

  /* ---------------- Planet Sandtable Gallery Modal ---------------- */

  _renderPlanetModal() {
    this.el.planetProgressPill.textContent = `⚡ ${this.state.totalEnergy} 葱能 · 累计专注 ${Math.floor(this.state.totalFocusSec / 60)} 分钟`;
    this.el.planetOverlayPins.innerHTML = '';
    this.el.continentCardsGrid.innerHTML = '';

    CONTINENTS.forEach((c) => {
      const unlocked = this.isContinentUnlocked(c);
      const isCur = c.id === this.state.activeContinentId;

      const pin = document.createElement('button');
      pin.className = `planet-map-pin ${isCur ? 'active' : ''}`;
      pin.style.left = `${c.planetPin.x}%`;
      pin.style.top = `${c.planetPin.y}%`;
      pin.textContent = unlocked ? `${c.icon} ${c.name}` : `🔒 ${c.name}`;
      pin.addEventListener('click', () => this.switchContinent(c.id));
      this.el.planetOverlayPins.appendChild(pin);

      const card = document.createElement('button');
      card.className = `cont-card ${isCur ? 'active' : ''} ${unlocked ? '' : 'locked'}`;
      card.innerHTML = `
        <img src="${c.image}" alt="${c.name}" />
        <div class="cont-card-body">
          <div style="font-size:14px;font-weight:800">${c.icon} ${c.name} ${isCur ? '<span style="color:#c93d32">· 当前</span>' : ''}</div>
          <div class="cont-meta">${unlocked ? c.subtitle : `🔒 需${c.unlockHint}`}</div>
          <div class="cont-meta">${c.stops.length} 处地标 · 环岛 ${c.loopKm} km</div>
        </div>
      `;
      card.addEventListener('click', () => this.switchContinent(c.id));
      this.el.continentCardsGrid.appendChild(card);
    });
  }

  switchContinent(id) {
    const c = CONTINENTS.find((x) => x.id === id);
    if (!c) return;
    if (!this.isContinentUnlocked(c)) {
      this.showToast(`🔒 ${c.name}需${c.unlockHint}解锁（可打开左上角「全解锁」立即体验）`);
      return;
    }
    this.state.activeContinentId = c.id;
    this.sound.applyPreset(c.soundPreset);
    this.saveState();
    this.closeModal('planetModal');

    const prog = this.state.continentProgress[c.id] || 0;
    this.world.loadContinent(c, {
      progress: prog,
      sessionStartProgress: prog,
      travelerCfg: {
        travelerId: this.state.selectedTravelerId,
        hatId: this.state.selectedHatId,
        coatId: this.state.selectedCoatId,
        buddyId: this.state.selectedBuddyId,
      },
      encounters: ENCOUNTERS,
    });
    this._renderAll();
    this.showToast(`🌍 已降落 ${c.name} 微缩沙盘街区`);
  }

  /* ---------------- Wardrobe Modal ---------------- */

  _renderWardrobeModal() {
    const traveler = TRAVELERS.find((x) => x.id === this.state.selectedTravelerId) || TRAVELERS[0];
    const coat = COATS.find((x) => x.id === this.state.selectedCoatId) || COATS[0];
    const hat = HATS.find((x) => x.id === this.state.selectedHatId) || HATS[0];
    const buddy = BUDDIES.find((x) => x.id === this.state.selectedBuddyId) || BUDDIES[0];

    this.el.wardrobePreviewStage.innerHTML = `
      <div class="wardrobe-pedestal-figs">
        ${buildTravelerFigurineSvg({ traveler, hatId: hat.id, coat, idSuffix: 'Preview' })}
        ${buildBuddyFigurineSvg(buddy.id, 'Preview')}
      </div>
      <div class="wardrobe-stage-meta">
        <div class="wardrobe-stage-name">${traveler.name}</div>
        <div class="wardrobe-stage-role">${traveler.role}</div>
        <div class="wardrobe-stage-tags">${hat.badge} ${hat.name} · ${coat.name}<br/>${buddy.icon} ${buddy.name} 随行</div>
        <div class="wardrobe-stage-desc">${hat.desc}</div>
      </div>
    `;

    this.el.hatGrid.innerHTML = HATS.map(
      (h) => `<button class="select-chip ${h.id === this.state.selectedHatId ? 'active' : ''}" data-hat="${h.id}">${h.badge} ${h.name}</button>`
    ).join('');
    this.el.hatGrid.querySelectorAll('[data-hat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.selectedHatId = btn.dataset.hat;
        this._syncWardrobe3D();
      });
    });

    this.el.coatGrid.innerHTML = COATS.map(
      (co) => `<button class="select-chip ${co.id === this.state.selectedCoatId ? 'active' : ''}" data-coat="${co.id}"><span class="swatch" style="background:${co.color}"></span>${co.name}</button>`
    ).join('');
    this.el.coatGrid.querySelectorAll('[data-coat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.selectedCoatId = btn.dataset.coat;
        this._syncWardrobe3D();
      });
    });

    this.el.buddyGrid.innerHTML = BUDDIES.map(
      (b) => `
        <button class="cream-card-btn ${b.id === this.state.selectedBuddyId ? 'active' : ''}" data-buddy="${b.id}">
          <div style="font-size:14px;font-weight:800">${b.icon} ${b.name}</div>
          <div style="font-size:11px;font-weight:700;color:#c93d32;margin-top:2px">${b.origin}</div>
          <div style="font-size:11px;color:#7c766d;margin-top:4px;line-height:1.4">${b.bio}</div>
        </button>
      `
    ).join('');
    this.el.buddyGrid.querySelectorAll('[data-buddy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.selectedBuddyId = btn.dataset.buddy;
        this._syncWardrobe3D();
      });
    });

    this.el.travelerGrid.innerHTML = TRAVELERS.map(
      (t) => `
        <button class="cream-card-btn ${t.id === this.state.selectedTravelerId ? 'active' : ''}" data-trav="${t.id}">
          <div style="display:flex;align-items:center;gap:8px">
            <div style="width:32px;height:32px;border-radius:50%;overflow:hidden;flex-shrink:0;background:${t.gradient}">${renderTravelerSvg(t)}</div>
            <div style="min-width:0">
              <div style="font-size:13px;font-weight:700">${t.name}</div>
              <div style="font-size:10.5px;font-weight:600;color:#c93d32">${t.role}</div>
            </div>
          </div>
        </button>
      `
    ).join('');
    this.el.travelerGrid.querySelectorAll('[data-trav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = TRAVELERS.find((x) => x.id === btn.dataset.trav);
        this.state.selectedTravelerId = t.id;
        if (t.defaultHat) this.state.selectedHatId = t.defaultHat;
        if (t.defaultCoat) this.state.selectedCoatId = t.defaultCoat;
        this._syncWardrobe3D();
      });
    });
  }

  _syncWardrobe3D() {
    this.saveState();
    this.world.updateWardrobe({
      travelerId: this.state.selectedTravelerId,
      hatId: this.state.selectedHatId,
      coatId: this.state.selectedCoatId,
      buddyId: this.state.selectedBuddyId,
    });
    this._renderWardrobeModal();
    this._renderCornerChips();
    this._renderHeader();
  }

  /* ---------------- Atmosphere & 6-Track Audio Modal ---------------- */

  _renderAtmosphereModal() {
    this.el.hourSlider.value = String(this.state.hour);
    this.el.hourReadout.textContent = `${this.formatClockHour(this.state.hour)}${this.state.followRealTime ? ' · 同步现实' : ''}`;

    this.el.seasonChips.innerHTML = SEASONS.map(
      (s) => `<button class="select-chip ${s.id === this.state.season ? 'active' : ''}" data-season="${s.id}">${s.name}</button>`
    ).join('');
    this.el.seasonChips.querySelectorAll('[data-season]').forEach((b) => {
      b.addEventListener('click', () => {
        this.state.season = b.dataset.season;
        if (this.state.season === 'winter' && this.state.weather === 'clear') this.state.weather = 'snow';
        this.saveState();
        this._applyAtmosphere();
        this._renderAtmosphereModal();
      });
    });

    this.el.weatherChips.innerHTML = WEATHER_OPTIONS.map(
      (w) => `<button class="select-chip ${w.id === this.state.weather ? 'active' : ''}" data-weather="${w.id}">${w.name}</button>`
    ).join('');
    this.el.weatherChips.querySelectorAll('[data-weather]').forEach((b) => {
      b.addEventListener('click', () => {
        this.state.weather = b.dataset.weather;
        if (this.state.weather === 'rain') {
          this.sound.setVolume('rain', 0.65);
          this.sound.setVolume('birds', 0.0);
        } else if (this.state.weather === 'snow') {
          this.sound.setVolume('rain', 0.25);
          this.sound.setVolume('wind', 0.55);
        } else if (this.state.weather === 'aurora') {
          this.sound.setVolume('chime', 0.62);
          this.sound.setVolume('birds', 0.0);
        } else {
          this.sound.applyPreset(this.getActiveContinent().soundPreset);
        }
        this.saveState();
        this._applyAtmosphere();
        this._renderAtmosphereModal();
      });
    });

    this.el.btnMasterAudio.textContent = this.sound.isPlaying ? '🔊 6轨声景播放中' : '🔇 点击开启声音';
    this.el.btnMasterAudio.classList.toggle('playing', this.sound.isPlaying);

    const setS = (inp, lbl, val) => {
      const pct = Math.round(val * 100);
      inp.value = String(pct);
      lbl.textContent = `${pct}%`;
    };
    setS(this.el.volBirds, this.el.valBirds, this.sound.volumes.birds);
    setS(this.el.volWater, this.el.valWater, this.sound.volumes.water);
    setS(this.el.volWind, this.el.valWind, this.sound.volumes.wind);
    setS(this.el.volRain, this.el.valRain, this.sound.volumes.rain);
    setS(this.el.volBell, this.el.valBell, this.sound.volumes.bell);
    setS(this.el.volChime, this.el.valChime, this.sound.volumes.chime);
  }

  _applyAtmosphere() {
    const isNight = this.state.hour >= 19 || this.state.hour < 6;
    document.body.classList.toggle('is-night-ui', isNight);
    this.world.updateAtmosphere({
      hour: this.state.hour,
      season: this.state.season,
      weather: this.state.weather,
    });
    this.sound.updateSpatial(this.world.getTravelerPosition(), this.getActiveContinent().emitters, this.state.weather);
    this._renderHeader();
    this._renderCornerChips();
  }

  /* ---------------- Traveler's Journal "ONION WALK LOG" (zh_05) ---------------- */

  _computeDayStreak() {
    const daySet = new Set(this.state.postcards.map((p) => p.dateKey));
    if (daySet.size === 0) return 0;

    const toKey = (d) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    const cursor = new Date();
    cursor.setHours(12, 0, 0, 0);
    if (!daySet.has(toKey(cursor))) {
      cursor.setDate(cursor.getDate() - 1);
      if (!daySet.has(toKey(cursor))) return 0;
    }

    let streak = 0;
    while (daySet.has(toKey(cursor))) {
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    }
    return streak;
  }

  _formatMinsZh(m) {
    return m >= 60 ? `${Math.floor(m / 60)} 小时 ${m % 60} 分` : `${m} 分钟`;
  }

  _getCollectorAndRank() {
    let col = COLLECTOR_TIERS[0];
    for (const t of COLLECTOR_TIERS) if (this.state.totalEnergy >= t.minEnergy) col = t;
    const nextCol = COLLECTOR_TIERS[COLLECTOR_TIERS.indexOf(col) + 1];
    const colPct = nextCol
      ? Math.min(100, Math.round(((this.state.totalEnergy - col.minEnergy) / (nextCol.minEnergy - col.minEnergy)) * 100))
      : 100;

    const mins = Math.floor(this.state.totalFocusSec / 60);
    let rank = STAR_RANKS[0];
    for (const r of STAR_RANKS) if (mins >= r.minMinutes) rank = r;
    const nextRank = STAR_RANKS[STAR_RANKS.indexOf(rank) + 1];
    const rankPct = nextRank
      ? Math.min(100, Math.round(((mins - rank.minMinutes) / (nextRank.minMinutes - rank.minMinutes)) * 100))
      : 100;

    return { col, nextCol, colPct, rank, nextRank, rankPct, mins };
  }

  switchJournalTab(tab) {
    document.querySelectorAll('[data-jtab]').forEach((b) => b.classList.toggle('active', b.dataset.jtab === tab));
    document.getElementById('jPaneLog').classList.toggle('active', tab === 'log');
    document.getElementById('jPaneRank').classList.toggle('active', tab === 'rank');
    document.getElementById('jPaneCodex').classList.toggle('active', tab === 'codex');
  }

  _renderJournalModal() {
    const { col, rank } = this._getCollectorAndRank();
    this.el.journalOnionRibbon.innerHTML = `
      <span>⚡ ${this.state.totalEnergy} 葱能 · 🔋 Lv.${col.level} ${col.shortName} · ⭐ ${rank.name}</span>
      <span style="color:#c93d32">查看详情 ›</span>
    `;
    this._renderJournalCalendar();
    this._renderJournalStats();
    this._renderRankPane();
    this._renderCodexPane();
  }

  _getStampThumbDataUrl(pc) {
    const kind = this._resolveStopKind(pc);
    const key = `v3_${pc.stampShape}_${pc.stampColor}_${kind}_${pc.stopName}_${pc.dateDot}`;
    if (this.stampThumbCache[key]) return this.stampThumbCache[key];
    const cv = document.createElement('canvas');
    cv.width = 128;
    cv.height = 128;
    drawStampCanvas(cv, {
      shape: pc.stampShape,
      color: pc.stampColor,
      header: (pc.continentEn || 'ONION').split('·')[0].trim(),
      kind,
      title: pc.stopName,
      dateStr: pc.dateDot,
      isRare: Boolean(pc.isRare),
    });
    const url = cv.toDataURL('image/png');
    this.stampThumbCache[key] = url;
    return url;
  }

  _renderJournalCalendar() {
    const now = new Date();
    const yearPrefix = this.calendarYear !== now.getFullYear() ? `${this.calendarYear} 年 ` : '';
    this.el.calMonthTitle.textContent = `${yearPrefix}${this.calendarMonth + 1} 月`;

    const first = new Date(this.calendarYear, this.calendarMonth, 1).getDay();
    const totalDays = new Date(this.calendarYear, this.calendarMonth + 1, 0).getDate();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    const dayMap = {};
    this.state.postcards.forEach((pc) => {
      if (!dayMap[pc.dateKey]) dayMap[pc.dateKey] = pc;
    });

    const streak = this._computeDayStreak();
    this.el.journalStreakBadge.innerHTML = `${renderFloralSealSvg(true)}<span>连续 ${streak} 天</span>`;

    let html = ['日', '一', '二', '三', '四', '五', '六'].map((d) => `<div class="j-cal-head">${d}</div>`).join('');
    for (let i = 0; i < first; i++) html += `<div></div>`;
    for (let d = 1; d <= totalDays; d++) {
      const k = `${this.calendarYear}-${String(this.calendarMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const pc = dayMap[k];
      if (pc) {
        const thumb = this._getStampThumbDataUrl(pc);
        html += `<button class="j-cal-cell stamped" data-pc-id="${pc.id}" title="${pc.continentName} · ${pc.stopName}"><img class="j-cal-stamp-img" src="${thumb}" alt="印章" /></button>`;
      } else {
        html += `<div class="j-cal-cell ${k === todayKey ? 'today' : ''}">${d}</div>`;
      }
    }
    this.el.journalCalendar.innerHTML = html;

    this.el.journalCalendar.querySelectorAll('[data-pc-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pc = this.state.postcards.find((x) => x.id === btn.dataset.pcId);
        if (pc) this._reopenPostcard(pc);
      });
    });
  }

  _reopenPostcard(pc) {
    const enc = ENCOUNTERS.find((e) => e.id === pc.encounterId) || ENCOUNTERS[0];
    this.pendingPostcard = null;
    this._renderSettlementModal({ ...pc, encounter: enc, isNewEnc: false });
    this.openModal('settlementModal');
  }

  _renderJournalStats() {
    const monthPrefix = `${this.calendarYear}-${String(this.calendarMonth + 1).padStart(2, '0')}`;
    const list = this.state.postcards.filter((p) => p.dateKey.startsWith(monthPrefix));
    const totalMins = list.reduce((a, p) => a + p.durationMins, 0);
    const daysSet = new Set(list.map((p) => p.dateKey));

    this.el.journalStatsHeader.innerHTML = `
      <div><div class="j-kpi-val">${this._formatMinsZh(totalMins)}</div><div class="j-kpi-lbl">本月</div></div>
      <div><div class="j-kpi-val">${list.length}</div><div class="j-kpi-lbl">专注次数</div></div>
      <div><div class="j-kpi-val">${daysSet.size} 天</div><div class="j-kpi-lbl">专注天数</div></div>
    `;

    // Multi-color category breakdown
    const catTotals = {};
    list.forEach((p) => {
      if (!catTotals[p.category]) catTotals[p.category] = { mins: 0, count: 0, days: new Set() };
      catTotals[p.category].mins += p.durationMins;
      catTotals[p.category].count++;
      catTotals[p.category].days.add(p.dateKey);
    });

    const entries = Object.entries(catTotals);
    this.el.journalStackedBar.innerHTML = entries.length
      ? entries
          .map(([cat, v]) => {
            const pct = totalMins ? (v.mins / totalMins) * 100 : 0;
            return `<div style="width:${pct}%;background:${this.getCategoryColor(cat)}"></div>`;
          })
          .join('')
      : `<div style="width:100%;background:#e7dfd0"></div>`;

    this.el.journalCatRows.innerHTML = entries
      .map(
        ([cat, v]) => `
        <div class="cat-stat-row">
          <span class="cat-name-cell"><span class="cat-bar-dot" style="background:${this.getCategoryColor(cat)}"></span>${cat}</span>
          <span>${this._formatMinsZh(v.mins)}</span>
          <span>${v.count} 次</span>
          <span>${v.days.size} 天</span>
        </div>
      `
      )
      .join('');

    this.el.journalHistoryList.innerHTML = list.length
      ? list
          .map((p) => {
            const hasCustomGoal = p.goal && p.goal !== `${p.continentName}漫步`;
            const parts = (p.dateKey || '').split('-');
            const mm = Number(parts[1]) || this.calendarMonth + 1;
            const dd = Number(parts[2]) || 1;
            const thumb = this._getStampThumbDataUrl(p);
            return `
            <button class="j-hist-item" data-hist-id="${p.id}">
              <div class="j-hist-stamp-box"><img class="j-hist-stamp" src="${thumb}" alt="" /></div>
              <div style="min-width:0">
                <div class="j-hist-title">${hasCustomGoal ? p.goal : p.stopName}</div>
                <div class="j-hist-sub">${p.category} · ${p.continentName} · ${p.stopName} · ${mm}月${dd}日 · ⚡+${p.energyEarned || 0}</div>
              </div>
              <strong class="j-hist-dur">${p.durationMins} 分钟</strong>
            </button>
          `;
          })
          .join('')
      : `<div style="font-size:12.5px;color:#7c766d">本月还没有漫步记录，点击首页「规划路线 · 开始专注」出发吧！</div>`;

    this.el.journalHistoryList.querySelectorAll('[data-hist-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pc = this.state.postcards.find((x) => x.id === btn.dataset.histId);
        if (pc) this._reopenPostcard(pc);
      });
    });
  }

  _renderRankPane() {
    const { col, nextCol, colPct, rank, nextRank, rankPct, mins } = this._getCollectorAndRank();

    const colBadges = COLLECTOR_TIERS.map((t) => {
      const isCur = t.level === col.level;
      const isUnlocked = this.state.totalEnergy >= t.minEnergy;
      const cls = isCur ? 'is-current' : isUnlocked ? 'is-unlocked' : 'is-locked';
      return `
        <div class="tier-badge-item ${cls}">
          <div class="tier-badge-top">
            <span class="tier-lv-pill">Lv.${t.level}</span>
            <span style="font-size:11px;font-weight:700;color:${isCur ? '#c93d32' : isUnlocked ? '#2d7a64' : '#7c766d'}">${isCur ? '当前' : isUnlocked ? '已达成' : '未解锁'}</span>
          </div>
          <div class="tier-badge-name">${t.shortName}</div>
          <div class="tier-badge-req">≥ ${t.minEnergy} 葱能</div>
        </div>
      `;
    }).join('');

    const rankBadges = STAR_RANKS.map((r) => {
      const isCur = r.id === rank.id;
      const isUnlocked = mins >= r.minMinutes;
      const cls = isCur ? 'is-current' : isUnlocked ? 'is-unlocked' : 'is-locked';
      return `
        <div class="tier-badge-item ${cls}">
          <div class="tier-badge-top">
            <span class="tier-lv-pill">${r.name}</span>
            <span style="font-size:11px;font-weight:700;color:${isCur ? '#c93d32' : isUnlocked ? '#2d7a64' : '#7c766d'}">${isCur ? '当前' : isUnlocked ? '已达成' : '未解锁'}</span>
          </div>
          <div class="tier-badge-name">${r.subtitle}</div>
          <div class="tier-badge-req">≥ ${r.minMinutes} 分钟</div>
        </div>
      `;
    }).join('');

    this.el.rankContent.innerHTML = `
      <div class="cream-prog-box">
        <div style="font-size:14.5px;font-weight:800">🔋 ${col.name}</div>
        <div style="font-size:12px;color:#7c766d;margin-top:3px">${col.desc}（当前 ${this.state.totalEnergy} 葱能${nextCol ? `，距下一阶还需 ${nextCol.minEnergy - this.state.totalEnergy}` : '，已达最高阶'}）</div>
        <div class="cream-bar"><div class="cream-bar-fill" style="width:${colPct}%"></div></div>
        <div class="tier-badge-grid">${colBadges}</div>
      </div>
      <div class="cream-prog-box">
        <div style="font-size:14.5px;font-weight:800">⭐ 星阶工会：${rank.name}（${rank.subtitle}）</div>
        <div style="font-size:12px;color:#7c766d;margin-top:3px">${rank.message}${nextRank ? `（已专注 ${mins} 分钟，距「${nextRank.name}」还需 ${nextRank.minMinutes - mins} 分钟）` : `（已专注 ${mins} 分钟，已达最高星阶）`}</div>
        <div class="cream-bar"><div class="cream-bar-fill" style="width:${rankPct}%"></div></div>
        <div class="tier-badge-grid">${rankBadges}</div>
      </div>
    `;
  }

  _renderCodexPane() {
    const filters = [
      { id: 'all', label: '全部' },
      ...CONTINENTS.map((c) => ({ id: c.id, label: c.name.replace('大陆', '') })),
      { id: 'any', label: '跨大陆彩蛋' },
    ];

    this.el.codexFilterBar.innerHTML = filters
      .map(
        (f) =>
          `<button class="select-chip ${f.id === this.codexFilter ? 'active' : ''}" data-cfilter="${f.id}" type="button">${f.label}</button>`
      )
      .join('');

    this.el.codexFilterBar.querySelectorAll('[data-cfilter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.codexFilter = btn.dataset.cfilter;
        this._renderCodexPane();
      });
    });

    const filtered =
      this.codexFilter === 'all'
        ? ENCOUNTERS
        : ENCOUNTERS.filter((e) => e.continent === this.codexFilter);

    this.el.codexProgress.textContent = `已解锁名师与物种奇遇：${this.state.unlockedEncounters.length} / ${ENCOUNTERS.length}（当前筛选 ${filtered.length} 项）`;

    this.el.codexCards.innerHTML = filtered
      .map((e) => {
        const ok = this.state.unlockedEncounters.includes(e.id);
        return `
        <div class="j-codex-card ${ok ? '' : 'locked'}">
          <div style="font-size:13.5px;font-weight:800;color:#1f1d24">${ok ? e.icon : '❓'} ${ok ? e.title : '待街头偶遇'}</div>
          <div style="font-size:11px;font-weight:700;color:#c93d32;margin:2px 0">${e.hint}</div>
          <div style="font-size:11.5px;color:#4b443c;line-height:1.45">${ok ? e.story : '可在微缩沙盘街角直接点击遇见的老师，或在对应时空条件完成专注解锁。'}</div>
          ${ok && e.quote ? `<div class="j-codex-quote">“${e.quote}”</div>` : ''}
        </div>
      `;
      })
      .join('');
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__onionWalk = new OnionWalkV2();
});
