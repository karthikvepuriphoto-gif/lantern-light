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
    this.clouds = [];
    this.smokeParticles = [];
    this.flareLight = null;
    this.textures = {};
    this.quality = "high";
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

  // Three.js (x, z) -> height y. Blender (X, Y) maps to Three (x=X, z=-Y)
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

  // True terrain occlusion check between two 3D points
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
      // Alpine snow on ledges, valley shoulders & high peaks; steep granite cliffs stay bare rock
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
            // Blend Poly Haven granite cliff texture with crisp alpine snow where vSnow is high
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
    // Sky dome with low golden sun gradient
    const skyGeo = new THREE.SphereGeometry(2600, 24, 16);
    const skyMat = new THREE.ShaderMaterial({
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
    const sky = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(sky);

    // Glacial river water plane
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

    // 1. Frozen Lake (Landmark 1)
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

    // Add a few angular ice ridges around the frozen lake
    const ridgeMat = new THREE.MeshStandardMaterial({ color: 0xe6f4ff, roughness: 0.18, metalness: 0.15 });
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2;
      const dist = 62 + (i % 3) * 16;
      const floe = new THREE.Mesh(new THREE.ConeGeometry(8 + (i % 4) * 3, 5 + (i % 3) * 2, 5), ridgeMat);
      floe.position.set(lakePos.x + Math.cos(ang) * dist, this.waterLevel + 1.5, lakePos.z + Math.sin(ang) * dist);
      floe.rotation.y = ang;
      this.scene.add(floe);
    }

    // 2. Twin Peaks are sculpted directly into the eroded heightmap (flanking snowy spires at Y=-120)

    // 3. Broken Rope Bridge across Ironveil Gorge (Landmark 3)
    const br = lms.ropeBridge;
    const bz = -br.y;
    const by = br.h;
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c3d28, roughness: 0.88 });
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0x9c825e, roughness: 0.9 });
    const bridgeGroup = new THREE.Group();

    // Two canyon towers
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

    // Intact left & right walkway planks, broken gap in center with dangling sections
    const span = br.rightX - br.leftX;
    const planks = 26;
    for (let i = 0; i < planks; i++) {
      const t = i / (planks - 1);
      // Leave broken gap between 0.40 and 0.60
      if (t > 0.40 && t < 0.60) continue;
      const px = br.leftX + span * t;
      const sag = Math.sin(t * Math.PI) * 7.5;
      const plank = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.7, 9.2), woodMat);
      let py = by + 6 - sag;
      let rotZ = 0;
      // Broken edges droop down into the canyon!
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

    // Broken suspension cables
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

    // 4. Sparrow's Orange Smoke Rescue Site (Landmark 4)
    const sp = this.toThreePos(lms.sparrowSite);
    const spY = this.getHeight(sp.x, sp.z);
    const canopy = new THREE.Mesh(
      new THREE.SphereGeometry(5.5, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
      new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45, emissive: 0x7c2d12, emissiveIntensity: 0.35 })
    );
    canopy.position.set(sp.x, spY + 0.5, sp.z);
    this.scene.add(canopy);

    const flareCore = new THREE.Mesh(
      new THREE.SphereGeometry(2.2, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xffedd5 })
    );
    flareCore.position.set(sp.x + 5, spY + 1.5, sp.z + 2);
    this.scene.add(flareCore);

    this.flareLight = new THREE.PointLight(0xff7722, 120, 180);
    this.flareLight.position.set(sp.x + 5, spY + 8, sp.z + 2);
    this.scene.add(this.flareLight);

    // Animated rising orange smoke plume
    const smokeTex = makeSoftCircleTexture(255, 118, 36, 0.78, 128);
    const smokeMat = new THREE.SpriteMaterial({
      map: smokeTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.85,
    });
    for (let i = 0; i < 24; i++) {
      const sprite = new THREE.Sprite(smokeMat.clone());
      const phase = i / 24;
      sprite.userData = {
        baseX: sp.x + 5,
        baseY: spY + 2,
        baseZ: sp.z + 2,
        phase,
        drift: (Math.random() - 0.5) * 14,
      };
      this.scene.add(sprite);
      this.smokeParticles.push(sprite);
    }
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

  update(dt, time) {
    // Animate orange smoke plume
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

    // Subtle flare flicker
    if (this.flareLight) {
      this.flareLight.intensity = 105 + Math.sin(time * 17) * 24;
    }

    // Drift clouds gently
    for (const c of this.clouds) {
      c.position.x = c.userData.baseX + Math.sin(time * 0.06 + c.userData.speed) * 24;
    }
  }
}
