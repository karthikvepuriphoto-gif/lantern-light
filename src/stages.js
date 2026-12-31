// Stage definitions, atmospheres, Captain Juniper training lessons, and SaveStore

export const SAVE_KEY_V2 = "lantern_light_progress_v2";
export const LEGACY_S1_KEY = "lantern_light_best_medal_s1";
export const MEDAL_RANK = { NONE: 0, BRONZE: 1, SILVER: 2, GOLD: 3 };

export const STAGES = [
  {
    id: "training",
    order: 0,
    code: "FLIGHT SCHOOL",
    title: "Kestrel Base Training",
    shortDesc: "Learn steering, low flight, radar shadows, flares & Decoy Wing with Captain Juniper. No failure!",
    juniperTip: "Welcome to Flight School at Kestrel Base! Take your time — you can't crash here.",
    decoyUses: 99,
    flares: 99,
    fuelStart: 100,
    fuelBurnMult: 0.25,
    radarRangeMult: 0.9,
    safeMode: true,
    atmosphere: {
      skyTop: 0x1d4e89,
      skyMid: 0x7cb6e6,
      skyHorizon: 0xdfeefc,
      fogColor: 0xcbe0f2,
      fogDensity: 0.00045,
      sunColor: 0xfff1d0,
      sunIntensity: 2.3,
      sunPos: [-450, 420, -680],
      hemiSky: 0xbde0fe,
      hemiGround: 0x52657a,
      hemiIntensity: 1.05,
    },
  },
  {
    id: "stage1",
    order: 1,
    code: "STAGE 1",
    title: "Whiteout Valley",
    shortDesc: "Low-level valley run through Tsering Gap to locate Sparrow's orange smoke.",
    juniperTip: "Capt. Juniper: Remember your training — hug the ridges to stay in radar shadow and follow Sparrow's landmarks!",
    decoyUses: 1,
    flares: 4,
    fuelStart: 100,
    fuelBurnMult: 1.0,
    radarRangeMult: 1.0,
    atmosphere: {
      skyTop: 0x1f3d63,
      skyMid: 0x7ca2c4,
      skyHorizon: 0xf0c999,
      fogColor: 0xbfd4e8,
      fogDensity: 0.00072,
      sunColor: 0xffdfb0,
      sunIntensity: 2.35,
      sunPos: [-520, 260, -820],
      hemiSky: 0xa8ccf0,
      hemiGround: 0x455466,
      hemiIntensity: 0.95,
    },
  },
  {
    id: "stage2",
    order: 2,
    code: "STAGE 2",
    title: "The Handoff",
    shortDesc: "Escort slow, fragile Lantern 2 to Sparrow's Ridge and back out to the extraction zone.",
    juniperTip: "Capt. Juniper: Lantern 2 follows the exact corridor you fly! Blind radars with Flares or Decoy Wing so the chopper stays safe.",
    decoyUses: 2,
    flares: 6,
    fuelStart: 100,
    fuelBurnMult: 0.72,
    radarRangeMult: 0.95,
    escortHeli: true,
    atmosphere: {
      skyTop: 0x262854,
      skyMid: 0x8f6b8a,
      skyHorizon: 0xf7b28b,
      fogColor: 0xd9b8b4,
      fogDensity: 0.00068,
      sunColor: 0xffc49c,
      sunIntensity: 2.2,
      sunPos: [620, 210, -540],
      hemiSky: 0xf2c6c2,
      hemiGround: 0x433b54,
      hemiIntensity: 0.95,
    },
  },
  {
    id: "stage3",
    order: 3,
    code: "STAGE 3",
    title: "Ironveil Pass",
    shortDesc: "Narrow canyon run with overlapping SAM beams, stone arches to fly under, and tight fuel.",
    juniperTip: "Capt. Juniper: Fuel is tight in Ironveil Pass — cruise at moderate throttle and duck under the canyon arches!",
    decoyUses: 1,
    flares: 5,
    fuelStart: 88,
    fuelBurnMult: 1.32,
    radarRangeMult: 1.05,
    arches: true,
    atmosphere: {
      skyTop: 0x111a33,
      skyMid: 0x3b4d70,
      skyHorizon: 0xc47e5a,
      fogColor: 0x5c6b82,
      fogDensity: 0.00084,
      sunColor: 0xffae6b,
      sunIntensity: 2.0,
      sunPos: [-640, 145, -480],
      hemiSky: 0x738bb0,
      hemiGround: 0x242c3b,
      hemiIntensity: 0.85,
    },
  },
  {
    id: "stage4",
    order: 4,
    code: "STAGE 4",
    title: "Storm Front at Tsering Gap",
    shortDesc: "Snowstorm whiteout with wind gusts and lightning. The storm hides you from radar!",
    juniperTip: "Capt. Juniper: The blizzard cuts enemy radar range in half, but watch out for crosswind gusts and low visibility!",
    decoyUses: 1,
    flares: 4,
    fuelStart: 100,
    fuelBurnMult: 0.95,
    radarRangeMult: 0.56,
    storm: true,
    atmosphere: {
      skyTop: 0x4a5b6e,
      skyMid: 0x7b8ea1,
      skyHorizon: 0xb8c7d6,
      fogColor: 0xaab9c7,
      fogDensity: 0.00175,
      sunColor: 0xd8e6f5,
      sunIntensity: 1.3,
      sunPos: [-220, 460, -320],
      hemiSky: 0xc7d6e6,
      hemiGround: 0x4e5c6b,
      hemiIntensity: 1.15,
    },
  },
  {
    id: "stage5",
    order: 5,
    code: "STAGE 5",
    title: "Hollow Crown",
    shortDesc: "Heavily guarded peak! Trace a custom Decoy Wing route on the mini-map for final extraction.",
    juniperTip: "Capt. Juniper: Tap DECOY WING to trace a custom flight path on the mini-map — pull all 7 Ashfall radars off Hollow Crown!",
    decoyUses: 2,
    flares: 6,
    fuelStart: 100,
    fuelBurnMult: 0.92,
    radarRangeMult: 1.05,
    drawnDecoy: true,
    atmosphere: {
      skyTop: 0x161129,
      skyMid: 0x5c2b47,
      skyHorizon: 0xf27d42,
      fogColor: 0x804b57,
      fogDensity: 0.00076,
      sunColor: 0xff8f4d,
      sunIntensity: 2.3,
      sunPos: [-580, 160, -760],
      hemiSky: 0xd98a7c,
      hemiGround: 0x2a1f36,
      hemiIntensity: 0.92,
    },
  },
];

