/**
 * Three.js Real-Time 3D Tilt-Shift Miniature Diorama Engine (OnionWalk v2.0)
 *
 * Renders the 5 Onion Planet continents as lush, sunlit, sculpted 3D clay-diorama worlds
 * with smooth street-level follow camera (`zh_01`), continuous 24h lighting + glowing night
 * windows (`zh_02`), 4 seasons, rain/snow/aurora weather particles, articulated 3D wooden
 * traveler + swappable 3D hats/coats + hopping 3D buddies + street-standing Onion NPCs,
 * and a dynamic vermilion walked route trail.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { COATS } from '../data/worldview.js';

export class OnionWorld3D {
  constructor(canvas, onLabelClick) {
    this.canvas = canvas;
    this.onLabelClick = onLabelClick;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#3b98cf');

    this.camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.2, 260);
    this.camera.position.set(0, 14, 18);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.44;
    this.controls.minPolarAngle = Math.PI * 0.14;
    this.controls.minDistance = 7;
    this.controls.maxDistance = 68;
    this.controls.enablePan = true;

    this.cameraMode = 'follow'; // 'follow' | 'island'
    this.userDragging = false;
    this.pannedAway = false;
    this.controls.addEventListener('start', () => {
      this.userDragging = true;
      if (this.cameraMode === 'follow') this.pannedAway = true;
    });
    this.controls.addEventListener('end', () => {
      this.userDragging = false;
    });

    // Lighting rig
    this.hemiLight = new THREE.HemisphereLight('#d8f0ff', '#657c58', 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff7e2', 1.65);
    this.sunLight.position.set(22, 34, 24);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 110;
    const d = 34;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);

    this.fillLight = new THREE.DirectionalLight('#b9dcff', 0.42);
    this.fillLight.position.set(-24, 16, -20);
    this.scene.add(this.fillLight);

    // Groups
    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);

    this.roadGroup = new THREE.Group();
    this.scene.add(this.roadGroup);

    this.npcGroup = new THREE.Group();
    this.scene.add(this.npcGroup);

    this.weatherGroup = new THREE.Group();
    this.scene.add(this.weatherGroup);

    // Dynamic material registries
    this.windowMaterials = [];
    this.lanternLights = [];
    this.animatedProps = [];
    this.groundMeshes = [];
    this.foliageMeshes = [];
    this.auroraMeshes = [];

    // Runtime state
    this.continent = null;
    this.curve = null;
    this.progress = 0;
    this.sessionStartProgress = 0;
    this.isWalking = false;
    this.walkPhase = 0;
    this.hour = 14.5;
    this.season = 'spring';
    this.weather = 'clear';

    // Traveler & buddy
    this.travelerRig = null;
    this.buddyRig = null;
    this.walkedRibbonMesh = null;
    this.lastWalkedT = -1;

    // NPCs & labels
    this.activeNpcs = [];
    this.labelAnchors = [];

    // Shared weather particle system
    this._initParticles();

    window.addEventListener('resize', () => this._onResize());
    this.clock = new THREE.Clock();
    this._animate();
  }

  _onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  _clearGroup(grp) {
    while (grp.children.length) {
      const child = grp.children.pop();
      child.traverse?.((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => m.dispose?.());
        }
      });
    }
  }

  _mat(color, opts = {}) {
    return new THREE.MeshStandardMaterial({
      color,
      roughness: opts.roughness ?? 0.76,
      metalness: opts.metalness ?? 0.05,
      emissive: opts.emissive ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
      emissiveIntensity: opts.emissiveIntensity ?? 0,
      transparent: opts.transparent ?? false,
      opacity: opts.opacity ?? 1,
      side: opts.side ?? THREE.FrontSide,
    });
  }

  loadContinent(continent, { progress = 0, sessionStartProgress = 0, travelerCfg, encounters = [] }) {
    this.continent = continent;
    this.progress = progress;
    this.sessionStartProgress = sessionStartProgress;
    this.lastWalkedT = -1;

    this._clearGroup(this.worldGroup);
    this._clearGroup(this.roadGroup);
    this._clearGroup(this.npcGroup);

    this.windowMaterials = [];
    this.lanternLights = [];
    this.animatedProps = [];
    this.groundMeshes = [];
    this.foliageMeshes = [];
    this.auroraMeshes = [];
    this.labelAnchors = [];
    this.activeNpcs = [];

    this._buildSeaAndIsland(continent);
    this._buildRoadCurve(continent);
    this._buildLandmarks(continent);
    this._buildStreetNpcs(continent, encounters);
    this._buildTravelerAndBuddy(travelerCfg);
    this.updateAtmosphere({ hour: this.hour, season: this.season, weather: this.weather });

    this.setTravelerProgress(this.progress, this.sessionStartProgress, false);
    this.snapCameraToTraveler();
  }

  _buildSeaAndIsland(c) {
    // Rich turquoise / deep-blue sea extending past screen edges
    const seaGeo = new THREE.PlaneGeometry(240, 240, 24, 24);
    seaGeo.rotateX(-Math.PI / 2);
    const seaMat = new THREE.MeshStandardMaterial({
      color: c.theme.water,
      roughness: 0.25,
      metalness: 0.14,
    });
    const sea = new THREE.Mesh(seaGeo, seaMat);
    sea.position.y = -0.35;
    sea.receiveShadow = true;
    this.worldGroup.add(sea);
    this.waterMesh = sea;

    // Subtle hex/ripple caustic rings on sea
    const rippleMat = this._mat('#7dd3fc', { transparent: true, opacity: 0.22, roughness: 0.3 });
    for (let i = 0; i < 14; i++) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.6, 1.85, 18), rippleMat);
      ring.rotation.x = -Math.PI / 2;
      const ang = (i / 14) * Math.PI * 2;
      const rad = 29 + (i % 3) * 5;
      ring.position.set(Math.cos(ang) * rad, -0.32, Math.sin(ang) * rad);
      this.worldGroup.add(ring);
      this.animatedProps.push({ type: 'ripple', mesh: ring, phase: i * 0.7 });
    }

    if (c.id === 'thunder') {
      // Three dark volcanic basalt islands + swirling cyan-violet vortex rings
      const islandSpecs = [
        { x: -14, z: 14, r: 10.5, h: 1.4 },
        { x: -8, z: -6, r: 11.5, h: 1.6 },
        { x: 13, z: 1, r: 14.5, h: 1.8 },
      ];
      const rockMat = this._mat(c.theme.rock);
      const topMat = this._mat(c.theme.ground);
      islandSpecs.forEach((sp) => {
        const cliff = new THREE.Mesh(new THREE.CylinderGeometry(sp.r, sp.r * 1.15, sp.h + 1.2, 16), rockMat);
        cliff.position.set(sp.x, sp.h * 0.5 - 0.6, sp.z);
        cliff.receiveShadow = true;
        cliff.castShadow = true;
        this.worldGroup.add(cliff);

        const cap = new THREE.Mesh(new THREE.CylinderGeometry(sp.r * 0.96, sp.r, 0.35, 16), topMat);
        cap.position.set(sp.x, sp.h, sp.z);
        cap.receiveShadow = true;
        this.worldGroup.add(cap);
        this.groundMeshes.push(cap);
      });

      // Swirling ocean vortex rings
      for (let i = 0; i < 4; i++) {
        const vortex = new THREE.Mesh(
          new THREE.RingGeometry(24 + i * 3.5, 25 + i * 3.5, 48),
          this._mat('#a855f7', { emissive: '#7c3aed', emissiveIntensity: 0.6, transparent: true, opacity: 0.35, side: THREE.DoubleSide })
        );
        vortex.rotation.x = -Math.PI / 2;
        vortex.position.y = -0.28;
        this.worldGroup.add(vortex);
        this.animatedProps.push({ type: 'spin', mesh: vortex, speed: (i % 2 === 0 ? 1 : -1) * 0.14 });
      }
      return;
    }

    // Main sculpted multi-tier clay landmass
    const sandMat = this._mat(c.theme.sand);
    const groundMat = this._mat(c.theme.ground);
    const altMat = this._mat(c.theme.groundAlt);
    const rockMat = this._mat(c.theme.rock);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(26.5, 29.2, 1.35, 36), rockMat);
    base.position.y = -0.15;
    base.scale.set(1.08, 1, 0.98);
    base.receiveShadow = true;
    this.worldGroup.add(base);

    const beach = new THREE.Mesh(new THREE.CylinderGeometry(26.2, 26.8, 0.45, 36), sandMat);
    beach.position.y = 0.55;
    beach.scale.set(1.06, 1, 0.96);
    beach.receiveShadow = true;
    this.worldGroup.add(beach);

    const meadow = new THREE.Mesh(new THREE.CylinderGeometry(23.5, 24.4, 0.55, 34), groundMat);
    meadow.position.y = 0.92;
    meadow.scale.set(1.04, 1, 0.95);
    meadow.receiveShadow = true;
    this.worldGroup.add(meadow);
    this.groundMeshes.push(meadow);

    // Extra organic plateau contours matching each continent's character
    const lobes = [
      { x: -12, z: -12, r: 12, h: 0.4 },
      { x: 14, z: -8, r: 11, h: 0.45 },
      { x: 8, z: 12, r: 10, h: 0.28 },
    ];
    lobes.forEach((lb, idx) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(lb.r, lb.r + 1.2, lb.h, 24), idx === 1 ? altMat : groundMat);
      m.position.set(lb.x, 1.15 + lb.h * 0.5, lb.z);
      m.receiveShadow = true;
      this.worldGroup.add(m);
      this.groundMeshes.push(m);
    });

    // For Fanyi & Qinglan: carve/overlay inland turquoise bay/lake water
    if (c.id === 'fanyi') {
      // Minghao Lake
      const lake = new THREE.Mesh(
        new THREE.CylinderGeometry(5.6, 5.6, 0.14, 24),
        this._mat('#2994bd', { roughness: 0.2, metalness: 0.15 })
      );
      lake.position.set(-14, 1.19, 10);
      lake.receiveShadow = true;
      this.worldGroup.add(lake);

      // Xiaoyue harbor bay cut-in
      const bay = new THREE.Mesh(
        new THREE.BoxGeometry(22, 0.25, 10),
        this._mat(c.theme.water, { roughness: 0.22 })
      );
      bay.position.set(12, 1.09, 19);
      this.worldGroup.add(bay);
    }

    // Scattered stylized clay trees & boulders around the continent
    const seedPoints = [
      [-22, -8], [-20, 2], [-6, -20], [10, -14], [16, -16], [12, 4], [2, 10], [-18, 18], [22, 2],
      [-8, 2], [6, -12], [18, -14], [-14, -20], [14, 10], [-8, 16], [24, -4],
    ];
    seedPoints.forEach(([tx, tz], idx) => {
      const dist = Math.hypot(tx, tz);
      if (dist > 23) return;
      if (c.id === 'fanyi' && Math.hypot(tx + 14, tz - 10) < 6) return;
      this._spawnTree(tx, 1.35, tz, c.id, idx);
    });

    // Gently sailing miniature boats offshore
    for (let b = 0; b < 3; b++) {
      const boat = this._createSailboat(b);
      const ang = b * 2.1 + 0.5;
      boat.position.set(Math.cos(ang) * 31, -0.25, Math.sin(ang) * 29);
      this.worldGroup.add(boat);
      this.animatedProps.push({ type: 'orbitBoat', mesh: boat, angle: ang, radius: 31 + b * 2.5, speed: 0.045 + b * 0.01 });
    }
  }

  _spawnTree(x, y, z, continentId, idx) {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.85, 7), this._mat('#7c5338'));
    trunk.position.y = 0.42;
    trunk.castShadow = true;
    g.add(trunk);

    if (continentId === 'snowland') {
      const mat = this._mat(idx % 3 === 0 ? '#4d8b86' : '#356c6a');
      const cone1 = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.5, 8), mat);
      cone1.position.y = 1.3;
      cone1.castShadow = true;
      const snowCap = new THREE.Mesh(new THREE.ConeGeometry(0.65, 0.8, 8), this._mat('#f8fafc'));
      snowCap.position.y = 1.95;
      g.add(cone1, snowCap);
      this.foliageMeshes.push(cone1);
    } else if (continentId === 'yawa' && x > 2) {
      // Desert palm or cactus
      const mat = this._mat('#4d9a4a');
      const cactus = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.95, 6, 8), mat);
      cactus.position.y = 0.7;
      cactus.castShadow = true;
      g.remove(trunk);
      g.add(cactus);
    } else {
      const leafColors = continentId === 'thunder' ? ['#5b4b8a', '#7c3aed'] : ['#529e4c', '#68b454', '#f9a8d4'];
      const mat = this._mat(leafColors[idx % leafColors.length]);
      const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(0.82, 1), mat);
      crown.position.y = 1.35;
      crown.castShadow = true;
      g.add(crown);
      if (idx % 5 !== 0) this.foliageMeshes.push(crown);
    }
    const sc = 0.85 + (idx % 3) * 0.2;
    g.scale.setScalar(sc);
    g.position.set(x, y, z);
    this.worldGroup.add(g);
  }

  _createSailboat(idx) {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.45, 0.65), this._mat('#8c5a3c'));
    hull.castShadow = true;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.6, 6), this._mat('#d6c6a8'));
    mast.position.y = 0.9;
    const sailColors = ['#ffffff', '#fca5a5', '#93c5fd'];
    const sail = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.3, 3), this._mat(sailColors[idx % 3]));
    sail.position.set(0.15, 0.95, 0);
    sail.rotation.y = Math.PI / 2;
    g.add(hull, mast, sail);
    return g;
  }

  _buildRoadCurve(c) {
    const roadY = c.id === 'thunder' ? 1.88 : 1.34;
    const pts = c.stops.map((s) => new THREE.Vector3(s.x, roadY, s.z));
    this.curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.45);

    // Base clean cobblestone/boardwalk road ribbon
    const samples = 220;
    const baseGeo = this._createRibbonGeometry(this.curve, samples, 0.95, 0.06);
    const baseMat = this._mat(c.theme.road, { roughness: 0.88 });
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.receiveShadow = true;
    this.roadGroup.add(baseMesh);

    // Thin subtle border edges
    const edgeGeo = this._createRibbonGeometry(this.curve, samples, 1.12, 0.03);
    const edgeMesh = new THREE.Mesh(edgeGeo, this._mat('#c6bba3', { roughness: 0.95 }));
    edgeMesh.position.y = -0.01;
    edgeMesh.receiveShadow = true;
    this.roadGroup.add(edgeMesh);

    // Walked glowing vermilion breadcrumb ribbon (FocusWalk signature!)
    const walkedMat = this._mat('#ea4335', { emissive: '#dc2626', emissiveIntensity: 0.45, roughness: 0.5 });
    this.walkedRibbonMesh = new THREE.Mesh(new THREE.BufferGeometry(), walkedMat);
    this.walkedRibbonMesh.position.y = 0.05;
    this.roadGroup.add(this.walkedRibbonMesh);
  }

  _createRibbonGeometry(curve, segments, width, thickness) {
    const positions = [];
    const indices = [];
    const normals = [];
    const half = width * 0.5;
    const up = new THREE.Vector3(0, 1, 0);

    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const p = curve.getPointAt(t % 1);
      const tan = curve.getTangentAt(t % 1).normalize();
      const side = new THREE.Vector3().crossVectors(tan, up).normalize().multiplyScalar(half);

      positions.push(
        p.x - side.x, p.y + thickness, p.z - side.z,
        p.x + side.x, p.y + thickness, p.z + side.z
      );
      normals.push(0, 1, 0, 0, 1, 0);
      if (i < segments) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setIndex(indices);
    return geo;
  }

  _updateWalkedRibbon(startT, currentT) {
    if (!this.curve || !this.walkedRibbonMesh) return;
    let delta = currentT - startT;
    if (delta < 0) delta += 1;
    const span = Math.max(0.008, Math.min(0.98, delta));
    const steps = Math.max(12, Math.round(span * 180));
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = (startT + (span * i) / steps) % 1;
      pts.push(this.curve.getPointAt(t));
    }
    const subCurve = new THREE.CatmullRomCurve3(pts, false);
    this.walkedRibbonMesh.geometry.dispose();
    this.walkedRibbonMesh.geometry = this._createRibbonGeometry(subCurve, steps, 0.42, 0.04);
  }

  _buildLandmarks(c) {
    const baseY = c.id === 'thunder' ? 1.88 : 1.34;
    c.stops.forEach((stop, idx) => {
      const group = new THREE.Group();
      group.position.set(stop.x, baseY, stop.z);

      this._populateLandmarkMesh(group, stop.kind, c);
      this.worldGroup.add(group);

      this.labelAnchors.push({
        type: 'landmark',
        id: stop.id,
        stopIdx: idx,
        title: stop.name,
        icon: stop.icon,
        stop,
        worldPos: new THREE.Vector3(stop.x, baseY + 3.2, stop.z),
      });
    });

    // Extra dramatic sea whale on Qinglan / Fanyi
    if (c.id === 'qinglan' || c.id === 'fanyi') {
      const whale = this._createWhale();
      whale.position.set(c.id === 'qinglan' ? 26 : -26, -0.1, c.id === 'qinglan' ? -24 : 22);
      this.worldGroup.add(whale);
      this.animatedProps.push({ type: 'whale', mesh: whale, baseY: -0.1 });
    }
  }

  _addGlowingWindowBox(parent, w, h, d, wallColor, roofColor) {
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this._mat(wallColor));
    body.position.y = h * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    parent.add(body);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, h * 0.55, 4), this._mat(roofColor));
    roof.position.y = h + h * 0.25;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    parent.add(roof);

    const winMat = this._mat('#fef08a', { emissive: '#fbbf24', emissiveIntensity: 0.05, roughness: 0.3 });
    this.windowMaterials.push(winMat);
    for (let i = -1; i <= 1; i += 2) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.24, h * 0.28), winMat);
      win.position.set(i * w * 0.22, h * 0.55, d * 0.51);
      parent.add(win);
      const winB = win.clone();
      winB.position.z = -d * 0.51;
      winB.rotation.y = Math.PI;
      parent.add(winB);
    }
  }

  _addStreetLantern(parent, x, z, color = '#fbbf24') {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.35, 6), this._mat('#334155'));
    pole.position.set(x, 0.68, z);
    const bulbMat = this._mat(color, { emissive: color, emissiveIntensity: 0.3 });
    this.windowMaterials.push(bulbMat);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), bulbMat);
    bulb.position.set(x, 1.42, z);
    const pt = new THREE.PointLight(color, 0, 7.5);
    pt.position.set(x, 1.6, z);
    this.lanternLights.push(pt);
    parent.add(pole, bulb, pt);
  }

  _populateLandmarkMesh(g, kind, c) {
    switch (kind) {
      case 'spire':
      case 'stormBeacon': {
        const ped = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.5, 0.5, 12), this._mat('#cbd5e1'));
        ped.position.y = 0.25;
        const spire = new THREE.Mesh(
          new THREE.OctahedronGeometry(1.4, 0),
          this._mat('#818cf8', { emissive: '#6366f1', emissiveIntensity: 0.55, roughness: 0.2 })
        );
        spire.scale.set(0.85, 2.6, 0.85);
        spire.position.y = 3.2;
        spire.castShadow = true;
        const glow = new THREE.PointLight('#818cf8', 0.8, 12);
        glow.position.y = 3.4;
        this.lanternLights.push(glow);
        g.add(ped, spire, glow);
        this.animatedProps.push({ type: 'spin', mesh: spire, speed: 0.45 });
        break;
      }
      case 'academy': {
        this._addGlowingWindowBox(g, 3.6, 2.1, 2.4, '#f1ece1', '#5c7299');
        const wing = new THREE.Group();
        wing.position.set(-2.5, 0, 1.1);
        this._addGlowingWindowBox(wing, 2.0, 1.6, 1.8, '#f1ece1', '#6e84ab');
        g.add(wing);
        this._addStreetLantern(g, 2.3, 1.6);
        break;
      }
      case 'noodlePier': {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.3, 3.0), this._mat('#b38458'));
        pier.position.set(0, 0.12, 1.8);
        pier.receiveShadow = true;
        g.add(pier);
        const stall = new THREE.Group();
        stall.position.set(-0.6, 0.25, 1.5);
        this._addGlowingWindowBox(stall, 2.2, 1.4, 1.6, '#d99b66', '#9a3412');
        g.add(stall);
        this._addStreetLantern(g, 1.2, 2.4, '#fb923c');
        this._addStreetLantern(g, -1.8, 2.4, '#fb923c');
        break;
      }
      case 'bridge': {
        const deck = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.28, 1.6), this._mat('#d6cec0'));
        deck.position.y = 0.65;
        deck.castShadow = true;
        const tower1 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 2.6, 1.7), this._mat('#a89f91'));
        tower1.position.set(-1.5, 1.3, 0);
        const tower2 = tower1.clone();
        tower2.position.x = 1.5;
        g.add(deck, tower1, tower2);
        this._addStreetLantern(g, -1.5, 0.9);
        this._addStreetLantern(g, 1.5, 0.9);
        break;
      }
      case 'lakePavilion':
      case 'islandPavilion': {
        const base = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.9, 0.3, 8), this._mat('#d6cec0'));
        base.position.y = 0.15;
        const roof = new THREE.Mesh(new THREE.ConeGeometry(1.9, 1.1, 6), this._mat(kind === 'islandPavilion' ? '#db2777' : '#336b64'));
        roof.position.y = 2.0;
        roof.castShadow = true;
        g.add(base, roof);
        for (let a = 0; a < 4; a++) {
          const ang = (a / 4) * Math.PI * 2 + Math.PI / 4;
          const col = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.4, 6), this._mat('#991b1b'));
          col.position.set(Math.cos(ang) * 1.1, 0.95, Math.sin(ang) * 1.1);
          g.add(col);
        }
        this._addStreetLantern(g, 0, 1.5);
        break;
      }
      case 'windmill': {
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.1, 2.8, 8), this._mat('#f5efe0'));
        body.position.y = 1.4;
        body.castShadow = true;
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.9, 0.9, 8), this._mat('#b45309'));
        cap.position.y = 3.2;
        const hub = new THREE.Group();
        hub.position.set(0, 2.3, 0.95);
        for (let b = 0; b < 4; b++) {
          const blade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.6, 0.06), this._mat('#fef3c7'));
          blade.position.set(Math.sin((b * Math.PI) / 2) * 0.85, Math.cos((b * Math.PI) / 2) * 0.85, 0);
          blade.rotation.z = -(b * Math.PI) / 2;
          hub.add(blade);
        }
        g.add(body, cap, hub);
        this.animatedProps.push({ type: 'spinZ', mesh: hub, speed: 0.9 });
        this._addStreetLantern(g, 1.4, 1.2);
        break;
      }
      case 'whaleCliff': {
        const cliff = new THREE.Mesh(new THREE.ConeGeometry(3.2, 4.4, 7), this._mat('#9a8c7b'));
        cliff.position.y = 2.0;
        cliff.castShadow = true;
        const lh = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 2.0, 10), this._mat('#f8fafc'));
        lh.position.set(0, 4.7, 0);
        const top = new THREE.Mesh(new THREE.ConeGeometry(0.6, 0.6, 10), this._mat('#dc2626'));
        top.position.set(0, 5.9, 0);
        g.add(cliff, lh, top);
        this._addStreetLantern(g, 0, 0.7, '#fde047');
        break;
      }
      case 'seawall': {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.8, 0.9), this._mat('#c9bca6'));
        wall.position.y = 0.9;
        wall.castShadow = true;
        const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.1, 3.0, 10), this._mat('#dfd5c3'));
        tower.position.set(2.4, 1.5, 0);
        tower.castShadow = true;
        g.add(wall, tower);
        this._addStreetLantern(g, 2.4, 1.1);
        break;
      }
      case 'crocDune': {
        const dune = new THREE.Mesh(new THREE.SphereGeometry(2.6, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), this._mat('#eab36b'));
        dune.scale.set(1.4, 0.55, 1.1);
        // Cute stylized green spiky Kubae crocodile
        const croc = new THREE.Group();
        const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.55, 1.8, 6, 10), this._mat('#3f9142'));
        body.rotation.z = Math.PI / 2;
        body.position.set(0, 1.1, 0);
        body.castShadow = true;
        croc.add(body);
        for (let s = -2; s <= 2; s++) {
          const spike = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.36, 5), this._mat('#f97316'));
          spike.position.set(s * 0.38, 1.65, 0);
          croc.add(spike);
        }
        g.add(dune, croc);
        this.animatedProps.push({ type: 'bob', mesh: croc, baseY: 0, speed: 1.5, amp: 0.08 });
        break;
      }
      case 'volcano':
      case 'mountain': {
        const peak = new THREE.Mesh(
          new THREE.ConeGeometry(3.4, 4.8, 9),
          this._mat(kind === 'volcano' ? '#4a3232' : '#7a7267')
        );
        peak.position.y = 2.4;
        peak.castShadow = true;
        g.add(peak);
        if (kind === 'volcano') {
          const lava = new THREE.Mesh(
            new THREE.CylinderGeometry(0.9, 1.1, 0.4, 10),
            this._mat('#f97316', { emissive: '#ef4444', emissiveIntensity: 1.1 })
          );
          lava.position.y = 4.6;
          g.add(lava);
        } else {
          const cap = new THREE.Mesh(new THREE.ConeGeometry(1.5, 2.1, 9), this._mat('#f8fafc'));
          cap.position.y = 3.85;
          g.add(cap);
        }
        break;
      }
      case 'crystalCave': {
        const dome = new THREE.Mesh(new THREE.DodecahedronGeometry(2.8, 1), this._mat('#9cb3cc'));
        dome.scale.set(1.25, 0.85, 1.1);
        dome.position.y = 1.6;
        dome.castShadow = true;
        const goldCrys = new THREE.Mesh(
          new THREE.ConeGeometry(0.55, 1.6, 6),
          this._mat('#fbbf24', { emissive: '#f59e0b', emissiveIntensity: 0.9 })
        );
        goldCrys.position.set(-0.7, 1.0, 1.6);
        const blueCrys = new THREE.Mesh(
          new THREE.ConeGeometry(0.5, 1.5, 6),
          this._mat('#38bdf8', { emissive: '#0ea5e9', emissiveIntensity: 0.9 })
        );
        blueCrys.position.set(0.8, 0.9, 1.6);
        const pt = new THREE.PointLight('#fbbf24', 1.2, 10);
        pt.position.set(0, 1.4, 2.2);
        this.lanternLights.push(pt);
        g.add(dome, goldCrys, blueCrys, pt);
        break;
      }
      case 'melonValley': {
        for (let m = 0; m < 4; m++) {
          const cube = new THREE.Mesh(
            new THREE.BoxGeometry(0.85, 0.85, 0.85),
            this._mat('#7dd3fc', { emissive: '#0284c7', emissiveIntensity: 0.25, roughness: 0.2 })
          );
          cube.position.set((m - 1.5) * 1.3, 0.45, (m % 2) * 1.1 - 0.4);
          cube.castShadow = true;
          const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.4, 5), this._mat('#22c55e'));
          leaf.position.set(cube.position.x, 1.0, cube.position.z);
          g.add(cube, leaf);
        }
        break;
      }
      case 'observatory': {
        const base = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.0, 1.8, 12), this._mat('#cbd5e1'));
        base.position.y = 0.9;
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(0.95, 0.08, 8, 24),
          this._mat('#fbbf24', { emissive: '#f59e0b', emissiveIntensity: 0.45, metalness: 0.6 })
        );
        ring.position.y = 2.8;
        g.add(base, ring);
        this.animatedProps.push({ type: 'spin', mesh: ring, speed: 0.65 });
        break;
      }
      case 'snowCamp': {
        this._addGlowingWindowBox(g, 2.2, 1.4, 1.8, '#a1623b', '#f8fafc');
        this._addStreetLantern(g, 1.8, 1.4, '#fb923c');
        break;
      }
      case 'airshipDock': {
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.8, 0.35, 12), this._mat('#94a3b8'));
        pad.position.y = 0.18;
        const ship = new THREE.Mesh(new THREE.CapsuleGeometry(0.6, 2.0, 6, 12), this._mat('#e2e8f0', { metalness: 0.45 }));
        ship.rotation.z = Math.PI / 2;
        ship.position.y = 1.0;
        ship.castShadow = true;
        g.add(pad, ship);
        this.animatedProps.push({ type: 'bob', mesh: ship, baseY: 1.0, speed: 2.0, amp: 0.12 });
        break;
      }
      case 'stormCrystals':
      case 'echoPillars': {
        for (let k = 0; k < 6; k++) {
          const ang = (k / 6) * Math.PI * 2;
          const h = 1.4 + (k % 3) * 0.8;
          const col = kind === 'stormCrystals' ? '#a855f7' : '#38bdf8';
          const pillar = new THREE.Mesh(
            new THREE.CylinderGeometry(0.32, 0.38, h, 6),
            this._mat(col, { emissive: col, emissiveIntensity: 0.65, roughness: 0.25 })
          );
          pillar.position.set(Math.cos(ang) * 1.4, h * 0.5, Math.sin(ang) * 1.4);
          pillar.castShadow = true;
          g.add(pillar);
        }
        break;
      }
      default: {
        // Cozy cottage / harbor / pasture marker
        this._addGlowingWindowBox(g, 2.2, 1.5, 1.8, '#f5efe0', '#c26b4a');
        this._addStreetLantern(g, 1.6, 1.3);
        break;
      }
    }
  }

  _createWhale() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(1.1, 3.2, 8, 12), this._mat('#2563eb'));
    body.rotation.z = Math.PI / 2;
    body.rotation.y = 0.4;
    const belly = new THREE.Mesh(new THREE.CapsuleGeometry(0.92, 2.8, 6, 10), this._mat('#f8fafc'));
    belly.rotation.z = Math.PI / 2;
    belly.position.y = -0.24;
    g.add(body, belly);
    return g;
  }

  _buildStreetNpcs(continent, encounters) {
    const baseY = continent.id === 'thunder' ? 1.88 : 1.34;
    const matching = encounters.filter((e) => e.continent === continent.id || e.continent === 'any');

    matching.slice(0, 8).forEach((enc, idx) => {
      const stopIdx = Math.min(continent.stops.length - 1, enc.stopIdx ?? (idx % continent.stops.length));
      const stop = continent.stops[stopIdx];
      const angle = (idx * 1.9) + 0.6;
      const nx = stop.x + Math.cos(angle) * 2.15;
      const nz = stop.z + Math.sin(angle) * 2.15;

      const npc = this._buildMiniFigurine({
        coatColor: enc.coatColor || '#3b82f6',
        hatType: enc.condition === 'night' ? 'wizard' : 'none',
      });
      npc.position.set(nx, baseY, nz);
      npc.rotation.y = Math.atan2(stop.x - nx, stop.z - nz);
      this.npcGroup.add(npc);

      this.activeNpcs.push({
        enc,
        mesh: npc,
        worldPos: new THREE.Vector3(nx, baseY + 1.8, nz),
      });
    });
  }

  _buildMiniFigurine({ coatColor = '#7c6bff', hatType = 'straw' }) {
    const g = new THREE.Group();
    const legsMat = this._mat('#334155');
    const coatMat = this._mat(coatColor, { roughness: 0.65 });
    const skinMat = this._mat('#fde0c4', { roughness: 0.6 });

    const leftLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.3, 4, 6), legsMat);
    leftLeg.position.set(-0.14, 0.25, 0);
    leftLeg.castShadow = true;

    const rightLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.3, 4, 6), legsMat);
    rightLeg.position.set(0.14, 0.25, 0);
    rightLeg.castShadow = true;

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 0.68, 12), coatMat);
    torso.position.y = 0.72;
    torso.castShadow = true;

    const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.3, 4, 6), coatMat);
    leftArm.position.set(-0.34, 0.74, 0);

    const rightArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.3, 4, 6), coatMat);
    rightArm.position.set(0.34, 0.74, 0);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 14, 12), skinMat);
    head.position.y = 1.24;
    head.castShadow = true;

    const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.38, 0.18), this._mat('#92400e'));
    backpack.position.set(0, 0.76, -0.27);
    backpack.castShadow = true;

    const hatGroup = new THREE.Group();
    hatGroup.position.y = 1.44;
    this._attachHat(hatGroup, hatType);

    g.add(leftLeg, rightLeg, torso, leftArm, rightArm, head, backpack, hatGroup);
    g.userData = { leftLeg, rightLeg, leftArm, rightArm, torso, hatGroup };
    return g;
  }

  _attachHat(hatGroup, hatType) {
    while (hatGroup.children.length) hatGroup.children.pop();
    if (hatType === 'straw') {
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.56, 0.06, 16), this._mat('#f3d078'));
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.29, 0.22, 14), this._mat('#eab308'));
      crown.position.y = 0.12;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.295, 0.295, 0.06, 14), this._mat('#dc2626'));
      band.position.y = 0.05;
      hatGroup.add(brim, crown, band);
    } else if (hatType === 'cap') {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), this._mat('#2563eb'));
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.05, 0.26), this._mat('#1d4ed8'));
      visor.position.set(0, 0.02, 0.22);
      hatGroup.add(dome, visor);
    } else if (hatType === 'headphone') {
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.045, 8, 16, Math.PI), this._mat('#312e81'));
      arc.position.y = -0.05;
      const earL = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 10), this._mat('#818cf8'));
      earL.rotation.z = Math.PI / 2;
      earL.position.set(-0.3, -0.18, 0);
      const earR = earL.clone();
      earR.position.x = 0.3;
      hatGroup.add(arc, earL, earR);
    } else if (hatType === 'wizard') {
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.05, 14), this._mat('#4c1d95'));
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.52, 12), this._mat('#6d28d9'));
      cone.position.y = 0.25;
      hatGroup.add(brim, cone);
    } else if (hatType === 'winter') {
      const beanie = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), this._mat('#ef4444'));
      const pom = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), this._mat('#ffffff'));
      pom.position.y = 0.28;
      hatGroup.add(beanie, pom);
    } else if (hatType === 'helmet') {
      const glass = new THREE.Mesh(
        new THREE.SphereGeometry(0.38, 14, 12),
        this._mat('#bae6fd', { transparent: true, opacity: 0.42, roughness: 0.1 })
      );
      glass.position.y = -0.16;
      hatGroup.add(glass);
    }
  }

  _buildBuddyRig(buddyId) {
    const g = new THREE.Group();
    if (buddyId === 'bunini') {
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), this._mat('#ffffff'));
      body.position.y = 0.22;
      const ear1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.18, 4, 6), this._mat('#fbcfe8'));
      ear1.position.set(-0.08, 0.48, 0);
      const ear2 = ear1.clone();
      ear2.position.x = 0.08;
      const flower = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.035, 6, 12), this._mat('#f472b6'));
      flower.rotation.x = Math.PI / 2;
      flower.position.y = 0.4;
      g.add(body, ear1, ear2, flower);
    } else if (buddyId === 'chen') {
      const orb = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.2, 1),
        this._mat('#a78bfa', { emissive: '#7c6bff', emissiveIntensity: 0.9 })
      );
      orb.position.y = 0.95;
      g.add(orb);
    } else {
      const col = buddyId === 'daidainiao' ? '#38bdf8' : '#d97706';
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.42, 8), this._mat(col));
      body.position.y = 0.22;
      g.add(body);
    }
    return g;
  }

  _buildTravelerAndBuddy(cfg) {
    if (this.travelerRig) this.scene.remove(this.travelerRig);
    if (this.buddyRig) this.scene.remove(this.buddyRig);

    const coatObj = COATS.find((c) => c.id === cfg.coatId) || COATS[0];
    this.travelerRig = this._buildMiniFigurine({
      coatColor: coatObj.color,
      hatType: cfg.hatId || 'straw',
    });
    this.travelerRig.scale.setScalar(1.22);
    this.scene.add(this.travelerRig);

    this.buddyRig = this._buildBuddyRig(cfg.buddyId || 'bunini');
    this.scene.add(this.buddyRig);
  }

  updateWardrobe(cfg) {
    this._buildTravelerAndBuddy(cfg);
    this.setTravelerProgress(this.progress, this.sessionStartProgress, this.isWalking);
  }

  setTravelerProgress(progress, sessionStartProgress, isWalking) {
    this.progress = ((progress % 1) + 1) % 1;
    this.sessionStartProgress = ((sessionStartProgress % 1) + 1) % 1;
    this.isWalking = isWalking;

    if (!this.curve || !this.travelerRig) return;

    const pos = this.curve.getPointAt(this.progress);
    const tan = this.curve.getTangentAt(this.progress).normalize();

    this.travelerRig.position.copy(pos);
    this.travelerRig.rotation.y = Math.atan2(tan.x, tan.z);

    // Position buddy slightly behind & beside traveler
    if (this.buddyRig) {
      const side = new THREE.Vector3(-tan.z, 0, tan.x).multiplyScalar(0.85);
      const back = tan.clone().multiplyScalar(-0.7);
      this.buddyRig.position.copy(pos).add(side).add(back);
      this.buddyRig.rotation.y = this.travelerRig.rotation.y;
    }

    if (Math.abs(this.progress - this.lastWalkedT) > 0.001) {
      this._updateWalkedRibbon(this.sessionStartProgress, this.progress);
      this.lastWalkedT = this.progress;
    }
  }

  getTravelerPosition() {
    return this.travelerRig ? this.travelerRig.position.clone() : new THREE.Vector3();
  }

  setCameraMode(mode) {
    this.cameraMode = mode;
    if (mode === 'island') {
      this.pannedAway = false;
      this.controls.target.set(0, 1.2, 0);
      this.camera.position.set(0, 32, 42);
      this.controls.update();
    } else {
      this.snapCameraToTraveler();
    }
  }

  snapCameraToTraveler() {
    this.pannedAway = false;
    if (!this.travelerRig) return;
    const p = this.travelerRig.position;
    this.controls.target.set(p.x, p.y + 0.9, p.z);
    this.camera.position.set(p.x + 8.5, p.y + 9.5, p.z + 12.5);
    this.controls.update();
  }

  updateAtmosphere({ hour, season, weather }) {
    this.hour = hour;
    this.season = season;
    this.weather = weather;

    // Continuous 24h lighting curve
    const isNight = hour < 6 || hour >= 19.5;
    const isDusk = (hour >= 17 && hour < 19.5) || (hour >= 5.5 && hour < 7);

    let skyColor = '#4aa6dc';
    let sunColor = '#fff7e2';
    let sunInt = 1.65;
    let hemiInt = 0.88;
    let windowEmissive = 0.05;
    let lanternPower = 0;

    if (isNight) {
      skyColor = weather === 'aurora' ? '#122244' : '#0f1b38';
      sunColor = '#93c5fd';
      sunInt = 0.55;
      hemiInt = 0.45;
      windowEmissive = 1.65;
      lanternPower = 1.35;
    } else if (isDusk) {
      skyColor = '#c97b84';
      sunColor = '#ffb074';
      sunInt = 1.35;
      hemiInt = 0.72;
      windowEmissive = 0.95;
      lanternPower = 0.75;
    }

    if (weather === 'rain' && !isNight) {
      skyColor = '#6687a6';
      sunInt *= 0.72;
    }

    this.scene.background.set(skyColor);
    this.sunLight.color.set(sunColor);
    this.sunLight.intensity = sunInt;
    this.hemiLight.intensity = hemiInt;

    // Move sun arc across sky
    const sunAngle = ((hour - 6) / 12) * Math.PI;
    this.sunLight.position.set(
      Math.cos(sunAngle) * 30,
      Math.max(10, Math.abs(Math.sin(sunAngle)) * 34),
      18
    );

    // Night/Dusk glowing windows & lanterns
    this.windowMaterials.forEach((m) => {
      m.emissiveIntensity = windowEmissive;
    });
    this.lanternLights.forEach((lt) => {
      lt.intensity = lanternPower;
    });

    // Season tint on foliage (except snowland)
    if (this.continent && this.continent.id !== 'snowland' && this.continent.id !== 'thunder') {
      const seasonColor = {
        spring: '#64b856',
        summer: '#449e48',
        autumn: '#d98a3c',
        winter: '#dbeafe',
      }[season] || '#64b856';
      this.foliageMeshes.forEach((m, i) => {
        if (i % 2 === 0) m.material.color.set(seasonColor);
      });
    }

    // Update visible street NPCs based on hour & weather
    const effTime = isNight ? 'night' : isDusk ? 'dusk' : 'day';
    this.activeNpcs.forEach(({ enc, mesh }) => {
      let show = true;
      if (enc.condition === 'night' && effTime !== 'night') show = false;
      if (enc.condition === 'dusk' && effTime !== 'dusk') show = false;
      if (enc.condition === 'rain' && weather !== 'rain') show = false;
      if (enc.condition === 'snow' && weather !== 'snow') show = false;
      if (enc.condition === 'aurora' && weather !== 'aurora') show = false;
      mesh.visible = show;
    });

    // Toggle 3D aurora ribbons
    this.auroraMeshes.forEach((m) => {
      m.visible = weather === 'aurora' || (this.continent?.id === 'snowland' && isNight);
    });

    this._refreshParticlesVisibility();
  }

  _initParticles() {
    const count = 420;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 65;
      positions[i * 3 + 1] = Math.random() * 24 + 1;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 65;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.particleMat = new THREE.PointsMaterial({
      color: '#ffffff',
      size: 0.25,
      transparent: true,
      opacity: 0.75,
    });
    this.particlePoints = new THREE.Points(geo, this.particleMat);
    this.weatherGroup.add(this.particlePoints);
  }

  _refreshParticlesVisibility() {
    if (!this.particlePoints) return;
    if (this.weather === 'rain') {
      this.particlePoints.visible = true;
      this.particleMat.color.set('#bae6fd');
      this.particleMat.size = 0.2;
      this.particleMat.opacity = 0.72;
    } else if (this.weather === 'snow' || this.season === 'winter') {
      this.particlePoints.visible = true;
      this.particleMat.color.set('#ffffff');
      this.particleMat.size = 0.34;
      this.particleMat.opacity = 0.85;
    } else if (this.weather === 'aurora') {
      this.particlePoints.visible = true;
      this.particleMat.color.set('#c4b5fd');
      this.particleMat.size = 0.28;
      this.particleMat.opacity = 0.65;
    } else {
      this.particlePoints.visible = false;
    }
  }

  projectAnchors() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const list = [];

    const project = (worldPos) => {
      const v = worldPos.clone().project(this.camera);
      if (v.z > 1) return null;
      return {
        x: (v.x * 0.5 + 0.5) * w,
        y: (-v.y * 0.5 + 0.5) * h,
      };
    };

    for (const a of this.labelAnchors) {
      const p = project(a.worldPos);
      if (p) list.push({ ...a, screenX: p.x, screenY: p.y });
    }
    for (const n of this.activeNpcs) {
      if (!n.mesh.visible) continue;
      const p = project(n.worldPos);
      if (p) {
        list.push({
          type: 'npc',
          id: n.enc.id,
          title: n.enc.title.split(' · ')[0],
          icon: n.enc.icon,
          enc: n.enc,
          screenX: p.x,
          screenY: p.y,
        });
      }
    }
    return list;
  }

  _animate() {
    requestAnimationFrame(() => this._animate());
    const dt = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.elapsedTime;

    // Traveler articulated limb walk cycle
    if (this.travelerRig) {
      const { leftLeg, rightLeg, leftArm, rightArm, torso } = this.travelerRig.userData;
      if (this.isWalking) {
        this.walkPhase += dt * 9.5;
        const sw = Math.sin(this.walkPhase) * 0.55;
        leftLeg.rotation.x = sw;
        rightLeg.rotation.x = -sw;
        leftArm.rotation.x = -sw * 0.7;
        rightArm.rotation.x = sw * 0.7;
        torso.position.y = 0.72 + Math.abs(Math.cos(this.walkPhase)) * 0.04;
      } else {
        leftLeg.rotation.x *= 0.85;
        rightLeg.rotation.x *= 0.85;
        leftArm.rotation.x *= 0.85;
        rightArm.rotation.x *= 0.85;
      }
    }

    // Buddy hop
    if (this.buddyRig) {
      this.buddyRig.position.y =
        (this.travelerRig?.position.y || 1.34) +
        (this.isWalking ? Math.abs(Math.sin(elapsed * 7.5)) * 0.25 : Math.sin(elapsed * 2.5) * 0.06);
    }

    // Animated world props
    for (const p of this.animatedProps) {
      if (p.type === 'spin') p.mesh.rotation.y += p.speed * dt;
      if (p.type === 'spinZ') p.mesh.rotation.z += p.speed * dt;
      if (p.type === 'bob') p.mesh.position.y = p.baseY + Math.sin(elapsed * p.speed) * p.amp;
      if (p.type === 'whale') {
        p.mesh.position.y = p.baseY + Math.sin(elapsed * 0.9) * 1.1;
        p.mesh.rotation.z = Math.cos(elapsed * 0.9) * 0.25;
      }
      if (p.type === 'ripple') {
        const s = 0.85 + 0.35 * Math.sin(elapsed * 1.2 + p.phase);
        p.mesh.scale.setScalar(s);
      }
      if (p.type === 'orbitBoat') {
        p.angle += p.speed * dt;
        p.mesh.position.x = Math.cos(p.angle) * p.radius;
        p.mesh.position.z = Math.sin(p.angle) * p.radius;
        p.mesh.rotation.y = -p.angle;
      }
    }

    // Fall rain / snow particles
    if (this.particlePoints && this.particlePoints.visible) {
      const posAttr = this.particlePoints.geometry.getAttribute('position');
      const speedY = this.weather === 'rain' ? 22 : 3.2;
      for (let i = 0; i < posAttr.count; i++) {
        let y = posAttr.getY(i) - speedY * dt;
        if (y < 0) y = 24;
        posAttr.setY(i, y);
      }
      posAttr.needsUpdate = true;
    }

    // Smooth camera follow around walking traveler
    if (this.cameraMode === 'follow' && this.travelerRig && !this.userDragging && !this.pannedAway) {
      const p = this.travelerRig.position;
      const targetGoal = new THREE.Vector3(p.x, p.y + 0.9, p.z);
      const delta = targetGoal.clone().sub(this.controls.target);
      this.controls.target.lerp(targetGoal, 0.08);
      this.camera.position.addScaledVector(delta, 0.08);
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    if (this.onFrameOverlay) this.onFrameOverlay();
  }
}
