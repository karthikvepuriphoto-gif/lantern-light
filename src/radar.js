import * as THREE from "three";

export class RadarSystem {
  constructor(scene, terrain) {
    this.scene = scene;
    this.terrain = terrain;
    this.sites = [];
    this.detection = 0; // 0..100
    this.isExposed = false;
    this.isInShadow = false;
    this.samLocked = false;
    this.timeDetected = 0;

    // Active SAM missile
    this.missile = null;
    this.missileTrail = [];

    // Decoy Wing state
    this.decoyUsesLeft = 1;
    this.decoyTimeLeft = 0;
    this.decoyJets = [];
    this.decoyTarget = new THREE.Vector3(420, 260, 0);
  }

  build(samTemplate) {
    const lms = this.terrain.meta.landmarks;
    // Place 4 Ashfall radar sites on elevated flanking ridges with real valley shadows
    const specs = [
      { name: "Site Alpha", x: lms.frozenLake.x + 250, z: 340, baseYaw: -Math.PI * 0.55, sweepArc: 0.78, sweepSpeed: 0.62, range: 430, coneHalf: 0.30 },
      { name: "Site Beta",  x: lms.twinPeaks.x - 165,  z: 40,  baseYaw:  Math.PI * 0.48, sweepArc: 0.82, sweepSpeed: 0.72, range: 430, coneHalf: 0.30 },
      { name: "Site Gamma", x: lms.ropeBridge.x + 155, z: -200, baseYaw: -Math.PI * 0.52, sweepArc: 0.75, sweepSpeed: 0.78, range: 420, coneHalf: 0.28 },
      { name: "Site Delta", x: lms.sparrowSite.x + 235, z: -410, baseYaw: -Math.PI * 0.58, sweepArc: 0.85, sweepSpeed: 0.84, range: 440, coneHalf: 0.28 },
    ];

    for (let i = 0; i < specs.length; i++) {
      const sp = specs[i];
      const y = this.terrain.getHeight(sp.x, sp.z);
      const group = new THREE.Group();
      group.position.set(sp.x, y - 0.8, sp.z);

      let dishNode = null;
      if (samTemplate) {
        const clone = samTemplate.clone(true);
        clone.scale.setScalar(1.35);
        group.add(clone);
        clone.traverse((o) => {
          if (o.name.includes("RadarPanel")) dishNode = o;
        });
      }

      // Visible sweeping radar cone
      const coneLen = sp.range * 0.92;
      const coneRad = Math.tan(sp.coneHalf) * coneLen;
      const coneGeo = new THREE.ConeGeometry(coneRad, coneLen, 20, 1, true);
      // Orient apex at origin, opening along +Z
      coneGeo.translate(0, -coneLen * 0.5, 0);
      coneGeo.rotateX(-Math.PI / 2);

      const coneMat = new THREE.MeshBasicMaterial({
        color: 0xff5a1f,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const coneMesh = new THREE.Mesh(coneGeo, coneMat);

      const pivot = new THREE.Group();
      pivot.position.set(0, 9.5, 0);
      pivot.add(coneMesh);
      group.add(pivot);

      this.scene.add(group);
      this.sites.push({
        ...sp,
        y,
        dishPos: new THREE.Vector3(sp.x, y + 9.5, sp.z),
        group,
        pivot,
        dishNode,
        coneMesh,
        coneMat,
        phase: i * 1.45,
        beamDir: new THREE.Vector3(0, 0, 1),
      });
    }

    // Build 2 decoy wing visual jets (hidden until activated)
    const decoyMat = new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      emissive: 0x3b82f6,
      emissiveIntensity: 1.5,
      roughness: 0.25,
    });
    for (let i = 0; i < 2; i++) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.ConeGeometry(2.2, 12, 6), decoyMat);
      body.rotateX(-Math.PI / 2);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(11, 0.4, 3.5), decoyMat);
      g.add(body, wing);
      g.visible = false;
      this.scene.add(g);
      this.decoyJets.push(g);
    }
  }

  reset(keepDecoyUses = false) {
    this.detection = 0;
    this.isExposed = false;
    this.isInShadow = false;
    this.samLocked = false;
    this.clearMissile();
    if (!keepDecoyUses) {
      this.decoyUsesLeft = 1;
      this.decoyTimeLeft = 0;
      this.timeDetected = 0;
      for (const dj of this.decoyJets) dj.visible = false;
    }
  }

  activateDecoy(jetPos) {
    if (this.decoyUsesLeft <= 0 || this.decoyTimeLeft > 0) return false;
    this.decoyUsesLeft -= 1;
    this.decoyTimeLeft = 20.0;
    this.detection = 0;
    this.samLocked = false;
    this.clearMissile();
    this.decoyTarget.set(jetPos.x + 360, Math.max(jetPos.y + 180, 290), jetPos.z - 160);
    for (const dj of this.decoyJets) dj.visible = true;
    return true;
  }

  breakLockWithFlare() {
    if (this.samLocked || this.missile) {
      this.samLocked = false;
      this.detection = Math.min(this.detection, 35);
      this.clearMissile();
      return true;
    }
    this.detection = Math.max(0, this.detection - 35);
    return false;
  }

  clearMissile() {
    if (this.missile) {
      this.scene.remove(this.missile.mesh);
      this.missile = null;
    }
    for (const p of this.missileTrail) this.scene.remove(p);
    this.missileTrail.length = 0;
  }

  spawnMissile(fromSite) {
    if (this.missile) return;
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.65, 5.5, 6),
      new THREE.MeshBasicMaterial({ color: 0xffedd5 })
    );
    mesh.position.copy(fromSite.dishPos).add(new THREE.Vector3(0, 4, 0));
    this.scene.add(mesh);
    this.missile = {
      mesh,
      site: fromSite,
      pos: mesh.position.clone(),
      vel: new THREE.Vector3(0, 25, 0),
      life: 9.5,
      speed: 132,
    };
  }

  update(dt, time, jetPos, onMissileHit) {
    let decoyActive = false;
    if (this.decoyTimeLeft > 0) {
      this.decoyTimeLeft = Math.max(0, this.decoyTimeLeft - dt);
      decoyActive = this.decoyTimeLeft > 0;
      const t = 20 - this.decoyTimeLeft;
      this.decoyTarget.set(
        340 + Math.sin(t * 0.55) * 140,
        290 + Math.cos(t * 0.4) * 35,
        jetPos.z - 220 - t * 14
      );
      this.decoyJets.forEach((dj, idx) => {
        dj.visible = decoyActive;
        dj.position.set(
          this.decoyTarget.x + (idx === 0 ? -24 : 24),
          this.decoyTarget.y + (idx === 0 ? 8 : -8),
          this.decoyTarget.z + idx * 18
        );
        dj.lookAt(this.decoyTarget.x, this.decoyTarget.y, this.decoyTarget.z - 100);
      });
    }

    let exposedNow = false;
    let inConeBlocked = false;
    let trackingSite = null;
    const toJet = new THREE.Vector3();

    for (const s of this.sites) {
      if (decoyActive) {
        // Pull all radar beams upward & east toward Decoy Wing!
        s.pivot.lookAt(this.decoyTarget);
        s.coneMat.color.setHex(0x60a5fa);
        s.coneMat.opacity = 0.22;
        if (s.dishNode) s.dishNode.rotation.y += dt * 3.5;
        continue;
      }

      const yaw = s.baseYaw + Math.sin(time * s.sweepSpeed + s.phase) * s.sweepArc;
      const pitch = -0.18; // Sweep downward across valley floor
      s.pivot.rotation.set(pitch, yaw, 0, "YXZ");
      if (s.dishNode) s.dishNode.rotation.y = yaw;

      s.beamDir.set(0, 0, 1).applyEuler(s.pivot.rotation).normalize();
      toJet.subVectors(jetPos, s.dishPos);
      const dist = toJet.length();

      let siteSeesJet = false;
      if (dist < s.range && dist > 8) {
        toJet.divideScalar(dist);
        const ang = Math.acos(THREE.MathUtils.clamp(s.beamDir.dot(toJet), -1, 1));
        if (ang < s.coneHalf * 1.05) {
          const los = this.terrain.hasLineOfSight(
            s.dishPos.x, s.dishPos.y, s.dishPos.z,
            jetPos.x, jetPos.y, jetPos.z,
            22
          );
          if (los) {
            siteSeesJet = true;
            exposedNow = true;
            trackingSite = s;
          } else {
            inConeBlocked = true;
          }
        }
      }

      if (siteSeesJet) {
        s.coneMat.color.setHex(0xff1e1e);
        s.coneMat.opacity = 0.34;
      } else {
        s.coneMat.color.setHex(0xff6b2b);
        s.coneMat.opacity = 0.16;
      }
    }

    this.isExposed = exposedNow;
    this.isInShadow = !exposedNow && (inConeBlocked || !decoyActive);

    if (decoyActive) {
      this.detection = Math.max(0, this.detection - dt * 55);
      this.samLocked = false;
    } else if (exposedNow) {
      this.timeDetected += dt;
      this.detection = Math.min(100, this.detection + dt * 44);
      if (this.detection >= 100 && !this.samLocked) {
        this.samLocked = true;
        if (trackingSite) this.spawnMissile(trackingSite);
      }
    } else {
      // Behind ridge or out of beam: detection drains rapidly
      this.detection = Math.max(0, this.detection - dt * 36);
      if (this.samLocked && this.detection < 55) {
        this.samLocked = false;
        this.clearMissile();
      }
    }

    // Update SAM interceptor missile
    if (this.missile) {
      const m = this.missile;
      m.life -= dt;
      const los = this.terrain.hasLineOfSight(m.pos.x, m.pos.y, m.pos.z, jetPos.x, jetPos.y, jetPos.z, 12);
      if (!los || m.life <= 0) {
        // Broke line of sight behind ridge -> missile loses lock!
        this.samLocked = false;
        this.clearMissile();
      } else {
        const dir = new THREE.Vector3().subVectors(jetPos, m.pos).normalize();
        m.vel.lerp(dir.multiplyScalar(m.speed), Math.min(1, dt * 4.2));
        m.pos.addScaledVector(m.vel, dt);
        m.mesh.position.copy(m.pos);
        m.mesh.lookAt(m.pos.clone().add(m.vel));

        // Check terrain collision for missile
        if (m.pos.y < this.terrain.getHeight(m.pos.x, m.pos.z) + 1.5) {
          this.samLocked = false;
          this.clearMissile();
        } else if (m.pos.distanceTo(jetPos) < 11.5) {
          this.samLocked = false;
          this.clearMissile();
          if (onMissileHit) onMissileHit();
        }
      }
    }

    return {
      exposed: this.isExposed,
      inShadow: this.isInShadow,
      decoyActive,
      detection: this.detection,
      samLocked: this.samLocked,
    };
  }
}