export const TRAINING_LESSONS = [
  {
    id: "steering",
    num: 1,
    title: "Steering & Pitch",
    highlight: "#stick-zone",
    prompt: "Welcome to Flight School! Use Tilt, the left thumbstick, or W/A/S/D keys to steer Kestrel 1 through 3 golden rings.",
    praise: "Smooth flying! You've got natural pilot hands.",
  },
  {
    id: "throttle",
    num: 2,
    title: "Throttle & Fuel Gauge",
    highlight: ".throttle-wrap",
    prompt: "Push your throttle slider UP past 75% (or hold Shift) to feel the afterburners, then ease it back below 45% to save fuel!",
    praise: "Awesome throttle control! Saving fuel earns higher medals.",
  },
  {
    id: "low_alt",
    num: 3,
    title: "Fly Low & Terrain Warning",
    highlight: "#hud-mult",
    prompt: "Flying low below 55m builds your LOW-ALT score multiplier — watch for the PULL UP warning! Fly through 2 low canyon rings.",
    praise: "Nice low-level run! That multiplier really boosts your score.",
  },
  {
    id: "radar_shadow",
    num: 4,
    title: "Radar Beams & Radar Shadow",
    highlight: "#stealth-pill",
    prompt: "See that sweeping orange beam? Fly into it briefly to see RADAR TRACKING rise, then duck behind the western ridge until it says RADAR SHADOW!",
    praise: "Textbook stealth! Mountains block enemy radar completely.",
  },
  {
    id: "sam_lock",
    num: 5,
    title: "SAM Lock & Flares",
    highlight: "#btn-flares",
    prompt: "Practice alert! A harmless dummy SAM has locked onto you. Tap FLARES (or press F) to pop decoys and break the lock!",
    praise: "Lock broken! You can also duck behind a ridge to shake a missile.",
  },
  {
    id: "decoy_wing",
    num: 6,
    title: "Decoy Wing",
    highlight: "#btn-decoy",
    prompt: "Now tap DECOY WING (or press X). Watch our friendly decoy jets streak across the sky and pull every radar beam away!",
    praise: "Radars distracted! Save Decoy Wing for heavily guarded passes.",
  },
  {
    id: "radio_clues",
    num: 7,
    title: "Sparrow's Radio Clues",
    highlight: "#radio-box",
    prompt: "No permanent map marker in the Highlands! Follow these 2 radio clues: first fly over the Frozen Lake, then spot the orange practice smoke!",
    praise: "Target found! You're reading the terrain like a pro.",
  },
  {
    id: "medals",
    num: 8,
    title: "Medals & Graduation",
    highlight: "#hud-score",
    prompt: "Final tip: Bronze completes a stage, Silver needs low radar time & 10%+ fuel, and Gold demands stealth (<4s detected) & 22%+ fuel. Tap Graduate to earn your Wings!",
    praise: "Congratulations, Pilot — WINGS EARNED! You're ready for Operation Lantern Light!",
  },
];

