import * as THREE from "three";
import { RUNWAY, KestrelRunway } from "./landing.js";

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

    this.pos = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.roll = 0;
    this.throttle = 0.52;
    this.speed = 68;
    this.agl = 80;
    this.verticalSpeed = 0;
    this.fuel = 100;
    this.fuelBurnMult = 1.0;
    this.safeMode = false;
    this.flaresLeft = 4;
    this.lowAltMult = 1.0;
    this.score = 0;

    // Landing systems
    this.gearDown = false;
    this.gearAnim = 0;
    this.flapsDown = false;
    this.braking = false;
    this.onGround = false;
    this.lastTouchdown = null;
    this.fullStopReported = false;
    this.gearGroup = null;
    this.flapsGroup = null;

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
    this.autopilotInput = null;

    this.camPos = new THREE.Vector3();
    this.camLook = new THREE.Vector3();

    this.buildLandingGearAndFlaps();
    this.setupInputs();
  }

  buildLandingGearAndFlaps() {
    // Retractable 3D landing gear (nose + 2 main struts & wheels)
    this.gearGroup = new THREE.Group();
    const strutMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.5, roughness: 0.4 });
    const tireMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
    const hubMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8 });

    const makeLeg = (x, z, wheelR) => {
      const leg = new THREE.Group();
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.45, 6), strutMat);
      strut.position.y = -0.75;
      leg.add(strut);

      const tireGeo = new THREE.CylinderGeometry(wheelR, wheelR, 0.36, 10);
      tireGeo.rotateZ(Math.PI / 2);
      const tire = new THREE.Mesh(tireGeo, tireMat);
      tire.position.y = -1.55;
      leg.add(tire);

      const hubGeo = new THREE.CylinderGeometry(wheelR * 0.45, wheelR * 0.45, 0.4, 8);
      hubGeo.rotateZ(Math.PI / 2);
      const hub = new THREE.Mesh(hubGeo, hubMat);
      hub.position.y = -1.55;
      leg.add(hub);

      leg.position.set(x, -0.35, z);
      return leg;
    };

    this.gearGroup.add(makeLeg(0, -2.9, 0.36));      // Nose gear
    this.gearGroup.add(makeLeg(-1.75, 0.8, 0.48));   // Left main
    this.gearGroup.add(makeLeg(1.75, 0.8, 0.48));    // Right main
    this.gearGroup.visible = false;
    this.modelWrap.add(this.gearGroup);

    // Subtle trailing-edge flaps
    this.flapsGroup = new THREE.Group();
    const flapMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.55 });
    for (const side of [-1, 1]) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 0.85), flapMat);
      f.position.set(side * 2.4, -0.22, 1.85);
      f.rotation.x = 0.45;
      this.flapsGroup.add(f);
    }
    this.flapsGroup.visible = false;
    this.modelWrap.add(this.flapsGroup);
  }

  setGear(on) {
    this.gearDown = Boolean(on);
  }

  setFlaps(on) {
    this.flapsDown = Boolean(on);
  }

  setBraking(on) {
    this.braking = Boolean(on);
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
    this.verticalSpeed = 0;
    this.fuel = resetFuel;
    this.onGround = false;
    this.braking = false;
    this.lastTouchdown = null;
    this.fullStopReported = false;
    this.modelWrap.visible = true;
    this.root.position.copy(this.pos);
    this.root.rotation.set(0, this.yaw, 0, "YXZ");
    const back = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    this.camPos.copy(this.pos).addScaledVector(back, 19).add(new THREE.Vector3(0, 5.5, 0));
    this.camLook.copy(this.pos).addScaledVector(back, -24);
  }

  setupInputs() {
    window.addEventListener("keydown", (e) => {
      this.keys[e.code] = true;
    });
    window.addEventListener("keyup", (e) => {
      this.keys[e.code] = false;
    });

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
        this.stickY = -oy / maxR;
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

    const thr = document.getElementById("touch-throttle");
    if (thr) {
      thr.addEventListener("input", () => {
        this.throttle = Number(thr.value) / 100;
      });
    }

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
    if (!this.safeMode) this.flaresLeft -= 1;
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

  update(dt, camera, onCrash, onFuelEmpty, windX = 0, landingOpts = null) {
    let turnIn = 0;
    let pitchIn = 0;
    let brakeIn = this.braking || Boolean(this.keys["KeyB"]);

    if (this.autopilotInput) {
      turnIn = this.autopilotInput.turn;
      pitchIn = this.autopilotInput.pitch;
      if (this.autopilotInput.throttle != null) this.throttle = this.autopilotInput.throttle;
      if (this.autopilotInput.brake != null) brakeIn = Boolean(this.autopilotInput.brake);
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

    // Animate 3D landing gear & flaps
    const targetGear = this.gearDown ? 1 : 0;
    this.gearAnim = THREE.MathUtils.lerp(this.gearAnim, targetGear, Math.min(1, dt * 6));
    if (this.gearGroup) {
      this.gearGroup.visible = this.gearAnim > 0.04;
      this.gearGroup.scale.set(1, Math.max(0.05, this.gearAnim), 1);
    }
    if (this.flapsGroup) {
      this.flapsGroup.visible = this.flapsDown;
    }

    const prevY = this.pos.y;
    const sens = this.sensitivity;
    const runway = landingOpts?.runway || null;
    const allowSafeLanding = Boolean(landingOpts?.allowSafeLanding);

    if (this.onGround) {
      // Ground rollout / taxi mode on Kestrel Base Runway
      this.yaw -= turnIn * 0.72 * sens * dt;
      this.roll = THREE.MathUtils.lerp(this.roll, 0, Math.min(1, dt * 8));
      this.pitch = THREE.MathUtils.lerp(this.pitch, pitchIn > 0.25 && this.speed > 46 ? 0.14 : 0, Math.min(1, dt * 6));

      const applyBrake = brakeIn || this.throttle <= 0.16;
      if (applyBrake) {
        this.speed = Math.max(0, this.speed - 28 * dt);
      } else {
        const groundTarget = this.throttle * 78;
        this.speed = THREE.MathUtils.lerp(this.speed, groundTarget, Math.min(1, dt * 1.4));
      }

      const fwdG = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      this.pos.addScaledVector(fwdG, this.speed * dt);
      this.pos.y = RUNWAY.y + 2.1;
      this.agl = 2.1;
      this.verticalSpeed = 0;

      // Takeoff again if pilot advances throttle & pulls up
      if (this.throttle > 0.72 && this.speed > 52 && pitchIn > 0.22) {
        this.onGround = false;
        this.fullStopReported = false;
        this.pitch = 0.18;
      }

      // Runway excursion check
      if (runway && !runway.isOnRunway(this.pos.x, this.pos.z, 3.0) && this.speed > 18) {
        if (allowSafeLanding && landingOpts?.onSafeReset) {
          landingOpts.onSafeReset("Stay centered on the runway! Let's line up again.");
          return;
        }
        if (onCrash) onCrash("Runway Excursion");
        return;
      }

      // Full stop check after touchdown
      if (this.lastTouchdown && !this.fullStopReported && this.speed <= 4.0) {
        this.fullStopReported = true;
        if (landingOpts?.onFullStop) landingOpts.onFullStop(this.lastTouchdown);
      }
    } else {
      // Airborne flight physics with Gear & Flaps drag/stall modifiers
      this.yaw -= turnIn * 1.18 * sens * dt;
      const targetPitch = THREE.MathUtils.clamp(this.pitch + pitchIn * 1.15 * sens * dt, -0.58, 0.58);
      this.pitch = pitchIn === 0 ? THREE.MathUtils.lerp(this.pitch, 0, Math.min(1, dt * 1.35)) : targetPitch;
      const targetRoll = -turnIn * 0.78;
      this.roll = THREE.MathUtils.lerp(this.roll, targetRoll, Math.min(1, dt * 4.5));

      const minSpeed = this.flapsDown ? 26 : 44;
      const maxSpeed = 110 - (this.gearDown ? 12 : 0) - (this.flapsDown ? 14 : 0);
      const targetSpeed = minSpeed + this.throttle * (maxSpeed - minSpeed);
      this.speed = THREE.MathUtils.lerp(this.speed, targetSpeed, Math.min(1, dt * 2.6));

      const burnRate = (0.42 + this.throttle * 0.58) * this.fuelBurnMult;
      this.fuel = Math.max(this.safeMode ? 25 : 0, this.fuel - burnRate * dt);
      if (!this.safeMode && this.fuel <= 0 && onFuelEmpty) {
        onFuelEmpty();
        return;
      }

      const fwd = new THREE.Vector3(
        -Math.sin(this.yaw) * Math.cos(this.pitch),
        Math.sin(this.pitch),
        -Math.cos(this.yaw) * Math.cos(this.pitch)
      ).normalize();

      this.pos.addScaledVector(fwd, this.speed * dt);
      if (windX !== 0) {
        this.pos.x += windX * dt;
      }

      const bound = this.terrain.half - 80;
      this.pos.x = THREE.MathUtils.clamp(this.pos.x, -bound, bound);
      this.pos.z = THREE.MathUtils.clamp(this.pos.z, -bound, bound);
      this.pos.y = Math.min(this.pos.y, 460);

      this.verticalSpeed = dt > 0.0001 ? (this.pos.y - prevY) / dt : 0;

      const ground = Math.max(this.terrain.getHeight(this.pos.x, this.pos.z), this.terrain.waterLevel);
      this.agl = this.pos.y - ground;

      const overRunway = runway && runway.isOnRunway(this.pos.x, this.pos.z, 1.5);

      if (overRunway && this.agl <= 4.0) {
        const sinkRate = Math.max(0, -this.verticalSpeed);
        const offset = Math.abs(this.pos.x - RUNWAY.x);

        // Touchdown safety checks
        let badReason = null;
        let safeTip = null;
        if (!this.gearDown) {
          badReason = "Gear-Up Belly Landing";
          safeTip = "Oops — your landing gear was up! Tap GEAR (L) before touching down.";
        } else if (sinkRate > 12.5) {
          badReason = "Hard Landing Impact";
          safeTip = "Touchdown was a bit steep! Pull the nose up gently right before the runway.";
        } else if (Math.abs(this.roll) > 0.36) {
          badReason = "Wing Strike on Landing";
          safeTip = "Keep your wings level as you touch down on the runway!";
        }

        if (badReason) {
          if (allowSafeLanding && landingOpts?.onSafeReset) {
            landingOpts.onSafeReset(safeTip);
            return;
          }
          if (onCrash) onCrash(badReason);
          return;
        }

        // Successful touchdown!
        this.onGround = true;
        this.fullStopReported = false;
        this.pos.y = RUNWAY.y + 2.1;
        this.agl = 2.1;
        this.pitch = 0;
        this.roll = 0;
        const gradeInfo = KestrelRunway.gradeTouchdown(sinkRate, offset, this.speed);
        this.lastTouchdown = {
          ...gradeInfo,
          sinkRate: Math.round(sinkRate * 10) / 10,
          offset: Math.round(offset * 10) / 10,
          speed: Math.round(this.speed),
        };
        this.score += gradeInfo.points;
        this.sound.touchdownChime();
        if (landingOpts?.onTouchdown) landingOpts.onTouchdown(this.lastTouchdown);
      } else if (this.safeMode && !allowSafeLanding) {
        if (this.agl < 12) {
          this.pos.y = ground + 14;
          this.pitch = Math.max(this.pitch, 0.14);
          this.agl = 14;
        }
      } else if (allowSafeLanding) {
        // Lesson 12 safe mode off-runway: gentle terrain cushion
        if (this.agl < 5.5 && !overRunway) {
          if (landingOpts?.onSafeReset) {
            landingOpts.onSafeReset("Aim for the paved Runway 36 strip ahead! Resetting approach.");
            return;
          }
        }
      } else if (this.agl < 3.8) {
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
    }

    this.root.position.copy(this.pos);
    this.root.rotation.set(this.pitch, this.yaw, this.roll, "YXZ");

    const burnScale = this.onGround && this.speed < 8
      ? 0.2
      : 0.65 + this.throttle * 1.15 + Math.sin(performance.now() * 0.04) * 0.08;
    for (const ab of this.afterburners) {
      ab.scale.set(1, 1, burnScale);
    }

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

    const fwdCam = new THREE.Vector3(
      -Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      -Math.cos(this.yaw) * Math.cos(this.pitch)
    ).normalize();
    const back = fwdCam.clone().negate();
    const desiredCam = this.pos.clone().addScaledVector(back, 18.5 + this.throttle * 3.5).add(new THREE.Vector3(0, this.onGround ? 4.6 : 5.4, 0));
    const camGround = Math.max(this.terrain.getHeight(desiredCam.x, desiredCam.z), this.terrain.waterLevel) + 3.2;
    if (desiredCam.y < camGround) desiredCam.y = camGround;

    this.camPos.lerp(desiredCam, Math.min(1, dt * 7.5));
    const desiredLook = this.pos.clone().addScaledVector(fwdCam, 22).add(new THREE.Vector3(0, 1.2, 0));
    this.camLook.lerp(desiredLook, Math.min(1, dt * 9.5));

    camera.position.copy(this.camPos);
    camera.lookAt(this.camLook);
    const targetFov = 58 + this.throttle * 11;
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 4));
      camera.updateProjectionMatrix();
    }

    const thrEl = document.getElementById("touch-throttle");
    if (thrEl && document.activeElement !== thrEl) {
      thrEl.value = String(Math.round(this.throttle * 100));
    }

    this.sound.setEngine(this.onGround && this.speed < 5 ? 0.12 : this.throttle, true);
  }
}
