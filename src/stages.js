// Stage definitions (Chapters 1 & 2), atmospheres, Captain Juniper training lessons (1-11), and SaveStore

export const SAVE_KEY_V2 = "lantern_light_progress_v2";
export const LEGACY_S1_KEY = "lantern_light_best_medal_s1";
export const MEDAL_RANK = { NONE: 0, BRONZE: 1, SILVER: 2, GOLD: 3 };

export const STAGES = [
  {
    id: "training",
    chapter: 1,
    order: 0,
    code: "FLIGHT SCHOOL",
    title: "Kestrel Base Training",
    shortDesc: "11 guided lessons with Captain Juniper (Chapters 1 & 2 mechanics). No failure!",
    juniperTip: "Welcome to Flight School at Kestrel Base! Take your time — you can't crash here.",
    decoyUses: 99,
    flares: 99,
    fuelStart: 100,
    fuelBurnMult: 0.25,
    radarRangeMult: 0.9,
    safeMode: true,
    hasNvg: true,
    hasSupplyDrop: true,
    atmosphere: {
      skyTop: 0x1d4e89, skyMid: 0x7cb6e6, skyHorizon: 0xdfeefc,
      fogColor: 0xcbe0f2, fogDensity: 0.00045,
      sunColor: 0xfff1d0, sunIntensity: 2.3, sunPos: [-450, 420, -680],
      hemiSky: 0xbde0fe, hemiGround: 0x52657a, hemiIntensity: 1.05,
    },
  },
  {
    id: "freeflight",
    chapter: 1,
    order: 0.5,
    code: "FREE FLIGHT",
    title: "Free Flight & Landing Practice",
    shortDesc: "Fly freely around Kestrel Base, practice Runway 36 landings, gear, flaps, brakes & touchdown grading!",
    safeMode: false,
    isFreeFlight: true,
    hasNvg: true,
    fuelBurnMult: 0.25,
    flares: 4,
    decoyEnabled: false,
    heliEscort: false,
    windX: 0,
    juniperTip: "Welcome to Free Flight! Runway 36 is straight ahead — lower GEAR (L) and FLAPS (V), follow the 2-white / 2-red PAPI lights, touch down smoothly, and BRAKE (B)!",
    startPos: { x: -17, y: 56, z: 1010, yaw: 0 },
    clues: [],
    radarSites: [],
    atmosphere: {
      skyTop: 0x3b82f6, skyHorizon: 0xdbeafe, fogColor: 0xdbeafe, fogDensity: 0.00045,
      sunColor: 0xfff1d0, sunIntensity: 2.3, sunPos: [-450, 420, -680],
      hemiSky: 0xbde0fe, hemiGround: 0x52657a, hemiIntensity: 1.05,
    },
  },
  {
    id: "stage1",
    chapter: 1,
    order: 1,
    code: "STAGE 1",
    title: "Whiteout Valley",
    shortDesc: "Low-level valley run through Tsering Gap to locate Sparrow's orange smoke.",
    juniperTip: "Capt. Juniper: Hug the ridges to stay in radar shadow and follow Sparrow's landmarks!",
    decoyUses: 1, flares: 4, fuelStart: 100, fuelBurnMult: 1.0, radarRangeMult: 1.0,
    atmosphere: {
      skyTop: 0x1f3d63, skyMid: 0x7ca2c4, skyHorizon: 0xf0c999,
      fogColor: 0xbfd4e8, fogDensity: 0.00072,
      sunColor: 0xffdfb0, sunIntensity: 2.35, sunPos: [-520, 260, -820],
      hemiSky: 0xa8ccf0, hemiGround: 0x455466, hemiIntensity: 0.95,
    },
  },
  {
    id: "stage2",
    chapter: 1,
    order: 2,
    code: "STAGE 2",
    title: "The Handoff",
    shortDesc: "Escort slow, fragile Lantern 2 to Sparrow's Ridge and back out to extraction.",
    juniperTip: "Capt. Juniper: Lantern 2 follows your corridor! Blind radars with Flares or Decoy Wing.",
    decoyUses: 2, flares: 6, fuelStart: 100, fuelBurnMult: 0.72, radarRangeMult: 0.95,
    escortHeli: true,
    atmosphere: {
      skyTop: 0x262854, skyMid: 0x8f6b8a, skyHorizon: 0xf7b28b,
      fogColor: 0xd9b8b4, fogDensity: 0.00068,
      sunColor: 0xffc49c, sunIntensity: 2.2, sunPos: [620, 210, -540],
      hemiSky: 0xf2c6c2, hemiGround: 0x433b54, hemiIntensity: 0.95,
    },
  },
  {
    id: "stage3",
    chapter: 1,
    order: 3,
    code: "STAGE 3",
    title: "Ironveil Pass",
    shortDesc: "Narrow canyon run with overlapping SAM beams, stone arches to fly under, and tight fuel.",
    juniperTip: "Capt. Juniper: Fuel is tight in Ironveil Pass — cruise at moderate throttle and duck under the arches!",
    decoyUses: 1, flares: 5, fuelStart: 88, fuelBurnMult: 1.32, radarRangeMult: 1.05,
    arches: true,
    atmosphere: {
      skyTop: 0x111a33, skyMid: 0x3b4d70, skyHorizon: 0xc47e5a,
      fogColor: 0x5c6b82, fogDensity: 0.00084,
      sunColor: 0xffae6b, sunIntensity: 2.0, sunPos: [-640, 145, -480],
      hemiSky: 0x738bb0, hemiGround: 0x242c3b, hemiIntensity: 0.85,
    },
  },
  {
    id: "stage4",
    chapter: 1,
    order: 4,
    code: "STAGE 4",
    title: "Storm Front at Tsering Gap",
    shortDesc: "Snowstorm whiteout with wind gusts and lightning. The storm hides you from radar!",
    juniperTip: "Capt. Juniper: The blizzard cuts enemy radar range in half, but watch crosswind gusts!",
    decoyUses: 1, flares: 4, fuelStart: 100, fuelBurnMult: 0.95, radarRangeMult: 0.56,
    storm: true,
    atmosphere: {
      skyTop: 0x4a5b6e, skyMid: 0x7b8ea1, skyHorizon: 0xb8c7d6,
      fogColor: 0xaab9c7, fogDensity: 0.00175,
      sunColor: 0xd8e6f5, sunIntensity: 1.3, sunPos: [-220, 460, -320],
      hemiSky: 0xc7d6e6, hemiGround: 0x4e5c6b, hemiIntensity: 1.15,
    },
  },
  {
    id: "stage5",
    chapter: 1,
    order: 5,
    code: "STAGE 5",
    title: "Hollow Crown",
    shortDesc: "Heavily guarded peak! Trace a custom Decoy Wing route on the mini-map for extraction.",
    juniperTip: "Capt. Juniper: Tap PLAN DECOY to trace a custom route on the mini-map and pull all 7 radars!",
    decoyUses: 2, flares: 6, fuelStart: 100, fuelBurnMult: 0.92, radarRangeMult: 1.05,
    drawnDecoy: true,
    atmosphere: {
      skyTop: 0x161129, skyMid: 0x5c2b47, skyHorizon: 0xf27d42,
      fogColor: 0x804b57, fogDensity: 0.00076,
      sunColor: 0xff8f4d, sunIntensity: 2.3, sunPos: [-580, 160, -760],
      hemiSky: 0xd98a7c, hemiGround: 0x2a1f36, hemiIntensity: 0.92,
    },
  },

  // === CHAPTER 2: THE FROZEN FRONTIER (Stages 6-10) ===
  {
    id: "stage6",
    chapter: 2,
    order: 6,
    code: "STAGE 6",
    title: "Night Watch",
    shortDesc: "Moonlit night run! Toggle Night Vision, dodge ground searchlights & radars, find the signal strobe.",
    juniperTip: "Capt. Juniper: Tap NVG (or press N) to flip on Night Vision! Avoid those sweeping yellow ground searchlights too.",
    decoyUses: 1, flares: 4, fuelStart: 100, fuelBurnMult: 0.95, radarRangeMult: 0.95,
    hasNvg: true,
    atmosphere: {
      skyTop: 0x050914, skyMid: 0x0d1b33, skyHorizon: 0x1e3554,
      fogColor: 0x0f1d33, fogDensity: 0.00095,
      sunColor: 0x9ec5fe, sunIntensity: 0.95, sunPos: [420, 480, -640],
      hemiSky: 0x3b5985, hemiGround: 0x0c1421, hemiIntensity: 0.65,
    },
  },
  {
    id: "stage7",
    chapter: 2,
    order: 7,
    code: "STAGE 7",
    title: "Glacier Run",
    shortDesc: "Fly low over a frozen glacial river, thread the blue ice-cave tunnel, and weave past ice spires!",
    juniperTip: "Capt. Juniper: Stay centered through the glowing blue Ice Tunnel and hug the ice river for huge 4x low-alt bonuses!",
    decoyUses: 1, flares: 4, fuelStart: 100, fuelBurnMult: 0.95, radarRangeMult: 0.95,
    glacierBonus: true,
    atmosphere: {
      skyTop: 0x0c4a6e, skyMid: 0x38bdf8, skyHorizon: 0xe0f2fe,
      fogColor: 0xbae6fd, fogDensity: 0.00058,
      sunColor: 0xe0f7ff, sunIntensity: 2.35, sunPos: [-480, 360, -720],
      hemiSky: 0xbae6fd, hemiGround: 0x3b6985, hemiIntensity: 1.1,
    },
  },
  {
    id: "stage8",
    chapter: 2,
    order: 8,
    code: "STAGE 8",
    title: "Supply Drop",
    shortDesc: "Parachute supply crates onto 3 bullseye LZs for stranded climbers! Crates drift with wind.",
    juniperTip: "Capt. Juniper: Aim slightly upwind and tap DROP (or G) over each bullseye ring while staying out of radar!",
    decoyUses: 1, flares: 4, fuelStart: 100, fuelBurnMult: 0.80, radarRangeMult: 0.92,
    hasSupplyDrop: true,
    supplyWind: true,
    atmosphere: {
      skyTop: 0x1e40af, skyMid: 0x60a5fa, skyHorizon: 0xfef3c7,
      fogColor: 0xdbeafe, fogDensity: 0.00055,
      sunColor: 0xfff7d6, sunIntensity: 2.4, sunPos: [540, 390, -520],
      hemiSky: 0xdbeafe, hemiGround: 0x475569, hemiIntensity: 1.0,
    },
  },
  {
    id: "stage9",
    chapter: 2,
    order: 9,
    code: "STAGE 9",
    title: "Avalanche Ridge",
    shortDesc: "Timed escape! Outrun a rolling avalanche down the valley with Lantern 2 before time runs out.",
    juniperTip: "Capt. Juniper: Punch the throttle to stay ahead of the snow wall, but don't burn your tank dry before Safe Ridge!",
    decoyUses: 1, flares: 4, fuelStart: 95, fuelBurnMult: 0.95, radarRangeMult: 0.85,
    escortHeli: true,
    avalancheEscape: true,
    atmosphere: {
      skyTop: 0x273447, skyMid: 0x64748b, skyHorizon: 0xfdba74,
      fogColor: 0x94a3b8, fogDensity: 0.00090,
      sunColor: 0xffedd5, sunIntensity: 1.9, sunPos: [-560, 180, -640],
      hemiSky: 0xcbd5e1, hemiGround: 0x334155, hemiIntensity: 0.95,
    },
  },
  {
    id: "stage10",
    chapter: 2,
    order: 10,
    code: "STAGE 10 · FINALE",
    title: "Ashfall Stronghold",
    shortDesc: "Dusk-to-night finale! Use NVG, flares, drawn decoy routes & Lantern 2 to extract a 3-person team in 3 trips.",
    juniperTip: "Capt. Juniper: Everything you learned comes together — use PLAN DECOY & NVG to escort Lantern 2 for all 3 rescues!",
    decoyUses: 3, flares: 8, fuelStart: 100, fuelBurnMult: 0.55, radarRangeMult: 0.95,
    escortHeli: true,
    drawnDecoy: true,
    hasNvg: true,
    duskToNight: true,
    threeTripRescue: true,
    atmosphere: {
      skyTop: 0x1e1b4b, skyMid: 0x4c1d95, skyHorizon: 0xf97316,
      fogColor: 0x43305e, fogDensity: 0.00078,
      sunColor: 0xfb923c, sunIntensity: 2.0, sunPos: [-600, 120, -720],
      hemiSky: 0x818cf8, hemiGround: 0x1e1b4b, hemiIntensity: 0.85,
    },
  },
];

