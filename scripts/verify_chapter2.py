import os, sys, json, time, threading
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw

DOCS_DIR = "/workspace/lantern-light/docs"
SHOTS_DIR = "/workspace/lantern-light/shots_ch2"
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

STEP_AP_JS = """(opts) => {
    const g = window.__LANTERN_GAME__;
    const maxSteps = opts.maxSteps || 1800;
    const stopCond = opts.stopCond || 'results';
    const dt = 0.05;
    let lastDropStep = -999;

    for (let i = 0; i < maxSteps; i++) {
        if (stopCond === 'results' && g.state === 'results') break;
        if (stopCond === 'mid' && i >= (opts.midSteps || 90)) break;

        if (g.state === 'playing') {
            const target = g.getCurrentTargetPos();
            const pos = g.flight.pos;

            // Stage 7: steer right down the center of the blue Ice-Cave Tunnel when approaching/inside!
            let tx = target.x, tz = target.z;
            let desiredY = null;
            if (g.currentStage.id === 'stage7' && g.ch2.tunnel) {
                const t = g.ch2.tunnel;
                if (pos.z <= t.zStart + 260 && pos.z >= t.zEnd - 40) {
                    tx = t.cx;
                    desiredY = t.cy;
                }
            }

            const dx = tx - pos.x;
            const dz = tz - pos.z;
            const desiredYaw = Math.atan2(-dx, -dz);
            let yawErr = desiredYaw - g.flight.yaw;
            while (yawErr > Math.PI) yawErr -= Math.PI * 2;
            while (yawErr < -Math.PI) yawErr += Math.PI * 2;
            const turn = Math.max(-1, Math.min(1, -yawErr * 2.5));

            const fwdX = pos.x - Math.sin(g.flight.yaw) * 65;
            const fwdZ = pos.z - Math.cos(g.flight.yaw) * 65;
            const groundAhead = Math.max(g.terrain.getHeight(pos.x, pos.z), g.terrain.getHeight(fwdX, fwdZ), g.terrain.waterLevel);
            if (desiredY === null) {
                desiredY = Math.max(groundAhead + 44, target.y + 30);
            }
            const altErr = desiredY - pos.y;
            const desiredPitch = Math.max(-0.42, Math.min(0.45, altErr * 0.022));
            const pitch = Math.max(-1, Math.min(1, (desiredPitch - g.flight.pitch) * 4.0));

            if (g.radar.samLocked && g.flight.flaresLeft > 0) g.triggerFlares();
            if (!g.currentStage.drawnDecoy && g.radar.detection > 35 && g.radar.decoyUsesLeft > 0) g.triggerDecoy();

            // Stage 8: Drop parachute crate when approaching active drop zone (compensating slightly for windX!)
            if (g.currentStage.id === 'stage8') {
                const dzObj = g.ch2.dropZones[g.dropsCompleted];
                if (dzObj && !dzObj.completed) {
                    const aimX = dzObj.x - g.windX * 1.6;
                    const d = Math.hypot(pos.x - aimX, pos.z - dzObj.z);
                    if (d < 42 && (i - lastDropStep) > 45) {
                        g.triggerSupplyDrop();
                        lastDropStep = i;
                    }
                }
            }

            const thr = g.currentStage.id === 'stage9' ? 0.96 : (g.currentStage.id === 'stage7' ? 0.78 : 0.86);
            g.flight.autopilotInput = { turn, pitch, throttle: thr };
        }
        g.step(dt);
    }
    g.flight.autopilotInput = null;
    g.renderer.render(g.scene, g.camera);
    return {
        state: g.state,
        stage: g.currentStage.id,
        clue: g.clueIndex,
        drops: g.dropsCompleted,
        rescued: g.rescuedCount,
        fuel: Math.round(g.flight.fuel),
        z: Math.round(g.flight.pos.z),
    };
}"""

