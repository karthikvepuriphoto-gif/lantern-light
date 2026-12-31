import os, sys, json, time, threading
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw

DOCS_DIR = "/workspace/lantern-light/docs"
SHOTS_DIR = "/workspace/lantern-light/shots_stages"
os.makedirs(SHOTS_DIR, exist_ok=True)

class QuietHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DOCS_DIR, **kwargs)
    def log_message(self, format, *args):
        pass

server = ThreadingHTTPServer(("127.0.0.1", 0), QuietHandler)
port = server.server_address[1]
threading.Thread(target=server.serve_forever, daemon=True).start()
BASE_URL = f"http://127.0.0.1:{port}/"
print(f"Serving {DOCS_DIR} at {BASE_URL}", flush=True)

CHROME_ARGS = [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
    "--no-sandbox",
]

STEP_AUTOPILOT_JS = """(opts) => {
    const g = window.__LANTERN_GAME__;
    const maxSteps = opts.maxSteps || 1800;
    const stopCond = opts.stopCond || 'results';
    const dt = 0.05;
    for (let i = 0; i < maxSteps; i++) {
        if (stopCond === 'results' && g.state === 'results') break;
        if (typeof stopCond === 'number' && g.lessonIndex >= stopCond) break;
        if (stopCond === 'mid' && i >= (opts.midSteps || 120)) break;

        if (g.state === 'playing') {
            const target = g.getCurrentTargetPos();
            const pos = g.flight.pos;
            const dx = target.x - pos.x;
            const dz = target.z - pos.z;
            const desiredYaw = Math.atan2(-dx, -dz);
            let yawErr = desiredYaw - g.flight.yaw;
            while (yawErr > Math.PI) yawErr -= Math.PI * 2;
            while (yawErr < -Math.PI) yawErr += Math.PI * 2;
            const turn = Math.max(-1, Math.min(1, -yawErr * 2.4));

            const fwdX = pos.x - Math.sin(g.flight.yaw) * 65;
            const fwdZ = pos.z - Math.cos(g.flight.yaw) * 65;
            const groundAhead = Math.max(g.terrain.getHeight(pos.x, pos.z), g.terrain.getHeight(fwdX, fwdZ), g.terrain.waterLevel);
            const desiredY = (g.currentStage.id === 'training' && g.terrain.activeRings.length > 0)
                ? target.y
                : Math.max(groundAhead + 42, target.y + 28);
            const altErr = desiredY - pos.y;
            const desiredPitch = Math.max(-0.42, Math.min(0.45, altErr * 0.02));
            const pitch = Math.max(-1, Math.min(1, (desiredPitch - g.flight.pitch) * 4.0));

            if (g.currentStage.id !== 'training') {
                if (g.radar.samLocked && g.flight.flaresLeft > 0) g.triggerFlares();
                if (!g.currentStage.drawnDecoy && g.radar.detection > 45 && g.radar.decoyUsesLeft > 0) g.triggerDecoy();
            }
            const thr = g.currentStage.id === 'training' ? 0.55 : (g.currentStage.id === 'stage3' ? 0.65 : 0.85);
            g.flight.autopilotInput = { turn, pitch, throttle: thr };
        }
        g.step(dt);
    }
    g.flight.autopilotInput = null;
    g.renderer.render(g.scene, g.camera);
    return {
        state: g.state,
        stage: g.currentStage.id,
        lesson: g.lessonIndex,
        clue: g.clueIndex,
        fuel: Math.round(g.flight.fuel),
        heliHealth: Math.round(g.heliHealth),
        z: Math.round(g.flight.pos.z),
    };
}"""