export class SaveStore {
  static load() {
    let data = { wingsEarned: false, completed: {}, medals: {} };
    try {
      const raw = localStorage.getItem(SAVE_KEY_V2);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          data = {
            wingsEarned: Boolean(parsed.wingsEarned),
            completed: parsed.completed || {},
            medals: parsed.medals || {},
          };
        }
      }
      // Keep existing Stage 1 save working seamlessly
      const legacyS1 = localStorage.getItem(LEGACY_S1_KEY);
      if (legacyS1 && MEDAL_RANK[legacyS1]) {
        const cur = data.medals.stage1 || "NONE";
        if (MEDAL_RANK[legacyS1] > MEDAL_RANK[cur]) {
          data.medals.stage1 = legacyS1;
        }
        data.completed.stage1 = true;
      }
    } catch (_) {}
    return data;
  }

  static save(data) {
    try {
      localStorage.setItem(SAVE_KEY_V2, JSON.stringify(data));
      if (data.medals.stage1) {
        localStorage.setItem(LEGACY_S1_KEY, data.medals.stage1);
      }
    } catch (_) {}
  }

  static markWingsEarned() {
    const d = this.load();
    d.wingsEarned = true;
    d.completed.training = true;
    this.save(d);
    return d;
  }

  static recordStageResult(stageId, medal) {
    const d = this.load();
    d.completed[stageId] = true;
    const prev = d.medals[stageId] || "NONE";
    const isNewBest = MEDAL_RANK[medal] > MEDAL_RANK[prev];
    if (isNewBest) {
      d.medals[stageId] = medal;
    }
    this.save(d);
    return { data: d, isNewBest, bestMedal: d.medals[stageId] };
  }

  static isStageUnlocked(stageId, data = null) {
    const d = data || this.load();
    if (stageId === "training" || stageId === "stage1") return true;
    const idx = STAGES.findIndex((s) => s.id === stageId);
    if (idx <= 1) return true;
    const prevId = STAGES[idx - 1].id;
    return Boolean(d.completed[prevId]);
  }
}