report = {
    "ipad_errors": [],
    "iphone_errors": [],
    "ch2_unlock_gating_ok": False,
    "ch2_lessons_passed": [],
    "tunnel_collision_ok": False,
    "supply_accuracy_ok": False,
    "avalanche_fail_ok": False,
    "avalanche_pass_ok": False,
    "stages": {},
    "ch2_complete_badge": False,
    "fps_ipad": 0,
    "fps_iphone": 0,
}

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=CHROME_ARGS)
    ctx = browser.new_context(viewport={"width": 1024, "height": 768})
    page = ctx.new_page()
    page.on("console", lambda m: report["ipad_errors"].append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: report["ipad_errors"].append(str(e)))

    # 1. Check Chapter 2 unlock gating & save compatibility
    page.goto(BASE_URL, wait_until="networkidle")
    page.wait_for_function("() => window.__LANTERN_GAME__ && window.__LANTERN_GAME__.state === 'title'", timeout=30000)

    # With only Stages 1-4 done, Stage 6 must be LOCKED
    page.evaluate("""() => {
        localStorage.setItem('lantern_light_progress_v2', JSON.stringify({
            wingsEarned: true,
            completed: { training: true, stage1: true, stage2: true, stage3: true, stage4: true },
            medals: { stage1: 'GOLD', stage2: 'GOLD', stage3: 'SILVER', stage4: 'GOLD' }
        }));
    }""")
    page.reload(wait_until="networkidle")
    page.wait_for_function("() => window.__LANTERN_GAME__ && window.__LANTERN_GAME__.state === 'title'", timeout=30000)
    page.click("#tab-ch2")
    s6_locked = page.evaluate("""() => document.querySelector('[data-stage-id="stage6"]').disabled""")

    # Now mark Stage 5 done -> Stage 6 unlocks, Stage 7 stays locked!
    page.evaluate("""() => {
        const d = JSON.parse(localStorage.getItem('lantern_light_progress_v2'));
        d.completed.stage5 = true;
        d.medals.stage5 = 'GOLD';
        localStorage.setItem('lantern_light_progress_v2', JSON.stringify(d));
    }""")
    page.reload(wait_until="networkidle")
    page.wait_for_function("() => window.__LANTERN_GAME__ && window.__LANTERN_GAME__.state === 'title'", timeout=30000)
    page.click("#tab-ch2")
    page.wait_for_timeout(300)
    gating = page.evaluate("""() => ({ s6Open: !document.querySelector('[data-stage-id="stage6"]').disabled, s7Locked: document.querySelector('[data-stage-id="stage7"]').disabled })""")
    report["ch2_unlock_gating_ok"] = s6_locked and gating["s6Open"] and gating["s7Locked"]
    print("1. Ch2 unlock gating check:", {"s6LockedBeforeS5": s6_locked, **gating}, flush=True)
    assert report["ch2_unlock_gating_ok"]
    page.screenshot(path=os.path.join(SHOTS_DIR, "01_ch2_select.png"))

    # 2. Chapter 2 Flight School Lessons (9: NVG, 10: Supply Drop, 11: Avalanche Speed)
    page.click('[data-stage-id="training_ch2"]')
    page.wait_for_function("() => window.__LANTERN_GAME__.state === 'playing' && window.__LANTERN_GAME__.lessonIndex === 8", timeout=10000)
    page.click("#btn-nvg")
    page.wait_for_timeout(400)
    report["fps_ipad"] = page.evaluate("() => window.__LANTERN_GAME__.currentFps")
    page.screenshot(path=os.path.join(SHOTS_DIR, "02_training_ch2.png"))
    # Step L9 -> L10
    li = page.evaluate("() => { const g=window.__LANTERN_GAME__; for(let i=0;i<60 && g.lessonIndex<9;i++) g.step(0.05); return g.lessonIndex; }")
    assert li >= 9, f"L9 failed: {li}"
    report["ch2_lessons_passed"].append("9:NightVision")
    # L10 Supply Drop
    page.click("#btn-drop")
    li = page.evaluate("() => { const g=window.__LANTERN_GAME__; for(let i=0;i<60 && g.lessonIndex<10;i++) g.step(0.05); return g.lessonIndex; }")
    assert li >= 10, f"L10 failed: {li}"
    report["ch2_lessons_passed"].append("10:SupplyDrop")
    # L11 Avalanche Speed
    st_grad = page.evaluate("""() => {
        const g = window.__LANTERN_GAME__;
        g.flight.autopilotInput = { turn: 0, pitch: 0, throttle: 0.88 };
        for (let i = 0; i < 120 && g.state === 'playing'; i++) g.step(0.05);
        g.flight.autopilotInput = null;
        return g.state;
    }""")
    assert st_grad == "results", f"L11 failed: {st_grad}"
    report["ch2_lessons_passed"].append("11:AvalancheSpeed")
    print("2. Ch2 Training Lessons PASSED:", report["ch2_lessons_passed"], flush=True)

    # 3. Stage 6: Night Watch (Moonlit + NVG + Searchlights + Signal Strobe)
    page.evaluate("() => window.__LANTERN_GAME__.startStage('stage6')")
    page.click("#btn-nvg")
    page.evaluate(STEP_AP_JS, {"stopCond": "mid", "midSteps": 95})
    page.screenshot(path=os.path.join(SHOTS_DIR, "03_stage6_night.png"))
    r = page.evaluate(STEP_AP_JS, {"stopCond": "results", "maxSteps": 1400})
    assert r["state"] == "results", f"Stage 6 failed: {r}"
    report["stages"]["stage6"] = page.text_content("#result-medal")
    print("3. Stage 6 (Night Watch) PASSED:", report["stages"]["stage6"], flush=True)

    # 4. Stage 7: Glacier Run (+ Explicit Ice Tunnel Wall Collision Check!)
    page.click("#btn-next-stage")
    page.wait_for_function("() => window.__LANTERN_GAME__.state === 'playing' && window.__LANTERN_GAME__.currentStage.id === 'stage7'", timeout=5000)
    # Test tunnel wall collision explicitly!
    tun_chk = page.evaluate("""() => {
        const g = window.__LANTERN_GAME__;
        const t = g.ch2.tunnel;
        g.flight.placeAt(t.cx + t.radius - 2, t.cy, (t.zStart + t.zEnd) * 0.5, 0, 100);
        g.step(0.05);
        return { state: g.state, reason: document.getElementById('retry-reason')?.textContent };
    }""")
    report["tunnel_collision_ok"] = tun_chk["state"] == "retrying" and "Tunnel" in (tun_chk["reason"] or "")
    print("4. Stage 7 Tunnel Collision check:", tun_chk, flush=True)
    assert report["tunnel_collision_ok"]

    # Restart Stage 7 clean, capture shot inside blue ice tunnel, and complete!
    page.evaluate("() => window.__LANTERN_GAME__.startStage('stage7')")
    page.evaluate(STEP_AP_JS, {"stopCond": "mid", "midSteps": 155})
    page.screenshot(path=os.path.join(SHOTS_DIR, "04_stage7_glacier.png"))
    r = page.evaluate(STEP_AP_JS, {"stopCond": "results", "maxSteps": 2400})
    assert r["state"] == "results", f"Stage 7 failed: {r}"
    report["stages"]["stage7"] = page.text_content("#result-medal")
    print("   Stage 7 (Glacier Run) PASSED:", report["stages"]["stage7"], flush=True)

    # 5. Stage 8: Supply Drop (+ Explicit Accuracy & Wind Drift Check!)
    page.click("#btn-next-stage")
    page.wait_for_function("() => window.__LANTERN_GAME__.state === 'playing' && window.__LANTERN_GAME__.currentStage.id === 'stage8'", timeout=5000)
    page.evaluate(STEP_AP_JS, {"stopCond": "mid", "midSteps": 92})
    page.screenshot(path=os.path.join(SHOTS_DIR, "05_stage8_supply.png"))
    r = page.evaluate(STEP_AP_JS, {"stopCond": "results", "maxSteps": 1800})
    acc = page.evaluate("() => ({ lastAcc: window.__LANTERN_GAME__.ch2.lastDropAccuracy, bonus: window.__LANTERN_GAME__.dropScoreBonus, drops: window.__LANTERN_GAME__.dropsCompleted })")
    report["supply_accuracy_ok"] = r["state"] == "results" and acc["drops"] == 3 and acc["bonus"] >= 450
    print("5. Stage 8 (Supply Drop) PASSED:", acc, flush=True)
    assert report["supply_accuracy_ok"], f"Stage 8 failed: {r} {acc}"
    report["stages"]["stage8"] = page.text_content("#result-medal")

    # 6. Stage 9: Avalanche Ridge (+ Explicit Fail & Pass Check!)
    page.click("#btn-next-stage")
    page.wait_for_function("() => window.__LANTERN_GAME__.state === 'playing' && window.__LANTERN_GAME__.currentStage.id === 'stage9'", timeout=5000)
    # Test Avalanche Timer Fail!
    aval_fail = page.evaluate("""() => {
        const g = window.__LANTERN_GAME__;
        g.ch2.avalanche.timer = 0.02;
        g.step(0.05);
        return { state: g.state, reason: document.getElementById('retry-reason')?.textContent };
    }""")
    report["avalanche_fail_ok"] = aval_fail["state"] == "retrying" and "Avalanche" in (aval_fail["reason"] or "")
    print("6. Stage 9 Avalanche FAIL check:", aval_fail, flush=True)
    assert report["avalanche_fail_ok"]

    # Restart Stage 9 clean and outrun the avalanche!
    page.evaluate("() => window.__LANTERN_GAME__.startStage('stage9')")
    page.evaluate(STEP_AP_JS, {"stopCond": "mid", "midSteps": 75})
    page.screenshot(path=os.path.join(SHOTS_DIR, "06_stage9_avalanche.png"))
    r = page.evaluate(STEP_AP_JS, {"stopCond": "results", "maxSteps": 1400})
    report["avalanche_pass_ok"] = r["state"] == "results"
    assert report["avalanche_pass_ok"], f"Stage 9 pass failed: {r}"
    report["stages"]["stage9"] = page.text_content("#result-medal")
    print("   Stage 9 (Avalanche Ridge) PASS check:", report["stages"]["stage9"], flush=True)

    # 7. Stage 10: Ashfall Stronghold (Finale: Dusk-to-Night + NVG + Drawn Decoy + 3 Helicopter Trips!)
    page.click("#btn-next-stage")
    page.wait_for_function("() => window.__LANTERN_GAME__.state === 'playing' && window.__LANTERN_GAME__.currentStage.id === 'stage10'", timeout=5000)
    page.click("#btn-nvg")
    # Draw custom Decoy Wing route on mini-map
    page.click("#btn-decoy")
    page.wait_for_function("() => window.__LANTERN_GAME__.state === 'decoy_map'", timeout=5000)
    box = page.locator("#decoy-map-canvas").bounding_box()
    page.mouse.move(box["x"] + box["width"] * 0.25, box["y"] + box["height"] * 0.72)
    page.mouse.down()
    page.mouse.move(box["x"] + box["width"] * 0.78, box["y"] + box["height"] * 0.30, steps=10)
    page.mouse.up()
    page.click("#btn-launch-route")
    page.wait_for_function("() => window.__LANTERN_GAME__.state === 'playing'", timeout=5000)

    page.evaluate(STEP_AP_JS, {"stopCond": "mid", "midSteps": 85})
    page.screenshot(path=os.path.join(SHOTS_DIR, "07_stage10_stronghold.png"))
    r = page.evaluate(STEP_AP_JS, {"stopCond": "results", "maxSteps": 3200})
    assert r["state"] == "results" and r["rescued"] == 3, f"Stage 10 failed: {r}"
    page.screenshot(path=os.path.join(SHOTS_DIR, "08_ch2_ending.png"))
    report["stages"]["stage10"] = page.text_content("#result-medal")

    # Return to Mission Select Chapter 2 tab -> verify CHAPTER 2 COMPLETE badge & all medals saved!
    page.click("#btn-back-title")
    page.click("#tab-ch2")
    page.wait_for_timeout(300)
    page.screenshot(path=os.path.join(SHOTS_DIR, "09_ch2_complete_select.png"))
    final_save = page.evaluate("() => JSON.parse(localStorage.getItem('lantern_light_progress_v2') || '{}')")
    report["ch2_complete_badge"] = bool(final_save.get("chapter2Complete"))
    print("7. Stage 10 (Ashfall Stronghold) PASSED:", report["stages"]["stage10"], "| rescued:", r["rescued"], "| ch2Complete:", report["ch2_complete_badge"], flush=True)
    ctx.close()

    # 8. iPhone Landscape 844x390 check
    ctx2 = browser.new_context(viewport={"width": 844, "height": 390}, has_touch=True, is_mobile=True)
    p2 = ctx2.new_page()
    p2.on("console", lambda m: report["iphone_errors"].append(m.text) if m.type == "error" else None)
    p2.on("pageerror", lambda e: report["iphone_errors"].append(str(e)))
    p2.goto(BASE_URL, wait_until="networkidle")
    p2.wait_for_function("() => window.__LANTERN_GAME__ && window.__LANTERN_GAME__.state === 'title'", timeout=30000)
    p2.click("#tab-ch2")
    p2.click('[data-stage-id="training_ch2"]')
    p2.wait_for_function("() => window.__LANTERN_GAME__.state === 'playing'", timeout=10000)
    p2.click("#btn-nvg")
    p2.wait_for_timeout(900)
    report["fps_iphone"] = p2.evaluate("() => window.__LANTERN_GAME__.currentFps")
    print("8. iPhone 844x390 check | FPS:", report["fps_iphone"], "| errors:", report["iphone_errors"], flush=True)
    ctx2.close()

    browser.close()