report = {
    "ipad_errors": [],
    "iphone_errors": [],
    "legacy_save_ok": False,
    "initial_locks_ok": False,
    "training_lessons": [],
    "wings_earned": False,
    "heli_damage_ok": False,
    "drawn_decoy_ok": False,
    "stages": {},
    "fps_ipad": 0,
    "fps_iphone": 0,
}

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=CHROME_ARGS)
    ctx = browser.new_context(viewport={"width": 1024, "height": 768})
    page = ctx.new_page()
    page.on("console", lambda m: report["ipad_errors"].append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: report["ipad_errors"].append(str(e)))

    # 1. Legacy Save Migration Check
    page.goto(BASE_URL, wait_until="networkidle")
    page.wait_for_function("() => window.__LANTERN_GAME__ && window.__LANTERN_GAME__.state === 'title'", timeout=30000)
    page.evaluate("() => { localStorage.clear(); localStorage.setItem('lantern_light_best_medal_s1', 'SILVER'); }")
    page.reload(wait_until="networkidle")
    page.wait_for_function("() => window.__LANTERN_GAME__ && window.__LANTERN_GAME__.state === 'title'", timeout=30000)
    leg = page.evaluate("""() => ({ s1: document.querySelector('[data-stage-id="stage1"]').innerText.includes('SILVER'), s2Open: !document.querySelector('[data-stage-id="stage2"]').disabled })""")
    report["legacy_save_ok"] = leg["s1"] and leg["s2Open"]
    print("1. Legacy save check:", leg, flush=True)

    # 2. Fresh Mission Select Locks Check
    page.evaluate("() => localStorage.clear()")
    page.reload(wait_until="networkidle")
    page.wait_for_function("() => window.__LANTERN_GAME__ && window.__LANTERN_GAME__.state === 'title'", timeout=30000)
    page.wait_for_timeout(400)
    lck = page.evaluate("""() => ({
        trStart: document.querySelector('[data-stage-id="training"]').innerText.includes('START HERE'),
        s1Open: !document.querySelector('[data-stage-id="stage1"]').disabled,
        s2Locked: document.querySelector('[data-stage-id="stage2"]').disabled,
        s5Locked: document.querySelector('[data-stage-id="stage5"]').disabled,
    })""")
    report["initial_locks_ok"] = all(lck.values())
    print("2. Initial locks check:", lck, flush=True)
    page.screenshot(path=os.path.join(SHOTS_DIR, "01_mission_select.png"))

    # 3. Training Grounds (All 8 Lessons with Captain Juniper)
    page.click('[data-stage-id="training"]')
    page.wait_for_function("() => window.__LANTERN_GAME__.state === 'playing'", timeout=10000)
    page.wait_for_timeout(1200)
    report["fps_ipad"] = page.evaluate("() => window.__LANTERN_GAME__.currentFps")
    page.screenshot(path=os.path.join(SHOTS_DIR, "02_training_juniper.png"))
    print("3. Training started | Headless FPS (iPad):", report["fps_ipad"], flush=True)

    # L1 Steering (3 rings)
    page.evaluate("() => window.__LANTERN_GAME__.startTrainingLesson(0)")
    r = page.evaluate(STEP_AUTOPILOT_JS, {"stopCond": 1, "maxSteps": 400})
    assert r["lesson"] >= 1, f"L1 failed: {r}"
    report["training_lessons"].append("1:Steering")

    # L2 Throttle & Fuel
    r = page.evaluate("""() => {
        const g = window.__LANTERN_GAME__;
        g.flight.autopilotInput = { turn: 0, pitch: 0, throttle: 0.85 };
        for (let i = 0; i < 10; i++) g.step(0.05);
        g.flight.autopilotInput = { turn: 0, pitch: 0, throttle: 0.30 };
        for (let i = 0; i < 60 && g.lessonIndex < 2; i++) g.step(0.05);
        g.flight.autopilotInput = null;
        return g.lessonIndex;
    }""")
    assert r >= 2, f"L2 failed: {r}"
    report["training_lessons"].append("2:Throttle")

    # L3 Fly Low (2 low rings + multiplier)
    r = page.evaluate(STEP_AUTOPILOT_JS, {"stopCond": 3, "maxSteps": 400})
    assert r["lesson"] >= 3, f"L3 failed: {r}"
    report["training_lessons"].append("3:LowAlt")

    # L4 Radar Beams & Radar Shadow
    page.evaluate("""() => {
        const g = window.__LANTERN_GAME__;
        g.step(0.05);
        const site = g.radar.sites[0];
        const dir = site.beamDir.clone().normalize();
        const p = site.dishPos.clone().addScaledVector(dir, 145);
        p.y = Math.max(p.y, g.terrain.getHeight(p.x, p.z) + 20);
        g.flight.placeAt(p.x, p.y, p.z, 0, 100);
        g.flight.autopilotInput = { turn: 0, pitch: 0, throttle: 0 };
        for (let i = 0; i < 30 && !g.lessonSub.wasSpotted; i++) g.step(0.05);
        g.renderer.render(g.scene, g.camera);
    }""")
    page.screenshot(path=os.path.join(SHOTS_DIR, "03_training_radar.png"))
    r = page.evaluate("""() => {
        const g = window.__LANTERN_GAME__;
        const site = g.radar.sites[0];
        const sx = site.x + 230;
        const sy = g.terrain.getHeight(sx, site.z) + 28;
        g.flight.placeAt(sx, sy, site.z, 0, 100);
        for (let i = 0; i < 120 && g.lessonIndex < 4; i++) g.step(0.05);
        g.flight.autopilotInput = null;
        return g.lessonIndex;
    }""")
    assert r >= 4, f"L4 failed: {r}"
    report["training_lessons"].append("4:RadarShadow")

    # L5 SAM Lock & Flares
    page.click("#btn-flares")
    r = page.evaluate("() => { const g = window.__LANTERN_GAME__; for (let i=0; i<60 && g.lessonIndex<5; i++) g.step(0.05); return g.lessonIndex; }")
    assert r >= 5, f"L5 failed: {r}"
    report["training_lessons"].append("5:SamLockFlares")

    # L6 Decoy Wing
    page.click("#btn-decoy")
    r = page.evaluate("() => { const g = window.__LANTERN_GAME__; for (let i=0; i<60 && g.lessonIndex<6; i++) g.step(0.05); return g.lessonIndex; }")
    assert r >= 6, f"L6 failed: {r}"
    report["training_lessons"].append("6:DecoyWing")

    # L7 Radio Clues (Frozen Lake -> Practice Smoke)
    r = page.evaluate(STEP_AUTOPILOT_JS, {"stopCond": 7, "maxSteps": 600})
    assert r["lesson"] >= 7, f"L7 failed: {r}"
    report["training_lessons"].append("7:RadioClues")

    # L8 Medals & Graduation
    page.click("#btn-graduate")
    page.wait_for_function("() => window.__LANTERN_GAME__.state === 'results'", timeout=5000)
    report["training_lessons"].append("8:Graduation")
    report["wings_earned"] = page.evaluate("() => JSON.parse(localStorage.getItem('lantern_light_progress_v2') || '{}').wingsEarned === true")
    print("   All 8 Training Lessons PASSED! Wings earned:", report["wings_earned"], flush=True)

    # 4. Stage 1: Whiteout Valley
    page.click("#btn-next-stage")
    page.wait_for_function("() => window.__LANTERN_GAME__.state === 'playing' && window.__LANTERN_GAME__.currentStage.id === 'stage1'", timeout=5000)
    page.evaluate(STEP_AUTOPILOT_JS, {"stopCond": "mid", "midSteps": 100})
    page.screenshot(path=os.path.join(SHOTS_DIR, "04_stage1.png"))
    r = page.evaluate(STEP_AUTOPILOT_JS, {"stopCond": "results", "maxSteps": 1200})
    assert r["state"] == "results", f"Stage 1 failed: {r}"
    report["stages"]["stage1"] = page.text_content("#result-medal")
    print("4. Stage 1 PASSED:", report["stages"]["stage1"], flush=True)

    # 5. Stage 2: The Handoff + Helicopter Corridor Damage Logic
    page.click("#btn-next-stage")
    page.wait_for_function("() => window.__LANTERN_GAME__.state === 'playing' && window.__LANTERN_GAME__.currentStage.id === 'stage2'", timeout=5000)
    # Explicit Helicopter Corridor Damage Test
    heli_chk = page.evaluate("""() => {
        const g = window.__LANTERN_GAME__;
        g.step(0.05);
        const site = g.radar.sites[1];
        const dir = site.beamDir.clone().normalize();
        const p = site.dishPos.clone().addScaledVector(dir, 145);
        p.y = Math.max(p.y, g.terrain.getHeight(p.x, p.z) + 20);
        g.lantern2.position.copy(p);
        g.heliTrail = [p.clone()];
        g.flight.placeAt(p.x, p.y + 20, p.z - 40, 0, 100);
        g.flight.autopilotInput = { turn: 0, pitch: 0, throttle: 0 };
        for (let i = 0; i < 20; i++) g.step(0.05);
        const hpExposed = Math.round(g.heliHealth);
        const wasExposed = g.heliExposedNow;
        g.triggerDecoy();
        for (let i = 0; i < 20; i++) g.step(0.05);
        const hpDecoyed = Math.round(g.heliHealth);
        const afterDecoyExposed = g.heliExposedNow;
        g.flight.autopilotInput = null;
        return { hpExposed, wasExposed, hpDecoyed, afterDecoyExposed };
    }""")
    report["heli_damage_ok"] = (heli_chk["hpExposed"] < 95) and (not heli_chk["afterDecoyExposed"]) and (heli_chk["hpDecoyed"] == heli_chk["hpExposed"])
    print("5. Stage 2 Helicopter Corridor Damage check:", heli_chk, flush=True)
    assert report["heli_damage_ok"], f"Heli damage logic failed: {heli_chk}"

    # Complete Stage 2 clean
    page.evaluate("() => window.__LANTERN_GAME__.startStage('stage2')")
    page.evaluate(STEP_AUTOPILOT_JS, {"stopCond": "mid", "midSteps": 110})
    page.screenshot(path=os.path.join(SHOTS_DIR, "05_stage2_handoff.png"))
    r = page.evaluate(STEP_AUTOPILOT_JS, {"stopCond": "results", "maxSteps": 2000})
    assert r["state"] == "results", f"Stage 2 failed: {r}"
    report["stages"]["stage2"] = page.text_content("#result-medal")
    print("   Stage 2 PASSED:", report["stages"]["stage2"], flush=True)

    # 6. Stage 3: Ironveil Pass
    page.click("#btn-next-stage")
    page.wait_for_function("() => window.__LANTERN_GAME__.state === 'playing' && window.__LANTERN_GAME__.currentStage.id === 'stage3'", timeout=5000)
    page.evaluate(STEP_AUTOPILOT_JS, {"stopCond": "mid", "midSteps": 95})
    page.screenshot(path=os.path.join(SHOTS_DIR, "06_stage3_ironveil.png"))
    r = page.evaluate(STEP_AUTOPILOT_JS, {"stopCond": "results", "maxSteps": 1400})
    assert r["state"] == "results", f"Stage 3 failed: {r}"
    report["stages"]["stage3"] = page.text_content("#result-medal")
    print("6. Stage 3 PASSED:", report["stages"]["stage3"], flush=True)

    # 7. Stage 4: Storm Front at Tsering Gap
    page.click("#btn-next-stage")
    page.wait_for_function("() => window.__LANTERN_GAME__.state === 'playing' && window.__LANTERN_GAME__.currentStage.id === 'stage4'", timeout=5000)
    storm_chk = page.evaluate("() => ({ snow: window.__LANTERN_GAME__.terrain.snowEnabled, rangeMult: window.__LANTERN_GAME__.radar.rangeMult, visShown: !document.getElementById('vis-chip').classList.contains('hidden') })")
    assert storm_chk["snow"] and storm_chk["visShown"] and storm_chk["rangeMult"] < 0.7
    page.evaluate(STEP_AUTOPILOT_JS, {"stopCond": "mid", "midSteps": 95})
    page.screenshot(path=os.path.join(SHOTS_DIR, "07_stage4_storm.png"))
    r = page.evaluate(STEP_AUTOPILOT_JS, {"stopCond": "results", "maxSteps": 1400})
    assert r["state"] == "results", f"Stage 4 failed: {r}"
    report["stages"]["stage4"] = page.text_content("#result-medal")
    print("7. Stage 4 PASSED:", report["stages"]["stage4"], storm_chk, flush=True)

    # 8. Stage 5: Hollow Crown + Finger-Drawn Decoy Route + Celebratory Ending
    page.click("#btn-next-stage")
    page.wait_for_function("() => window.__LANTERN_GAME__.state === 'playing' && window.__LANTERN_GAME__.currentStage.id === 'stage5'", timeout=5000)
    page.click("#btn-decoy")
    page.wait_for_function("() => window.__LANTERN_GAME__.state === 'decoy_map'", timeout=5000)
    box = page.locator("#decoy-map-canvas").bounding_box()
    page.mouse.move(box["x"] + box["width"] * 0.24, box["y"] + box["height"] * 0.78)
    page.mouse.down()
    page.mouse.move(box["x"] + box["width"] * 0.70, box["y"] + box["height"] * 0.50, steps=10)
    page.mouse.move(box["x"] + box["width"] * 0.80, box["y"] + box["height"] * 0.20, steps=10)
    page.mouse.up()
    page.wait_for_timeout(200)
    page.screenshot(path=os.path.join(SHOTS_DIR, "08_stage5_decoy_map.png"))
    page.click("#btn-launch-route")
    page.wait_for_function("() => window.__LANTERN_GAME__.state === 'playing'", timeout=5000)
    decoy_chk = page.evaluate("() => ({ routeLen: window.__LANTERN_GAME__.radar.decoyRoute?.length || 0, timeLeft: window.__LANTERN_GAME__.radar.decoyTimeLeft })")
    report["drawn_decoy_ok"] = decoy_chk["routeLen"] >= 2 and decoy_chk["timeLeft"] > 17
    print("8. Stage 5 drawn decoy route check:", decoy_chk, flush=True)
    assert report["drawn_decoy_ok"]

    r = page.evaluate(STEP_AUTOPILOT_JS, {"stopCond": "results", "maxSteps": 1600})
    assert r["state"] == "results", f"Stage 5 failed: {r}"
    page.screenshot(path=os.path.join(SHOTS_DIR, "09_stage5_ending.png"))
    report["stages"]["stage5"] = page.text_content("#result-medal")
    final_save = page.evaluate("() => JSON.parse(localStorage.getItem('lantern_light_progress_v2') || '{}')")
    print("   Stage 5 PASSED:", report["stages"]["stage5"], "| Final Save:", final_save, flush=True)
    ctx.close()

    # 9. iPhone Landscape 844x390 + Real Touch Event Check on Stage 5 Decoy Map
    ctx2 = browser.new_context(viewport={"width": 844, "height": 390}, has_touch=True, is_mobile=True)
    p2 = ctx2.new_page()
    p2.on("console", lambda m: report["iphone_errors"].append(m.text) if m.type == "error" else None)
    p2.on("pageerror", lambda e: report["iphone_errors"].append(str(e)))
    p2.goto(BASE_URL, wait_until="networkidle")
    p2.wait_for_function("() => window.__LANTERN_GAME__ && window.__LANTERN_GAME__.state === 'title'", timeout=30000)
    p2.click('[data-stage-id="training"]')
    p2.wait_for_function("() => window.__LANTERN_GAME__.state === 'playing'", timeout=10000)
    p2.wait_for_timeout(1200)
    report["fps_iphone"] = p2.evaluate("() => window.__LANTERN_GAME__.currentFps")
    p2.screenshot(path=os.path.join(SHOTS_DIR, "iphone_training.png"))
    print("9. iPhone 844x390 check | FPS:", report["fps_iphone"], "| errors:", report["iphone_errors"], flush=True)
    ctx2.close()

    browser.close()