export function getStageClues(stageId, landmarks) {
  if (stageId === "stage1") {
    return [
      { key: "frozenLake", radius: 115, checkpoint: false, text: "Kestrel 1, this is Sparrow. My beacon's dead. Follow the glacial river north to the frozen lake — stay low in the ridge shadows!" },
      { key: "twinPeaks", radius: 115, checkpoint: true, text: "Copy, I heard your turbines! Push north between the twin snow peaks — watch Ashfall radar sweeping the walls." },
      { key: "ropeBridge", radius: 105, checkpoint: true, text: "You're close! Look for the broken rope bridge hanging across Ironveil Gorge. Stay under the radar beams!" },
      { key: "sparrowSite", radius: 95, checkpoint: false, text: "I see your wings! Popping orange smoke on the western snow ledge below Hollow Crown Peak — fly over my flare to mark the LZ!" },
    ];
  }
  if (stageId === "stage2") {
    return [
      { customPos: { x: landmarks.frozenLake.x, y: landmarks.frozenLake.y }, radius: 120, checkpoint: false, text: "Lantern 2: We're right behind you, Kestrel 1! Lead us safely past the Frozen Lake — keep us out of those radar beams!" },
      { customPos: { x: landmarks.twinPeaks.x, y: landmarks.twinPeaks.y }, radius: 120, checkpoint: true, text: "Lantern 2: Entering Twin Peaks! Drop flares or call Decoy Wing if a beam sweeps across our corridor." },
      { key: "sparrowSite", radius: 110, checkpoint: true, text: "Sparrow: Lantern 2 is almost here! Bring the chopper over my orange smoke to pick me up!" },
      { customPos: { x: landmarks.twinPeaks.x + 20, y: -180 }, radius: 125, checkpoint: false, text: "Lantern 2: Sparrow is aboard! Turn south and lead us back through Twin Peaks toward the extraction zone!" },
      { customPos: { x: landmarks.start.x, y: -740 }, radius: 125, checkpoint: false, text: "Lantern 2: Almost home! Bring us to the green extraction beacon at the southern valley mouth!" },
    ];
  }
  if (stageId === "stage3") {
    return [
      { customPos: { x: landmarks.twinPeaks.x, y: -220 }, radius: 110, checkpoint: false, text: "Sparrow: Ironveil Pass is heavily guarded. Watch your fuel and head north toward the first stone canyon arch!" },
      { customPos: { x: landmarks.twinPeaks.x + 28, y: 20 }, radius: 95, checkpoint: true, text: "Sparrow: Fly right under the South Stone Arch — stay low under the overlapping SAM beams!" },
      { key: "ropeBridge", radius: 95, checkpoint: true, text: "Sparrow: Now thread under the Broken Rope Bridge at Ironveil Gorge! Mind your fuel gauge." },
      { customPos: { x: landmarks.ropeBridge.x - 18, y: 360 }, radius: 95, checkpoint: false, text: "Sparrow: One more — duck under the North Stone Arch and you'll spot my flare!" },
      { key: "sparrowSite", radius: 95, checkpoint: false, text: "Sparrow: Orange smoke is up! Swing over the ridge to complete the Ironveil run!" },
    ];
  }
  if (stageId === "stage4") {
    return [
      { key: "frozenLake", radius: 125, checkpoint: false, text: "Sparrow: A blizzard just hit Tsering Gap! Visibility is dropping, but the storm hides you from radar. Find the Frozen Lake!" },
      { key: "twinPeaks", radius: 125, checkpoint: true, text: "Sparrow: Watch those crosswind gusts between Twin Peaks! Use lightning flashes to read the canyon walls." },
      { key: "ropeBridge", radius: 115, checkpoint: true, text: "Sparrow: Pushing into whiteout near the Broken Rope Bridge — stay steady on the river centerline!" },
      { key: "sparrowSite", radius: 105, checkpoint: false, text: "Sparrow: Firing my bright orange storm flare on the western ledge — follow the glow through the snow!" },
    ];
  }
  // stage5: Hollow Crown
  return [
    { key: "twinPeaks", radius: 120, checkpoint: false, text: "Sparrow: Hollow Crown Peak is ringed with 7 Ashfall radars! Tap DECOY WING to draw a distraction path on your mini-map!" },
    { key: "ropeBridge", radius: 110, checkpoint: true, text: "Sparrow: Crossing Ironveil Gorge! Use your second Decoy Wing route if the northern peaks lock down." },
    { customPos: { x: landmarks.sparrowSite.x + 35, y: 420 }, radius: 115, checkpoint: true, text: "Sparrow: Climbing the Hollow Crown shoulder! Pull the summit radars east with a drawn decoy path." },
    { customPos: { x: 45, y: 690 }, radius: 115, checkpoint: false, text: "Sparrow: Orange smoke burning at Hollow Crown Summit! Fly over my flare to bring Lantern 2 in for final extraction!" },
  ];
}

