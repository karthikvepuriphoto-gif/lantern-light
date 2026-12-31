import * as THREE from "three";

// Chapter 2 mechanics & 3D props:
// - Stage 6 & 10: Sweeping Ground Searchlights + Signal Strobe
// - Stage 7: Ice-Cave Tunnel (hollow blue-ice tube with real wall collision) + Ice Spires
// - Stage 8 & Training L10: Parachute Supply Crates with wind drift + Bullseye LZ rings
// - Stage 9: Rolling Avalanche Snow Wall + Dust Plume chasing from behind

export class Chapter2System {
  constructor(scene, terrain) {
    this.scene = scene;
    this.terrain = terrain;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    // Searchlights (Stage 6 & 10)
    this.searchlights = [];
    this.strobeLight = null;
    this.strobeMesh = null;

    // Ice-Cave Tunnel & Spires (Stage 7)
    this.tunnel = null; // { cx, cy, zStart, zEnd, radius }
    this.spires = [];   // [{ x, z, radius, height }]

    // Supply Drop LZs & Active Parachute Crates (Stage 8 & Training L10)
    this.dropZones = []; // [{ x, y, z, completed, ringGroup }]
    this.crates = [];    // [{ group, pos, vel, landed }]
    this.lastDropAccuracy = null;

    // Rolling Avalanche (Stage 9)
    this.avalanche = null; // { group, z, speed, active }
  }

  clear() {
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    this.searchlights.length = 0;
    this.strobeLight = null;
    this.strobeMesh = null;
    this.tunnel = null;
    this.spires.length = 0;
    this.dropZones.length = 0;
    this.crates.length = 0;
    this.lastDropAccuracy = null;
    this.avalanche = null;
  }

  setupForStage(stageId) {
    this.clear();
    const lms = this.terrain.meta.landmarks;

    if (stageId === "stage6" || stageId === "stage10") {
      const slCoords = stageId === "stage6"
        ? [
            { x: lms.frozenLake.x + 20, z: 360, yaw: 0.1, arc: 0.85, speed: 0.65 },
            { x: lms.twinPeaks.x - 10, z: 40, yaw: -0.1, arc: 0.9, speed: 0.72 },
            { x: lms.ropeBridge.x + 5, z: -240, yaw: 0.05, arc: 0.85, speed: 0.78 },
          ]
        : [
            { x: lms.twinPeaks.x + 15, z: 100, yaw: 0.0, arc: 0.9, speed: 0.75 },
            { x: lms.ropeBridge.x - 10, z: -180, yaw: 0.0, arc: 0.9, speed: 0.82 },
          ];
      this.buildSearchlights(slCoords);

      if (stageId === "stage6") {
        // Flashing Signal Strobe at Sparrow's ridge
        const sx = lms.sparrowSite.x;
        const sz = -lms.sparrowSite.y;
        const sy = this.terrain.getHeight(sx, sz) + 4;
        this.strobeMesh = new THREE.Mesh(
          new THREE.SphereGeometry(5.5, 12, 12),
          new THREE.MeshBasicMaterial({ color: 0x67e8f9 })
        );
        this.strobeMesh.position.set(sx, sy, sz);
        this.group.add(this.strobeMesh);

        this.strobeLight = new THREE.PointLight(0x22d3ee, 180, 260);
        this.strobeLight.position.set(sx, sy + 6, sz);
        this.group.add(this.strobeLight);
      }
    }

    if (stageId === "stage7") {
      this.buildGlacierTunnelAndSpires(lms);
    }

    if (stageId === "stage8") {
      this.buildDropZones([
        { x: lms.frozenLake.x, z: 460 },
        { x: lms.twinPeaks.x + 10, z: 80 },
        { x: lms.ropeBridge.x - 5, z: -260 },
      ]);
    }

    if (stageId === "stage9") {
      this.buildAvalanche(lms);
    }

    if (stageId === "stage10") {
      // Green staging LZ at South (z=320) & Orange Stronghold pickup LZ at North (z=-260)
      this.buildBeacon(lms.frozenLake.x + 15, 320, 0x34d399);
      this.buildBeacon(lms.ropeBridge.x, -260, 0xf97316);
    }
  }

  setupTrainingDropZone() {
    this.clear();
    const lms = this.terrain.meta.landmarks;
    this.buildDropZones([{ x: lms.frozenLake.x, z: 460 }]);
  }