export const TRAINING_LESSONS = [
  { id: "steering", num: 1, title: "Steering & Pitch", highlight: "#stick-zone", prompt: "Welcome to Flight School! Use Tilt, the left thumbstick, or W/A/S/D keys to steer Kestrel 1 through 3 golden rings.", praise: "Smooth flying! You've got natural pilot hands." },
  { id: "throttle", num: 2, title: "Throttle & Fuel Gauge", highlight: ".throttle-wrap", prompt: "Push your throttle slider UP past 75% (or hold Shift) to feel the afterburners, then ease it back below 45% to save fuel!", praise: "Awesome throttle control! Saving fuel earns higher medals." },
  { id: "low_alt", num: 3, title: "Fly Low & Terrain Warning", highlight: "#hud-mult", prompt: "Flying low below 55m builds your LOW-ALT score multiplier — watch for the PULL UP warning! Fly through 2 low canyon rings.", praise: "Nice low-level run! That multiplier really boosts your score." },
  { id: "radar_shadow", num: 4, title: "Radar Beams & Radar Shadow", highlight: "#stealth-pill", prompt: "See that sweeping orange beam? Fly into it briefly to see RADAR TRACKING rise, then duck behind the ridge until it says RADAR SHADOW!", praise: "Textbook stealth! Mountains block enemy radar completely." },
  { id: "sam_lock", num: 5, title: "SAM Lock & Flares", highlight: "#btn-flares", prompt: "Practice alert! A harmless dummy SAM has locked onto you. Tap FLARES (or press F) to pop decoys and break the lock!", praise: "Lock broken! You can also duck behind a ridge to shake a missile." },
  { id: "decoy_wing", num: 6, title: "Decoy Wing", highlight: "#btn-decoy", prompt: "Now tap DECOY WING (or press X). Watch our friendly decoy jets streak across the sky and pull every radar beam away!", praise: "Radars distracted! Save Decoy Wing for heavily guarded passes." },
  { id: "radio_clues", num: 7, title: "Sparrow's Radio Clues", highlight: "#radio-box", prompt: "No permanent map marker in the Highlands! Follow these 2 radio clues: first fly over the Frozen Lake, then spot the orange practice smoke!", praise: "Target found! You're reading the terrain like a pro." },
  { id: "medals", num: 8, title: "Medals & Chapter 1 Wings", highlight: "#hud-score", prompt: "Bronze completes a stage, Silver needs low radar time & 10%+ fuel, Gold needs <4.5s detected & 20%+ fuel. Tap Graduate or Skip to try Chapter 2 lessons (9–11)!", praise: "Chapter 1 Flight School complete! Moving on to Chapter 2 skills!" },
  // Chapter 2 Lessons (9-11)
  { id: "night_vision", num: 9, title: "Ch.2: Night Vision (NVG)", highlight: "#btn-nvg", prompt: "Chapter 2 skill! On moonlit night missions, tap NVG (or press N) to switch on green Night Vision goggles so peaks and searchlights pop!", praise: "Night Vision online! You'll spot ridges and searchlights in the dark." },
  { id: "supply_drop", num: 10, title: "Ch.2: Parachute Supply Drops", highlight: "#btn-drop", prompt: "Stranded climbers need supplies! Fly toward the bullseye rings on the Frozen Lake and tap DROP (or press G) to release a parachute crate!", praise: "Supply crate away! Watch wind drift on Stage 8 for Gold bullseyes." },
  { id: "avalanche_speed", num: 11, title: "Ch.2: Avalanche Escape Speed", highlight: ".throttle-wrap", prompt: "Final skill! On Avalanche Ridge you must outrun a rolling snow wall. Push throttle past 72% (speed > 85) and hold steady for 1.5 seconds!", praise: "Blazing speed! You're officially ready for Chapter 2: The Frozen Frontier!" },
  { id: "landing", num: 12, title: "Landing at Kestrel Base", highlight: "#btn-gear", prompt: "Bring Kestrel 1 home! Line up with Runway 36, tap GEAR (L) and FLAPS (V), follow the PAPI lights (2 white / 2 red), touch down gently, and BRAKE (B) to a stop!", praise: "Smooth touchdown at Kestrel Base! You've mastered landing Kestrel 1!" },
];