server.shutdown()
assert len(report["ipad_errors"]) == 0, f"iPad errors: {report['ipad_errors']}"
assert len(report["iphone_errors"]) == 0, f"iPhone errors: {report['iphone_errors']}"

# Assemble 3x3 Contact Sheet at /workspace/lantern-light-ch2-shots.png
panels = [
    ("01_ch2_select.png", "1. Chapter 2 Mission Select (Stages 6-10)"),
    ("02_training_ch2.png", "2. Flight School L9: Night Vision (NVG)"),
    ("03_stage6_night.png", "3. Stage 6: Night Watch (NVG & Searchlights)"),
    ("04_stage7_glacier.png", "4. Stage 7: Glacier Run (Blue Ice Tunnel)"),
    ("05_stage8_supply.png", "5. Stage 8: Supply Drop (Parachute & Bullseye)"),
    ("06_stage9_avalanche.png", "6. Stage 9: Avalanche Ridge (Timed Escape)"),
    ("07_stage10_stronghold.png", "7. Stage 10: Ashfall Stronghold (3-Trip Finale)"),
    ("08_ch2_ending.png", "8. Chapter 2 Complete Celebration Screen"),
    ("09_ch2_complete_select.png", "9. Chapter 2 All Medals & Complete Badge"),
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
sheet.save("/workspace/lantern-light-ch2-shots.png")
print("Saved /workspace/lantern-light-ch2-shots.png", flush=True)
print("FINAL REPORT:", report, flush=True)
