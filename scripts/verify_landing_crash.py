import http.server, socketserver, threading, os, json
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw

DOCS_DIR = "/workspace/lantern-light/docs"
SHOTS_DIR = "/workspace/lantern-light/shots_landing"
os.makedirs(SHOTS_DIR, exist_ok=True)

class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DOCS_DIR, **kwargs)
    def log_message(self, format, *args):
        pass

httpd = socketserver.TCPServer(("127.0.0.1", 0), QuietHandler)
port = httpd.server_address[1]
threading.Thread(target=httpd.serve_forever, daemon=True).start()
URL = f"http://127.0.0.1:{port}/"
print(f"Serving {DOCS_DIR} at {URL}")

# Deterministic landing autopilot for Runway 36 (x=-17, y=24, z=900..580)
LAND_AP_JS = """(opts) => {
  const g = window.__LANTERN_GAME__;
  const f = g.flight;
  const rwX = -17, rwY = 24.0, aimZ = 745;
  const gearOn = opts.gear !== false;
  const flapsOn = opts.flaps !== false;
  if (gearOn && !f.gearDown) g.toggleGear();
  if (flapsOn && !f.flapsDown) g.toggleFlaps();
  if (!gearOn && f.gearDown) g.toggleGear();

  for (let i = 0; i < (opts.steps || 300); i++) {
    if (g.state !== "playing") break;
    if (f.onGround) {
      f.autopilotInput = { turn: 0, pitch: 0, throttle: 0, brake: true };
      g.step(1/30);
      if (opts.stopAfterTouchdown && f.lastTouchdown) break;
      if (f.speed <= 1.0 && f.fullStopReported) break;
      continue;
    }
    const dz = Math.max(0, f.pos.z - aimZ);
    const idealY = rwY + 2.0 + dz * Math.tan(6.0 * Math.PI / 180);
    // Lateral align to rwX, heading north (yaw = 0)
    const dx = rwX - f.pos.x;
    const desiredYaw = Math.max(-0.35, Math.min(0.35, -dx * 0.012));
    const yawErr = Math.atan2(Math.sin(desiredYaw - f.yaw), Math.cos(desiredYaw - f.yaw));
    const turn = Math.max(-1, Math.min(1, -yawErr * 2.4));

    // Vertical glide slope + gentle flare near ground
    const altErr = idealY - f.pos.y;
    let desiredPitch = Math.max(-0.15, Math.min(0.14, altErr * 0.028 - 0.035));
    if (f.agl < 9 && f.pos.z < 810) {
      desiredPitch = -0.025; // gentle flare for BUTTER/GOOD touchdown!
    }
    const pitch = Math.max(-1, Math.min(1, (desiredPitch - f.pitch) * 3.5));
    const thr = f.pos.z < 870 ? 0.22 : 0.32;
    f.autopilotInput = { turn, pitch, throttle: thr, brake: false };
    g.step(1/30);
    if (opts.stopAtZ && f.pos.z <= opts.stopAtZ) break;
  }
  f.autopilotInput = null;
  return {
    state: g.state,
    onGround: f.onGround,
    speed: Math.round(f.speed),
    agl: Math.round(f.agl * 10) / 10,
    z: Math.round(f.pos.z),
    lastTouchdown: f.lastTouchdown,
    pendingCrash: g.pendingCrashReason,
    crashActive: g.crashFx.active,
    lessonSub: g.lessonSub,
    lessonPraise: g.lessonPraiseTimer,
    lastRtbGrade: g.lastRtbGrade,
  };
}"""

