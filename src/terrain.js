import * as THREE from "three";

function makeSoftCircleTexture(r, g, b, innerAlpha = 0.85, size = 128) {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.06, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0, `rgba(${r},${g},${b},${innerAlpha})`);
  grad.addColorStop(0.55, `rgba(${r},${g},${b},${innerAlpha * 0.45})`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export class VarunaTerrain {
  constructor(scene) {
    this.scene = scene;
    this.meta = null;
    this.heights = null;
    this.worldSize = 2200;
    this.gridRes = 200;
    this.half = 1100;
    this.step = 2200 / 199;
    this.waterLevel = 18.0;

    this.terrainMesh = null;
    this.waterMesh = null;
    this.skyMat = null;
    this.clouds = [];
    this.smokeParticles = [];
    this.smokeOrigin = new THREE.Vector3();
    this.canopyMesh = null;
    this.flareCoreMesh = null;
    this.flareLight = null;
    this.textures = {};
    this.quality = "high";

    // Stage-specific dynamic props
    this.stagePropsGroup = new THREE.Group();
    this.scene.add(this.stagePropsGroup);
    this.ringsGroup = new THREE.Group();
    this.scene.add(this.ringsGroup);
    this.activeRings = [];

    // Stage 4 Snowstorm particles & lightning
    this.snowPoints = null;
    this.snowEnabled = false;
    this.lightningTimer = 4.0;
    this.lightningFlash = 0;
  }

  async load() {
    const [metaRes, binRes] = await Promise.all([
      fetch("./data/heightmap_meta.json"),
      fetch("./data/heightmap.bin"),
    ]);
    this.meta = await metaRes.json();
    const buf = await binRes.arrayBuffer();
    this.heights = new Float32Array(buf);
    this.worldSize = this.meta.worldSize;
    this.gridRes = this.meta.gridRes;
    this.half = this.worldSize * 0.5;
    this.step = this.worldSize / (this.gridRes - 1);
    this.waterLevel = this.meta.waterLevel;
    this.flattenRunwayArea();

    const loader = new THREE.TextureLoader();
    const loadTex = (url, isColor = false) =>
      new Promise((resolve) => {
        loader.load(url, (t) => {
          t.wrapS = THREE.RepeatWrapping;
          t.wrapT = THREE.RepeatWrapping;
          t.repeat.set(26, 26);
          if (isColor) t.colorSpace = THREE.SRGBColorSpace;
          resolve(t);
        });
      });

    const [diffuse, normal, rough] = await Promise.all([
      loadTex("./textures/cliff_diffuse.jpg", true),
      loadTex("./textures/cliff_nor_gl.jpg", false),
      loadTex("./textures/cliff_rough.jpg", false),
    ]);
    this.textures = { diffuse, normal, rough };
  }

  flattenRunwayArea() {
    // Smoothly flatten Kestrel Base Runway 36 (x=-17, z=580..900 -> heightmap by=-z=-900..-580) to y=24.0
    const rx = -17.0;
    const rzMin = 480.0;
    const rzMax = 880.0;
    const flatHalfW = 28.0;
    const rampW = 55.0;
    const rampZ = 60.0;
    const targetH = 24.0;
    const res = this.gridRes;
    for (let iy = 0; iy < res; iy++) {
      const by = -this.half + iy * this.step;
      const wz = -by;
      let dz = 0;
      if (wz < rzMin) dz = rzMin - wz;
      else if (wz > rzMax) dz = wz - rzMax;
      if (dz >= rampZ) continue;
      const fz = dz <= 0 ? 1.0 : 0.5 * (1 + Math.cos((Math.PI * dz) / rampZ));
      for (let ix = 0; ix < res; ix++) {
        const wx = -this.half + ix * this.step;
        const dx = Math.max(0, Math.abs(wx - rx) - flatHalfW);
        if (dx >= rampW) continue;
        const fx = dx <= 0 ? 1.0 : 0.5 * (1 + Math.cos((Math.PI * dx) / rampW));
        const w = fx * fz;
        const idx = iy * res + ix;
        this.heights[idx] = this.heights[idx] * (1 - w) + targetH * w;
      }
    }
  }

  getHeight(x, z) {
    const bx = x;
    const by = -z;
    const fx = (bx + this.half) / this.step;
    const fy = (by + this.half) / this.step;
    const maxIdx = this.gridRes - 2;
    const ix = Math.max(0, Math.min(maxIdx, Math.floor(fx)));
    const iy = Math.max(0, Math.min(maxIdx, Math.floor(fy)));
    const tx = Math.max(0, Math.min(1, fx - ix));
    const ty = Math.max(0, Math.min(1, fy - iy));
    const res = this.gridRes;
    const h00 = this.heights[iy * res + ix];
    const h10 = this.heights[iy * res + ix + 1];
    const h01 = this.heights[(iy + 1) * res + ix];
    const h11 = this.heights[(iy + 1) * res + ix + 1];
    const h0 = h00 * (1 - tx) + h10 * tx;
    const h1 = h01 * (1 - tx) + h11 * tx;
    return h0 * (1 - ty) + h1 * ty;
  }

  hasLineOfSight(ax, ay, az, bx, by, bz, steps = 20) {
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = ax + (bx - ax) * t;
      const y = ay + (by - ay) * t;
      const z = az + (bz - az) * t;
      const th = this.getHeight(x, z);
      if (y < th + 2.2) return false;
    }
    return true;
  }

  toThreePos(lm) {
    return new THREE.Vector3(lm.x, lm.h ?? this.getHeight(lm.x, -lm.y), -lm.y);
  }

  build(quality = "high") {
    this.quality = quality;
    this.buildTerrainMesh(quality);
    this.buildSkyAndWater();
    this.buildLandmarks();
    this.buildCloudBanks(quality);
    this.buildSnowSystem();
  }

  rebuildQuality(quality) {
    if (this.quality === quality) return;
    this.quality = quality;
    if (this.terrainMesh) {
      this.scene.remove(this.terrainMesh);
      this.terrainMesh.geometry.dispose();
      this.terrainMesh.material.dispose();
      this.terrainMesh = null;
    }
    this.buildTerrainMesh(quality);
  }

  applyAtmosphere(atmo, sunLight, hemiLight) {
    if (this.skyMat) {
      this.skyMat.uniforms.uTop.value.setHex(atmo.skyTop);
      this.skyMat.uniforms.uMid.value.setHex(atmo.skyMid);
      this.skyMat.uniforms.uHorizon.value.setHex(atmo.skyHorizon);
      this.skyMat.uniforms.uSunDir.value.set(...atmo.sunPos).normalize();
    }
    if (this.scene.fog) {
      this.scene.fog.color.setHex(atmo.fogColor);
      this.scene.fog.density = atmo.fogDensity;
    }
    if (sunLight) {
      sunLight.color.setHex(atmo.sunColor);
      sunLight.intensity = atmo.sunIntensity;
      sunLight.position.set(...atmo.sunPos);
    }
    if (hemiLight) {
      hemiLight.color.setHex(atmo.hemiSky);
      hemiLight.groundColor.setHex(atmo.hemiGround);
      hemiLight.intensity = atmo.hemiIntensity;
    }
  }

  setSmokePosition(x, z) {
    const y = this.getHeight(x, z);
    this.smokeOrigin.set(x, y, z);
    if (this.canopyMesh) this.canopyMesh.position.set(x, y + 0.5, z);
    if (this.flareCoreMesh) this.flareCoreMesh.position.set(x + 5, y + 1.5, z + 2);
    if (this.flareLight) this.flareLight.position.set(x + 5, y + 8, z + 2);
    for (const s of this.smokeParticles) {
      s.userData.baseX = x + 5;
      s.userData.baseY = y + 2;
      s.userData.baseZ = z + 2;
    }
  }

  setStageProps(stageId) {
    // Clear previous stage-specific props
    while (this.stagePropsGroup.children.length > 0) {
      this.stagePropsGroup.remove(this.stagePropsGroup.children[0]);
    }
    this.snowEnabled = stageId === "stage4";
    if (this.snowPoints) this.snowPoints.visible = this.snowEnabled;

    const lms = this.meta.landmarks;
    // Reset smoke to default Sparrow site unless overridden
    if (stageId === "stage5") {
      this.setSmokePosition(45, -690);
    } else if (stageId === "training") {
      this.setSmokePosition(lms.twinPeaks.x - 15, 220);
    } else {
      this.setSmokePosition(lms.sparrowSite.x, -lms.sparrowSite.y);
    }

    // Stage 2: Green Extraction Zone Beacon at Southern Valley Mouth
    if (stageId === "stage2") {
      const ex = lms.start.x;
      const ez = 740;
      const ey = Math.max(this.getHeight(ex, ez), this.waterLevel) + 12;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(32, 2.2, 10, 32),
        new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.78 })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(ex, ey, ez);
      this.stagePropsGroup.add(ring);

      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(10, 26, 130, 16, 1, true),
        new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
      );
      pillar.position.set(ex, ey + 65, ez);
      this.stagePropsGroup.add(pillar);
    }

    // Stage 3: Two dramatic Stone Canyon Arches to fly under!
    if (stageId === "stage3") {
      const archMat = new THREE.MeshStandardMaterial({ color: 0x7c7874, roughness: 0.88, metalness: 0.05 });
      const archSpecs = [
        { x: lms.twinPeaks.x + 28, z: -20, radius: 74, tube: 11 },
        { x: lms.ropeBridge.x - 18, z: -360, radius: 72, tube: 11 },
      ];
      for (const a of archSpecs) {
        const ay = Math.max(this.getHeight(a.x, a.z), this.waterLevel) + 14;
        const arch = new THREE.Mesh(new THREE.TorusGeometry(a.radius, a.tube, 8, 22, Math.PI), archMat);
        arch.position.set(a.x, ay, a.z);
        this.stagePropsGroup.add(arch);

        // Subtle golden guide chevron under the arch
        const guide = new THREE.Mesh(
          new THREE.TorusGeometry(26, 1.4, 8, 24),
          new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.55 })
        );
        guide.position.set(a.x, ay + 34, a.z);
        this.stagePropsGroup.add(guide);
      }
    }
  }

  // Training Golden Rings
  setRings(positions) {
    this.clearRings();
    const ringGeo = new THREE.TorusGeometry(24, 1.8, 10, 28);
    for (const p of positions) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.9 });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.position.set(p.x, p.y, p.z);
      this.ringsGroup.add(mesh);
      this.activeRings.push({ mesh, pos: new THREE.Vector3(p.x, p.y, p.z), passed: false });
    }
  }

  clearRings() {
    while (this.ringsGroup.children.length > 0) {
      this.ringsGroup.remove(this.ringsGroup.children[0]);
    }
    this.activeRings.length = 0;
  }

  checkRingPass(jetPos) {
    let newlyPassed = 0;
    for (const r of this.activeRings) {
      if (r.passed) continue;
      if (jetPos.distanceTo(r.pos) < 42) {
        r.passed = true;
        r.mesh.material.color.setHex(0x34d399);
        r.mesh.material.opacity = 0.35;
        newlyPassed++;
      }
    }
    return { newlyPassed, totalPassed: this.activeRings.filter((r) => r.passed).length, total: this.activeRings.length };
  }

  buildTerrainMesh(quality) {
    const segs = quality === "low" ? 100 : 199;
    const geo = new THREE.PlaneGeometry(this.worldSize, this.worldSize, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, this.getHeight(x, z));
    }
    geo.computeVertexNormals();

    const norm = geo.attributes.normal;
    const colors = new Float32Array(pos.count * 3);
    const snowAttr = new Float32Array(pos.count);
    const cRock = new THREE.Color(0x9a948e);
    const cSnow = new THREE.Color(0xf4f8ff);
    const cIce = new THREE.Color(0xb8d4e8);
    const cTmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const ny = norm.getY(i);
      let snowMask = THREE.MathUtils.smoothstep(ny, 0.50, 0.74);
      const altBoost = THREE.MathUtils.smoothstep(y, 115, 290) * 0.62;
      snowMask = THREE.MathUtils.clamp(snowMask + altBoost, 0, 1);
      if (y < 23) snowMask *= THREE.MathUtils.smoothstep(y, 16, 23);
      snowAttr[i] = snowMask;

      cTmp.copy(cRock).lerp(cSnow, snowMask);
      if (y < 24) {
        cTmp.lerp(cIce, THREE.MathUtils.clamp((24 - y) / 12, 0, 0.4));
      }
      colors[i * 3] = cTmp.r;
      colors[i * 3 + 1] = cTmp.g;
      colors[i * 3 + 2] = cTmp.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.setAttribute("aSnow", new THREE.BufferAttribute(snowAttr, 1));

    const matOpts = {
      vertexColors: true,
      map: this.textures.diffuse,
      roughness: 0.82,
      metalness: 0.04,
    };
    if (quality !== "low") {
      matOpts.normalMap = this.textures.normal;
      matOpts.normalScale = new THREE.Vector2(0.9, 0.9);
      matOpts.roughnessMap = this.textures.rough;
    }

    const mat = new THREE.MeshStandardMaterial(matOpts);
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute float aSnow;\nvarying float vSnow;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSnow = aSnow;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying float vSnow;")
        .replace(
          "#include <map_fragment>",
          `#ifdef USE_MAP
            vec4 sampledDiffuseColor = texture2D( map, vMapUv );
            vec3 snowCol = vec3(0.93, 0.96, 1.0);
            diffuseColor.rgb *= mix(sampledDiffuseColor.rgb, snowCol, smoothstep(0.25, 0.85, vSnow));
          #endif`
        );
    };
    this.terrainMesh = new THREE.Mesh(geo, mat);
    this.terrainMesh.receiveShadow = quality !== "low";
    this.scene.add(this.terrainMesh);
  }

  buildSkyAndWater() {
    const skyGeo = new THREE.SphereGeometry(2600, 24, 16);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: new THREE.Color(0x1f3d63) },
        uMid: { value: new THREE.Color(0x7ca2c4) },
        uHorizon: { value: new THREE.Color(0xf0c999) },
        uSunDir: { value: new THREE.Vector3(-0.52, 0.24, -0.82).normalize() },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        uniform vec3 uSunDir;
        varying vec3 vDir;
        void main() {
          float h = clamp(vDir.y, 0.0, 1.0);
          vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.25, h));
          col = mix(col, uTop, smoothstep(0.22, 0.78, h));
          float sunDot = max(dot(normalize(vDir), uSunDir), 0.0);
          col += vec3(1.0, 0.82, 0.52) * pow(sunDot, 18.0) * 0.45;
          col += vec3(1.0, 0.94, 0.78) * pow(sunDot, 220.0) * 1.4;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.scene.add(new THREE.Mesh(skyGeo, this.skyMat));

    const waterGeo = new THREE.PlaneGeometry(this.worldSize * 0.95, this.worldSize * 0.95, 1, 1);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x265c73,
      roughness: 0.16,
      metalness: 0.55,
      transparent: true,
      opacity: 0.88,
    });
    this.waterMesh = new THREE.Mesh(waterGeo, waterMat);
    this.waterMesh.position.y = this.waterLevel;
    this.scene.add(this.waterMesh);
  }

  buildLandmarks() {
    const lms = this.meta.landmarks;

    // 1. Frozen Lake
    const lakePos = this.toThreePos(lms.frozenLake);
    const iceGeo = new THREE.CircleGeometry(108, 36);
    iceGeo.rotateX(-Math.PI / 2);
    const iceMat = new THREE.MeshStandardMaterial({
      color: 0xcbe8f8,
      emissive: 0x1e3a52,
      emissiveIntensity: 0.22,
      roughness: 0.08,
      metalness: 0.32,
      transparent: true,
      opacity: 0.92,
    });
    const iceMesh = new THREE.Mesh(iceGeo, iceMat);
    iceMesh.position.set(lakePos.x, this.waterLevel + 0.45, lakePos.z);
    this.scene.add(iceMesh);

    const ridgeMat = new THREE.MeshStandardMaterial({ color: 0xe6f4ff, roughness: 0.18, metalness: 0.15 });
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2;
      const dist = 62 + (i % 3) * 16;
      const floe = new THREE.Mesh(new THREE.ConeGeometry(8 + (i % 4) * 3, 5 + (i % 3) * 2, 5), ridgeMat);
      floe.position.set(lakePos.x + Math.cos(ang) * dist, this.waterLevel + 1.5, lakePos.z + Math.sin(ang) * dist);
      floe.rotation.y = ang;
      this.scene.add(floe);
    }

    // 3. Broken Rope Bridge across Ironveil Gorge
    const br = lms.ropeBridge;
    const bz = -br.y;
    const by = br.h;
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c3d28, roughness: 0.88 });
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0x9c825e, roughness: 0.9 });
    const bridgeGroup = new THREE.Group();

    for (const tx of [br.leftX, br.rightX]) {
      const th = this.getHeight(tx, bz);
      for (const dz of [-4.5, 4.5]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, 24, 6), woodMat);
        post.position.set(tx, Math.max(th, by - 4) + 10, bz + dz);
        bridgeGroup.add(post);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.0, 12), woodMat);
      beam.position.set(tx, by + 18, bz);
      bridgeGroup.add(beam);
    }

    const span = br.rightX - br.leftX;
    const planks = 26;
    for (let i = 0; i < planks; i++) {
      const t = i / (planks - 1);
      if (t > 0.40 && t < 0.60) continue;
      const px = br.leftX + span * t;
      const sag = Math.sin(t * Math.PI) * 7.5;
      const plank = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.7, 9.2), woodMat);
      let py = by + 6 - sag;
      let rotZ = 0;
      if (t >= 0.30 && t <= 0.40) {
        const droop = (t - 0.30) / 0.10;
        py -= droop * 14;
        rotZ = -droop * 0.95;
      } else if (t >= 0.60 && t <= 0.70) {
        const droop = (0.70 - t) / 0.10;
        py -= droop * 14;
        rotZ = droop * 0.95;
      }
      plank.position.set(px, py, bz);
      plank.rotation.z = rotZ;
      bridgeGroup.add(plank);
    }

    for (const dz of [-4.2, 4.2]) {
      const leftPts = [
        new THREE.Vector3(br.leftX, by + 18, bz + dz),
        new THREE.Vector3(br.leftX + span * 0.25, by + 4, bz + dz),
        new THREE.Vector3(br.leftX + span * 0.39, by - 14, bz + dz),
      ];
      const rightPts = [
        new THREE.Vector3(br.rightX, by + 18, bz + dz),
        new THREE.Vector3(br.rightX - span * 0.25, by + 4, bz + dz),
        new THREE.Vector3(br.rightX - span * 0.39, by - 14, bz + dz),
      ];
      for (const pts of [leftPts, rightPts]) {
        const curve = new THREE.CatmullRomCurve3(pts);
        const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.45, 5, false), ropeMat);
        bridgeGroup.add(tube);
      }
    }
    this.scene.add(bridgeGroup);

    // 4. Sparrow's Orange Smoke Rescue Site (movable per stage)
    const sp = this.toThreePos(lms.sparrowSite);
    const spY = this.getHeight(sp.x, sp.z);
    this.canopyMesh = new THREE.Mesh(
      new THREE.SphereGeometry(5.5, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
      new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45, emissive: 0x7c2d12, emissiveIntensity: 0.35 })
    );
    this.scene.add(this.canopyMesh);

    this.flareCoreMesh = new THREE.Mesh(
      new THREE.SphereGeometry(2.2, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xffedd5 })
    );
    this.scene.add(this.flareCoreMesh);

    this.flareLight = new THREE.PointLight(0xff7722, 120, 180);
    this.scene.add(this.flareLight);

    const smokeTex = makeSoftCircleTexture(255, 118, 36, 0.78, 128);
    const smokeMat = new THREE.SpriteMaterial({
      map: smokeTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.85,
    });
    for (let i = 0; i < 24; i++) {
      const sprite = new THREE.Sprite(smokeMat.clone());
      sprite.userData = {
        baseX: sp.x + 5,
        baseY: spY + 2,
        baseZ: sp.z + 2,
        phase: i / 24,
        drift: (Math.random() - 0.5) * 14,
      };
      this.scene.add(sprite);
      this.smokeParticles.push(sprite);
    }
    this.setSmokePosition(sp.x, sp.z);
  }

  buildCloudBanks(quality) {
    const cloudTex = makeSoftCircleTexture(238, 244, 252, 0.42, 128);
    const spots = [
      [-140, 165, 580, 180],
      [130, 190, 320, 210],
      [-90, 175, 40, 195],
      [95, 195, -160, 210],
      [-80, 210, -340, 220],
      [110, 240, -560, 240],
      [0, 280, -760, 280],
    ];
    const perBank = quality === "low" ? 2 : 3;
    for (const [cx, cy, cz, scale] of spots) {
      for (let j = 0; j < perBank; j++) {
        const mat = new THREE.SpriteMaterial({
          map: cloudTex,
          transparent: true,
          depthWrite: false,
          opacity: 0.52,
        });
        const sp = new THREE.Sprite(mat);
        sp.position.set(cx + (j - 1) * 55, cy + (j % 2) * 18, cz + (j - 1) * 35);
        sp.scale.set(scale, scale * 0.46, 1);
        sp.userData = { baseX: sp.position.x, speed: 3.5 + j * 1.1 };
        this.scene.add(sp);
        this.clouds.push(sp);
      }
    }
  }

  buildSnowSystem() {
    const count = 550;
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 260;
      arr[i * 3 + 1] = (Math.random() - 0.5) * 140;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 260;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(arr, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xf1f7ff,
      size: 2.6,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });
    this.snowPoints = new THREE.Points(geo, mat);
    this.snowPoints.visible = false;
    this.scene.add(this.snowPoints);
  }

  update(dt, time, cameraPos = null, sunLight = null) {
    for (const s of this.smokeParticles) {
      const d = s.userData;
      d.phase = (d.phase + dt * 0.16) % 1;
      const p = d.phase;
      s.position.set(
        d.baseX + Math.sin(time * 0.9 + p * 6) * (6 + p * 18) + d.drift * p,
        d.baseY + p * 115,
        d.baseZ + Math.cos(time * 0.7 + p * 5) * (4 + p * 12)
      );
      const sc = 12 + p * 54;
      s.scale.set(sc, sc, 1);
      s.material.opacity = Math.sin(p * Math.PI) * 0.85;
    }

    if (this.flareLight) {
      this.flareLight.intensity = 105 + Math.sin(time * 17) * 24;
    }

    for (const c of this.clouds) {
      c.position.x = c.userData.baseX + Math.sin(time * 0.06 + c.userData.speed) * 24;
    }

    // Rotate active training rings gently
    for (const r of this.activeRings) {
      r.mesh.rotation.z = time * 1.2;
    }

    // Stage 4 snowstorm & lightning
    if (this.snowEnabled && this.snowPoints && cameraPos) {
      this.snowPoints.position.set(cameraPos.x, cameraPos.y, cameraPos.z);
      const pos = this.snowPoints.geometry.attributes.position;
      const windX = Math.sin(time * 0.55) * 45;
      for (let i = 0; i < pos.count; i++) {
        let x = pos.getX(i) + windX * dt;
        let y = pos.getY(i) - 34 * dt;
        let z = pos.getZ(i) + 22 * dt;
        if (y < -70) y += 140;
        if (x > 130) x -= 260;
        if (x < -130) x += 260;
        if (z > 130) z -= 260;
        pos.setXYZ(i, x, y, z);
      }
      pos.needsUpdate = true;

      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningFlash = 1.0;
        this.lightningTimer = 4.2 + Math.random() * 4.8;
      }
      if (this.lightningFlash > 0) {
        this.lightningFlash = Math.max(0, this.lightningFlash - dt * 4.5);
        if (sunLight) sunLight.intensity = 1.3 + this.lightningFlash * 4.2;
      } else if (sunLight) {
        sunLight.intensity = 1.3;
      }
    }
  }
}
