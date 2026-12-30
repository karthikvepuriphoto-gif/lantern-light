import * as THREE from "three";

export class FlightController {
  constructor(scene, terrain, sound) {
    this.scene = scene;
    this.terrain = terrain;
    this.sound = sound;

    this.root = new THREE.Group();
    this.modelWrap = new THREE.Group();
    this.root.add(this.modelWrap);
    this.scene.add(this.root);

    this.afterburners = [];
    this.flares = [];

    // Flight state
    this.pos = new THREE.Vector3();
    this.yaw = 0;       // 0 = facing -Z (North)
    this.pitch = 0;     // + = nose up
    this.roll = 0;      // visual bank
    this.throttle = 0.52;
    this.speed = 68;
    this.agl = 80;
    this.fuel = 100;
    this.flaresLeft = 4;
    this.lowAltMult = 1.0;
    this.score = 0;

    // Input state
    this.keys = {};
    this.stickX = 0;
    this.stickY = 0;
    this.tiltEnabled = false;
    this.tiltX = 0;
    this.tiltY = 0;
    this.tiltZeroBeta = null;
    this.tiltZeroGamma = null;
    this.sensitivity = 1.0;
    this.autopilotInput = null; // Optional scripted input for verification

    // Chase camera smoothing
    this.camPos = new THREE.Vector3();
    this.camLook = new THREE.Vector3();

    this.setupInputs();
  }

  attachModel(jetGltf) {
    jetGltf.scale.setScalar(1.18);
    this.modelWrap.add(jetGltf);
    jetGltf.traverse((o) => {
      if (o.isMesh && o.name.includes("Afterburner")) {
        this.afterburners.push(o);
      }
    });
  }

  placeAt(x, y, z, yaw = 0, resetFuel = 100) {
    this.pos.set(x, y, z);
    this.yaw = yaw;
    this.pitch = 0;
    this.roll = 0;
    this.throttle = 0.52;
    this.speed = 68;
    this.fuel = resetFuel;
    this.root.position.copy(this.pos);
    this.root.rotation.set(0, this.yaw, 0, "YXZ");
    const back = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    this.camPos.copy(this.pos).addScaledVector(back, 19).add(new THREE.Vector3(0, 5.5, 0));
    this.camLook.copy(this.pos).addScaledVector(back, -40);
  }

  setupInputs() {
    window.addEventListener("keydown", (e) => {
      this.keys[e.code] = true;
    });
    window.addEventListener("keyup", (e) => {
      this.keys[e.code] = false;
    });

    // Virtual stick
    const zone = document.getElementById("stick-zone");
    const knob = document.getElementById("stick-knob");
    if (zone && knob) {
      let activeId = null;
      let cx = 0, cy = 0;
      const maxR = 34;

      const updateStick = (clientX, clientY) => {
        const dx = clientX - cx;
        const dy = clientY - cy;
        const dist = Math.hypot(dx, dy);
        const clamped = Math.min(dist, maxR);
        const ang = Math.atan2(dy, dx);
        const ox = Math.cos(ang) * clamped;
        const oy = Math.sin(ang) * clamped;
        knob.style.transform = `translate(${ox}px, ${oy}px)`;
        this.stickX = ox / maxR;
        this.stickY = -oy / maxR; // Up = climb
      };

      const resetStick = () => {
        activeId = null;
        this.stickX = 0;
        this.stickY = 0;
        knob.style.transform = "translate(0px, 0px)";
      };

      zone.addEventListener("pointerdown", (e) => {
        activeId = e.pointerId;
        const rect = zone.getBoundingClientRect();
        cx = rect.left + rect.width / 2;
        cy = rect.top + rect.height / 2;
        zone.setPointerCapture(e.pointerId);
        updateStick(e.clientX, e.clientY);
      });
      zone.addEventListener("pointermove", (e) => {
        if (e.pointerId === activeId) updateStick(e.clientX, e.clientY);
      });
      zone.addEventListener("pointerup", (e) => {
        if (e.pointerId === activeId) resetStick();
      });
      zone.addEventListener("pointercancel", resetStick);
    }

    // Throttle slider
    const thr = document.getElementById("touch-throttle");
    if (thr) {
      thr.addEventListener("input", () => {
        this.throttle = Number(thr.value) / 100;
      });
    }

    // DeviceOrientation for tilt steering
    window.addEventListener("deviceorientation", (e) => {
      if (!this.tiltEnabled || e.beta == null || e.gamma == null) return;
      const landscape = window.innerWidth >= window.innerHeight;
      const rawTurn = landscape ? e.beta : e.gamma;
      const rawPitch = landscape ? e.gamma : e.beta;
      if (this.tiltZeroBeta === null) {
        this.tiltZeroBeta = rawTurn;
        this.tiltZeroGamma = rawPitch;
      }
      this.tiltX = THREE.MathUtils.clamp((rawTurn - this.tiltZeroBeta) / 26, -1, 1);
      this.tiltY = THREE.MathUtils.clamp((rawPitch - this.tiltZeroGamma) / 22, -1, 1);
    });
  }