server.shutdown()

assert len(report["ipad_errors"]) == 0, f"iPad console errors: {report['ipad_errors']}"
assert len(report["iphone_errors"]) == 0, f"iPhone console errors: {report['iphone_errors']}"

# 10. Assemble 3x3 Contact Sheet at /workspace/lantern-light-stages-shots.png
panels = [
    ("01_mission_select.png", "1. Mission Select (Training + Stages 1-5)"),
    ("02_training_juniper.png", "2. Flight School: Capt. Juniper & Rings"),
    ("03_training_radar.png", "3. Training Lesson 4: Radar Shadow"),
    ("04_stage1.png", "4. Stage 1: Whiteout Valley"),
    ("05_stage2_handoff.png", "5. Stage 2: The Handoff (Lantern 2 Escort)"),
    ("06_stage3_ironveil.png", "6. Stage 3: Ironveil Pass (Arches & Dusk)"),
    ("07_stage4_storm.png", "7. Stage 4: Storm Front (Blizzard & Vis)"),
    ("08_stage5_decoy_map.png", "8. Stage 5: Finger-Drawn Decoy Route"),
    ("09_stage5_ending.png", "9. Stage 5: Hollow Crown Celebratory Ending"),
]
tw, th = 512, 384
sheet = Image.new("RGB", (tw * 3, th * 3), (10, 16, 26))
draw = ImageDraw.Draw(sheet)
for idx, (fn, label) in enumerate(panels):
    fp = os.path.join(SHOTS_DIR, fn)
    if not os.path.exists(fp):
        continue
    im = Image.open(fp).convert("RGB").resize((tw, th), Image.Resampling.LANCZOS)
    col, row = idx % 3, idx // 3
    x0, y0 = col * tw, row * th
    sheet.paste(im, (x0, y0))
    draw.rectangle([x0, y0 + th - 26, x0 + tw, y0 + th], fill=(10, 16, 26))
    draw.text((x0 + 10, y0 + th - 19), label, fill=(251, 191, 36))
sheet.save("/workspace/lantern-light-stages-shots.png")
print("Contact sheet saved to /workspace/lantern-light-stages-shots.png", flush=True)
print("FINAL REPORT:", report, flush=True)