export function getStageRadarSpecs(stageId, landmarks) {
  if (stageId === "training") {
    return [
      { name: "Practice Radar", x: landmarks.frozenLake.x + 215, z: 270, baseYaw: -Math.PI * 0.55, sweepArc: 0.55, sweepSpeed: 0.45, range: 390, coneHalf: 0.30 },
    ];
  }
  if (stageId === "stage1") {
    return [
      { name: "Site Alpha", x: landmarks.frozenLake.x + 250, z: 340, baseYaw: -Math.PI * 0.55, sweepArc: 0.78, sweepSpeed: 0.62, range: 430, coneHalf: 0.30 },
      { name: "Site Beta",  x: landmarks.twinPeaks.x - 165,  z: 40,  baseYaw:  Math.PI * 0.48, sweepArc: 0.82, sweepSpeed: 0.72, range: 430, coneHalf: 0.30 },
      { name: "Site Gamma", x: landmarks.ropeBridge.x + 155, z: -200, baseYaw: -Math.PI * 0.52, sweepArc: 0.75, sweepSpeed: 0.78, range: 420, coneHalf: 0.28 },
      { name: "Site Delta", x: landmarks.sparrowSite.x + 235, z: -410, baseYaw: -Math.PI * 0.58, sweepArc: 0.85, sweepSpeed: 0.84, range: 440, coneHalf: 0.28 },
    ];
  }
  if (stageId === "stage2") {
    return [
      { name: "Corridor East 1", x: landmarks.frozenLake.x + 235, z: 420, baseYaw: -Math.PI * 0.52, sweepArc: 0.72, sweepSpeed: 0.55, range: 410, coneHalf: 0.28 },
      { name: "Corridor West 2", x: landmarks.twinPeaks.x - 175,  z: 110, baseYaw:  Math.PI * 0.50, sweepArc: 0.75, sweepSpeed: 0.60, range: 410, coneHalf: 0.28 },
      { name: "Corridor East 3", x: landmarks.ropeBridge.x + 165, z: -180, baseYaw: -Math.PI * 0.50, sweepArc: 0.75, sweepSpeed: 0.64, range: 410, coneHalf: 0.27 },
      { name: "Ridge Watch 4",   x: landmarks.sparrowSite.x + 220, z: -440, baseYaw: -Math.PI * 0.55, sweepArc: 0.78, sweepSpeed: 0.65, range: 420, coneHalf: 0.27 },
    ];
  }
  if (stageId === "stage3") {
    return [
      { name: "Ironveil S-East", x: landmarks.twinPeaks.x + 185, z: 190, baseYaw: -Math.PI * 0.52, sweepArc: 0.82, sweepSpeed: 0.78, range: 440, coneHalf: 0.30 },
      { name: "Ironveil S-West", x: landmarks.twinPeaks.x - 165, z: 30,  baseYaw:  Math.PI * 0.50, sweepArc: 0.82, sweepSpeed: 0.84, range: 440, coneHalf: 0.30 },
      { name: "Gorge East",      x: landmarks.ropeBridge.x + 150, z: -140, baseYaw: -Math.PI * 0.50, sweepArc: 0.85, sweepSpeed: 0.90, range: 440, coneHalf: 0.29 },
      { name: "Gorge West",      x: landmarks.ropeBridge.x - 165, z: -245, baseYaw:  Math.PI * 0.48, sweepArc: 0.82, sweepSpeed: 0.86, range: 440, coneHalf: 0.29 },
      { name: "Arch Watch East", x: landmarks.sparrowSite.x + 215, z: -360, baseYaw: -Math.PI * 0.54, sweepArc: 0.85, sweepSpeed: 0.92, range: 450, coneHalf: 0.29 },
      { name: "Summit Flank",    x: landmarks.sparrowSite.x - 175, z: -475, baseYaw:  Math.PI * 0.52, sweepArc: 0.82, sweepSpeed: 0.88, range: 440, coneHalf: 0.28 },
    ];
  }
  if (stageId === "stage4") {
    return [
      { name: "Storm Radar 1", x: landmarks.frozenLake.x + 220, z: 380, baseYaw: -Math.PI * 0.52, sweepArc: 0.8, sweepSpeed: 0.65, range: 430, coneHalf: 0.30 },
      { name: "Storm Radar 2", x: landmarks.twinPeaks.x - 160,  z: 80,  baseYaw:  Math.PI * 0.48, sweepArc: 0.8, sweepSpeed: 0.72, range: 430, coneHalf: 0.30 },
      { name: "Storm Radar 3", x: landmarks.ropeBridge.x + 155, z: -195, baseYaw: -Math.PI * 0.50, sweepArc: 0.8, sweepSpeed: 0.76, range: 430, coneHalf: 0.28 },
      { name: "Storm Radar 4", x: landmarks.sparrowSite.x + 210, z: -420, baseYaw: -Math.PI * 0.55, sweepArc: 0.8, sweepSpeed: 0.80, range: 430, coneHalf: 0.28 },
    ];
  }
  // stage5: 7 overlapping Hollow Crown radars
  return [
    { name: "Crown Gate E",   x: landmarks.twinPeaks.x + 195, z: 220, baseYaw: -Math.PI * 0.52, sweepArc: 0.82, sweepSpeed: 0.76, range: 450, coneHalf: 0.30 },
    { name: "Crown Gate W",   x: landmarks.twinPeaks.x - 170, z: 40,  baseYaw:  Math.PI * 0.48, sweepArc: 0.84, sweepSpeed: 0.82, range: 450, coneHalf: 0.30 },
    { name: "Ironveil E",     x: landmarks.ropeBridge.x + 155, z: -175, baseYaw: -Math.PI * 0.52, sweepArc: 0.85, sweepSpeed: 0.86, range: 450, coneHalf: 0.29 },
    { name: "Ironveil W",     x: landmarks.ropeBridge.x - 165, z: -290, baseYaw:  Math.PI * 0.50, sweepArc: 0.85, sweepSpeed: 0.88, range: 450, coneHalf: 0.29 },
    { name: "Shoulder E",     x: 245, z: -450, baseYaw: -Math.PI * 0.55, sweepArc: 0.88, sweepSpeed: 0.92, range: 460, coneHalf: 0.30 },
    { name: "Crown Bastion W",x: -175, z: -580, baseYaw:  Math.PI * 0.46, sweepArc: 0.88, sweepSpeed: 0.94, range: 470, coneHalf: 0.30 },
    { name: "Crown Summit E", x: 255, z: -660, baseYaw: -Math.PI * 0.56, sweepArc: 0.90, sweepSpeed: 0.96, range: 470, coneHalf: 0.30 },
  ];
}