  async requestTiltPermission() {
    this.tiltZeroBeta = null;
    this.tiltZeroGamma = null;
    try {
      if (typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function") {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res === "granted") {
          this.tiltEnabled = true;
          return true;
        }
        return false;
      }
      this.tiltEnabled = true;
      return true;
    } catch (_) {
      return false;
    }
  }

  deployFlares() {
    if (this.flaresLeft <= 0) return false;
    this.flaresLeft -= 1;
    this.sound.flarePop();
    const flareMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
    const flareGeo = new THREE.SphereGeometry(1.1, 8, 8);
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(flareGeo, flareMat);
      m.position.copy(this.pos).add(new THREE.Vector3((Math.random() - 0.5) * 4, -1, (Math.random() - 0.5) * 4));
      this.scene.add(m);
      this.flares.push({
        mesh: m,
        vel: new THREE.Vector3((Math.random() - 0.5) * 26, -8 - Math.random() * 10, (Math.random() - 0.5) * 26),
        life: 2.1,
      });
    }
    return true;
  }

  update(dt, camera, onCrash, onFuelEmpty) {
    // Combine inputs
    let turnIn = 0;
    let pitchIn = 0;

    if (this.autopilotInput) {
      turnIn = this.autopilotInput.turn;
      pitchIn = this.autopilotInput.pitch;
      if (this.autopilotInput.throttle != null) this.throttle = this.autopilotInput.throttle;
    } else {
      if (this.keys["KeyA"] || this.keys["ArrowLeft"]) turnIn -= 1;
      if (this.keys["KeyD"] || this.keys["ArrowRight"]) turnIn += 1;
      if (this.keys["KeyW"] || this.keys["ArrowUp"]) pitchIn += 1;
      if (this.keys["KeyS"] || this.keys["ArrowDown"]) pitchIn -= 1;
      if (this.keys["ShiftLeft"] || this.keys["ShiftRight"] || this.keys["KeyE"]) {
        this.throttle = Math.min(1, this.throttle + dt * 0.55);
      }
      if (this.keys["KeyQ"]) {
        this.throttle = Math.max(0, this.throttle - dt * 0.55);
      }

      turnIn = THREE.MathUtils.clamp(turnIn + this.stickX + (this.tiltEnabled ? this.tiltX : 0), -1, 1);
      pitchIn = THREE.MathUtils.clamp(pitchIn + this.stickY + (this.tiltEnabled ? this.tiltY : 0), -1, 1);
    }

    const sens = this.sensitivity;
    // Update yaw, pitch, visual roll
    this.yaw -= turnIn * 1.18 * sens * dt;
    const targetPitch = THREE.MathUtils.clamp(this.pitch + pitchIn * 1.15 * sens * dt, -0.58, 0.58);
    this.pitch = pitchIn === 0 ? THREE.MathUtils.lerp(this.pitch, 0, Math.min(1, dt * 1.35)) : targetPitch;
    const targetRoll = -turnIn * 0.78;
    this.roll = THREE.MathUtils.lerp(this.roll, targetRoll, Math.min(1, dt * 5.2));

    // Speed & fuel burn
    const targetSpeed = 44 + this.throttle * 66;
    this.speed = THREE.MathUtils.lerp(this.speed, targetSpeed, Math.min(1, dt * 2.6));
    const burnRate = 0.42 + this.throttle * 0.58; // ~100-140 seconds full tank
    this.fuel = Math.max(0, this.fuel - burnRate * dt);
    if (this.fuel <= 0 && onFuelEmpty) {
      onFuelEmpty();
      return;
    }

    // Move along forward vector
    const fwd = new THREE.Vector3(
      -Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      -Math.cos(this.yaw) * Math.cos(this.pitch)
    ).normalize();

    this.pos.addScaledVector(fwd, this.speed * dt);

    // Soft world boundary keep-in
    const bound = this.terrain.half - 80;
    this.pos.x = THREE.MathUtils.clamp(this.pos.x, -bound, bound);
    this.pos.z = THREE.MathUtils.clamp(this.pos.z, -bound, bound);
    this.pos.y = Math.min(this.pos.y, 460);

    // Terrain clearance & low-altitude bonus
    const ground = Math.max(this.terrain.getHeight(this.pos.x, this.pos.z), this.terrain.waterLevel);
    this.agl = this.pos.y - ground;

    if (this.agl < 3.8) {
      if (onCrash) onCrash("Terrain Impact");
      return;
    }

    if (this.agl < 58) {
      const targetMult = 1.0 + ((58 - this.agl) / 58) * 2.0;
      this.lowAltMult = THREE.MathUtils.lerp(this.lowAltMult, targetMult, Math.min(1, dt * 3));
    } else {
      this.lowAltMult = THREE.MathUtils.lerp(this.lowAltMult, 1.0, Math.min(1, dt * 2));
    }
    this.score += dt * 18 * this.lowAltMult;

    // Apply transform
    this.root.position.copy(this.pos);
    this.root.rotation.set(this.pitch, this.yaw, this.roll, "YXZ");

    // Animate afterburners
    const burnScale = 0.65 + this.throttle * 1.15 + Math.sin(performance.now() * 0.04) * 0.08;
    for (const ab of this.afterburners) {
      ab.scale.set(1, 1, burnScale);
    }

    // Update flares
    for (let i = this.flares.length - 1; i >= 0; i--) {
      const f = this.flares[i];
      f.life -= dt;
      f.vel.y -= 9.8 * dt;
      f.mesh.position.addScaledVector(f.vel, dt);
      f.mesh.scale.setScalar(Math.max(0.1, f.life / 2.1));
      if (f.life <= 0) {
        this.scene.remove(f.mesh);
        this.flares.splice(i, 1);
      }
    }

    // Update third-person chase camera
    const back = fwd.clone().negate();
    const desiredCam = this.pos.clone().addScaledVector(back, 18.5 + this.throttle * 3.5).add(new THREE.Vector3(0, 5.4, 0));
    const camGround = Math.max(this.terrain.getHeight(desiredCam.x, desiredCam.z), this.terrain.waterLevel) + 5;
    if (desiredCam.y < camGround) desiredCam.y = camGround;

    this.camPos.lerp(desiredCam, Math.min(1, dt * 7.5));
    const desiredLook = this.pos.clone().addScaledVector(fwd, 22).add(new THREE.Vector3(0, 1.2, 0));
    this.camLook.lerp(desiredLook, Math.min(1, dt * 9.5));

    camera.position.copy(this.camPos);
    camera.lookAt(this.camLook);
    const targetFov = 58 + this.throttle * 11;
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 4));
      camera.updateProjectionMatrix();
    }

    // Sync throttle slider UI
    const thrEl = document.getElementById("touch-throttle");
    if (thrEl && document.activeElement !== thrEl) {
      thrEl.value = String(Math.round(this.throttle * 100));
    }

    this.sound.setEngine(this.throttle, true);
  }
}
