import * as THREE from "three";

function makeRadialSpriteTex(stops, size = 128) {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.04, size / 2, size / 2, size * 0.5);
  for (const [offset, color] of stops) g.addColorStop(offset, color);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export class CrashFX {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.visible = false;
    this.scene.add(this.group);

    this.active = false;
    this.timer = 0;
    this.duration = 2.35;
    this.shakeAmp = 0;
    this.origin = new THREE.Vector3();

    // Shared textures (created once)
    this.fireTex = makeRadialSpriteTex([
      [0.0, "rgba(255,255,235,1.0)"],
      [0.28, "rgba(255,195,60,0.95)"],
      [0.62, "rgba(249,115,22,0.55)"],
      [1.0, "rgba(220,38,38,0.0)"],
    ]);
    this.smokeTex = makeRadialSpriteTex([
      [0.0, "rgba(38,42,50,0.88)"],
      [0.52, "rgba(24,28,36,0.58)"],
      [1.0, "rgba(15,23,42,0.0)"],
    ]);
    this.scorchTex = makeRadialSpriteTex([
      [0.0, "rgba(10,10,12,0.92)"],
      [0.45, "rgba(20,18,16,0.68)"],
      [0.78, "rgba(45,35,28,0.28)"],
      [1.0, "rgba(0,0,0,0.0)"],
    ]);
    this.sparkTex = makeRadialSpriteTex([
      [0.0, "rgba(255,250,210,1.0)"],
      [0.45, "rgba(251,191,36,0.85)"],
      [1.0, "rgba(249,115,22,0.0)"],
    ], 64);

    // Pooled Flash Light
    this.flashLight = new THREE.PointLight(0xffb703, 0, 140);
    this.group.add(this.flashLight);

    // Scorch Mark Decal (single reused ground quad)
    const scorchGeo = new THREE.PlaneGeometry(24, 24);
    scorchGeo.rotateX(-Math.PI / 2);
    this.scorchMesh = new THREE.Mesh(
      scorchGeo,
      new THREE.MeshBasicMaterial({ map: this.scorchTex, transparent: true, opacity: 0.9, depthWrite: false })
    );
    this.group.add(this.scorchMesh);

    // Fireball Sprite Pool (14 max)
    this.firePool = [];
    for (let i = 0; i < 14; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.fireTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.visible = false;
      this.group.add(sp);
      this.firePool.push({ mesh: sp, vel: new THREE.Vector3(), age: 0, maxAge: 0.8, startScale: 6, endScale: 24 });
    }

    // Smoke Plume Pool (16 max)
    this.smokePool = [];
    for (let i = 0; i < 16; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.smokeTex,
        transparent: true,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.visible = false;
      this.group.add(sp);
      this.smokePool.push({ mesh: sp, vel: new THREE.Vector3(), age: 0, maxAge: 2.2, startScale: 5, endScale: 28 });
    }

    // Debris Pool (12 max)
    this.debrisPool = [];
    const debGeo = new THREE.BoxGeometry(1.1, 0.35, 1.8);
    const debMats = [
      new THREE.MeshLambertMaterial({ color: 0x334155 }),
      new THREE.MeshLambertMaterial({ color: 0x64748b }),
      new THREE.MeshLambertMaterial({ color: 0xf59e0b }),
    ];
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(debGeo, debMats[i % debMats.length]);
      m.visible = false;
      this.group.add(m);
      this.debrisPool.push({ mesh: m, vel: new THREE.Vector3(), spin: new THREE.Vector3(), active: false });
    }

    // Sparks Pool (22 max)
    this.sparkPool = [];
    for (let i = 0; i < 22; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.sparkTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.visible = false;
      this.group.add(sp);
      this.sparkPool.push({ mesh: sp, vel: new THREE.Vector3(), age: 0, maxAge: 1.0 });
    }

    // Canopy Pop Mesh
    this.canopy = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.6, 1.4, 4, 8),
      new THREE.MeshStandardMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.72, roughness: 0.15 })
    );
    this.canopy.visible = false;
    this.canopyVel = new THREE.Vector3();
    this.group.add(this.canopy);

    // Pilot Ejection Parachute + Seat/Figure
    this.chuteGroup = new THREE.Group();
    const domeGeo = new THREE.SphereGeometry(3.4, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56);
    const dome = new THREE.Mesh(
      domeGeo,
      new THREE.MeshLambertMaterial({ color: 0xf97316, side: THREE.DoubleSide })
    );
    dome.position.y = 4.6;
    this.chuteGroup.add(dome);

    const stripe = new THREE.Mesh(
      new THREE.SphereGeometry(3.46, 14, 6, 0, Math.PI * 2, Math.PI * 0.2, Math.PI * 0.18),
      new THREE.MeshLambertMaterial({ color: 0xf8fafc, side: THREE.DoubleSide })
    );
    stripe.position.y = 4.6;
    this.chuteGroup.add(stripe);

    // Harness lines
    const lineMat = new THREE.LineBasicMaterial({ color: 0xe2e8f0 });
    for (const [lx, lz] of [[-2.4, -1.4], [2.4, -1.4], [-2.4, 1.4], [2.4, 1.4]]) {
      const lGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(lx, 4.6, lz),
        new THREE.Vector3(0, 0.8, 0),
      ]);
      this.chuteGroup.add(new THREE.Line(lGeo, lineMat));
    }

    // Kid-friendly pilot figure + ejection seat
    const seat = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 1.4, 0.9),
      new THREE.MeshLambertMaterial({ color: 0x334155 })
    );
    seat.position.y = 0.2;
    this.chuteGroup.add(seat);

    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.55, 8, 8),
      new THREE.MeshLambertMaterial({ color: 0xfbbf24 })
    );
    helmet.position.set(0, 1.15, 0.15);
    this.chuteGroup.add(helmet);

    this.chuteGroup.visible = false;
    this.chuteVel = new THREE.Vector3();
    this.group.add(this.chuteGroup);

    // Wingtip Vapor Pool (16 lightweight puffs)
    this.vaporGroup = new THREE.Group();
    this.scene.add(this.vaporGroup);
    this.vaporPool = [];
    const vaporTex = makeRadialSpriteTex([
      [0.0, "rgba(241,245,249,0.55)"],
      [0.5, "rgba(226,232,240,0.22)"],
      [1.0, "rgba(255,255,255,0.0)"],
    ], 64);
    for (let i = 0; i < 16; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: vaporTex, transparent: true, depthWrite: false, opacity: 0 })
      );
      sp.visible = false;
      this.vaporGroup.add(sp);
      this.vaporPool.push({ mesh: sp, age: 1, maxAge: 0.55 });
    }
    this.vaporIdx = 0;
    this.vaporCooldown = 0;
  }

  trigger(pos, terrain, quality = "high") {
    this.active = true;
    this.timer = 0;
    this.duration = 2.35;
    this.shakeAmp = 2.6;
    this.origin.copy(pos);
    this.group.visible = true;

    const isLow = quality === "low";
    const fireCount = isLow ? 7 : 14;
    const smokeCount = isLow ? 8 : 16;
    const debrisCount = isLow ? 6 : 12;
    const sparkCount = isLow ? 10 : 22;

    const groundY = Math.max(terrain.getHeight(pos.x, pos.z), terrain.waterLevel);
    this.scorchMesh.position.set(pos.x, groundY + 0.35, pos.z);
    this.scorchMesh.visible = true;

    this.flashLight.position.set(pos.x, pos.y + 4, pos.z);
    this.flashLight.intensity = 18;

    // Fireballs
    for (let i = 0; i < this.firePool.length; i++) {
      const f = this.firePool[i];
      if (i < fireCount) {
        f.mesh.visible = true;
        f.mesh.position.copy(pos).add(new THREE.Vector3((Math.random() - 0.5) * 6, (Math.random() - 0.3) * 4, (Math.random() - 0.5) * 6));
        f.vel.set((Math.random() - 0.5) * 20, 6 + Math.random() * 14, (Math.random() - 0.5) * 20);
        f.age = 0;
        f.maxAge = 0.55 + Math.random() * 0.45;
        f.startScale = 5 + Math.random() * 5;
        f.endScale = 18 + Math.random() * 14;
        f.mesh.scale.setScalar(f.startScale);
        f.mesh.material.opacity = 1;
      } else {
        f.mesh.visible = false;
      }
    }

    // Dark smoke plume
    for (let i = 0; i < this.smokePool.length; i++) {
      const s = this.smokePool[i];
      if (i < smokeCount) {
        s.mesh.visible = true;
        s.mesh.position.copy(pos).add(new THREE.Vector3((Math.random() - 0.5) * 8, Math.random() * 4, (Math.random() - 0.5) * 8));
        s.vel.set((Math.random() - 0.5) * 10, 7 + Math.random() * 10, (Math.random() - 0.5) * 10);
        s.age = -Math.random() * 0.25;
        s.maxAge = 1.6 + Math.random() * 0.9;
        s.startScale = 6 + Math.random() * 4;
        s.endScale = 24 + Math.random() * 14;
        s.mesh.scale.setScalar(s.startScale);
        s.mesh.material.opacity = 0;
      } else {
        s.mesh.visible = false;
      }
    }

    // Tumbling debris
    for (let i = 0; i < this.debrisPool.length; i++) {
      const d = this.debrisPool[i];
      if (i < debrisCount) {
        d.active = true;
        d.mesh.visible = true;
        d.mesh.position.copy(pos).add(new THREE.Vector3((Math.random() - 0.5) * 4, 1, (Math.random() - 0.5) * 4));
        d.vel.set((Math.random() - 0.5) * 34, 12 + Math.random() * 20, (Math.random() - 0.5) * 34);
        d.spin.set((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10);
      } else {
        d.active = false;
        d.mesh.visible = false;
      }
    }

    // Sparks
    for (let i = 0; i < this.sparkPool.length; i++) {
      const sp = this.sparkPool[i];
      if (i < sparkCount) {
        sp.mesh.visible = true;
        sp.mesh.position.copy(pos);
        sp.vel.set((Math.random() - 0.5) * 44, 10 + Math.random() * 26, (Math.random() - 0.5) * 44);
        sp.age = 0;
        sp.maxAge = 0.55 + Math.random() * 0.65;
        sp.mesh.scale.setScalar(1.6 + Math.random() * 1.4);
        sp.mesh.material.opacity = 1;
      } else {
        sp.mesh.visible = false;
      }
    }

    // Canopy pop
    this.canopy.visible = true;
    this.canopy.position.copy(pos).add(new THREE.Vector3(0, 2.2, 0));
    this.canopyVel.set(6, 22, -4);

    // Pilot parachute ejection!
    this.chuteGroup.visible = true;
    this.chuteGroup.position.copy(pos).add(new THREE.Vector3(0, 4.5, 0));
    this.chuteGroup.scale.setScalar(0.25);
    this.chuteVel.set((Math.random() - 0.5) * 6, 24, (Math.random() - 0.5) * 6);
  }

  getTimeScale() {
    if (!this.active) return 1.0;
    // Dramatic short slow-motion moment right after impact
    return this.timer < 0.45 ? 0.34 : 1.0;
  }

  update(rawDt, terrain, camera) {
    if (!this.active) return false;
    this.timer += rawDt;
    const simDt = rawDt * this.getTimeScale();

    // Flash decay
    this.flashLight.intensity = Math.max(0, 18 * (1 - this.timer / 0.45));

    // Fireballs
    for (const f of this.firePool) {
      if (!f.mesh.visible) continue;
      f.age += simDt;
      const t = f.age / f.maxAge;
      if (t >= 1) {
        f.mesh.visible = false;
      } else {
        f.mesh.position.addScaledVector(f.vel, simDt);
        f.vel.multiplyScalar(0.95);
        f.mesh.scale.setScalar(THREE.MathUtils.lerp(f.startScale, f.endScale, t));
        f.mesh.material.opacity = Math.max(0, 1 - t * t);
      }
    }

    // Smoke plume
    for (const s of this.smokePool) {
      if (!s.mesh.visible) continue;
      s.age += simDt;
      if (s.age < 0) continue;
      const t = s.age / s.maxAge;
      if (t >= 1) {
        s.mesh.visible = false;
      } else {
        s.mesh.position.addScaledVector(s.vel, simDt);
        s.mesh.scale.setScalar(THREE.MathUtils.lerp(s.startScale, s.endScale, t));
        s.mesh.material.opacity = t < 0.2 ? (t / 0.2) * 0.72 : (1 - (t - 0.2) / 0.8) * 0.72;
      }
    }

    // Tumbling debris with ground bounce
    for (const d of this.debrisPool) {
      if (!d.active) continue;
      d.vel.y -= 24 * simDt;
      d.mesh.position.addScaledVector(d.vel, simDt);
      d.mesh.rotation.x += d.spin.x * simDt;
      d.mesh.rotation.y += d.spin.y * simDt;
      d.mesh.rotation.z += d.spin.z * simDt;
      const gy = Math.max(terrain.getHeight(d.mesh.position.x, d.mesh.position.z), terrain.waterLevel) + 0.3;
      if (d.mesh.position.y < gy) {
        d.mesh.position.y = gy;
        d.vel.y *= -0.35;
        d.vel.x *= 0.7;
        d.vel.z *= 0.7;
      }
    }

    // Sparks
    for (const sp of this.sparkPool) {
      if (!sp.mesh.visible) continue;
      sp.age += simDt;
      const t = sp.age / sp.maxAge;
      if (t >= 1) {
        sp.mesh.visible = false;
      } else {
        sp.vel.y -= 26 * simDt;
        sp.mesh.position.addScaledVector(sp.vel, simDt);
        sp.mesh.material.opacity = 1 - t;
      }
    }

    // Canopy tumble
    if (this.canopy.visible) {
      this.canopyVel.y -= 22 * simDt;
      this.canopy.position.addScaledVector(this.canopyVel, simDt);
      this.canopy.rotation.x += 5.5 * simDt;
      this.canopy.rotation.z += 3.2 * simDt;
    }

    // Pilot parachute pop & gentle sway drift
    if (this.chuteGroup.visible) {
      const openT = Math.min(1, this.timer / 0.55);
      this.chuteGroup.scale.setScalar(0.25 + openT * 0.85);
      if (this.timer < 0.45) {
        // Ejection boost upward
        this.chuteVel.y = Math.max(4, this.chuteVel.y - 26 * simDt);
      } else {
        // Gentle parachute descent
        this.chuteVel.y = THREE.MathUtils.lerp(this.chuteVel.y, -4.5, Math.min(1, simDt * 4));
      }
      this.chuteGroup.position.addScaledVector(this.chuteVel, simDt);
      const gy = Math.max(terrain.getHeight(this.chuteGroup.position.x, this.chuteGroup.position.z), terrain.waterLevel) + 1.0;
      if (this.chuteGroup.position.y < gy) this.chuteGroup.position.y = gy;
      this.chuteGroup.rotation.z = Math.sin(this.timer * 3.8) * 0.22;
    }

    // Camera shake + dramatic pull-back viewing both fireball and parachute
    this.shakeAmp = Math.max(0, this.shakeAmp - rawDt * 2.4);
    const orbitAng = 0.4 + this.timer * 0.35;
    const desiredCam = new THREE.Vector3(
      this.origin.x + Math.sin(orbitAng) * 34,
      Math.max(this.origin.y + 18, terrain.getHeight(this.origin.x, this.origin.z) + 16),
      this.origin.z + Math.cos(orbitAng) * 34
    );
    camera.position.lerp(desiredCam, Math.min(1, rawDt * 3.5));
    if (this.shakeAmp > 0.02) {
      camera.position.x += (Math.random() - 0.5) * this.shakeAmp;
      camera.position.y += (Math.random() - 0.5) * this.shakeAmp;
    }
    const lookTarget = this.origin.clone().lerp(this.chuteGroup.position, 0.45);
    camera.lookAt(lookTarget);

    if (this.timer >= this.duration) {
      return true; // Sequence finished
    }
    return false;
  }

  reset() {
    this.active = false;
    this.group.visible = false;
    this.flashLight.intensity = 0;
  }

  updateWingtipVapor(dt, flight, quality = "high") {
    const emit = !flight.onGround && (Math.abs(flight.roll) > 0.22 || (flight.agl < 38 && flight.speed > 76));
    this.vaporCooldown -= dt;
    const interval = quality === "low" ? 0.14 : 0.055;
    if (emit && this.vaporCooldown <= 0) {
      this.vaporCooldown = interval;
      const right = new THREE.Vector3(1, 0, 0).applyEuler(flight.root.rotation);
      for (const side of [-1, 1]) {
        const v = this.vaporPool[this.vaporIdx % this.vaporPool.length];
        this.vaporIdx++;
        v.mesh.visible = true;
        v.mesh.position.copy(flight.pos).addScaledVector(right, side * 5.2);
        v.age = 0;
        v.maxAge = 0.45;
        v.mesh.scale.setScalar(1.1);
        v.mesh.material.opacity = 0.42;
      }
    }
    for (const v of this.vaporPool) {
      if (!v.mesh.visible) continue;
      v.age += dt;
      const t = v.age / v.maxAge;
      if (t >= 1) {
        v.mesh.visible = false;
      } else {
        v.mesh.scale.setScalar(1.1 + t * 2.4);
        v.mesh.material.opacity = (1 - t) * 0.38;
      }
    }
  }
}
