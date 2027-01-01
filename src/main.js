import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { VarunaTerrain } from "./terrain.js";
import { RadarSystem } from "./radar.js";
import { FlightController } from "./flight.js";
import { SoundEngine } from "./audio.js";
import { Chapter2System } from "./chapter2.js";
import { KestrelRunway, RUNWAY } from "./landing.js";
import { CrashFX } from "./crashfx.js";
import { STAGES, TRAINING_LESSONS, SaveStore, getStageClues, getStageRadarSpecs } from "./stages.js";

class LanternLightGame {
  constructor() {
    this.canvas = document.getElementById("game-canvas");
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xbfd4e8, 0.00072);
    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 1, 3600);

    this.hemi = new THREE.HemisphereLight(0xa8ccf0, 0x455466, 0.95);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffdfb0, 2.35);
    this.sun.position.set(-520, 260, -820);
    this.scene.add(this.sun);

    this.sound = new SoundEngine();
    this.terrain = new VarunaTerrain(this.scene);
    this.radar = new RadarSystem(this.scene, this.terrain);
    this.flight = new FlightController(this.scene, this.terrain, this.sound);
    this.ch2 = new Chapter2System(this.scene, this.terrain);
    this.runway = new KestrelRunway(this.scene);
    this.crashFx = new CrashFX(this.scene);

    this.lantern2 = null;
    this.lanternRotor = null;

    // Campaign & Stage State
    this.state = "loading"; // title | playing | paused | decoy_map | handoff | results | retrying
    this.currentStage = STAGES[1]; // default stage1
    this.stageClues = [];
    this.qualitySetting = "auto";
    this.resolvedQuality = "high";
    this.clueIndex = 0;
    this.clueTimer = 0;
    this.missionTime = 0;
    this.handoffTimer = 0;
    this.retryTimer = 0;
    this.juniperTipTimer = 0;
    this.checkpoint = { x: 0, y: 105, z: 860, yaw: 0, clueIndex: 0, fuel: 100 };

    // Stage 2 Escort Helicopter state
    this.heliHealth = 100;
    this.heliTrail = [];
    this.heliExposedNow = false;

    // Stage 4 Storm state
    this.visibilityPct = 100;
    this.windX = 0;
    this.activeChapterTab = 1;
    this.nvgEnabled = false;
    this.dropsCompleted = 0;
    this.dropScoreBonus = 0;
    this.rescuedCount = 0;
    this.avalancheTimeLeft = 42;
    this.avalancheDist = 210;
    this.isRtbMode = false;
    this.lastRtbGrade = null;
    this.pendingCrashReason = "";
    this.papiState = { angleDeg: 5.8, whiteCount: 2, papiStates: ["white", "white", "red", "red"], glideStatus: "ON GLIDE" };

    // Training state
    this.lessonIndex = 0;
    this.lessonSub = {};
    this.lessonPraiseTimer = 0;
    this.activeHighlightEl = null;

    // Stage 5 Decoy Route Mini-Map state
    this.drawnMapPoints = []; // [{nx, ny}] normalized 0..1
    this.isDrawingRoute = false;

    // FPS tracking
    this.fpsFrames = 0;
    this.fpsLast = performance.now();
    this.currentFps = 0;
    this.lastTime = performance.now();
    this.elapsed = 0;

    this.bindUI();
    this.bindDecoyMap();
    window.addEventListener("resize", () => this.onResize());
  }

  resolveQuality(setting) {
    if (setting === "high" || setting === "low") return setting;
    const isMobile = /iPad|iPhone|Android/i.test(navigator.userAgent);
    const cores = navigator.hardwareConcurrency || 4;
    return isMobile && cores <= 4 ? "low" : "high";
  }

  applyQuality(setting) {
    this.qualitySetting = setting;
    this.resolvedQuality = this.resolveQuality(setting);
    const dpr = this.resolvedQuality === "low" ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(dpr);
    if (this.terrain.terrainMesh) {
      this.terrain.rebuildQuality(this.resolvedQuality);
    }
    const tq = document.getElementById("title-quality");
    const pq = document.getElementById("pause-quality");
    if (tq) tq.value = setting;
    if (pq) pq.value = setting;
  }

  async init() {
    await this.terrain.load();
    this.applyQuality("auto");
    this.terrain.build(this.resolvedQuality);

    const gltfLoader = new GLTFLoader();
    const loadGlb = (url) =>
      new Promise((resolve, reject) => gltfLoader.load(url, (g) => resolve(g.scene), undefined, reject));

    const [jetScene, heliScene, samScene] = await Promise.all([
      loadGlb("./models/kestrel1.glb"),
      loadGlb("./models/lantern2.glb"),
      loadGlb("./models/sam_site.glb"),
    ]);

    this.flight.attachModel(jetScene);
    this.radar.initTemplate(samScene);

    this.lantern2 = heliScene;
    this.lantern2.scale.setScalar(1.35);
    this.lantern2.visible = false;
    this.lantern2.traverse((o) => {
      if (o.name.includes("RotorHub")) this.lanternRotor = o;
    });
    this.scene.add(this.lantern2);

    this.populateLessonPicker();
    this.configureStage("stage1", true);
    this.state = "title";
    this.renderMissionSelect();

    window.__LANTERN_GAME__ = this;
    requestAnimationFrame((t) => this.loop(t));
  }

  populateLessonPicker() {
    const sel = document.getElementById("lesson-picker");
    if (!sel) return;
    sel.innerHTML = "";
    for (let i = 0; i < TRAINING_LESSONS.length; i++) {
      const l = TRAINING_LESSONS[i];
      const opt = document.createElement("option");
      opt.value = String(i);
      opt.textContent = `${l.num}. ${l.title}`;
      sel.appendChild(opt);
    }
    sel.addEventListener("change", () => {
      // Landing HUD (Airspeed, AGL, VSI, PAPI dots, LANDING prompt)
    const isL12 = this.currentStage.id === "training" && TRAINING_LESSONS[this.lessonIndex]?.id === "landing";
    const linedUp = this.runway.isLinedUp(this.flight.pos, this.flight.yaw);
    const showLandingHud = linedUp || this.flight.onGround || this.isRtbMode || this.currentStage.isFreeFlight || isL12;
    const lhEl = document.getElementById("landing-hud");
    if (lhEl) {
      lhEl.classList.toggle("hidden", !showLandingHud);
      if (showLandingHud) {
        const iasEl = document.getElementById("lh-ias");
        const aglEl = document.getElementById("lh-agl");
        const vsiEl = document.getElementById("lh-vsi");
        const prEl = document.getElementById("landing-prompt");
        const plEl = document.getElementById("papi-label");
        if (iasEl) iasEl.textContent = String(Math.round(this.flight.speed));
        if (aglEl) aglEl.textContent = `${Math.max(0, Math.round(this.flight.agl))}m`;
        if (vsiEl) {
          const vs = this.flight.verticalSpeed;
          vsiEl.textContent = `${vs >= 0 ? "+" : ""}${vs.toFixed(1)} m/s`;
        }
        if (prEl) prEl.textContent = this.flight.onGround ? "ON RUNWAY · BRAKE" : (linedUp ? "LANDING · RWY 36" : "APPROACH · RWY 36");
        if (plEl) plEl.textContent = this.papiState.glideStatus;
        for (let i = 0; i < 4; i++) {
          const dot = document.getElementById(`papi-${i}`);
          if (dot) dot.classList.toggle("red", this.papiState.papiStates[i] === "red");
        }
      }
    }

    // Terrain-proximity screen-edge warning tint
    const tw = document.getElementById("terrain-warn-overlay");
    if (tw) {
      const safeApproach = this.flight.onGround || (this.flight.gearDown && linedUp);
      if (!safeApproach && !this.currentStage.safeMode && this.flight.agl < 22) {
        const inten = THREE.MathUtils.clamp((22 - this.flight.agl) / 18, 0, 1);
        tw.style.opacity = String((inten * 0.85).toFixed(2));
      } else {
        tw.style.opacity = "0";
      }
    }

    if (this.currentStage.id === "training") {
        this.startTrainingLesson(Number(sel.value));
      }
    });
  }

  setChapterTab(ch) {
    this.activeChapterTab = ch;
    document.getElementById("tab-ch1")?.classList.toggle("active", ch === 1);
    document.getElementById("tab-ch2")?.classList.toggle("active", ch === 2);
    this.renderMissionSelect();
  }

  renderMissionSelect() {
    const grid = document.getElementById("mission-grid");
    if (!grid) return;
    const save = SaveStore.load();
    document.getElementById("ch2-complete-pill")?.classList.toggle("hidden", !save.chapter2Complete);
    grid.innerHTML = "";

    const list = this.activeChapterTab === 1
      ? STAGES.filter((s) => s.chapter === 1)
      : [
          {
            id: "training_ch2",
            code: "FLIGHT SCHOOL · CH.2",
            title: "Chapter 2 Skills (L9–11)",
            shortDesc: "Practice Night Vision (NVG), Parachute Supply Drops, and Avalanche Escape Speed with Capt. Juniper!",
            isCh2Training: true,
          },
          ...STAGES.filter((s) => s.chapter === 2),
        ];

    for (const st of list) {
      const unlocked = st.isCh2Training ? true : SaveStore.isStageUnlocked(st.id, save);
      const card = document.createElement("button");
      card.className = "mission-card" + (st.id === "training" || st.isCh2Training ? " training-card" : "");
      card.dataset.stageId = st.id;
      card.disabled = !unlocked;

      let badgeHtml = "";
      if (st.id === "training") {
        badgeHtml = save.wingsEarned
          ? '<span class="mc-badge wings">WINGS EARNED ★</span>'
          : '<span class="mc-badge start-here">START HERE</span>';
      } else if (st.isCh2Training) {
        badgeHtml = '<span class="mc-badge start-here">CH.2 LESSONS</span>';
      } else if (st.id === "freeflight") {
        badgeHtml = '<span class="mc-badge open">PRACTICE</span>';
      } else if (!unlocked) {
        badgeHtml = '<span class="mc-badge locked">🔒 LOCKED</span>';
      } else if (save.medals[st.id]) {
        const medal = save.medals[st.id];
        const lStar = save.landingBonuses?.[st.id] ? " ★" : "";
        badgeHtml = `<span class="mc-badge ${medal.toLowerCase()}">${medal}${lStar}</span>`;
      } else {
        badgeHtml = '<span class="mc-badge open">READY</span>';
      }

      card.innerHTML = `
        <div class="mc-top">
          <span class="mc-code">${st.code}</span>
          ${badgeHtml}
        </div>
        <div class="mc-title">${st.title}</div>
        <div class="mc-desc">${st.shortDesc}</div>
      `;
      if (unlocked) {
        card.addEventListener("click", () => {
          if (st.isCh2Training) {
            this.startStage("training", 8); // Jump directly to Lesson 9 (index 8)!
          } else {
            this.startStage(st.id);
          }
        });
      }
      grid.appendChild(card);
    }
  }

  bindUI() {
    const syncSens = (val) => {
      this.flight.sensitivity = Number(val);
      const s1 = document.getElementById("title-sens");
      const s2 = document.getElementById("pause-sens");
      const v1 = document.getElementById("title-sens-val");
      const v2 = document.getElementById("pause-sens-val");
      if (s1) s1.value = val;
      if (s2) s2.value = val;
      if (v1) v1.textContent = `${Number(val).toFixed(1)}x`;
      if (v2) v2.textContent = `${Number(val).toFixed(1)}x`;
    };
    document.getElementById("title-sens")?.addEventListener("input", (e) => syncSens(e.target.value));
    document.getElementById("pause-sens")?.addEventListener("input", (e) => syncSens(e.target.value));

    document.getElementById("title-quality")?.addEventListener("change", (e) => this.applyQuality(e.target.value));
    document.getElementById("pause-quality")?.addEventListener("change", (e) => this.applyQuality(e.target.value));

    const syncVoice = (checked) => {
      this.sound.voiceEnabled = checked;
      const c1 = document.getElementById("title-voice");
      const c2 = document.getElementById("pause-voice");
      if (c1) c1.checked = checked;
      if (c2) c2.checked = checked;
    };
    document.getElementById("title-voice")?.addEventListener("change", (e) => syncVoice(e.target.checked));
    document.getElementById("pause-voice")?.addEventListener("change", (e) => syncVoice(e.target.checked));

    const handleTiltPerm = async (btn) => {
      const ok = await this.flight.requestTiltPermission();
      const pt = document.getElementById("pause-tilt");
      if (pt) pt.checked = ok;
      if (btn) btn.textContent = ok ? "Tilt Enabled ✓" : "Tilt Unavailable";
    };
    document.getElementById("btn-tilt-perm")?.addEventListener("click", (e) => handleTiltPerm(e.currentTarget));
    document.getElementById("btn-pause-tilt-perm")?.addEventListener("click", (e) => handleTiltPerm(e.currentTarget));
    document.getElementById("pause-tilt")?.addEventListener("change", (e) => {
      this.flight.tiltEnabled = e.target.checked;
    });

    document.getElementById("btn-pause")?.addEventListener("click", () => this.setPaused(true));
    document.getElementById("btn-resume")?.addEventListener("click", () => this.setPaused(false));
    document.getElementById("btn-retry-cp")?.addEventListener("click", () => {
      this.setPaused(false);
      this.restoreCheckpoint();
    });
    document.getElementById("btn-restart-full")?.addEventListener("click", () => {
      this.setPaused(false);
      this.startStage(this.currentStage.id);
    });
    document.getElementById("btn-pause-menu")?.addEventListener("click", () => this.returnToMissionSelect());
    document.getElementById("btn-play-again")?.addEventListener("click", () => this.startStage(this.currentStage.id));
    document.getElementById("btn-back-title")?.addEventListener("click", () => this.returnToMissionSelect());
    document.getElementById("btn-next-stage")?.addEventListener("click", () => {
      const nextStage = STAGES.find((s) => s.order === Math.floor(this.currentStage.order) + 1);
      if (nextStage) {
        this.startStage(nextStage.id);
      } else {
        this.returnToMissionSelect();
      }
    });
    document.getElementById("btn-rtb")?.addEventListener("click", () => this.startReturnToBase());

    document.getElementById("tab-ch1")?.addEventListener("click", () => this.setChapterTab(1));
    document.getElementById("tab-ch2")?.addEventListener("click", () => this.setChapterTab(2));
    document.getElementById("btn-nvg")?.addEventListener("click", () => this.toggleNvg());
    document.getElementById("btn-gear")?.addEventListener("click", () => this.toggleGear());
    document.getElementById("btn-flaps")?.addEventListener("click", () => this.toggleFlaps());
    document.getElementById("btn-brake")?.addEventListener("click", () => this.toggleBrake());
    document.getElementById("btn-drop")?.addEventListener("click", () => this.triggerSupplyDrop());
    document.getElementById("btn-flares")?.addEventListener("click", () => this.triggerFlares());
    document.getElementById("btn-decoy")?.addEventListener("click", () => this.triggerDecoy());

    document.getElementById("btn-skip-lesson")?.addEventListener("click", () => {
      if (this.currentStage.id !== "training") return;
      if (this.lessonIndex < TRAINING_LESSONS.length - 1) {
        this.startTrainingLesson(this.lessonIndex + 1);
      } else {
        this.completeTraining();
      }
    });
    document.getElementById("btn-graduate")?.addEventListener("click", () => {
      if (this.currentStage.id === "training") this.completeTraining();
    });

    window.addEventListener("keydown", (e) => {
      if (this.state === "playing") {
        if (e.code === "KeyF") this.triggerFlares();
        if (e.code === "KeyX") this.triggerDecoy();
        if (e.code === "KeyN") this.toggleNvg();
      if (e.code === "KeyL") this.toggleGear();
      if (e.code === "KeyV") this.toggleFlaps();
      if (e.code === "KeyB") this.toggleBrake();
        if (e.code === "KeyG") this.triggerSupplyDrop();
        if (e.code === "KeyP" || e.code === "Escape") this.setPaused(true);
      } else if (this.state === "paused") {
        if (e.code === "KeyP" || e.code === "Escape") this.setPaused(false);
      }
    });
  }

  // Stage 5 Finger-Drawn Decoy Route Mini-Map
  bindDecoyMap() {
    const canvas = document.getElementById("decoy-map-canvas");
    if (!canvas) return;
    const getNorm = (e) => {
      const r = canvas.getBoundingClientRect();
      return {
        nx: THREE.MathUtils.clamp((e.clientX - r.left) / r.width, 0.03, 0.97),
        ny: THREE.MathUtils.clamp((e.clientY - r.top) / r.height, 0.03, 0.97),
      };
    };

    canvas.addEventListener("pointerdown", (e) => {
      this.isDrawingRoute = true;
      canvas.setPointerCapture(e.pointerId);
      this.drawnMapPoints = [getNorm(e)];
      this.drawDecoyMiniMap();
      document.getElementById("btn-launch-route").disabled = true;
    });

    canvas.addEventListener("pointermove", (e) => {
      if (!this.isDrawingRoute) return;
      const pt = getNorm(e);
      const last = this.drawnMapPoints[this.drawnMapPoints.length - 1];
      if (!last || Math.hypot(pt.nx - last.nx, pt.ny - last.ny) > 0.03) {
        this.drawnMapPoints.push(pt);
        this.drawDecoyMiniMap();
        if (this.drawnMapPoints.length >= 2) {
          document.getElementById("btn-launch-route").disabled = false;
        }
      }
    });

    const finishDraw = () => {
      this.isDrawingRoute = false;
      if (this.drawnMapPoints.length >= 2) {
        document.getElementById("btn-launch-route").disabled = false;
      }
    };
    canvas.addEventListener("pointerup", finishDraw);
    canvas.addEventListener("pointercancel", finishDraw);

    document.getElementById("btn-clear-route")?.addEventListener("click", () => {
      this.drawnMapPoints = [];
      document.getElementById("btn-launch-route").disabled = true;
      this.drawDecoyMiniMap();
    });

    document.getElementById("btn-cancel-route")?.addEventListener("click", () => {
      document.getElementById("decoy-map-modal")?.classList.add("hidden");
      this.state = "playing";
      this.lastTime = performance.now();
    });

    document.getElementById("btn-launch-route")?.addEventListener("click", () => {
      if (this.drawnMapPoints.length < 2) return;
      const worldPts = this.drawnMapPoints.map((pt) => ({
        x: (pt.nx - 0.5) * 1100,
        z: (pt.ny - 0.5) * 1700,
      }));
      document.getElementById("decoy-map-modal")?.classList.add("hidden");
      this.state = "playing";
      this.lastTime = performance.now();
      if (this.radar.activateDecoy(this.flight.pos, worldPts)) {
        this.sound.decoyChime();
        this.updateActionButtons();
      }
    });
  }

  openDecoyMapModal() {
    if (this.radar.decoyUsesLeft <= 0 || this.radar.decoyTimeLeft > 0) return false;
    this.state = "decoy_map";
    this.sound.setEngine(0, false);
    this.drawnMapPoints = [];
    document.getElementById("btn-launch-route").disabled = true;
    document.getElementById("decoy-map-modal")?.classList.remove("hidden");
    this.drawDecoyMiniMap();
    return true;
  }

  drawDecoyMiniMap() {
    const canvas = document.getElementById("decoy-map-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width, h = canvas.height;
    const toCanvas = (x, z) => ({
      cx: (x / 1100 + 0.5) * w,
      cy: (z / 1700 + 0.5) * h,
    });

    ctx.fillStyle = "#0b192c";
    ctx.fillRect(0, 0, w, h);

    // Subtle valley grid & river centerline
    ctx.strokeStyle = "rgba(147, 197, 253, 0.14)";
    ctx.lineWidth = 1;
    for (let i = 1; i < 6; i++) {
      ctx.beginPath(); ctx.moveTo((w / 6) * i, 0); ctx.lineTo((w / 6) * i, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, (h / 4) * i); ctx.lineTo(w, (h / 4) * i); ctx.stroke();
    }

    ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
    ctx.lineWidth = 8;
    ctx.beginPath();
    for (let z = 820; z >= -820; z -= 60) {
      const y = -z;
      const vx = 115 * Math.sin(y / 290) - 38 * Math.cos(y / 520);
      const p = toCanvas(vx, z);
      if (z === 820) ctx.moveTo(p.cx, p.cy);
      else ctx.lineTo(p.cx, p.cy);
    }
    ctx.stroke();

    // Draw 7 Ashfall Radar Sites
    for (const s of this.radar.sites) {
      const p = toCanvas(s.x, s.z);
      ctx.fillStyle = "rgba(248, 113, 113, 0.18)";
      ctx.beginPath(); ctx.arc(p.cx, p.cy, 22, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#f87171";
      ctx.beginPath(); ctx.arc(p.cx, p.cy, 4.5, 0, Math.PI * 2); ctx.fill();
    }

    // Hollow Crown Summit LZ
    const lz = toCanvas(45, -690);
    ctx.fillStyle = "#f97316";
    ctx.beginPath(); ctx.arc(lz.cx, lz.cy, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fed7aa";
    ctx.font = "bold 9px sans-serif";
    ctx.fillText("SUMMIT LZ", lz.cx + 8, lz.cy + 3);

    // Kestrel 1 position
    const jp = toCanvas(this.flight.pos.x, this.flight.pos.z);
    ctx.fillStyle = "#fbbf24";
    ctx.beginPath(); ctx.arc(jp.cx, jp.cy, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillText("YOU", jp.cx + 7, jp.cy + 3);

    // Drawn Decoy Route
    if (this.drawnMapPoints.length >= 2) {
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 3.5;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      this.drawnMapPoints.forEach((pt, idx) => {
        const px = pt.nx * w, py = pt.ny * h;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }
  }

  returnToMissionSelect() {
    this.clearHighlight();
    this.terrain.clearRings();
    this.ch2.clear();
    this.setNvg(false);
    this.flight.autopilotInput = null;
    this.state = "title";
    this.sound.setEngine(0, false);
    this.renderMissionSelect();
    this.showOnlyScreen("title-screen");
  }

  showOnlyScreen(id) {
    for (const sid of ["title-screen", "pause-screen", "results-screen", "decoy-map-modal"]) {
      document.getElementById(sid)?.classList.toggle("hidden", sid !== id);
    }
    document.getElementById("hud")?.classList.toggle("hidden", id !== "hud");
    document.getElementById("handoff-banner")?.classList.toggle("hidden", id !== "handoff");
  }

  configureStage(stageId, forTitle = false, startLessonIdx = 0) {
    const st = STAGES.find((s) => s.id === stageId) || STAGES[1];
    this.currentStage = st;
    this.terrain.applyAtmosphere(st.atmosphere, this.sun, this.hemi);
    this.terrain.setStageProps(st.id);
    this.terrain.clearRings();
    this.ch2.setupForStage(st.id);
    this.setNvg(false);
    this.dropsCompleted = 0;
    this.dropScoreBonus = 0;
    this.rescuedCount = 0;

    const lms = this.terrain.meta.landmarks;
    const radarSpecs = getStageRadarSpecs(st.id, lms);
    this.radar.configureForStage(radarSpecs, {
      practiceMode: st.id === "training",
      rangeMult: st.radarRangeMult ?? 1.0,
    });
    this.radar.reset(false, st.decoyUses);

    this.stageClues = st.id === "training" ? [] : getStageClues(st.id, lms);
    this.clueIndex = 0;
    this.clueTimer = 0;
    this.missionTime = 0;

    const startX = st.id === "stage3" ? lms.frozenLake.x + 30 : (st.id === "stage10" ? lms.frozenLake.x + 15 : lms.start.x);
    const startZ = st.id === "stage3" ? 420 : (st.id === "stage10" ? 320 : -lms.start.y);
    const startY = Math.max(this.terrain.getHeight(startX, startZ), this.terrain.waterLevel) + 76;

    this.flight.safeMode = Boolean(st.safeMode);
    this.flight.fuelBurnMult = st.fuelBurnMult ?? 1.0;
    this.flight.flaresLeft = st.flares;
    this.flight.score = 0;
    if (this.currentStage.startPos) {
      const sp = this.currentStage.startPos;
      this.flight.placeAt(sp.x, sp.y, sp.z, sp.yaw || 0, 100);
      if (this.currentStage.isFreeFlight) { this.flight.throttle = 0.36; this.flight.speed = 54; }
    } else {
      this.flight.placeAt(startX, startY, startZ, 0, st.fuelStart);
    }

    const cpx = this.currentStage.startPos ? this.currentStage.startPos.x : startX;
    const cpy = this.currentStage.startPos ? this.currentStage.startPos.y : startY;
    const cpz = this.currentStage.startPos ? this.currentStage.startPos.z : startZ;
    this.checkpoint = { x: cpx, y: cpy, z: cpz, yaw: 0, clueIndex: 0, fuel: st.fuelStart || 100 };
    if (this.currentStage.isFreeFlight) {
      document.getElementById("radio-speaker").textContent = "KESTREL BASE · TOWER";
      document.getElementById("clue-step").textContent = "FREE FLIGHT";
      document.getElementById("radio-text").textContent = "Runway 36 cleared for touch-and-go or full-stop landing! Drop GEAR (L), FLAPS (V), and BRAKE (B).";
    }

    // Stage 2 Helicopter Escort setup
    this.heliHealth = 100;
    this.heliTrail = [];
    this.heliExposedNow = false;
    if (this.lantern2) {
      if (st.escortHeli && !forTitle) {
        this.lantern2.visible = true;
        this.lantern2.position.set(startX, startY - 4, startZ + 52);
        this.heliTrail.push(new THREE.Vector3(startX, startY, startZ));
      } else {
        this.lantern2.visible = false;
      }
    }

    // Toggle stage-specific HUD elements
    document.getElementById("heli-health-chip")?.classList.toggle("hidden", !st.escortHeli);
    document.getElementById("vis-chip")?.classList.toggle("hidden", !st.storm);
    document.getElementById("avalanche-chip")?.classList.toggle("hidden", !st.avalancheEscape);
    document.getElementById("drop-chip")?.classList.toggle("hidden", !st.hasSupplyDrop || st.id === "training");
    document.getElementById("rescue-chip")?.classList.toggle("hidden", !st.threeTripRescue);
    document.getElementById("btn-nvg")?.classList.toggle("hidden", !st.hasNvg);
    document.getElementById("btn-drop")?.classList.toggle("hidden", !st.hasSupplyDrop);
    document.getElementById("heli-warn-banner")?.classList.add("hidden");
    document.getElementById("retry-banner")?.classList.add("hidden");
    const dTitle = document.getElementById("decoy-btn-title");
    if (dTitle) dTitle.textContent = st.drawnDecoy ? "PLAN DECOY" : "DECOY WING";

    if (!forTitle) {
      if (st.id === "training") {
        this.startTrainingLesson(startLessonIdx);
      } else {
        this.clearHighlight();
        this.setClue(0);
        this.showJuniperContextTip(st.juniperTip);
      }
    }
  }

  startStage(stageId, startLessonIdx = 0) {
    this.sound.unlock();
    this.configureStage(stageId, false, startLessonIdx);
    this.state = "playing";
    this.showOnlyScreen("hud");
    this.updateActionButtons();
  }

  // Captain Juniper Context Tip for Stages 1-5
  showJuniperContextTip(tipText) {
    const panel = document.getElementById("juniper-panel");
    const tag = document.getElementById("juniper-lesson-tag");
    const txt = document.getElementById("juniper-text");
    const tc = document.getElementById("training-controls");
    if (!panel) return;
    if (tag) tag.textContent = `${this.currentStage.code} BRIEFING`;
    if (txt) txt.textContent = tipText;
    if (tc) tc.classList.add("hidden");
    panel.classList.remove("hidden");
    this.juniperTipTimer = 7.0;
  }

  // Training Lesson State Machine
  clearHighlight() {
    if (this.activeHighlightEl) {
      this.activeHighlightEl.classList.remove("hud-highlight");
      this.activeHighlightEl = null;
    }
  }

  setHighlight(selector) {
    this.clearHighlight();
    if (!selector) return;
    const el = document.querySelector(selector);
    if (el) {
      el.classList.add("hud-highlight");
      this.activeHighlightEl = el;
    }
  }

  startTrainingLesson(idx) {
    this.lessonIndex = idx;
    this.lessonPraiseTimer = 0;
    const lesson = TRAINING_LESSONS[idx];
    const lms = this.terrain.meta.landmarks;

    const panel = document.getElementById("juniper-panel");
    const tag = document.getElementById("juniper-lesson-tag");
    const txt = document.getElementById("juniper-text");
    const tc = document.getElementById("training-controls");
    const picker = document.getElementById("lesson-picker");
    const gradBtn = document.getElementById("btn-graduate");

    panel?.classList.remove("hidden");
    tc?.classList.remove("hidden");
    if (tag) tag.textContent = `LESSON ${lesson.num}/${TRAINING_LESSONS.length}: ${lesson.title}`;
    if (txt) txt.textContent = lesson.prompt;
    if (picker) picker.value = String(idx);
    gradBtn?.classList.toggle("hidden", lesson.id !== "medals" && lesson.id !== "avalanche_speed" && lesson.id !== "landing");

    this.setHighlight(lesson.highlight);
    this.sound.speak(lesson.prompt);
    this.terrain.clearRings();
    this.radar.reset(false, 99);
    this.flight.flaresLeft = 99;
    this.updateActionButtons();

    // Update radio box for training context
    document.getElementById("radio-speaker").textContent = "KESTREL BASE · FLIGHT SCHOOL";
    document.getElementById("clue-step").textContent = `LESSON ${lesson.num}/${TRAINING_LESSONS.length}`;
    document.getElementById("radio-text").textContent = `Goal: ${lesson.title}`;

    const sp = this.currentStage.startPos;
    const sx = sp ? sp.x : lms.start.x;
    const sz = sp ? sp.z : -lms.start.y;

    if (lesson.id === "steering") {
      this.flight.placeAt(sx, 86, sz, 0, 100);
      this.terrain.setRings([
        { x: sx - 18, y: 88, z: sz - 130 },
        { x: sx + 22, y: 98, z: sz - 260 },
        { x: sx - 10, y: 84, z: sz - 390 },
      ]);
      this.lessonSub = { passed: 0 };
    } else if (lesson.id === "throttle") {
      this.flight.placeAt(sx, 92, sz, 0, 100);
      this.lessonSub = { highHit: false, lowHit: false };
    } else if (lesson.id === "low_alt") {
      this.flight.placeAt(lms.frozenLake.x, 58, 610, 0, 100);
      const gy1 = Math.max(this.terrain.getHeight(lms.frozenLake.x, 480), this.terrain.waterLevel) + 32;
      const gy2 = Math.max(this.terrain.getHeight(lms.frozenLake.x, 340), this.terrain.waterLevel) + 30;
      this.terrain.setRings([
        { x: lms.frozenLake.x, y: gy1, z: 480 },
        { x: lms.frozenLake.x, y: gy2, z: 340 },
      ]);
      this.lessonSub = { passed: 0, multHit: false };
    } else if (lesson.id === "radar_shadow") {
      // Place just south of practice radar so player can fly into beam then duck west behind ridge
      const site = this.radar.sites[0];
      this.flight.placeAt(site.x - 160, Math.max(site.y + 12, 96), site.z + 170, 0, 100);
      this.lessonSub = { wasSpotted: false };
    } else if (lesson.id === "sam_lock") {
      this.flight.placeAt(lms.frozenLake.x, 95, 520, 0, 100);
      this.radar.forcePracticeLock();
      this.lessonSub = { brokeLock: false };
    } else if (lesson.id === "decoy_wing") {
      this.flight.placeAt(lms.frozenLake.x, 95, 480, 0, 100);
      this.lessonSub = { usedDecoy: false };
    } else if (lesson.id === "radio_clues") {
      this.flight.placeAt(sx, 92, 680, 0, 100);
      this.lessonSub = { clueStage: 0 };
      document.getElementById("radio-speaker").textContent = "SPARROW · PRACTICE RADIO";
      document.getElementById("clue-step").textContent = "CLUE 1/2";
      document.getElementById("radio-text").textContent = "Practice Clue 1: Follow the glacial river north to the shiny Frozen Lake!";
    } else if (lesson.id === "medals") {
      this.flight.placeAt(lms.frozenLake.x, 105, 520, 0, 100);
      this.lessonSub = { ready: true };
    } else if (lesson.id === "night_vision") {
      this.terrain.applyAtmosphere(STAGES.find((s) => s.id === "stage6").atmosphere, this.sun, this.hemi);
      this.setNvg(false);
      this.flight.placeAt(lms.frozenLake.x, 95, 560, 0, 100);
      this.lessonSub = { nvgOn: false };
    } else if (lesson.id === "supply_drop") {
      this.terrain.applyAtmosphere(this.currentStage.atmosphere, this.sun, this.hemi);
      this.setNvg(false);
      this.ch2.setupTrainingDropZone();
      this.flight.placeAt(lms.frozenLake.x, 92, 540, 0, 100);
      this.lessonSub = { dropped: false };
    } else if (lesson.id === "avalanche_speed") {
      this.ch2.clear();
      this.runway.setApproachGuidesVisible(false);
      this.flight.placeAt(lms.frozenLake.x, 95, 580, 0, 100);
      this.lessonSub = { fastTime: 0 };
    } else if (lesson.id === "landing") {
      this.ch2.clear();
      this.terrain.applyAtmosphere(this.currentStage.atmosphere, this.sun, this.hemi);
      this.setNvg(false);
      this.runway.setApproachGuidesVisible(true);
      this.flight.setGear(false);
      this.flight.setFlaps(false);
      this.flight.setBraking(false);
      this.flight.placeAt(RUNWAY.x, 56, 1010, 0, 100);
      this.flight.throttle = 0.36;
      this.flight.speed = 54;
      this.lessonSub = { landed: false, stopped: false };
    }
  }

  finishCurrentLesson() {
    if (this.lessonPraiseTimer > 0) return;
    const lesson = TRAINING_LESSONS[this.lessonIndex];
    const txt = document.getElementById("juniper-text");
    if (txt) txt.textContent = `✓ ${lesson.praise}`;
    this.sound.checkpointChime();
    this.sound.speak(lesson.praise);
    this.lessonPraiseTimer = 2.0;
  }

  updateTraining(dt, rState) {
    if (this.lessonPraiseTimer > 0) {
      this.lessonPraiseTimer -= dt;
      if (this.lessonPraiseTimer <= 0) {
        if (this.lessonIndex < TRAINING_LESSONS.length - 1) {
          this.startTrainingLesson(this.lessonIndex + 1);
        } else {
          this.completeTraining();
        }
      }
      return;
    }

    const lesson = TRAINING_LESSONS[this.lessonIndex];
    if (lesson.id === "steering") {
      const rp = this.terrain.checkRingPass(this.flight.pos);
      if (rp.newlyPassed > 0) this.sound.checkpointChime();
      if (rp.totalPassed >= rp.total && rp.total > 0) this.finishCurrentLesson();
    } else if (lesson.id === "throttle") {
      if (this.flight.throttle >= 0.75) this.lessonSub.highHit = true;
      if (this.lessonSub.highHit && this.flight.throttle <= 0.45) this.lessonSub.lowHit = true;
      if (this.lessonSub.highHit && this.lessonSub.lowHit) this.finishCurrentLesson();
    } else if (lesson.id === "low_alt") {
      const rp = this.terrain.checkRingPass(this.flight.pos);
      if (rp.newlyPassed > 0) this.sound.checkpointChime();
      if (this.flight.lowAltMult >= 1.2) this.lessonSub.multHit = true;
      if (rp.totalPassed >= rp.total && rp.total > 0 && this.lessonSub.multHit) this.finishCurrentLesson();
    } else if (lesson.id === "radar_shadow") {
      if (rState.detection >= 14) this.lessonSub.wasSpotted = true;
      if (this.lessonSub.wasSpotted && !rState.exposed && rState.detection <= 4) {
        this.finishCurrentLesson();
      }
    } else if (lesson.id === "sam_lock") {
      if (!rState.samLocked && this.lessonSub.brokeLock) {
        this.finishCurrentLesson();
      }
    } else if (lesson.id === "decoy_wing") {
      if (rState.decoyActive || this.lessonSub.usedDecoy) {
        this.finishCurrentLesson();
      }
    } else if (lesson.id === "radio_clues") {
      const lms = this.terrain.meta.landmarks;
      if (this.lessonSub.clueStage === 0) {
        const d = Math.hypot(this.flight.pos.x - lms.frozenLake.x, this.flight.pos.z - (-lms.frozenLake.y));
        if (d < 120) {
          this.lessonSub.clueStage = 1;
          this.sound.checkpointChime();
          document.getElementById("clue-step").textContent = "CLUE 2/2";
          document.getElementById("radio-text").textContent = "Practice Clue 2: Great! Now spot the orange practice smoke just north of the lake and fly over it!";
        }
      } else {
        const d = Math.hypot(this.flight.pos.x - this.terrain.smokeOrigin.x, this.flight.pos.z - this.terrain.smokeOrigin.z);
        if (d < 105) {
          this.finishCurrentLesson();
        }
      }
    } else if (lesson.id === "night_vision") {
      if (this.lessonSub.nvgOn) this.finishCurrentLesson();
    } else if (lesson.id === "supply_drop") {
      if (this.lessonSub.dropped) this.finishCurrentLesson();
    } else if (lesson.id === "avalanche_speed") {
      if (this.flight.throttle >= 0.72 && this.flight.speed >= 85) {
        this.lessonSub.fastTime = (this.lessonSub.fastTime || 0) + dt;
        if (this.lessonSub.fastTime >= 1.4) this.finishCurrentLesson();
      }
    }
  }

  completeTraining() {
    this.clearHighlight();
    this.terrain.clearRings();
    SaveStore.markWingsEarned();
    this.state = "results";
    this.sound.setEngine(0, false);
    this.sound.successFanfare();
    this.showOnlyScreen("results-screen");
    document.getElementById("juniper-panel")?.classList.add("hidden");

    document.getElementById("res-eyebrow").textContent = "FLIGHT SCHOOL AT KESTREL BASE";
    document.getElementById("res-heading").textContent = "Flight School Graduated!";
    const badge = document.getElementById("result-medal");
    badge.textContent = "WINGS EARNED ★";
    badge.className = "medal-badge wings";
    document.getElementById("result-summary").textContent = "Capt. Juniper: Outstanding work, Pilot! You mastered radar shadows, flares, Decoy Wing, and radio clues. Ready for Stage 1!";
    document.getElementById("results-grid")?.classList.add("hidden");
    document.getElementById("res-best-note").textContent = "Wings Badge saved to Mission Select!";
    const rtbBtn = document.getElementById("btn-rtb");
    if (rtbBtn) {
      const canRtb = this.currentStage.id !== "training" && !this.currentStage.isFreeFlight && !this.lastRtbGrade;
      rtbBtn.classList.toggle("hidden", !canRtb);
    }
    const lbEl = document.getElementById("res-landing-bonus");
    if (lbEl) {
      if (this.lastRtbGrade) {
        lbEl.textContent = `★ KESTREL BASE LANDING BONUS: ${this.lastRtbGrade.grade} (+${this.lastRtbGrade.points} pts · +1 ★)`;
        lbEl.classList.remove("hidden");
      } else {
        lbEl.classList.add("hidden");
      }
    }
    const nextBtn = document.getElementById("btn-next-stage");
    if (nextBtn) {
      nextBtn.textContent = "Start Stage 1: Whiteout Valley";
      nextBtn.classList.remove("hidden");
    }
  }

  setPaused(paused) {
    if (paused && this.state === "playing") {
      this.state = "paused";
      document.getElementById("pause-title").textContent = `${this.currentStage.code} · Paused`;
      document.getElementById("pause-screen")?.classList.remove("hidden");
      this.sound.setEngine(0, false);
    } else if (!paused && this.state === "paused") {
      this.state = "playing";
      document.getElementById("pause-screen")?.classList.add("hidden");
      this.lastTime = performance.now();
    }
  }

  setClue(idx) {
    this.clueIndex = idx;
    this.clueTimer = 0;
    const clue = this.stageClues[idx];
    if (!clue) return;
    document.getElementById("radio-speaker").textContent = "SPARROW · RADIO";
    document.getElementById("radio-text").textContent = clue.text;
    document.getElementById("clue-step").textContent = `CLUE ${idx + 1}/${this.stageClues.length}`;
    document.getElementById("hint-compass")?.classList.add("hidden");
    this.sound.speak(clue.text);
  }

  saveCheckpoint(clueIdx) {
    const p = this.flight.pos;
    const ground = Math.max(this.terrain.getHeight(p.x, p.z), this.terrain.waterLevel);
    this.checkpoint = {
      x: p.x,
      y: Math.max(p.y, ground + 65),
      z: p.z,
      yaw: this.flight.yaw,
      clueIndex: clueIdx,
      fuel: Math.max(this.flight.fuel, 48),
    };
    this.sound.checkpointChime();
    const toast = document.getElementById("checkpoint-toast");
    if (toast) {
      toast.classList.remove("hidden");
      setTimeout(() => toast.classList.add("hidden"), 2400);
    }
  }

  triggerCheckpointRetry(reason, isCrash = true) {
    if (this.state !== "playing" || this.currentStage.safeMode) return;
    this.sound.setEngine(0, false);
    const tw = document.getElementById("terrain-warn-overlay");
    if (tw) tw.style.opacity = "0";

    if (isCrash) {
      this.state = "crashing";
      this.pendingCrashReason = reason;
      this.flight.modelWrap.visible = false;
      this.crashFx.trigger(this.flight.pos, this.terrain, this.resolvedQuality);
      this.sound.crashBoom();
      return;
    }

    this.state = "retrying";
    this.retryTimer = 1.4;
    this.sound.tone(180, 0.25, "sawtooth", 0.08);
    const rt = document.getElementById("retry-title");
    if (rt) rt.textContent = "Kestrel 1 down – pilot safe!";
    document.getElementById("retry-reason").textContent = `${reason} · Returning to last checkpoint...`;
    document.getElementById("retry-banner")?.classList.remove("hidden");
  }

  restoreCheckpoint() {
    document.getElementById("retry-banner")?.classList.add("hidden");
    this.crashFx.reset();
    const cp = this.checkpoint;
    this.flight.setGear(false);
    this.flight.setFlaps(false);
    this.flight.setBraking(false);
    this.flight.placeAt(cp.x, cp.y, cp.z, cp.yaw, Math.max(cp.fuel, 48));
    this.flight.flaresLeft = Math.max(this.flight.flaresLeft, 2);
    this.radar.reset(true, this.currentStage.decoyUses);
    if (this.currentStage.avalancheEscape) this.ch2.resetAvalanche(cp.z);
    if (this.currentStage.escortHeli && this.lantern2) {
      this.heliHealth = 100;
      this.heliTrail = [new THREE.Vector3(cp.x, cp.y, cp.z)];
      this.lantern2.position.set(cp.x, cp.y - 4, cp.z + 52);
    }
    if (this.currentStage.id !== "training") {
      this.setClue(cp.clueIndex);
    }
    this.state = "playing";
    this.updateActionButtons();
  }

  triggerFlares() {
    if (this.state !== "playing") return false;
    if (this.flight.deployFlares()) {
      const broke = this.radar.breakLockWithFlare(this.flight.pos);
      if (this.currentStage.id === "training" && TRAINING_LESSONS[this.lessonIndex]?.id === "sam_lock") {
        this.lessonSub.brokeLock = true;
      }
      this.updateActionButtons();
      return broke || true;
    }
    return false;
  }

  triggerDecoy() {
    if (this.state !== "playing") return false;
    if (this.currentStage.drawnDecoy) {
      return this.openDecoyMapModal();
    }
    if (this.radar.activateDecoy(this.flight.pos)) {
      this.sound.decoyChime();
      if (this.currentStage.id === "training" && TRAINING_LESSONS[this.lessonIndex]?.id === "decoy_wing") {
        this.lessonSub.usedDecoy = true;
      }
      this.updateActionButtons();
      return true;
    }
    return false;
  }

  setNvg(on) {
    this.nvgEnabled = Boolean(on);
    document.getElementById("nvg-overlay")?.classList.toggle("hidden", !this.nvgEnabled);
    document.getElementById("btn-nvg")?.classList.toggle("active", this.nvgEnabled);
    const ns = document.getElementById("nvg-state");
    if (ns) ns.textContent = this.nvgEnabled ? "ON" : "OFF";
    this.renderer.toneMappingExposure = this.nvgEnabled ? 1.85 : 1.08;
  }

  toggleGear() {
    if (this.state !== "playing") return false;
    this.flight.setGear(!this.flight.gearDown);
    this.sound.tone(this.flight.gearDown ? 320 : 480, 0.1, "triangle", 0.06);
    this.updateActionButtons();
    return this.flight.gearDown;
  }

  toggleFlaps() {
    if (this.state !== "playing") return false;
    this.flight.setFlaps(!this.flight.flapsDown);
    this.sound.tone(this.flight.flapsDown ? 390 : 520, 0.08, "sine", 0.05);
    this.updateActionButtons();
    return this.flight.flapsDown;
  }

  toggleBrake() {
    if (this.state !== "playing") return false;
    this.flight.setBraking(!this.flight.braking);
    this.sound.tone(this.flight.braking ? 240 : 340, 0.07, "square", 0.04);
    this.updateActionButtons();
    return this.flight.braking;
  }

  showTouchdownToast(td) {
    const toast = document.getElementById("touchdown-toast");
    const gEl = document.getElementById("td-grade");
    const mEl = document.getElementById("td-meta");
    if (!toast || !gEl || !mEl) return;
    gEl.textContent = `${td.grade} LANDING!`;
    gEl.style.color = td.color;
    toast.style.borderColor = td.color;
    mEl.textContent = `Sink ${td.sinkRate} m/s · Center ${td.offset}m · ${td.speed} kt · +${td.points} pts`;
    toast.classList.remove("hidden");
    setTimeout(() => toast.classList.add("hidden"), 3800);
  }

  startReturnToBase() {
    this.isRtbMode = true;
    this.lastRtbGrade = null;
    this.crashFx.reset();
    this.radar.configureForStage([]);
    this.radar.reset(false, 0);
    this.ch2.clear();
    this.runway.setApproachGuidesVisible(true);
    this.flight.setGear(false);
    this.flight.setFlaps(false);
    this.flight.setBraking(false);
    this.flight.placeAt(RUNWAY.x, 56, 1010, 0, Math.max(this.flight.fuel, 80));
    this.flight.throttle = 0.38;
    this.flight.speed = 56;
    this.checkpoint = { x: RUNWAY.x, y: 56, z: 1010, yaw: 0, clueIndex: 0, fuel: 80 };
    this.state = "playing";
    this.showOnlyScreen("hud");
    this.updateActionButtons();
    document.getElementById("radio-speaker").textContent = "KESTREL BASE · TOWER";
    document.getElementById("clue-step").textContent = "RETURN TO BASE";
    document.getElementById("radio-text").textContent = "Cleared to land Runway 36! Lower GEAR (L), set FLAPS (V), follow the PAPI lights, and BRAKE (B) to earn your +★ Landing Bonus!";
    this.showJuniperContextTip("Optional Return to Base! Lower GEAR (L) & FLAPS (V), line up with Runway 36, touch down gently, and BRAKE to a stop for a bonus ★!");
  }

  toggleNvg() {
    if (!this.currentStage.hasNvg || this.state !== "playing") return false;
    this.setNvg(!this.nvgEnabled);
    this.sound.tone(this.nvgEnabled ? 880 : 440, 0.08, "sine", 0.05);
    if (this.currentStage.id === "training" && TRAINING_LESSONS[this.lessonIndex]?.id === "night_vision" && this.nvgEnabled) {
      this.lessonSub.nvgOn = true;
    }
    return this.nvgEnabled;
  }

  triggerSupplyDrop() {
    if (!this.currentStage.hasSupplyDrop || this.state !== "playing") return false;
    const fwdVel = new THREE.Vector3(
      -Math.sin(this.flight.yaw) * this.flight.speed,
      0,
      -Math.cos(this.flight.yaw) * this.flight.speed
    );
    this.ch2.spawnSupplyCrate(this.flight.pos, fwdVel);
    this.sound.flarePop();
    if (this.currentStage.id === "training" && TRAINING_LESSONS[this.lessonIndex]?.id === "supply_drop") {
      this.lessonSub.dropped = true;
    }
    return true;
  }

  updateActionButtons() {
    const gBtn = document.getElementById("btn-gear");
    const gSt = document.getElementById("gear-state");
    if (gBtn) gBtn.classList.toggle("active", this.flight.gearDown);
    if (gSt) gSt.textContent = this.flight.gearDown ? "DOWN" : "UP";

    const flBtn = document.getElementById("btn-flaps");
    const flSt = document.getElementById("flaps-state");
    if (flBtn) flBtn.classList.toggle("active", this.flight.flapsDown);
    if (flSt) flSt.textContent = this.flight.flapsDown ? "DOWN" : "UP";

    const brBtn = document.getElementById("btn-brake");
    const brSt = document.getElementById("brake-state");
    const showBrake = this.flight.onGround || this.isRtbMode || this.currentStage.isFreeFlight || (this.currentStage.id === "training" && TRAINING_LESSONS[this.lessonIndex]?.id === "landing");
    if (brBtn) {
      brBtn.classList.toggle("hidden", !showBrake);
      brBtn.classList.toggle("active", this.flight.braking);
    }
    if (brSt) brSt.textContent = this.flight.braking ? "ON" : "OFF";

    const fc = document.getElementById("flare-count");
    const fb = document.getElementById("btn-flares");
    if (fc) fc.textContent = this.currentStage.safeMode ? "∞" : String(this.flight.flaresLeft);
    if (fb) fb.disabled = !this.currentStage.safeMode && this.flight.flaresLeft <= 0;

    const dc = document.getElementById("decoy-count");
    const db = document.getElementById("btn-decoy");
    if (dc) {
      dc.textContent = this.currentStage.safeMode
        ? "READY"
        : this.radar.decoyUsesLeft > 0
          ? `${this.radar.decoyUsesLeft} USE${this.radar.decoyUsesLeft > 1 ? "S" : ""}`
          : "USED";
    }
    if (db) db.disabled = (!this.currentStage.safeMode && this.radar.decoyUsesLeft <= 0) || this.radar.decoyTimeLeft > 0;
  }

  getCurrentTargetPos() {
    if (this.currentStage.id === "training") {
      if (this.terrain.activeRings.length > 0) {
        const nextRing = this.terrain.activeRings.find((r) => !r.passed);
        if (nextRing) return nextRing.pos.clone();
      }
      const lms = this.terrain.meta.landmarks;
      if (TRAINING_LESSONS[this.lessonIndex]?.id === "radio_clues") {
        return this.lessonSub.clueStage === 0
          ? this.terrain.toThreePos(lms.frozenLake)
          : this.terrain.smokeOrigin.clone();
      }
      return this.terrain.toThreePos(lms.frozenLake);
    }
    const clue = this.stageClues[this.clueIndex];
    if (!clue) return this.terrain.smokeOrigin.clone();
    if (clue.customPos) {
      const z = -clue.customPos.y;
      return new THREE.Vector3(clue.customPos.x, this.terrain.getHeight(clue.customPos.x, z), z);
    }
    return this.terrain.toThreePos(this.terrain.meta.landmarks[clue.key]);
  }

  beginHandoff() {
    this.state = "handoff";
    this.handoffTimer = 3.0;
    this.sound.setEngine(0.3, true);
    this.sound.successFanfare();
    this.showOnlyScreen("handoff");
    document.getElementById("juniper-panel")?.classList.add("hidden");

    const badge = document.getElementById("handoff-badge");
    const txt = document.getElementById("handoff-text");
    if (this.currentStage.id === "stage5") {
      badge.textContent = "HOLLOW CROWN CLEARED · FINAL EXTRACTION";
      txt.textContent = "Lantern 2 touching down on Hollow Crown Summit — Sparrow and the whole team are heading home!";
    } else if (this.currentStage.id === "stage2") {
      badge.textContent = "EXTRACTION COMPLETE · LANTERN 2 SAFE";
      txt.textContent = "Lantern 2 cleared Tsering Gap with Sparrow aboard! Outstanding escort flying, Kestrel 1.";
    } else {
      badge.textContent = "LZ MARKED · LANTERN 2 INBOUND";
      txt.textContent = "Sparrow located! Rescue helicopter Lantern 2 swooping in for extraction...";
    }

    const sp = this.currentStage.id === "stage2"
      ? new THREE.Vector3(this.terrain.meta.landmarks.start.x, 42, 740)
      : this.terrain.smokeOrigin.clone();
    if (this.lantern2) {
      this.lantern2.visible = true;
      if (!this.currentStage.escortHeli) {
        this.lantern2.position.set(sp.x + 120, sp.y + 68, sp.z + 150);
      }
    }
  }

  showResults() {
    this.state = "results";
    this.sound.setEngine(0, false);
    this.showOnlyScreen("results-screen");
    document.getElementById("results-grid")?.classList.remove("hidden");

    const det = this.radar.timeDetected;
    const fuel = Math.round(this.flight.fuel);
    const tSec = Math.round(this.missionTime);
    const score = Math.round(this.flight.score + fuel * 15 - det * 25 + (this.currentStage.escortHeli ? this.heliHealth * 8 : 0));

    let medal = "BRONZE";
    let summary = "Mission complete — try hugging ridge shadows and saving fuel for Silver or Gold!";
    if (det < 4.5 && fuel >= 20 && tSec <= 185) {
      medal = "GOLD";
      summary = "Ghost of the Highlands — textbook radar-shadow stealth and clean extraction!";
    } else if (det < 13.0 && fuel >= 10) {
      medal = "SILVER";
      summary = "Sharp canyon flying — minimal radar exposure and steady fuel control.";
    }

    const { isNewBest, bestMedal } = SaveStore.recordStageResult(this.currentStage.id, medal);

    const isCh1Finale = this.currentStage.id === "stage5";
    const isCh2Finale = this.currentStage.id === "stage10";
    const isFinale = isCh1Finale || isCh2Finale;
    document.getElementById("res-eyebrow").textContent = isCh2Finale
      ? "CHAPTER 2 COMPLETE · THE FROZEN FRONTIER"
      : isCh1Finale
        ? "CHAPTER 1 COMPLETE · OPERATION LANTERN LIGHT"
        : `${this.currentStage.code} COMPLETE · ${this.currentStage.title.toUpperCase()}`;
    document.getElementById("res-heading").textContent = isCh2Finale
      ? "Chapter 2 Complete — Stronghold Team Home Safe!"
      : isCh1Finale
        ? "Varuna Highlands Hero — Sparrow Home Safe!"
        : "Mission Accomplished!";

    const badge = document.getElementById("result-medal");
    badge.textContent = isCh2Finale ? `CHAPTER 2 COMPLETE ★ · ${medal}` : `${medal} MEDAL`;
    badge.className = `medal-badge ${isCh2Finale ? "ch2" : medal.toLowerCase()}`;

    document.getElementById("result-summary").textContent = isCh2Finale
      ? `BIG CELEBRATION: You mastered Night Vision, Glacier Tunnel, Supply Drops, Avalanche Escape, and 3-Trip Stronghold Extraction! ${summary}`
      : isCh1Finale
        ? `Chapter 1 Complete! Chapter 2: The Frozen Frontier (Stage 6: Night Watch) is now unlocked! ${summary}`
        : summary;

    document.getElementById("res-time").textContent = this.formatTime(tSec);
    document.getElementById("res-detected").textContent = `${det.toFixed(1)}s`;
    document.getElementById("res-fuel").textContent = `${fuel}%`;
    document.getElementById("res-score").textContent = String(Math.max(0, score));

    const nextStage = STAGES.find((s) => s.order === Math.floor(this.currentStage.order) + 1) || null;
    const rtbBtnShow = document.getElementById("btn-rtb");
    if (rtbBtnShow) {
      const canRtb = this.currentStage.id !== "training" && !this.currentStage.isFreeFlight && !this.lastRtbGrade;
      rtbBtnShow.classList.toggle("hidden", !canRtb);
    }
    const lbElShow = document.getElementById("res-landing-bonus");
    if (lbElShow) {
      if (this.lastRtbGrade) {
        lbElShow.textContent = `★ KESTREL BASE LANDING BONUS: ${this.lastRtbGrade.grade} (+${this.lastRtbGrade.points} pts · +1 ★)`;
        lbElShow.classList.remove("hidden");
      } else {
        lbElShow.classList.add("hidden");
      }
    }
    document.getElementById("res-best-note").textContent =
      (isNewBest ? `NEW BEST MEDAL SAVED: ${medal}! ` : `Best Medal: ${bestMedal}. `) +
      (nextStage ? `Unlocked: ${nextStage.code} — ${nextStage.title}!` : "All 5 Stages Complete!");

    const nextBtn = document.getElementById("btn-next-stage");
    if (nextBtn) {
      if (nextStage) {
        nextBtn.textContent = `Next: ${nextStage.title}`;
        nextBtn.classList.remove("hidden");
      } else {
        nextBtn.classList.add("hidden");
      }
    }
  }

  formatTime(sec) {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  updateEscortHeli(dt) {
    if (!this.currentStage.escortHeli || !this.lantern2) return;
    // Record Kestrel 1 breadcrumb trail every 24m
    const lastPt = this.heliTrail[this.heliTrail.length - 1];
    if (!lastPt || lastPt.distanceTo(this.flight.pos) > 24) {
      this.heliTrail.push(this.flight.pos.clone());
      if (this.heliTrail.length > 60) this.heliTrail.shift();
    }

    // Follow trail smoothly
    const target = this.heliTrail[0] || this.flight.pos;
    const distToJet = this.lantern2.position.distanceTo(this.flight.pos);
    const heliSpeed = distToJet > 140 ? 78 : 54;
    const toTarget = new THREE.Vector3().subVectors(target, this.lantern2.position);
    const dist = toTarget.length();
    if (dist < 20 && this.heliTrail.length > 1) {
      this.heliTrail.shift();
    } else if (dist > 2) {
      toTarget.divideScalar(dist);
      this.lantern2.position.addScaledVector(toTarget, Math.min(dist, heliSpeed * dt));
      const minH = Math.max(this.terrain.getHeight(this.lantern2.position.x, this.lantern2.position.z), this.terrain.waterLevel) + 18;
      if (this.lantern2.position.y < minH) this.lantern2.position.y = minH;
      this.lantern2.lookAt(target.x, this.lantern2.position.y, target.z);
    }
    if (this.lanternRotor) this.lanternRotor.rotation.y += dt * 24;

    // Check if Lantern 2 is exposed to active radar beam
    this.heliExposedNow = this.radar.isPointExposed(this.lantern2.position);
    if (this.heliExposedNow) {
      this.heliHealth = Math.max(0, this.heliHealth - dt * 18);
      if (this.heliHealth <= 0) {
        this.triggerCheckpointRetry("Lantern 2 Radar Damage", false);
      }
    }
  }

  updateHUD(radarState) {
    document.getElementById("hud-agl").textContent = `${Math.max(0, Math.round(this.flight.agl))}m`;
    document.getElementById("hud-spd").textContent = String(Math.round(this.flight.speed));
    const fuelPct = Math.round(this.flight.fuel);
    document.getElementById("hud-fuel-pct").textContent = `${fuelPct}%`;
    document.getElementById("hud-fuel-bar").style.width = `${fuelPct}%`;

    const multEl = document.getElementById("hud-mult");
    multEl.textContent = `${this.flight.lowAltMult.toFixed(1)}x`;
    multEl.parentElement?.classList.toggle("boosted", this.flight.lowAltMult > 1.35);

    document.getElementById("hud-score").textContent = String(Math.round(this.flight.score));
    document.getElementById("hud-time").textContent = this.formatTime(this.missionTime);

    if (this.currentStage.escortHeli) {
      const hp = Math.round(this.heliHealth);
      document.getElementById("hud-heli-pct").textContent = `${hp}%`;
      document.getElementById("hud-heli-bar").style.width = `${hp}%`;
      document.getElementById("heli-health-chip")?.classList.toggle("danger", this.heliExposedNow);
      document.getElementById("heli-warn-banner")?.classList.toggle("hidden", !this.heliExposedNow);
    }

    if (this.currentStage.avalancheEscape) {
      document.getElementById("hud-aval-time").textContent = `${Math.ceil(this.avalancheTimeLeft)}s`;
      document.getElementById("hud-aval-dist").textContent = `${Math.max(0, this.avalancheDist)}m`;
    }
    if (this.currentStage.id === "stage8") {
      document.getElementById("hud-drops").textContent = `${this.dropsCompleted}/3`;
      document.getElementById("hud-wind").textContent = this.windX >= 0 ? `WIND → ${Math.round(this.windX)}` : `WIND ← ${Math.round(-this.windX)}`;
    }
    if (this.currentStage.threeTripRescue) {
      document.getElementById("hud-rescued").textContent = `${this.rescuedCount}/3`;
    }
    if (this.currentStage.storm) {
      const vp = Math.round(this.visibilityPct);
      document.getElementById("hud-vis-pct").textContent = `${vp}%`;
      document.getElementById("hud-vis-bar").style.width = `${vp}%`;
    }

    const pill = document.getElementById("stealth-pill");
    const status = document.getElementById("stealth-status");
    document.getElementById("detect-bar").style.width = `${Math.round(radarState.detection)}%`;
    pill.classList.remove("shadow", "exposed", "decoy");
    if (radarState.decoyActive) {
      pill.classList.add("decoy");
      status.textContent = "RADARS DISTRACTED";
    } else if (radarState.exposed) {
      pill.classList.add("exposed");
      status.textContent = "RADAR TRACKING";
    } else {
      pill.classList.add("shadow");
      status.textContent = this.currentStage.storm ? "STORM SHADOW" : "RADAR SHADOW";
    }

    const decoyBanner = document.getElementById("decoy-banner");
    decoyBanner.classList.toggle("hidden", !radarState.decoyActive);
    document.getElementById("decoy-timer").textContent = String(Math.ceil(this.radar.decoyTimeLeft));

    document.getElementById("sam-banner")?.classList.toggle("hidden", !radarState.samLocked);
    document.getElementById("terrain-banner")?.classList.toggle("hidden", this.flight.agl >= 22);

    const hintBox = document.getElementById("hint-compass");
    if (hintBox && this.currentStage.id !== "training") {
      if (this.clueTimer > 25) {
        hintBox.classList.remove("hidden");
        const target = this.getCurrentTargetPos();
        const dx = target.x - this.flight.pos.x;
        const dz = target.z - this.flight.pos.z;
        const targetYaw = Math.atan2(-dx, -dz);
        let rel = targetYaw - this.flight.yaw;
        while (rel > Math.PI) rel -= Math.PI * 2;
        while (rel < -Math.PI) rel += Math.PI * 2;
        document.getElementById("hint-arrow").style.transform = `rotate(${(-rel * 180) / Math.PI}deg)`;
      } else {
        hintBox.classList.add("hidden");
      }
    }
  }

  onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  loop(now) {
    requestAnimationFrame((t) => this.loop(t));
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    this.fpsFrames++;
    if (now - this.fpsLast >= 500) {
      this.currentFps = Math.round((this.fpsFrames * 1000) / (now - this.fpsLast));
      this.fpsFrames = 0;
      this.fpsLast = now;
    }

    this.step(dt);
    this.renderer.render(this.scene, this.camera);
  }

  step(dt) {
    this.elapsed += dt;
    this.terrain.update(dt, this.elapsed, this.camera.position, this.sun);

    if (this.state === "title") {
      const t = this.elapsed * 0.22;
      this.camera.position.set(
        this.flight.pos.x + Math.sin(t) * 55,
        this.flight.pos.y + 18 + Math.cos(t * 0.7) * 6,
        this.flight.pos.z + 65 + Math.cos(t) * 20
      );
      this.camera.lookAt(this.flight.pos.x, this.flight.pos.y - 4, this.flight.pos.z - 80);
      this.radar.update(dt, this.elapsed, new THREE.Vector3(9999, 9999, 9999));
    } else if (this.state === "playing") {
      this.missionTime += dt;
      this.clueTimer += dt;

      if (this.juniperTipTimer > 0 && this.currentStage.id !== "training") {
        this.juniperTipTimer -= dt;
        if (this.juniperTipTimer <= 0) {
          document.getElementById("juniper-panel")?.classList.add("hidden");
        }
      }

      // Stage 4 storm gusts & visibility meter
      if (this.currentStage.storm) {
        const gustWave = Math.sin(this.elapsed * 0.65) * Math.cos(this.elapsed * 0.27);
        this.windX = gustWave * 14;
        const baseVis = 42 + Math.sin(this.elapsed * 0.4) * 18 + this.terrain.lightningFlash * 35;
        this.visibilityPct = THREE.MathUtils.clamp(baseVis, 22, 95);
        this.scene.fog.density = 0.0021 - (this.visibilityPct / 100) * 0.0008;
      } else if (this.currentStage.supplyWind) {
        this.windX = Math.sin(this.elapsed * 0.35) * 11 + 5;
        this.visibilityPct = 100;
      } else {
        this.windX = 0;
        this.visibilityPct = 100;
      }

      // Stage 10 dusk-to-night gradual darkening
      if (this.currentStage.duskToNight && this.sun) {
        const nightFrac = Math.min(1, this.missionTime / 55);
        this.sun.intensity = THREE.MathUtils.lerp(2.0, 0.72, nightFrac);
        if (this.hemi) this.hemi.intensity = THREE.MathUtils.lerp(0.85, 0.45, nightFrac);
      }

      // Stage 7 Glacier Run emphasized low-alt bonus (up to 4.0x!)
      if (this.currentStage.glacierBonus && this.flight.agl < 68) {
        const gMult = 1.0 + ((68 - this.flight.agl) / 68) * 3.0;
        this.flight.lowAltMult = Math.max(this.flight.lowAltMult, gMult);
      }

      const isL12 = this.currentStage.id === "training" && TRAINING_LESSONS[this.lessonIndex]?.id === "landing";
      this.papiState = this.runway.update(dt, this.elapsed, this.flight.pos, this.windX);
      this.flight.update(
        dt,
        this.camera,
        (reason) => this.triggerCheckpointRetry(reason, true),
        () => this.triggerCheckpointRetry("Fuel Depleted", false),
        this.windX,
        {
          runway: this.runway,
          allowSafeLanding: isL12,
          onSafeReset: (tip) => {
            const txt = document.getElementById("juniper-text");
            if (txt) txt.textContent = tip;
            this.sound.speak(tip);
            this.flight.placeAt(RUNWAY.x, 56, 1010, 0, 100);
            this.flight.throttle = 0.36;
            this.flight.speed = 54;
          },
          onTouchdown: (td) => {
            this.showTouchdownToast(td);
            this.updateActionButtons();
            if (isL12) {
              this.lessonSub.landed = true;
              const txt = document.getElementById("juniper-text");
              if (txt) txt.textContent = `${td.grade} touchdown! Now tap BRAKE (B) or pull throttle to 0% to roll to a full stop!`;
            }
          },
          onFullStop: (td) => {
            if (isL12) {
              this.lessonSub.stopped = true;
            } else if (this.isRtbMode) {
              this.isRtbMode = false;
              this.lastRtbGrade = td;
              this.runway.setApproachGuidesVisible(false);
              SaveStore.recordLandingBonus(this.currentStage.id, td.grade);
              this.sound.successFanfare();
              this.showResults();
            }
          },
        }
      );
      this.crashFx.updateWingtipVapor(dt, this.flight, this.resolvedQuality);

      if (this.state === "playing") {
        const rState = this.radar.update(dt, this.elapsed, this.flight.pos, () => {
          this.triggerCheckpointRetry("SAM Interceptor Hit");
        });
        if (rState.exposed || rState.samLocked) {
          this.sound.radarPing(rState.detection / 100, rState.samLocked);
        }

        if (this.currentStage.escortHeli) {
          this.updateEscortHeli(dt);
        }

        // Chapter 2 mechanics update (Searchlights, Ice Tunnel/Spires, Supply Crates, Avalanche)
        const c2 = this.ch2.update(dt, this.elapsed, this.flight.pos, this.windX, this.dropsCompleted);
        if (c2.searchlightExposed) {
          this.radar.detection = Math.min(100, this.radar.detection + dt * 36);
          this.radar.timeDetected += dt;
          rState.exposed = true;
          rState.detection = this.radar.detection;
        }
        if (c2.tunnelCrash) this.triggerCheckpointRetry("Ice Tunnel Wall Impact");
        if (c2.spireCrash) this.triggerCheckpointRetry("Ice Spire Impact");
        if (c2.avalancheCaught) this.triggerCheckpointRetry("Overtaken by Avalanche", false);
        this.avalancheTimeLeft = c2.avalancheTimeLeft;
        this.avalancheDist = c2.avalancheDist;

        for (const ev of c2.crateEvents) {
          const toast = document.getElementById("drop-toast");
          if (toast) {
            toast.textContent = ev.hit ? `${ev.tier}! (${ev.dist}m) +${ev.points}` : `WIDE DROP (${ev.dist}m) — TRY AGAIN`;
            toast.classList.remove("hidden");
            setTimeout(() => toast.classList.add("hidden"), 2200);
          }
          if (ev.hit && this.currentStage.id === "stage8") {
            this.dropsCompleted = this.ch2.dropZones.filter((z) => z.completed).length;
            this.dropScoreBonus += ev.points;
            this.flight.score += ev.points;
            this.sound.checkpointChime();
            if (this.dropsCompleted >= this.ch2.dropZones.length) {
              this.beginHandoff();
            } else if (this.clueIndex < this.stageClues.length - 1) {
              this.setClue(this.dropsCompleted);
              this.saveCheckpoint(this.dropsCompleted);
            }
          }
        }

        if (this.currentStage.id === "training") {
          this.updateTraining(dt, rState);
        } else if (this.state === "playing" && !this.isRtbMode && !this.currentStage.isFreeFlight) {
          const target = this.getCurrentTargetPos();
          const horizDist = Math.hypot(this.flight.pos.x - target.x, this.flight.pos.z - target.z);
          const clue = this.stageClues[this.clueIndex];
          if (clue && !clue.isDropZone && horizDist < clue.radius) {
            if (clue.tripDone) this.rescuedCount = clue.tripDone;
            if (this.clueIndex < this.stageClues.length - 1) {
              const nextIdx = this.clueIndex + 1;
              this.setClue(nextIdx);
              if (this.stageClues[nextIdx].checkpoint) {
                this.saveCheckpoint(nextIdx);
              } else {
                this.sound.checkpointChime();
              }
            } else {
              this.beginHandoff();
            }
          }
        }

        this.updateHUD(rState);
      }
    } else if (this.state === "crashing") {
      const done = this.crashFx.update(dt, this.terrain, this.camera);
      if (done) {
        this.state = "retrying";
        this.retryTimer = 1.35;
        const rt = document.getElementById("retry-title");
        if (rt) rt.textContent = "Kestrel 1 down – pilot safe!";
        document.getElementById("retry-reason").textContent = `${this.pendingCrashReason} · Returning to last checkpoint...`;
        document.getElementById("retry-banner")?.classList.remove("hidden");
      }
    } else if (this.state === "retrying") {
      this.retryTimer -= dt;
      if (this.retryTimer <= 0) this.restoreCheckpoint();
    } else if (this.state === "handoff") {
      this.handoffTimer -= dt;
      const sp = this.currentStage.id === "stage2"
        ? new THREE.Vector3(this.terrain.meta.landmarks.start.x, 42, 740)
        : this.terrain.smokeOrigin.clone();
      if (this.lantern2) {
        const hoverPos = new THREE.Vector3(sp.x + 12, sp.y + 18, sp.z + 10);
        this.lantern2.position.lerp(hoverPos, Math.min(1, dt * 1.4));
        this.lantern2.lookAt(sp.x, sp.y + 14, sp.z);
        if (this.lanternRotor) this.lanternRotor.rotation.y += dt * 24;
      }
      this.flight.pos.x += Math.cos(this.elapsed * 0.9) * 35 * dt;
      this.flight.pos.z -= 28 * dt;
      this.flight.pos.y += 6 * dt;
      this.flight.root.position.copy(this.flight.pos);
      this.flight.root.rotation.set(0.08, this.flight.yaw - 0.3, 0.45, "YXZ");

      const hCamX = sp.x + 64, hCamZ = sp.z + 78;
      const hCamY = Math.max(sp.y + 36, this.terrain.getHeight(hCamX, hCamZ) + 22);
      this.camera.position.lerp(new THREE.Vector3(hCamX, hCamY, hCamZ), Math.min(1, dt * 2.5));
      this.camera.lookAt(sp.x + 5, sp.y + 16, sp.z);

      if (this.handoffTimer <= 0) {
        this.showResults();
      }
    }

  }
}

const game = new LanternLightGame();
game.init().catch((err) => console.error("Init error:", err));