STAGE_AP_JS = """(maxSteps) => {
  const g = window.__LANTERN_GAME__;
  const f = g.flight;
  for (let i = 0; i < maxSteps; i++) {
    if (g.state === "handoff" || g.state === "results") break;
    if (g.state === "crashing" || g.state === "retrying") {
      g.step(1/20);
      continue;
    }
    if (g.currentStage.hasNvg && !g.nvgEnabled) g.toggleNvg();
    const tgt = g.getCurrentTargetPos();
    const dx = tgt.x - f.pos.x;
    const dz = tgt.z - f.pos.z;
    const desiredYaw = Math.atan2(-dx, -dz);
    const yawErr = Math.atan2(Math.sin(desiredYaw - f.yaw), Math.cos(desiredYaw - f.yaw));
    const turn = Math.max(-1, Math.min(1, -yawErr * 2.2));
    const ground = Math.max(g.terrain.getHeight(f.pos.x, f.pos.z), g.terrain.waterLevel);
    const aheadX = f.pos.x - Math.sin(f.yaw) * 90;
    const aheadZ = f.pos.z - Math.cos(f.yaw) * 90;
    const groundAhead = Math.max(g.terrain.getHeight(aheadX, aheadZ), g.terrain.waterLevel);
    const targetY = Math.max(ground + 46, groundAhead + 54, tgt.y + 38);
    const pitch = Math.max(-1, Math.min(1, (targetY - f.pos.y) * 0.03));
    f.autopilotInput = { turn, pitch, throttle: 0.72 };
    if (g.radar.samLocked) g.triggerFlares();
    g.step(1/25);
  }
  f.autopilotInput = null;
  // Finish handoff if reached
  let guard = 0;
  while (g.state === "handoff" && guard < 120) { g.step(1/20); guard++; }
  return { state: g.state, medal: document.getElementById("result-medal")?.textContent || "" };
}"""

report = {
    "ipad_errors": [],
    "iphone_errors": [],
    "lesson12_safe_reset_ok": False,
    "lesson12_passed": False,
    "practice_landing": None,
    "gear_up_crash_ok": False,
    "crash_fx_and_retry_ok": False,
    "terrain_crash_fx_ok": False,
    "missile_crash_fx_ok": False,
    "stage1_regression": None,
    "stage1_rtb_bonus": None,
    "stage6_regression": None,
}

