import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { VarunaTerrain } from "./terrain.js";
import { RadarSystem } from "./radar.js";
import { FlightController } from "./flight.js";
import { SoundEngine } from "./audio.js";

const BEST_MEDAL_KEY = "lantern_light_best_medal_s1";
const MEDAL_RANK = { NONE: 0, BRONZE: 1, SILVER: 2, GOLD: 3 };

const CLUES = [
  {
    key: "frozenLake",
    radius: 115,
    checkpoint: false,
    text: "Kestrel 1, this is Sparrow. My beacon's dead. Follow the glacial river north to the frozen lake — stay low in the ridge shadows!",
  },
  {
    key: "twinPeaks",
    radius: 115,
    checkpoint: true,
    text: "Copy, I heard your turbines! Push north between the twin snow peaks — watch Ashfall radar sweeping the walls.",
  },
  {
    key: "ropeBridge",
    radius: 105,
    checkpoint: true,
    text: "You're close! Look for the broken rope bridge hanging across Ironveil Gorge. Stay under the radar beams!",
  },
  {
    key: "sparrowSite",
    radius: 90,
    checkpoint: false,
    text: "I see your wings! Popping orange smoke on the western snow ledge below Hollow Crown Peak — fly over my flare to mark the LZ!",
  },
];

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

    // Low golden Himalayan sun + cool alpine bounce light
    this.hemi = new THREE.HemisphereLight(0xa8ccf0, 0x455466, 0.95);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffdfb0, 2.35);
    this.sun.position.set(-520, 260, -820);
    this.scene.add(this.sun);

    this.sound = new SoundEngine();
    this.terrain = new VarunaTerrain(this.scene);
    this.radar = new RadarSystem(this.scene, this.terrain);
    this.flight = new FlightController(this.scene, this.terrain, this.sound);

    this.lantern2 = null;
    this.lanternRotor = null;

    // Game state
    this.state = "loading"; // title | playing | paused | handoff | results | retrying
    this.qualitySetting = "auto";
    this.resolvedQuality = "high";
    this.clueIndex = 0;
    this.clueTimer = 0;
    this.missionTime = 0;
    this.handoffTimer = 0;
    this.retryTimer = 0;
    this.checkpoint = { x: 0, y: 105, z: 860, yaw: 0, clueIndex: 0, fuel: 100 };

    // FPS tracking
    this.fpsFrames = 0;
    this.fpsLast = performance.now();
    this.currentFps = 0;

    this.lastTime = performance.now();
    this.elapsed = 0;

    this.bindUI();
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
    this.radar.build(samScene);

    // Setup Lantern 2 rescue helicopter (hidden until handoff)
    this.lantern2 = heliScene;
    this.lantern2.scale.setScalar(1.35);
    this.lantern2.visible = false;
    this.lantern2.traverse((o) => {
      if (o.name.includes("RotorHub")) this.lanternRotor = o;
    });
    this.scene.add(this.lantern2);

    this.resetStage(true);
    this.state = "title";
    this.refreshBestMedalUI();

    // Expose hook for automated testing & autopilot verification
    window.__LANTERN_GAME__ = this;
    requestAnimationFrame((t) => this.loop(t));
  }

  refreshBestMedalUI() {
    const best = localStorage.getItem(BEST_MEDAL_KEY);
    const banner = document.getElementById("best-medal-banner");
    if (best && banner) {
      banner.textContent = `BEST STAGE 1 MEDAL: ${best}`;
      banner.classList.remove("hidden");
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
      if (btn) btn.textContent = ok ? "Tilt Steering Enabled ✓" : "Tilt Unavailable (Using Stick)";
    };
    document.getElementById("btn-tilt-perm")?.addEventListener("click", (e) => handleTiltPerm(e.currentTarget));
    document.getElementById("btn-pause-tilt-perm")?.addEventListener("click", (e) => handleTiltPerm(e.currentTarget));
    document.getElementById("pause-tilt")?.addEventListener("change", (e) => {
      this.flight.tiltEnabled = e.target.checked;
    });

    document.getElementById("btn-launch")?.addEventListener("click", () => this.startMission());
    document.getElementById("btn-pause")?.addEventListener("click", () => this.setPaused(true));
    document.getElementById("btn-resume")?.addEventListener("click", () => this.setPaused(false));
    document.getElementById("btn-retry-cp")?.addEventListener("click", () => {
      this.setPaused(false);
      this.restoreCheckpoint();
    });
    document.getElementById("btn-restart-full")?.addEventListener("click", () => {
      this.setPaused(false);
      this.startMission();
    });
    document.getElementById("btn-play-again")?.addEventListener("click", () => this.startMission());
    document.getElementById("btn-back-title")?.addEventListener("click", () => {
      this.state = "title";
      this.showOnlyScreen("title-screen");
      this.sound.setEngine(0, false);
    });

    document.getElementById("btn-flares")?.addEventListener("click", () => this.triggerFlares());
    document.getElementById("btn-decoy")?.addEventListener("click", () => this.triggerDecoy());

    window.addEventListener("keydown", (e) => {
      if (this.state === "playing") {
        if (e.code === "KeyF") this.triggerFlares();
        if (e.code === "KeyX") this.triggerDecoy();
        if (e.code === "KeyP" || e.code === "Escape") this.setPaused(true);
      } else if (this.state === "paused") {
        if (e.code === "KeyP" || e.code === "Escape") this.setPaused(false);
      }
    });
  }

  showOnlyScreen(id) {
    for (const sid of ["title-screen", "pause-screen", "results-screen"]) {
      document.getElementById(sid)?.classList.toggle("hidden", sid !== id);
    }
    document.getElementById("hud")?.classList.toggle("hidden", id !== "hud");
    document.getElementById("handoff-banner")?.classList.toggle("hidden", id !== "handoff");
  }

  resetStage(forTitle = false) {
    const start = this.terrain.meta.landmarks.start;
    const sx = start.x;
    const sz = -start.y;
    const sy = Math.max(this.terrain.getHeight(sx, sz), this.terrain.waterLevel) + 75;

    this.checkpoint = { x: sx, y: sy, z: sz, yaw: 0, clueIndex: 0, fuel: 100 };
    this.clueIndex = 0;
    this.clueTimer = 0;
    this.missionTime = 0;
    this.flight.flaresLeft = 4;
    this.flight.score = 0;
    this.flight.placeAt(sx, sy, sz, 0, 100);
    this.radar.reset(false);
    if (this.lantern2) this.lantern2.visible = false;

    if (!forTitle) {
      this.setClue(0);
    }
  }

  startMission() {
    this.sound.unlock();
    this.resetStage(false);
    this.state = "playing";
    this.showOnlyScreen("hud");
    this.updateActionButtons();
  }

  setPaused(paused) {
    if (paused && this.state === "playing") {
      this.state = "paused";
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
    const clue = CLUES[idx];
    const rText = document.getElementById("radio-text");
    const cStep = document.getElementById("clue-step");
    if (rText) rText.textContent = clue.text;
    if (cStep) cStep.textContent = `CLUE ${idx + 1}/${CLUES.length}`;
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
      fuel: Math.max(this.flight.fuel, 45),
    };
    this.sound.checkpointChime();
    const toast = document.getElementById("checkpoint-toast");
    if (toast) {
      toast.classList.remove("hidden");
      setTimeout(() => toast.classList.add("hidden"), 2400);
    }
  }

  triggerCheckpointRetry(reason) {
    if (this.state !== "playing") return;
    this.state = "retrying";
    this.retryTimer = 1.45;
    this.sound.setEngine(0, false);
    this.sound.tone(180, 0.25, "sawtooth", 0.08);
    const rr = document.getElementById("retry-reason");
    if (rr) rr.textContent = reason;
    document.getElementById("retry-banner")?.classList.remove("hidden");
  }

  restoreCheckpoint() {
    document.getElementById("retry-banner")?.classList.add("hidden");
    const cp = this.checkpoint;
    this.flight.placeAt(cp.x, cp.y, cp.z, cp.yaw, Math.max(cp.fuel, 45));
    this.flight.flaresLeft = Math.max(this.flight.flaresLeft, 2);
    this.radar.reset(true);
    this.setClue(cp.clueIndex);
    this.state = "playing";
    this.updateActionButtons();
  }

  triggerFlares() {
    if (this.state !== "playing") return false;
    if (this.flight.deployFlares()) {
      this.radar.breakLockWithFlare();
      this.updateActionButtons();
      return true;
    }
    return false;
  }

  triggerDecoy() {
    if (this.state !== "playing") return false;
    if (this.radar.activateDecoy(this.flight.pos)) {
      this.sound.decoyChime();
      this.updateActionButtons();
      return true;
    }
    return false;
  }

  updateActionButtons() {
    const fc = document.getElementById("flare-count");
    const fb = document.getElementById("btn-flares");
    if (fc) fc.textContent = String(this.flight.flaresLeft);
    if (fb) fb.disabled = this.flight.flaresLeft <= 0;

    const dc = document.getElementById("decoy-count");
    const db = document.getElementById("btn-decoy");
    if (dc) dc.textContent = this.radar.decoyUsesLeft > 0 ? `${this.radar.decoyUsesLeft} USE` : "USED";
    if (db) db.disabled = this.radar.decoyUsesLeft <= 0 || this.radar.decoyTimeLeft > 0;
  }

  beginHandoff() {
    this.state = "handoff";
    this.handoffTimer = 3.2;
    this.sound.setEngine(0.3, true);
    this.sound.successFanfare();
    this.showOnlyScreen("handoff");

    const sp = this.terrain.toThreePos(this.terrain.meta.landmarks.sparrowSite);
    if (this.lantern2) {
      this.lantern2.visible = true;
      this.lantern2.position.set(sp.x + 150, sp.y + 75, sp.z + 180);
    }
    this.sound.speak("Lantern 2 on approach — extraction underway! Great flying, Kestrel 1!");
  }

  showResults() {
    this.state = "results";
    this.sound.setEngine(0, false);
    this.showOnlyScreen("results-screen");

    const det = this.radar.timeDetected;
    const fuel = Math.round(this.flight.fuel);
    const tSec = Math.round(this.missionTime);
    const score = Math.round(this.flight.score + fuel * 15 - det * 25);

    let medal = "BRONZE";
    let summary = "Sparrow is safe — try hugging ridge shadows and saving fuel for Silver or Gold!";
    if (det < 4.0 && fuel >= 22 && tSec <= 145) {
      medal = "GOLD";
      summary = "Ghost of the Highlands — textbook radar-shadow stealth and clean extraction!";
    } else if (det < 12.0 && fuel >= 10) {
      medal = "SILVER";
      summary = "Sharp canyon flying — Sparrow extracted with minimal radar exposure.";
    }

    const prevBest = localStorage.getItem(BEST_MEDAL_KEY) || "NONE";
    let bestNote = `Best Medal on Record: ${prevBest === "NONE" ? medal : prevBest}`;
    if (MEDAL_RANK[medal] > MEDAL_RANK[prevBest]) {
      localStorage.setItem(BEST_MEDAL_KEY, medal);
      bestNote = `NEW BEST MEDAL SAVED: ${medal}!`;
    }
    this.refreshBestMedalUI();

    const badge = document.getElementById("result-medal");
    if (badge) {
      badge.textContent = `${medal} MEDAL`;
      badge.className = `medal-badge ${medal.toLowerCase()}`;
    }
    document.getElementById("result-summary").textContent = summary;
    document.getElementById("res-time").textContent = this.formatTime(tSec);
    document.getElementById("res-detected").textContent = `${det.toFixed(1)}s`;
    document.getElementById("res-fuel").textContent = `${fuel}%`;
    document.getElementById("res-score").textContent = String(Math.max(0, score));
    document.getElementById("res-best-note").textContent = bestNote;
  }

  formatTime(sec) {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  getCurrentTargetPos() {
    const clue = CLUES[this.clueIndex];
    return this.terrain.toThreePos(this.terrain.meta.landmarks[clue.key]);
  }

  updateHUD(radarState) {
    document.getElementById("hud-agl").textContent = `${Math.max(0, Math.round(this.flight.agl))}m`;
    document.getElementById("hud-spd").textContent = String(Math.round(this.flight.speed));
    const fuelPct = Math.round(this.flight.fuel);
    document.getElementById("hud-fuel-pct").textContent = `${fuelPct}%`;
    const fb = document.getElementById("hud-fuel-bar");
    if (fb) fb.style.width = `${fuelPct}%`;

    const multEl = document.getElementById("hud-mult");
    if (multEl) {
      multEl.textContent = `${this.flight.lowAltMult.toFixed(1)}x`;
      multEl.parentElement?.classList.toggle("boosted", this.flight.lowAltMult > 1.35);
    }

    document.getElementById("hud-score").textContent = String(Math.round(this.flight.score));
    document.getElementById("hud-time").textContent = this.formatTime(this.missionTime);

    // Radar stealth pill
    const pill = document.getElementById("stealth-pill");
    const status = document.getElementById("stealth-status");
    const bar = document.getElementById("detect-bar");
    if (bar) bar.style.width = `${Math.round(radarState.detection)}%`;
    if (pill && status) {
      pill.classList.remove("shadow", "exposed", "decoy");
      if (radarState.decoyActive) {
        pill.classList.add("decoy");
        status.textContent = "RADARS DISTRACTED";
      } else if (radarState.exposed) {
        pill.classList.add("exposed");
        status.textContent = "RADAR TRACKING";
      } else {
        pill.classList.add("shadow");
        status.textContent = "RADAR SHADOW";
      }
    }

    const decoyBanner = document.getElementById("decoy-banner");
    if (decoyBanner) {
      decoyBanner.classList.toggle("hidden", !radarState.decoyActive);
      const dtEl = document.getElementById("decoy-timer");
      if (dtEl) dtEl.textContent = String(Math.ceil(this.radar.decoyTimeLeft));
    }

    document.getElementById("sam-banner")?.classList.toggle("hidden", !radarState.samLocked);
    document.getElementById("terrain-banner")?.classList.toggle("hidden", this.flight.agl >= 20);

    // Subtle bearing hint after 25s timeout on a clue
    const hintBox = document.getElementById("hint-compass");
    if (hintBox) {
      if (this.clueTimer > 25) {
        hintBox.classList.remove("hidden");
        const target = this.getCurrentTargetPos();
        const dx = target.x - this.flight.pos.x;
        const dz = target.z - this.flight.pos.z;
        const targetYaw = Math.atan2(-dx, -dz);
        let rel = targetYaw - this.flight.yaw;
        while (rel > Math.PI) rel -= Math.PI * 2;
        while (rel < -Math.PI) rel += Math.PI * 2;
        const arrow = document.getElementById("hint-arrow");
        if (arrow) arrow.style.transform = `rotate(${(-rel * 180) / Math.PI}deg)`;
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
    this.elapsed += dt;

    // Track FPS
    this.fpsFrames++;
    if (now - this.fpsLast >= 500) {
      this.currentFps = Math.round((this.fpsFrames * 1000) / (now - this.fpsLast));
      this.fpsFrames = 0;
      this.fpsLast = now;
    }

    this.terrain.update(dt, this.elapsed);

    if (this.state === "title") {
      // Scenic camera flyover of Tsering Gap & Kestrel 1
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

      this.flight.update(
        dt,
        this.camera,
        (reason) => this.triggerCheckpointRetry(reason),
        () => this.triggerCheckpointRetry("Fuel Depleted")
      );

      if (this.state === "playing") {
        const rState = this.radar.update(dt, this.elapsed, this.flight.pos, () => {
          this.triggerCheckpointRetry("SAM Interceptor Hit");
        });
        if (rState.exposed || rState.samLocked) {
          this.sound.radarPing(rState.detection / 100, rState.samLocked);
        }

        // Check landmark clue progression
        const target = this.getCurrentTargetPos();
        const horizDist = Math.hypot(this.flight.pos.x - target.x, this.flight.pos.z - target.z);
        const clue = CLUES[this.clueIndex];
        if (horizDist < clue.radius) {
          if (this.clueIndex < CLUES.length - 1) {
            const nextIdx = this.clueIndex + 1;
            this.setClue(nextIdx);
            if (CLUES[nextIdx].checkpoint) {
              this.saveCheckpoint(nextIdx);
            } else {
              this.sound.checkpointChime();
            }
          } else {
            this.beginHandoff();
          }
        }

        this.updateHUD(rState);
      }
    } else if (this.state === "retrying") {
      this.retryTimer -= dt;
      if (this.retryTimer <= 0) {
        this.restoreCheckpoint();
      }
    } else if (this.state === "handoff") {
      this.handoffTimer -= dt;
      const sp = this.terrain.toThreePos(this.terrain.meta.landmarks.sparrowSite);
      // Lantern 2 swoops in and hovers above Sparrow's smoke!
      if (this.lantern2) {
        const hoverPos = new THREE.Vector3(sp.x + 12, sp.y + 18, sp.z + 10);
        this.lantern2.position.lerp(hoverPos, Math.min(1, dt * 1.4));
        this.lantern2.lookAt(sp.x, sp.y + 14, sp.z);
        if (this.lanternRotor) this.lanternRotor.rotation.y += dt * 24;
      }
      // Kestrel 1 banks overhead
      this.flight.pos.x += Math.cos(this.elapsed * 0.9) * 35 * dt;
      this.flight.pos.z -= 28 * dt;
      this.flight.pos.y += 6 * dt;
      this.flight.root.position.copy(this.flight.pos);
      this.flight.root.rotation.set(0.08, this.flight.yaw - 0.3, 0.45, "YXZ");

      // Camera frames Lantern 2 arriving over Sparrow's orange smoke
      const hCamX = sp.x + 64, hCamZ = sp.z + 78; const hCamY = Math.max(sp.y + 36, this.terrain.getHeight(hCamX, hCamZ) + 22); this.camera.position.lerp(new THREE.Vector3(hCamX, hCamY, hCamZ), Math.min(1, dt * 2.5));
      this.camera.lookAt(sp.x + 5, sp.y + 16, sp.z);

      if (this.handoffTimer <= 0) {
        this.showResults();
      }
    }

    this.renderer.render(this.scene, this.camera);
  }
}

const game = new LanternLightGame();
game.init().catch((err) => console.error("Init error:", err));