export class SaveStore {
  static load() {
    let data = { wingsEarned: false, chapter2Complete: false, landingBonuses: {}, completed: {}, medals: {} };
    try {
      const raw = localStorage.getItem(SAVE_KEY_V2);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          data = {
            wingsEarned: Boolean(parsed.wingsEarned),
            chapter2Complete: Boolean(parsed.chapter2Complete), landingBonuses: parsed.landingBonuses || {},
            completed: parsed.completed || {},
            medals: parsed.medals || {},
          };
        }
      }
      const legacyS1 = localStorage.getItem(LEGACY_S1_KEY);
      if (legacyS1 && MEDAL_RANK[legacyS1]) {
        const cur = data.medals.stage1 || "NONE";
        if (MEDAL_RANK[legacyS1] > MEDAL_RANK[cur]) data.medals.stage1 = legacyS1;
        data.completed.stage1 = true;
      }
    } catch (_) {}
    return data;
  }

  static save(data) {
    try {
      localStorage.setItem(SAVE_KEY_V2, JSON.stringify(data));
      if (data.medals.stage1) localStorage.setItem(LEGACY_S1_KEY, data.medals.stage1);
    } catch (_) {}
  }

  static recordLandingBonus(stageId, grade) {
    const data = SaveStore.load();
    if (!data.landingBonuses) data.landingBonuses = {};
    const rank = { FIRM: 1, GOOD: 2, BUTTER: 3 };
    const prev = data.landingBonuses[stageId];
    if (!prev || (rank[grade] || 0) >= (rank[prev] || 0)) {
      data.landingBonuses[stageId] = grade;
    }
    SaveStore.save(data);
    return data;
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
    if (stageId === "stage10") d.chapter2Complete = true;
    const prev = d.medals[stageId] || "NONE";
    const isNewBest = MEDAL_RANK[medal] > MEDAL_RANK[prev];
    if (isNewBest) d.medals[stageId] = medal;
    this.save(d);
    return { data: d, isNewBest, bestMedal: d.medals[stageId] };
  }

  static isStageUnlocked(stageId, data = null) {
    const d = data || this.load();
    if (stageId === "training" || stageId === "freeflight" || stageId === "stage1") return true;
    const idx = STAGES.findIndex((s) => s.id === stageId);
    if (idx <= 1) return true;
    const prevId = STAGES[idx - 1].id;
    return Boolean(d.completed[prevId]);
  }
}