with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome", headless=True, args=["--use-gl=angle", "--use-angle=swiftshader"])

    # ================= IPAD 1024x768 =================
    ctx = browser.new_context(viewport={"width": 1024, "height": 768})
    page = ctx.new_page()
    page.on("console", lambda m: report["ipad_errors"].append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: report["ipad_errors"].append(str(e)))
    page.goto(URL, wait_until="networkidle")
    page.wait_for_function("() => window.__LANTERN_GAME__ && window.__LANTERN_GAME__.state === 'title'")

    # 1. Flight School Lesson 12 ("Landing at Kestrel Base")
    page.evaluate("() => window.__LANTERN_GAME__.startStage('training', 11)")
    page.wait_for_timeout(150)
    # 1a. Verify safe-mode gear-up touchdown gently resets instead of crashing
    l12_safe = page.evaluate(LAND_AP_JS, {"gear": False, "flaps": True, "steps": 450})
    juniper_after_safe = page.locator("#juniper-text").inner_text()
    report["lesson12_safe_reset_ok"] = (l12_safe["state"] == "playing" and not l12_safe["crashActive"] and "GEAR" in juniper_after_safe.upper())
    print("1a. Lesson 12 safe-mode reset:", report["lesson12_safe_reset_ok"], "| tip:", juniper_after_safe[:70])

    # 1b. Now fly Lesson 12 properly with Gear + Flaps + Brake
    page.evaluate(LAND_AP_JS, {"gear": True, "flaps": True, "steps": 160, "stopAtZ": 910})
    page.screenshot(path=f"{SHOTS_DIR}/01_lesson12.png")
    l12_res = page.evaluate(LAND_AP_JS, {"gear": True, "flaps": True, "steps": 550})
    report["lesson12_passed"] = bool(l12_res["lessonSub"].get("stopped")) or l12_res["lessonPraise"] > 0
    print("1b. Lesson 12 PASSED:", report["lesson12_passed"], "| td:", l12_res["lastTouchdown"])

    # 2. Free Flight & Landing Practice
    page.evaluate("() => window.__LANTERN_GAME__.startStage('freeflight')")
    page.evaluate(LAND_AP_JS, {"gear": False, "flaps": False, "steps": 120, "stopAtZ": 930})
    page.screenshot(path=f"{SHOTS_DIR}/02_approach_papi.png")
    page.evaluate(LAND_AP_JS, {"gear": True, "flaps": True, "steps": 120, "stopAtZ": 850})
    page.screenshot(path=f"{SHOTS_DIR}/03_gear_down.png")
    ff_td = page.evaluate(LAND_AP_JS, {"gear": True, "flaps": True, "steps": 450, "stopAfterTouchdown": True})
    page.screenshot(path=f"{SHOTS_DIR}/04_touchdown_grade.png")
    ff_stop = page.evaluate(LAND_AP_JS, {"gear": True, "flaps": True, "steps": 200})
    report["practice_landing"] = ff_td["lastTouchdown"]
    print("2. Free Flight Landing PASSED:", ff_td["lastTouchdown"], "| final speed:", ff_stop["speed"])

    # 3. Gear-Up Belly Landing Crash + Full Crash FX + Parachute + "Kestrel 1 down – pilot safe!"
    page.evaluate("() => window.__LANTERN_GAME__.startStage('freeflight')")
    crash_res = page.evaluate(LAND_AP_JS, {"gear": False, "flaps": True, "steps": 500})
    report["gear_up_crash_ok"] = (crash_res["state"] == "crashing" and crash_res["crashActive"] and "Gear-Up" in crash_res["pendingCrash"])
    print("3a. Gear-Up Crash triggered:", report["gear_up_crash_ok"], "| reason:", crash_res["pendingCrash"])

    # Step 0.28s into crash for fireball burst shot
    page.evaluate("() => { const g = window.__LANTERN_GAME__; for (let i=0;i<9;i++) g.step(1/30); }")
    page.screenshot(path=f"{SHOTS_DIR}/05_crash_fireball.png")
    # Step another 0.9s into crash for smoke + drifting pilot parachute shot
    page.evaluate("() => { const g = window.__LANTERN_GAME__; for (let i=0;i<27;i++) g.step(1/30); }")
    page.screenshot(path=f"{SHOTS_DIR}/06_crash_parachute.png")
    # Finish crash FX -> verify "Kestrel 1 down – pilot safe!" retry card -> restore checkpoint
    retry_check = page.evaluate("""() => {
      const g = window.__LANTERN_GAME__;
      let sawRetry = false, retryTitle = "";
      for (let i = 0; i < 160; i++) {
        g.step(1/25);
        if (g.state === "retrying") {
          sawRetry = true;
          retryTitle = document.getElementById("retry-title")?.textContent || "";
        }
        if (sawRetry && g.state === "playing") break;
      }
      return { sawRetry, retryTitle, finalState: g.state, modelVisible: g.flight.modelWrap.visible };
    }""")
    report["crash_fx_and_retry_ok"] = (retry_check["sawRetry"] and "pilot safe" in retry_check["retryTitle"].lower() and retry_check["finalState"] == "playing" and retry_check["modelVisible"])
    print("3b. Crash FX -> Pilot Safe -> Checkpoint Restore:", retry_check)

    # 4. Terrain Crash FX check
    terr_res = page.evaluate("""() => {
      const g = window.__LANTERN_GAME__;
      g.startStage('stage1');
      g.flight.pos.x = -180; g.flight.pos.z = 500;
      const gy = Math.max(g.terrain.getHeight(g.flight.pos.x, g.flight.pos.z), g.terrain.waterLevel);
      g.flight.pos.y = gy + 2.0;
      g.step(1/30);
      return { state: g.state, reason: g.pendingCrashReason, fx: g.crashFx.active };
    }""")
    report["terrain_crash_fx_ok"] = (terr_res["state"] == "crashing" and terr_res["fx"] and "Terrain" in terr_res["reason"])
    print("4. Terrain Crash FX check:", terr_res)

    # 5. SAM Missile Crash FX check
    sam_res = page.evaluate("""() => {
      const g = window.__LANTERN_GAME__;
      g.startStage('stage1');
      g.triggerCheckpointRetry("SAM Interceptor Hit", true);
      g.step(1/30);
      return { state: g.state, reason: g.pendingCrashReason, fx: g.crashFx.active };
    }""")
    report["missile_crash_fx_ok"] = (sam_res["state"] == "crashing" and sam_res["fx"] and "SAM" in sam_res["reason"])
    print("5. SAM Missile Crash FX check:", sam_res)

    # 6. Stage 1 Regression + Optional Return to Base (+★)
    page.evaluate("() => window.__LANTERN_GAME__.startStage('stage1')")
    s1 = page.evaluate(STAGE_AP_JS, 1600)
    report["stage1_regression"] = s1["medal"]
    rtb_visible = not page.locator("#btn-rtb").evaluate("el => el.classList.contains('hidden')")
    print("6a. Stage 1 Regression:", s1, "| RTB button visible:", rtb_visible)
    page.click("#btn-rtb")
    rtb_res = page.evaluate(LAND_AP_JS, {"gear": True, "flaps": True, "steps": 600})
    bonus_text = page.locator("#res-landing-bonus").inner_text()
    saved_bonus = page.evaluate("() => JSON.parse(localStorage.getItem('lantern_light_progress_v2') || '{}').landingBonuses?.stage1 || null")
    report["stage1_rtb_bonus"] = {"grade": saved_bonus, "banner": bonus_text, "state": rtb_res["state"]}
    page.screenshot(path=f"{SHOTS_DIR}/07_rtb_bonus.png")
    print("6b. Stage 1 Return to Base (+★):", report["stage1_rtb_bonus"])

    # 7. Mission Select screenshot showing Free Flight & Stage 1 GOLD ★
    page.click("#btn-back-title")
    page.wait_for_timeout(200)
    page.screenshot(path=f"{SHOTS_DIR}/08_mission_select.png")

    # 8. Stage 6 Regression (unlock & complete)
    page.evaluate("""() => {
      const d = JSON.parse(localStorage.getItem('lantern_light_progress_v2') || '{}');
      d.completed = Object.assign({}, d.completed || {}, { stage1: true, stage2: true, stage3: true, stage4: true, stage5: true });
      localStorage.setItem('lantern_light_progress_v2', JSON.stringify(d));
      window.__LANTERN_GAME__.startStage('stage6');
    }""")
    s6 = page.evaluate(STAGE_AP_JS, 2800)
    report["stage6_regression"] = s6["medal"]
    print("7. Stage 6 Regression:", s6)
    ctx.close()

    # ================= IPHONE 844x390 =================
    ictx = browser.new_context(viewport={"width": 844, "height": 390}, has_touch=True, is_mobile=True)
    ipage = ictx.new_page()
    ipage.on("console", lambda m: report["iphone_errors"].append(m.text) if m.type == "error" else None)
    ipage.on("pageerror", lambda e: report["iphone_errors"].append(str(e)))
    ipage.goto(URL, wait_until="networkidle")
    ipage.wait_for_function("() => window.__LANTERN_GAME__ && window.__LANTERN_GAME__.state === 'title'")
    ipage.evaluate("() => window.__LANTERN_GAME__.startStage('freeflight')")
    ipage.evaluate(LAND_AP_JS, {"gear": True, "flaps": True, "steps": 160, "stopAtZ": 890})
    ipage.screenshot(path=f"{SHOTS_DIR}/09_iphone_landing.png")
    print("8. iPhone 844x390 check | errors:", report["iphone_errors"])
    ictx.close()
    browser.close()

