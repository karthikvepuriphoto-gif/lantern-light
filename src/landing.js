import * as THREE from "three";

export const RUNWAY = {
  x: -17,
  y: 24.0,
  zCenter: 660,
  zSouth: 820,   // Threshold 36 (approach from z > 900 heading north -Z)
  zNorth: 500,   // Far end (Runway 18)
  length: 320,
  width: 34,
  papiZ: 772,    // Touchdown aim point / PAPI abeam Z
  glideDeg: 5.8, // Ideal approach glide slope in degrees
};

function makeRunwayTexture() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 2048;
  const ctx = c.getContext("2d");

  // Asphalt base
  ctx.fillStyle = "#2b303a";
  ctx.fillRect(0, 0, 512, 2048);

  // Subtle asphalt grain
  ctx.fillStyle = "rgba(255,255,255,0.03)";
  for (let i = 0; i < 1600; i++) {
    ctx.fillRect(Math.random() * 512, Math.random() * 2048, 3, 6);
  }

  // Edge stripes
  ctx.fillStyle = "#e2e8f0";
  ctx.fillRect(18, 0, 10, 2048);
  ctx.fillRect(484, 0, 10, 2048);

  // Threshold piano keys (both ends)
  const drawPianoKeys = (yStart) => {
    ctx.fillStyle = "#f8fafc";
    for (let i = 0; i < 8; i++) {
      const x = 48 + i * 54;
      if (i === 3 || i === 4) continue;
      ctx.fillRect(x, yStart, 32, 110);
    }
  };
  drawPianoKeys(28);
  drawPianoKeys(1910);

  // Runway numbers "36" at south end (bottom of texture) and "18" at north end
  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 92px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("36", 256, 1790);
  ctx.save();
  ctx.translate(256, 258);
  ctx.rotate(Math.PI);
  ctx.fillText("18", 0, 0);
  ctx.restore();

  // Touchdown aiming bars
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(110, 1520, 44, 150);
  ctx.fillRect(358, 1520, 44, 150);
  ctx.fillRect(110, 380, 44, 150);
  ctx.fillRect(358, 380, 44, 150);

  // Dashed centerline
  ctx.fillStyle = "#f1f5f9";
  for (let y = 340; y < 1710; y += 110) {
    ctx.fillRect(248, y, 16, 60);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export class KestrelRunway {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.papiLights = [];
    this.papiStates = ["white", "white", "red", "red"];
    this.windsockPivot = null;
    this.windsockSegs = [];
    this.guideGroup = new THREE.Group();
    this.group.add(this.guideGroup);

    this.buildRunway();
    this.buildEdgeLights();
    this.buildPAPI();
    this.buildWindsock();
    this.buildBaseStructures();
    this.buildApproachGuides();
    this.setApproachGuidesVisible(false);
  }

  buildRunway() {
    // Concrete apron shoulder
    const apron = new THREE.Mesh(
      new THREE.BoxGeometry(RUNWAY.width + 12, 0.35, RUNWAY.length + 18),
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.92 })
    );
    apron.position.set(RUNWAY.x, RUNWAY.y - 0.08, RUNWAY.zCenter);
    apron.receiveShadow = true;
    this.group.add(apron);

    // Asphalt strip with markings
    const stripGeo = new THREE.PlaneGeometry(RUNWAY.width, RUNWAY.length);
    stripGeo.rotateX(-Math.PI / 2);
    const stripMat = new THREE.MeshStandardMaterial({
      map: makeRunwayTexture(),
      roughness: 0.85,
      metalness: 0.05,
    });
    const strip = new THREE.Mesh(stripGeo, stripMat);
    strip.position.set(RUNWAY.x, RUNWAY.y + 0.14, RUNWAY.zCenter);
    strip.receiveShadow = true;
    this.group.add(strip);
  }

  buildEdgeLights() {
    const bulbGeo = new THREE.SphereGeometry(0.75, 6, 6);
    const postGeo = new THREE.CylinderGeometry(0.15, 0.2, 1.1, 5);
    const postMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
    const greenMat = new THREE.MeshBasicMaterial({ color: 0x34d399 });
    const redMat = new THREE.MeshBasicMaterial({ color: 0xf87171 });

    // Side edge lights every 28m
    for (let z = RUNWAY.zNorth; z <= RUNWAY.zSouth; z += 28) {
      for (const side of [-1, 1]) {
        const lx = RUNWAY.x + side * (RUNWAY.width * 0.5 + 1.8);
        const post = new THREE.Mesh(postGeo, postMat);
        post.position.set(lx, RUNWAY.y + 0.55, z);
        this.group.add(post);

        const bulb = new THREE.Mesh(bulbGeo, whiteMat);
        bulb.position.set(lx, RUNWAY.y + 1.25, z);
        this.group.add(bulb);
      }
    }

    // Green threshold lights (south end, zSouth) & Red stop-end lights (north end, zNorth)
    for (let i = -3; i <= 3; i++) {
      const lx = RUNWAY.x + i * 4.8;
      const gBulb = new THREE.Mesh(bulbGeo, greenMat);
      gBulb.position.set(lx, RUNWAY.y + 1.0, RUNWAY.zSouth + 1.8);
      this.group.add(gBulb);

      const rBulb = new THREE.Mesh(bulbGeo, redMat);
      rBulb.position.set(lx, RUNWAY.y + 1.0, RUNWAY.zNorth - 1.8);
      this.group.add(rBulb);
    }
  }

  buildPAPI() {
    // 4 PAPI units on left (west) side of touchdown zone (z = 852)
    const housingGeo = new THREE.BoxGeometry(2.6, 1.5, 1.8);
    const housingMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
    const lampGeo = new THREE.SphereGeometry(1.15, 8, 8);

    for (let i = 0; i < 4; i++) {
      const px = RUNWAY.x - RUNWAY.width * 0.5 - 6.5 - i * 4.2;
      const housing = new THREE.Mesh(housingGeo, housingMat);
      housing.position.set(px, RUNWAY.y + 0.9, RUNWAY.papiZ);
      this.group.add(housing);

      const lampMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const lamp = new THREE.Mesh(lampGeo, lampMat);
      lamp.position.set(px, RUNWAY.y + 1.35, RUNWAY.papiZ + 0.95);
      this.group.add(lamp);
      this.papiLights.push(lampMat);
    }
  }

  buildWindsock() {
    const wx = RUNWAY.x + RUNWAY.width * 0.5 + 11;
    const wz = RUNWAY.papiZ - 6;
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.25, 11, 6),
      new THREE.MeshLambertMaterial({ color: 0xe2e8f0 })
    );
    pole.position.set(wx, RUNWAY.y + 5.5, wz);
    this.group.add(pole);

    this.windsockPivot = new THREE.Group();
    this.windsockPivot.position.set(wx, RUNWAY.y + 10.6, wz);
    this.group.add(this.windsockPivot);

    const colors = [0xf97316, 0xf8fafc, 0xf97316, 0xf8fafc, 0xf97316];
    for (let i = 0; i < 5; i++) {
      const r1 = 0.85 - i * 0.11;
      const r2 = 0.85 - (i + 1) * 0.11;
      const segGeo = new THREE.CylinderGeometry(r2, r1, 1.15, 8, 1, true);
      segGeo.rotateZ(-Math.PI / 2);
      const seg = new THREE.Mesh(
        segGeo,
        new THREE.MeshLambertMaterial({ color: colors[i], side: THREE.DoubleSide })
      );
      seg.position.set(0.6 + i * 1.1, 0, 0);
      this.windsockPivot.add(seg);
      this.windsockSegs.push(seg);
    }
  }

  buildBaseStructures() {
    const bx = RUNWAY.x + RUNWAY.width * 0.5 + 24;
    // Hangar
    const hangar = new THREE.Mesh(
      new THREE.BoxGeometry(22, 10, 28),
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.78 })
    );
    hangar.position.set(bx + 4, RUNWAY.y + 5, RUNWAY.zCenter - 26);
    this.group.add(hangar);

    // Control tower
    const tower = new THREE.Mesh(
      new THREE.BoxGeometry(9, 20, 9),
      new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.72 })
    );
    tower.position.set(bx, RUNWAY.y + 10, RUNWAY.zCenter + 22);
    this.group.add(tower);

    const cab = new THREE.Mesh(
      new THREE.BoxGeometry(11.5, 4.5, 11.5),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.65 })
    );
    cab.position.set(bx, RUNWAY.y + 21.5, RUNWAY.zCenter + 22);
    this.group.add(cab);

    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.9, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0x34d399 })
    );
    beacon.position.set(bx, RUNWAY.y + 25.2, RUNWAY.zCenter + 22);
    this.group.add(beacon);
  }

  buildApproachGuides() {
    // 3 translucent glowing approach hoops leading into Runway 36 along the 5.8-deg glide slope
    const dists = [110, 185, 255];
    const slope = Math.tan((RUNWAY.glideDeg * Math.PI) / 180);
    for (const d of dists) {
      const gz = RUNWAY.papiZ + d;
      const gy = RUNWAY.y + 3 + d * slope;
      const hoop = new THREE.Mesh(
        new THREE.TorusGeometry(20, 0.9, 8, 28),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.42 })
      );
      hoop.position.set(RUNWAY.x, gy, gz);
      this.guideGroup.add(hoop);
    }
  }

  setApproachGuidesVisible(v) {
    this.guideGroup.visible = Boolean(v);
  }

  isOnRunway(x, z, margin = 1.5) {
    return (
      Math.abs(x - RUNWAY.x) <= RUNWAY.width * 0.5 + margin &&
      z >= RUNWAY.zNorth - margin &&
      z <= RUNWAY.zSouth + margin
    );
  }

  isLinedUp(pos, yaw) {
    const dx = Math.abs(pos.x - RUNWAY.x);
    const dz = pos.z - RUNWAY.papiZ;
    // Heading roughly north (yaw ~ 0 mod 2pi) or already on runway
    const normYaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    const headingNorth = Math.abs(normYaw) < 0.72;
    return dx < 95 && dz > -280 && dz < 680 && (headingNorth || this.isOnRunway(pos.x, pos.z, 8));
  }

  update(dt, elapsed, planePos, windX = 0) {
    // Animate windsock
    if (this.windsockPivot) {
      const windDir = windX >= 0 ? 0 : Math.PI;
      const droop = Math.abs(windX) > 2 ? 0.08 : 0.34;
      this.windsockPivot.rotation.y = windDir + Math.sin(elapsed * 2.6) * 0.14;
      this.windsockPivot.rotation.z = -droop + Math.sin(elapsed * 5.2) * 0.06;
      for (let i = 0; i < this.windsockSegs.length; i++) {
        this.windsockSegs[i].position.y = Math.sin(elapsed * 6.5 - i * 0.8) * (0.06 + i * 0.03);
      }
    }

    // Update PAPI lights based on aircraft approach angle to papiZ
    const dist = Math.max(12, planePos.z - RUNWAY.papiZ);
    const altAboveRw = Math.max(0, planePos.y - RUNWAY.y);
    const angleDeg = (Math.atan2(altAboveRw, dist) * 180) / Math.PI;

    // PAPI thresholds around 5.8 deg: 4.0, 5.1, 6.5, 7.6
    const thresholds = [4.0, 5.1, 6.5, 7.6];
    let whiteCount = 0;
    for (let i = 0; i < 4; i++) {
      const isWhite = angleDeg > thresholds[i];
      if (isWhite) whiteCount++;
      this.papiStates[i] = isWhite ? "white" : "red";
      this.papiLights[i].color.setHex(isWhite ? 0xfefce8 : 0xef4444);
    }

    // Gentle pulse on approach hoops
    if (this.guideGroup.visible) {
      const pulse = 0.3 + 0.16 * Math.sin(elapsed * 3.5);
      for (const h of this.guideGroup.children) {
        h.material.opacity = pulse;
      }
    }

    return {
      angleDeg,
      whiteCount,
      papiStates: this.papiStates,
      glideStatus:
        whiteCount === 2 ? "ON GLIDE" :
        whiteCount > 2 ? "HIGH" : "LOW",
    };
  }

  static gradeTouchdown(sinkRate, centerlineOffset, speed) {
    // sinkRate is positive m/s downward
    if (sinkRate <= 4.0 && centerlineOffset <= 6.0 && speed <= 58) {
      return { grade: "BUTTER", points: 300, stars: 1, color: "#34d399" };
    }
    if (sinkRate <= 7.5 && centerlineOffset <= 11.5 && speed <= 70) {
      return { grade: "GOOD", points: 200, stars: 1, color: "#38bdf8" };
    }
    return { grade: "FIRM", points: 100, stars: 1, color: "#fbbf24" };
  }
}
