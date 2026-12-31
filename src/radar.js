import * as THREE from "three";

export class RadarSystem {
  constructor(scene, terrain) {
    this.scene = scene;
    this.terrain = terrain;
    this.samTemplate = null;
    this.sitesGroup = new THREE.Group();
    this.scene.add(this.sitesGroup);

    this.sites = [];
    this.detection = 0;
    this.isExposed = false;
    this.isInShadow = false;
    this.samLocked = false;
    this.timeDetected = 0;
    this.practiceMode = false;
    this.rangeMult = 1.0;

    this.missile = null;

    // Decoy Wing state + Stage 5 custom drawn route
    this.decoyUsesLeft = 1;
    this.decoyTimeLeft = 0;
    this.decoyDuration = 20.0;
    this.decoyJets = [];
    this.decoyTarget = new THREE.Vector3(420, 260, 0);
    this.decoyRoute = null; // Array of THREE.Vector3 waypoints
    this.decoyRouteLine = null;
  }

  initTemplate(samTemplate) {
    this.samTemplate = samTemplate;
    // Build 2 decoy wing visual jets
    const decoyMat = new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      emissive: 0x3b82f6,
      emissiveIntensity: 1.6,
      roughness: 0.25,
    });
    for (let i = 0; i < 2; i++) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.ConeGeometry(2.4, 13, 6), decoyMat);
      body.rotateX(-Math.PI / 2);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(12, 0.45, 3.8), decoyMat);
      g.add(body, wing);
      g.visible = false;
      this.scene.add(g);
      this.decoyJets.push(g);
    }
  }

  configureForStage(specs, opts = {}) {
    while (this.sitesGroup.children.length > 0) {
      this.sitesGroup.remove(this.sitesGroup.children[0]);
    }
    this.sites.length = 0;
    this.practiceMode = Boolean(opts.practiceMode);
    this.rangeMult = opts.rangeMult ?? 1.0;

    for (let i = 0; i < specs.length; i++) {
      const sp = specs[i];
      const effRange = sp.range * this.rangeMult;
      const y = this.terrain.getHeight(sp.x, sp.z);
      const group = new THREE.Group();
      group.position.set(sp.x, y - 0.8, sp.z);

      let dishNode = null;
      if (this.samTemplate) {
        const clone = this.samTemplate.clone(true);
        clone.scale.setScalar(1.35);
        group.add(clone);
        clone.traverse((o) => {
          if (o.name.includes("RadarPanel")) dishNode = o;
        });
      }

      const coneLen = effRange * 0.92;
      const coneRad = Math.tan(sp.coneHalf) * coneLen;
      const coneGeo = new THREE.ConeGeometry(coneRad, coneLen, 20, 1, true);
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

      this.sitesGroup.add(group);
      this.sites.push({
        ...sp,
        range: effRange,
        y,
        dishPos: new THREE.Vector3(sp.x, y + 9.5, sp.z),
        group,
        pivot,
        dishNode,
        coneMesh,
        coneMat,
        phase: i * 1.35,
        beamDir: new THREE.Vector3(0, 0, 1),
        blindTimer: 0,
      });
    }
  }

  reset(keepDecoyUses = false, decoyUses = 1) {
    this.detection = 0;
    this.isExposed = false;
    this.isInShadow = false;
    this.samLocked = false;
    this.clearMissile();
    for (const s of this.sites) s.blindTimer = 0;
    if (!keepDecoyUses) {
      this.decoyUsesLeft = decoyUses;
      this.decoyTimeLeft = 0;
      this.timeDetected = 0;
      this.decoyRoute = null;
      this.clearRouteLine();
      for (const dj of this.decoyJets) dj.visible = false;
    }
  }

  clearRouteLine() {
    if (this.decoyRouteLine) {
      this.scene.remove(this.decoyRouteLine);
      this.decoyRouteLine.geometry.dispose();
      this.decoyRouteLine.material.dispose();
      this.decoyRouteLine = null;
    }
  }

  activateDecoy(jetPos, customWaypoints = null) {
    if (this.decoyUsesLeft <= 0 || this.decoyTimeLeft > 0) return false;
    this.decoyUsesLeft -= 1;
    this.decoyTimeLeft = this.decoyDuration;
    this.detection = 0;
    this.samLocked = false;
    this.clearMissile();
    this.clearRouteLine();

    if (customWaypoints && customWaypoints.length >= 2) {
      this.decoyRoute = customWaypoints.map((pt) => {
        const y = Math.max(this.terrain.getHeight(pt.x, pt.z) + 95, 245);
        return new THREE.Vector3(pt.x, y, pt.z);
      });
      const geo = new THREE.BufferGeometry().setFromPoints(this.decoyRoute);
      const mat = new THREE.LineBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.9 });
      this.decoyRouteLine = new THREE.Line(geo, mat);
      this.scene.add(this.decoyRouteLine);
      this.decoyTarget.copy(this.decoyRoute[0]);
    } else {
      this.decoyRoute = null;
      this.decoyTarget.set(jetPos.x + 340, Math.max(jetPos.y + 180, 290), jetPos.z - 160);
    }

    for (const dj of this.decoyJets) dj.visible = true;
    return true;
  }

  breakLockWithFlare(jetPos = null) {
    if (jetPos) {
      this.blindNearbyRadars(jetPos, 350, 6.5);
    }
    if (this.samLocked || this.missile) {
      this.samLocked = false;
      this.detection = Math.min(this.detection, 28);
      this.clearMissile();
      return true;
    }
    this.detection = Math.max(0, this.detection - 35);
    return false;
  }

  blindNearbyRadars(pos, radius = 350, duration = 6.5) {
    for (const s of this.sites) {
      if (s.dishPos.distanceTo(pos) <= radius) {
        s.blindTimer = Math.max(s.blindTimer, duration);
      }
    }
  }

  forcePracticeLock() {
    this.detection = 100;
    this.samLocked = true;
    if (this.sites.length > 0) this.spawnMissile(this.sites[0]);
  }

  clearMissile() {
    if (this.missile) {
      this.scene.remove(this.missile.mesh);
      this.missile = null;
    }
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
      speed: this.practiceMode ? 78 : 128,
    };
  }

  // Check if any world point (e.g., Lantern 2 helicopter in Stage 2) is exposed to an active radar beam
  isPointExposed(pointPos) {
    if (this.decoyTimeLeft > 0) return false;
    const toPt = new THREE.Vector3();
    for (const s of this.sites) {
      if (s.blindTimer > 0) continue;
      toPt.subVectors(pointPos, s.dishPos);
      const dist = toPt.length();
      if (dist < s.range && dist > 8) {
        toPt.divideScalar(dist);
        const ang = Math.acos(THREE.MathUtils.clamp(s.beamDir.dot(toPt), -1, 1));
        if (ang < s.coneHalf * 1.05) {
          if (this.terrain.hasLineOfSight(s.dishPos.x, s.dishPos.y, s.dishPos.z, pointPos.x, pointPos.y, pointPos.z, 20)) {
            return true;
          }
        }
      }
    }
    return false;
  }

  update(dt, time, jetPos, onMissileHit) {
    let decoyActive = false;
    if (this.decoyTimeLeft > 0) {
      this.decoyTimeLeft = Math.max(0, this.decoyTimeLeft - dt);
      decoyActive = this.decoyTimeLeft > 0;
      const progress = 1 - this.decoyTimeLeft / this.decoyDuration;

      if (this.decoyRoute && this.decoyRoute.length >= 2) {
        const segs = this.decoyRoute.length - 1;
        const scaled = Math.min(segs - 0.0001, progress * segs);
        const idx = Math.floor(scaled);
        const frac = scaled - idx;
        this.decoyTarget.lerpVectors(this.decoyRoute[idx], this.decoyRoute[idx + 1], frac);
      } else {
        const t = this.decoyDuration - this.decoyTimeLeft;
        this.decoyTarget.set(
          340 + Math.sin(t * 0.55) * 140,
          290 + Math.cos(t * 0.4) * 35,
          jetPos.z - 220 - t * 14
        );
      }

      const lookAhead = this.decoyTarget.clone().add(new THREE.Vector3(0, 0, -60));
      this.decoyJets.forEach((dj, idx) => {
        dj.visible = decoyActive;
        dj.position.set(
          this.decoyTarget.x + (idx === 0 ? -24 : 24),
          this.decoyTarget.y + (idx === 0 ? 8 : -8),
          this.decoyTarget.z + idx * 18
        );
        dj.lookAt(lookAhead);
      });
      if (!decoyActive) this.clearRouteLine();
    }

    let exposedNow = false;
    let inConeBlocked = false;
    let trackingSite = null;
    const toJet = new THREE.Vector3();

    for (const s of this.sites) {
      if (s.blindTimer > 0) {
        s.blindTimer = Math.max(0, s.blindTimer - dt);
      }

      if (decoyActive) {
        s.pivot.lookAt(this.decoyTarget);
        s.coneMat.color.setHex(0x60a5fa);
        s.coneMat.opacity = 0.22;
        if (s.dishNode) s.dishNode.rotation.y += dt * 3.5;
        continue;
      }

      if (s.blindTimer > 0) {
        // Blinded by flare — beam tilts skyward & turns pale amber
        s.pivot.rotation.set(0.65, s.baseYaw, 0, "YXZ");
        s.coneMat.color.setHex(0xfde68a);
        s.coneMat.opacity = 0.08;
        continue;
      }

      const yaw = s.baseYaw + Math.sin(time * s.sweepSpeed + s.phase) * s.sweepArc;
      const pitch = -0.18;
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
      this.detection = Math.min(100, this.detection + dt * 42);
      if (this.detection >= 100 && !this.samLocked) {
        this.samLocked = true;
        if (trackingSite) this.spawnMissile(trackingSite);
      }
    } else {
      this.detection = Math.max(0, this.detection - dt * 36);
      if (this.samLocked && this.detection < 55 && !this.practiceMode) {
        this.samLocked = false;
        this.clearMissile();
      }
    }

    if (this.missile) {
      const m = this.missile;
      m.life -= dt;
      const los = this.terrain.hasLineOfSight(m.pos.x, m.pos.y, m.pos.z, jetPos.x, jetPos.y, jetPos.z, 12);
      if (!los || m.life <= 0) {
        this.samLocked = false;
        this.clearMissile();
      } else {
        const dir = new THREE.Vector3().subVectors(jetPos, m.pos).normalize();
        m.vel.lerp(dir.multiplyScalar(m.speed), Math.min(1, dt * 4.2));
        m.pos.addScaledVector(m.vel, dt);
        m.mesh.position.copy(m.pos);
        m.mesh.lookAt(m.pos.clone().add(m.vel));

        if (m.pos.y < this.terrain.getHeight(m.pos.x, m.pos.z) + 1.5) {
          this.samLocked = false;
          this.clearMissile();
        } else if (m.pos.distanceTo(jetPos) < 11.5) {
          this.samLocked = false;
          this.clearMissile();
          if (!this.practiceMode && onMissileHit) onMissileHit();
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