export function getStageClues(stageId, landmarks) {
  if (stageId === "stage1") {
    return [
      { key: "frozenLake", radius: 115, checkpoint: false, text: "Kestrel 1, this is Sparrow. Follow the glacial river north to the frozen lake — stay low in the ridge shadows!" },
      { key: "twinPeaks", radius: 115, checkpoint: true, text: "Copy, I heard your turbines! Push north between the twin snow peaks — watch Ashfall radar sweeping the walls." },
      { key: "ropeBridge", radius: 105, checkpoint: true, text: "You're close! Look for the broken rope bridge hanging across Ironveil Gorge. Stay under the radar beams!" },
      { key: "sparrowSite", radius: 95, checkpoint: false, text: "I see your wings! Popping orange smoke on the western snow ledge below Hollow Crown Peak — fly over my flare!" },
    ];
  }
  if (stageId === "stage2") {
    return [
      { customPos: { x: landmarks.frozenLake.x, y: landmarks.frozenLake.y }, radius: 120, checkpoint: false, text: "Lantern 2: We're right behind you, Kestrel 1! Lead us safely past the Frozen Lake — keep us out of radar beams!" },
      { customPos: { x: landmarks.twinPeaks.x, y: landmarks.twinPeaks.y }, radius: 120, checkpoint: true, text: "Lantern 2: Entering Twin Peaks! Drop flares or call Decoy Wing if a beam sweeps across our corridor." },
      { key: "sparrowSite", radius: 110, checkpoint: true, text: "Sparrow: Lantern 2 is almost here! Bring the chopper over my orange smoke to pick me up!" },
      { customPos: { x: landmarks.twinPeaks.x + 20, y: -180 }, radius: 125, checkpoint: false, text: "Lantern 2: Sparrow is aboard! Turn south and lead us back through Twin Peaks toward extraction!" },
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
  if (stageId === "stage5") {
    return [
      { key: "twinPeaks", radius: 120, checkpoint: false, text: "Sparrow: Hollow Crown Peak is ringed with 7 Ashfall radars! Tap PLAN DECOY to draw a distraction path on your mini-map!" },
      { key: "ropeBridge", radius: 110, checkpoint: true, text: "Sparrow: Crossing Ironveil Gorge! Use your second Decoy Wing route if the northern peaks lock down." },
      { customPos: { x: landmarks.sparrowSite.x + 35, y: 420 }, radius: 115, checkpoint: true, text: "Sparrow: Climbing the Hollow Crown shoulder! Pull the summit radars east with a drawn decoy path." },
      { customPos: { x: 45, y: 690 }, radius: 115, checkpoint: false, text: "Sparrow: Orange smoke burning at Hollow Crown Summit! Fly over my flare for final extraction!" },
    ];
  }
  // === CHAPTER 2 CLUES (Stages 6-10) ===
  if (stageId === "stage6") {
    return [
      { key: "frozenLake", radius: 120, checkpoint: false, text: "Night Watch: Moonlit skies over Tsering Gap. Flip on Night Vision (NVG) and follow the glinting Frozen Lake — dodge searchlights!" },
      { key: "twinPeaks", radius: 120, checkpoint: true, text: "Night Watch: Moving between Twin Peaks in the dark! Stay clear of sweeping yellow ground searchlights and radar cones." },
      { key: "ropeBridge", radius: 110, checkpoint: true, text: "Night Watch: Past the moonlit Rope Bridge! Look north for the flashing cyan-white signal strobe!" },
      { key: "sparrowSite", radius: 105, checkpoint: false, text: "Night Watch: Signal strobe spotted on the western snow shelf — fly over the flashing strobe to mark the night LZ!" },
    ];
  }
  if (stageId === "stage7") {
    return [
      { key: "frozenLake", radius: 120, checkpoint: false, text: "Glacier Run: Drop low over the frozen river to build a huge 4x low-alt bonus! Weave around the blue ice spires!" },
      { customPos: { x: landmarks.twinPeaks.x + 12, y: -120 }, radius: 95, checkpoint: true, text: "Glacier Run: Line up with the glowing blue Ice-Cave Tunnel entrance ahead — keep centered so you don't clip the ice walls!" },
      { customPos: { x: landmarks.twinPeaks.x + 12, y: 140 }, radius: 95, checkpoint: true, text: "Glacier Run: Clean tunnel exit! Weave through the northern ice spires toward the glacier shelf!" },
      { key: "sparrowSite", radius: 105, checkpoint: false, text: "Glacier Run: Orange smoke ahead on the glacier ledge — bring Kestrel 1 over the flare!" },
    ];
  }
  if (stageId === "stage8") {
    return [
      { customPos: { x: landmarks.frozenLake.x, y: -460 }, radius: 110, checkpoint: false, isDropZone: true, dropIdx: 0, text: "Climber Alpha: We're stranded by the Frozen Lake! Aim slightly upwind and tap DROP to parachute supplies onto our bullseye!" },
      { customPos: { x: landmarks.twinPeaks.x + 10, y: -80 }, radius: 110, checkpoint: true, isDropZone: true, dropIdx: 1, text: "Climber Bravo: Second camp at Twin Peaks! Watch the crosswind and drop a crate onto our bullseye rings!" },
      { customPos: { x: landmarks.ropeBridge.x - 5, y: 260 }, radius: 110, checkpoint: true, isDropZone: true, dropIdx: 2, text: "Climber Charlie: Final camp past Ironveil Gorge! Drop the last supply crate while dodging Ashfall radar!" },
    ];
  }
  if (stageId === "stage9") {
    return [
      { key: "frozenLake", radius: 125, checkpoint: false, text: "Lantern 2: AVALANCHE! Push the throttle and lead us north past the Frozen Lake before the snow wall catches us!" },
      { key: "twinPeaks", radius: 125, checkpoint: true, text: "Lantern 2: Keep your speed up through Twin Peaks — balance fuel and velocity!" },
      { key: "ropeBridge", radius: 120, checkpoint: true, text: "Lantern 2: Crossing Ironveil Gorge! Safe Ridge is just ahead — don't let the timer run out!" },
      { key: "sparrowSite", radius: 120, checkpoint: false, text: "Lantern 2: Safe Ridge LZ in sight! Reach the high ledge ahead of the avalanche!" },
    ];
  }
  // stage10: 3-person extraction in 3 helicopter trips between Stronghold North (z=-260) and Safe Staging South (z=320)
  return [
    { customPos: { x: landmarks.ropeBridge.x, y: 260 }, radius: 115, checkpoint: false, text: "Trip 1/3: Dusk falling over Ashfall Stronghold! Use PLAN DECOY & NVG to escort Lantern 2 north to the Stronghold LZ!" },
    { customPos: { x: landmarks.frozenLake.x + 15, y: -320 }, radius: 120, checkpoint: true, tripDone: 1, text: "Trip 1/3: Teammate 1 aboard Lantern 2! Lead the chopper south to the green Staging LZ!" },
    { customPos: { x: landmarks.ropeBridge.x, y: 260 }, radius: 115, checkpoint: false, text: "Trip 2/3: Night is closing in — flip on NVG! Escort Lantern 2 back north to the Stronghold LZ for Teammate 2!" },
    { customPos: { x: landmarks.frozenLake.x + 15, y: -320 }, radius: 120, checkpoint: true, tripDone: 2, text: "Trip 2/3: Teammate 2 aboard! Bring Lantern 2 safely south to the green Staging LZ!" },
    { customPos: { x: landmarks.ropeBridge.x, y: 260 }, radius: 115, checkpoint: false, text: "Trip 3/3: Final rescue! Use your last drawn Decoy route and escort Lantern 2 north for the third teammate!" },
    { customPos: { x: landmarks.frozenLake.x + 15, y: -320 }, radius: 125, checkpoint: false, tripDone: 3, text: "Trip 3/3: Whole 3-person team aboard Lantern 2! Bring everyone home to the green Staging LZ!" },
  ];
}

export function getStageRadarSpecs(stageId, landmarks) {
  if (stageId === "training") {
    return [{ name: "Practice Radar", x: landmarks.frozenLake.x + 215, z: 270, baseYaw: -Math.PI * 0.55, sweepArc: 0.55, sweepSpeed: 0.45, range: 390, coneHalf: 0.30 }];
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
  if (stageId === "stage5") {
    return [
      { name: "Crown Gate E",    x: landmarks.twinPeaks.x + 195, z: 220, baseYaw: -Math.PI * 0.52, sweepArc: 0.82, sweepSpeed: 0.76, range: 450, coneHalf: 0.30 },
      { name: "Crown Gate W",    x: landmarks.twinPeaks.x - 170, z: 40,  baseYaw:  Math.PI * 0.48, sweepArc: 0.84, sweepSpeed: 0.82, range: 450, coneHalf: 0.30 },
      { name: "Ironveil E",      x: landmarks.ropeBridge.x + 155, z: -175, baseYaw: -Math.PI * 0.52, sweepArc: 0.85, sweepSpeed: 0.86, range: 450, coneHalf: 0.29 },
      { name: "Ironveil W",      x: landmarks.ropeBridge.x - 165, z: -290, baseYaw:  Math.PI * 0.50, sweepArc: 0.85, sweepSpeed: 0.88, range: 450, coneHalf: 0.29 },
      { name: "Shoulder E",      x: 245, z: -450, baseYaw: -Math.PI * 0.55, sweepArc: 0.88, sweepSpeed: 0.92, range: 460, coneHalf: 0.30 },
      { name: "Crown Bastion W", x: -175, z: -580, baseYaw:  Math.PI * 0.46, sweepArc: 0.88, sweepSpeed: 0.94, range: 470, coneHalf: 0.30 },
      { name: "Crown Summit E",  x: 255, z: -660, baseYaw: -Math.PI * 0.56, sweepArc: 0.90, sweepSpeed: 0.96, range: 470, coneHalf: 0.30 },
    ];
  }
  if (stageId === "stage6" || stageId === "stage8") {
    return [
      { name: "Frontier East 1", x: landmarks.frozenLake.x + 235, z: 380, baseYaw: -Math.PI * 0.54, sweepArc: 0.78, sweepSpeed: 0.68, range: 420, coneHalf: 0.29 },
      { name: "Frontier West 2", x: landmarks.twinPeaks.x - 170,  z: 70,  baseYaw:  Math.PI * 0.48, sweepArc: 0.80, sweepSpeed: 0.74, range: 420, coneHalf: 0.29 },
      { name: "Frontier East 3", x: landmarks.ropeBridge.x + 155, z: -210, baseYaw: -Math.PI * 0.52, sweepArc: 0.78, sweepSpeed: 0.78, range: 420, coneHalf: 0.28 },
      { name: "Frontier North",  x: landmarks.sparrowSite.x + 225, z: -420, baseYaw: -Math.PI * 0.55, sweepArc: 0.82, sweepSpeed: 0.82, range: 430, coneHalf: 0.28 },
    ];
  }
  if (stageId === "stage7" || stageId === "stage9") {
    return [
      { name: "Glacier Ridge E", x: landmarks.frozenLake.x + 240, z: 320, baseYaw: -Math.PI * 0.52, sweepArc: 0.72, sweepSpeed: 0.62, range: 400, coneHalf: 0.27 },
      { name: "Glacier Ridge W", x: landmarks.ropeBridge.x - 170, z: -240, baseYaw:  Math.PI * 0.48, sweepArc: 0.75, sweepSpeed: 0.68, range: 410, coneHalf: 0.27 },
      { name: "Glacier North E", x: landmarks.sparrowSite.x + 225, z: -430, baseYaw: -Math.PI * 0.54, sweepArc: 0.78, sweepSpeed: 0.72, range: 410, coneHalf: 0.27 },
    ];
  }
  // stage10: Ashfall Stronghold (6 radars guarding the 3-trip rescue corridor)
  return [
    { name: "Stronghold S-E", x: landmarks.frozenLake.x + 235, z: 240, baseYaw: -Math.PI * 0.54, sweepArc: 0.80, sweepSpeed: 0.72, range: 430, coneHalf: 0.28 },
    { name: "Stronghold S-W", x: landmarks.twinPeaks.x - 170,  z: 110, baseYaw:  Math.PI * 0.48, sweepArc: 0.82, sweepSpeed: 0.76, range: 430, coneHalf: 0.28 },
    { name: "Stronghold M-E", x: landmarks.twinPeaks.x + 195,  z: -20, baseYaw: -Math.PI * 0.52, sweepArc: 0.82, sweepSpeed: 0.80, range: 440, coneHalf: 0.28 },
    { name: "Stronghold M-W", x: landmarks.ropeBridge.x - 165, z: -130, baseYaw:  Math.PI * 0.50, sweepArc: 0.82, sweepSpeed: 0.82, range: 440, coneHalf: 0.28 },
    { name: "Stronghold N-E", x: landmarks.ropeBridge.x + 155, z: -240, baseYaw: -Math.PI * 0.54, sweepArc: 0.84, sweepSpeed: 0.86, range: 440, coneHalf: 0.28 },
    { name: "Stronghold N-W", x: landmarks.sparrowSite.x - 175, z: -340, baseYaw:  Math.PI * 0.52, sweepArc: 0.84, sweepSpeed: 0.88, range: 440, coneHalf: 0.28 },
  ];
}