  buildBeacon(x, z, colorHex) {
    const y = Math.max(this.terrain.getHeight(x, z), this.terrain.waterLevel) + 10;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(34, 2.4, 10, 32),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.85 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(x, y, z);
    this.group.add(ring);

    const col = new THREE.Mesh(
      new THREE.CylinderGeometry(10, 26, 130, 14, 1, true),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    col.position.set(x, y + 65, z);
    this.group.add(col);
  }

  buildSearchlights(specs) {
    const towerMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 });
    for (let i = 0; i < specs.length; i++) {
      const sp = specs[i];
      const y = Math.max(this.terrain.getHeight(sp.x, sp.z), this.terrain.waterLevel);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 4.5, 10, 8), towerMat);
      base.position.set(sp.x, y + 5, sp.z);
      this.group.add(base);

      const len = 300;
      const halfAng = 0.22;
      const rad = Math.tan(halfAng) * len;
      const coneGeo = new THREE.ConeGeometry(rad, len, 18, 1, true);
      coneGeo.translate(0, -len * 0.5, 0);
      coneGeo.rotateX(-Math.PI / 2);
      const coneMat = new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const cone = new THREE.Mesh(coneGeo, coneMat);
      const pivot = new THREE.Group();
      pivot.position.set(sp.x, y + 10, sp.z);
      pivot.add(cone);
      this.group.add(pivot);

      this.searchlights.push({
        ...sp,
        origin: new THREE.Vector3(sp.x, y + 10, sp.z),
        pivot,
        coneMat,
        range: len,
        halfAng,
        phase: i * 1.9,
        dir: new THREE.Vector3(0, 1, 0),
      });
    }
  }

  buildGlacierTunnelAndSpires(lms) {
    // Hollow blue-ice cave tunnel centered along the valley from z=+120 to z=-140
    const cx = lms.twinPeaks.x + 12;
    const zStart = 120;
    const zEnd = -140;
    const length = zStart - zEnd; // 260m
    const radius = 44;
    const cy = Math.max(this.terrain.getHeight(cx, 0), this.terrain.waterLevel) + 48;

    const tubeGeo = new THREE.CylinderGeometry(radius, radius, length, 22, 6, true);
    tubeGeo.rotateX(Math.PI / 2);
    const tubeMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0c4a6e,
      emissiveIntensity: 0.45,
      roughness: 0.16,
      metalness: 0.25,
      transparent: true,
      opacity: 0.68,
      side: THREE.DoubleSide,
    });
    const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
    tubeMesh.position.set(cx, cy, (zStart + zEnd) * 0.5);
    this.group.add(tubeMesh);

    // Glowing entrance & exit guide rings so player can line up cleanly
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.85 });
    for (const rz of [zStart, zEnd]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(radius - 1, 2.2, 8, 28), ringMat);
      ring.position.set(cx, cy, rz);
      this.group.add(ring);
    }

    this.tunnel = { cx, cy, zStart, zEnd, radius };

    // 12 crystalline blue-ice spires to weave around along the glacial river
    const spireMat = new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      emissive: 0x075985,
      emissiveIntensity: 0.22,
      roughness: 0.14,
      metalness: 0.2,
    });
    const spireSpecs = [
      [lms.frozenLake.x - 58, 620, 12, 85],
      [lms.frozenLake.x + 56, 520, 13, 95],
      [lms.frozenLake.x - 54, 390, 11, 88],
      [lms.frozenLake.x - 62, 280, 14, 102],
      [cx - 60, 195, 13, 92],
      [cx + 60, 180, 12, 96],
      [lms.ropeBridge.x - 56, -220, 12, 94],
      [lms.ropeBridge.x + 56, -310, 14, 106],
      [lms.sparrowSite.x + 58, -390, 13, 98],
      [lms.sparrowSite.x - 55, -455, 11, 90],
    ];
    for (const [sx, sz, rad, h] of spireSpecs) {
      const gy = Math.max(this.terrain.getHeight(sx, sz), this.terrain.waterLevel);
      const mesh = new THREE.Mesh(new THREE.ConeGeometry(rad, h, 6), spireMat);
      mesh.position.set(sx, gy + h * 0.5 - 3, sz);
      this.group.add(mesh);
      this.spires.push({ x: sx, yBase: gy, z: sz, radius: rad, height: h });
    }
  }

  buildDropZones(coords) {
    for (const c of coords) {
      const y = Math.max(this.terrain.getHeight(c.x, c.z), this.terrain.waterLevel) + 1.2;
      const rg = new THREE.Group();
      rg.position.set(c.x, y, c.z);

      // Concentric bullseye rings: Gold (28m), Silver (58m), Bronze (95m)
      const rings = [
        [28, 0xfbbf24],
        [58, 0xe2e8f0],
        [95, 0xf97316],
      ];
      for (const [r, col] of rings) {
        const m = new THREE.Mesh(
          new THREE.RingGeometry(r - 3.5, r, 32),
          new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
        );
        m.rotation.x = -Math.PI / 2;
        rg.add(m);
      }

      // Vertical marker beam for clear visibility from air
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(3, 8, 95, 10, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xfbbf24,
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      beam.position.y = 47;
      rg.add(beam);

      this.group.add(rg);
      this.dropZones.push({ x: c.x, y, z: c.z, completed: false, ringGroup: rg, beam });
    }
  }

  spawnSupplyCrate(jetPos, jetForwardVel) {
    const g = new THREE.Group();
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(5.5, 5.5, 5.5),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5 })
    );
    const chute = new THREE.Mesh(
      new THREE.SphereGeometry(9.5, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6, side: THREE.DoubleSide })
    );
    chute.position.y = 10;
    g.add(box, chute);
    g.position.copy(jetPos).add(new THREE.Vector3(0, -4, 0));
    this.group.add(g);

    this.crates.push({
      group: g,
      pos: g.position.clone(),
      vel: new THREE.Vector3(jetForwardVel.x * 0.25, -24, jetForwardVel.z * 0.25),
      landed: false,
    });
  }

  buildAvalanche(lms) {
    const g = new THREE.Group();
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      emissive: 0x64748b,
      emissiveIntensity: 0.25,
      roughness: 0.85,
      transparent: true,
      opacity: 0.92,
    });
    // Massive rolling snow wall spanning the valley width
    for (let i = -3; i <= 3; i++) {
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(68 + (Math.abs(i) % 2) * 18, 1), wallMat);
      puff.position.set(i * 68, 70 + (i % 2) * 16, (Math.abs(i) % 2) * 22);
      g.add(puff);
    }
    const startZ = -lms.start.y + 220; // Starts 220m behind Kestrel 1
    g.position.set(lms.start.x, 18, startZ);
    this.group.add(g);

    this.avalanche = {
      group: g,
      z: startZ,
      speed: 58, // Must fly > 58 m/s average to stay ahead!
      active: true,
      timer: 42.0,
    };
  }

  resetAvalanche(jetZ) {
    if (!this.avalanche) return;
    this.avalanche.z = jetZ + 210;
    this.avalanche.timer = 42.0;
    this.avalanche.group.position.z = this.avalanche.z;
  }

  // Returns { searchlightExposed, tunnelCrash, spireCrash, crateEvents, avalancheCaught, avalancheTimeLeft, avalancheDist }
  update(dt, time, jetPos, windX = 0, activeDropIdx = 0) {
    const out = {
      searchlightExposed: false,
      tunnelCrash: false,
      spireCrash: false,
      crateEvents: [],
      avalancheCaught: false,
      avalancheTimeLeft: this.avalanche ? this.avalanche.timer : 0,
      avalancheDist: 999,
    };

    // 1. Searchlights & Signal Strobe
    const toJet = new THREE.Vector3();
    for (const sl of this.searchlights) {
      const yaw = sl.yaw + Math.sin(time * sl.speed + sl.phase) * sl.arc;
      const pitch = 0.62 + Math.cos(time * sl.speed * 0.7 + sl.phase) * 0.25; // Sweeps upward into night sky
      sl.pivot.rotation.set(pitch, yaw, 0, "YXZ");
      sl.dir.set(0, 0, 1).applyEuler(sl.pivot.rotation).normalize();

      toJet.subVectors(jetPos, sl.origin);
      const dist = toJet.length();
      let lit = false;
      if (dist < sl.range && dist > 6) {
        toJet.divideScalar(dist);
        const ang = Math.acos(THREE.MathUtils.clamp(sl.dir.dot(toJet), -1, 1));
        if (ang < sl.halfAng) {
          lit = true;
          out.searchlightExposed = true;
        }
      }
      sl.coneMat.color.setHex(lit ? 0xf87171 : 0xfef08a);
      sl.coneMat.opacity = lit ? 0.36 : 0.20;
    }

    if (this.strobeMesh && this.strobeLight) {
      const pulse = Math.sin(time * 9.0) > 0.2 ? 1.0 : 0.15;
      this.strobeMesh.scale.setScalar(0.7 + pulse * 0.8);
      this.strobeLight.intensity = pulse * 240;
    }

    // 2. Stage 7 Ice-Cave Tunnel & Spire Collisions
    if (this.tunnel) {
      const t = this.tunnel;
      if (jetPos.z <= t.zStart - 4 && jetPos.z >= t.zEnd + 4) {
        const radial = Math.hypot(jetPos.x - t.cx, jetPos.y - t.cy);
        // Inside the tunnel Z-span: colliding with the blue ice wall triggers tunnelCrash!
        if (radial > t.radius - 4.5 && radial < t.radius + 14) {
          out.tunnelCrash = true;
        }
      }
    }

    for (const sp of this.spires) {
      if (jetPos.y < sp.yBase + sp.height) {
        const frac = Math.max(0, 1 - (jetPos.y - sp.yBase) / sp.height);
        const radAtY = sp.radius * frac + 2.5;
        if (Math.hypot(jetPos.x - sp.x, jetPos.z - sp.z) < radAtY) {
          out.spireCrash = true;
        }
      }
    }

    // 3. Stage 8 / Training L10 Parachute Supply Crates with wind drift
    for (const c of this.crates) {
      if (c.landed) continue;
      c.vel.x = THREE.MathUtils.lerp(c.vel.x, windX * 1.45, Math.min(1, dt * 2.5));
      c.vel.z *= Math.max(0, 1 - dt * 1.8);
      c.pos.addScaledVector(c.vel, dt);
      c.group.position.copy(c.pos);
      c.group.rotation.z = Math.sin(time * 4) * 0.12;

      const ground = Math.max(this.terrain.getHeight(c.pos.x, c.pos.z), this.terrain.waterLevel);
      if (c.pos.y <= ground + 2.5) {
        c.pos.y = ground + 2.5;
        c.group.position.copy(c.pos);
        c.landed = true;
        // Hide chute once landed
        if (c.group.children[1]) c.group.children[1].visible = false;

        // Check accuracy against active drop zone (or nearest uncompleted zone)
        let dz = this.dropZones[activeDropIdx];
        if (!dz || dz.completed) {
          dz = this.dropZones.find((z) => !z.completed);
        }
        if (dz) {
          const dist = Math.hypot(c.pos.x - dz.x, c.pos.z - dz.z);
          let tier = "MISS";
          let points = 0;
          if (dist <= 30) {
            tier = "BULLSEYE";
            points = 500;
          } else if (dist <= 62) {
            tier = "GOOD";
            points = 300;
          } else if (dist <= 102) {
            tier = "ON TARGET";
            points = 150;
          }
          this.lastDropAccuracy = { dist: Math.round(dist), tier, points };
          if (points > 0) {
            dz.completed = true;
            dz.beam.material.color.setHex(0x34d399);
          }
          out.crateEvents.push({ dist: Math.round(dist), tier, points, hit: points > 0 });
        }
      }
    }

    // 4. Stage 9 Rolling Avalanche
    if (this.avalanche && this.avalanche.active) {
      this.avalanche.z -= this.avalanche.speed * dt;
      this.avalanche.timer = Math.max(0, this.avalanche.timer - dt);
      const vx = 115 * Math.sin(-this.avalanche.z / 290) - 38 * Math.cos(-this.avalanche.z / 520);
      this.avalanche.group.position.set(vx, 18, this.avalanche.z);
      this.avalanche.group.children.forEach((m, i) => {
        m.rotation.x -= dt * (1.8 + (i % 3) * 0.4);
      });
      out.avalancheDist = Math.round(this.avalanche.z - jetPos.z);
      out.avalancheTimeLeft = this.avalanche.timer;
      if (this.avalanche.z <= jetPos.z + 14 || this.avalanche.timer <= 0) {
        out.avalancheCaught = true;
      }
    }

    return out;
  }
}