httpd.shutdown()

# Assemble 3x3 Contact Sheet
panels = [
    ("01_lesson12.png", "1. Flight School L12: Landing at Kestrel Base"),
    ("02_approach_papi.png", "2. Runway 36 Approach + PAPI Lights & Windsock"),
    ("03_gear_down.png", "3. Final Approach (3D Landing Gear & Flaps Down)"),
    ("04_touchdown_grade.png", "4. Touchdown Grade Toast + Runway Rollout"),
    ("05_crash_fireball.png", "5. Crash FX: Fireball Burst, Sparks & Debris"),
    ("06_crash_parachute.png", "6. Crash FX: Smoke Plume & Pilot Parachute"),
    ("07_rtb_bonus.png", "7. Stage 1 Return to Base (+★ Landing Bonus)"),
    ("08_mission_select.png", "8. Mission Select (Free Flight + GOLD ★)"),
    ("09_iphone_landing.png", "9. iPhone 844x390 Touch Landing HUD"),
]
tw, th = 420, 315
sheet = Image.new("RGB", (tw * 3, (th + 26) * 3), (11, 19, 32))
draw = ImageDraw.Draw(sheet)
for idx, (fname, label) in enumerate(panels):
    im = Image.open(f"{SHOTS_DIR}/{fname}").convert("RGB").resize((tw, th), Image.Resampling.LANCZOS)
    cx = (idx % 3) * tw
    cy = (idx // 3) * (th + 26)
    sheet.paste(im, (cx, cy))
    draw.rectangle([cx, cy + th, cx + tw, cy + th + 26], fill=(15, 23, 42))
    draw.text((cx + 8, cy + th + 6), label, fill=(241, 245, 249))

out_path = "/workspace/lantern-light-landing-shots.png"
sheet.save(out_path)
print("Saved", out_path)
print("FINAL REPORT:", json.dumps(report))
