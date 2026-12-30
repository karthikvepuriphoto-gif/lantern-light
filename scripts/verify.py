import os, sys, time, math, threading
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw, ImageFont

DOCS_DIR = "/workspace/lantern-light/docs"
SHOTS_DIR = "/workspace/lantern-light/shots"
os.makedirs(SHOTS_DIR, exist_ok=True)

class QuietHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DOCS_DIR, **kwargs)
    def log_message(self, format, *args):
        pass

server = ThreadingHTTPServer(("127.0.0.1", 0), QuietHandler)
port = server.server_address[1]
t = threading.Thread(target=server.serve_forever, daemon=True)
t.start()
BASE_URL = f"http://127.0.0.1:{port}/"
print(f"Serving {DOCS_DIR} at {BASE_URL}")

CHROME_ARGS = [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
    "--no-sandbox",
]

results = {
    "ipad_errors": [],
    "iphone_errors": [],
    "radar_exposed_max": 0.0,
    "radar_shadow_cleared": False,
    "decoy_ok": False,
    "checkpoint_retry_ok": False,
    "autopilot_clues_reached": [],
    "autopilot_completed": False,
    "medal": None,
    "stored_best_medal": None,
    "fps_ipad": 0,
    "fps_iphone": 0,
}

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=CHROME_ARGS)

    # 1. iPad Landscape 1024x768
    ctx = browser.new_context(viewport={"width": 1024, "height": 768})
    page = ctx.new_page()
    page.on("console", lambda m: results["ipad_errors"].append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: results["ipad_errors"].append(str(e)))

    page.goto(BASE_URL, wait_until="networkidle")
    page.wait_for_function("() => window.__LANTERN_GAME__ && window.__LANTERN_GAME__.state === 'title'", timeout=30000)
    page.wait_for_timeout(800)
    page.screenshot(path=os.path.join(SHOTS_DIR, "01_title.png"))
    print("Shot 01_title.png captured")

    # Launch mission
    page.click("#btn-launch")
    page.wait_for_function("() => window.__LANTERN_GAME__.state === 'playing'", timeout=10000)
    page.wait_for_timeout(1200)
    page.screenshot(path=os.path.join(SHOTS_DIR, "02_flight.png"))
    results["fps_ipad"] = page.evaluate("() => window.__LANTERN_GAME__.currentFps")
    print(f"Shot 02_flight.png captured | headless FPS={results['fps_ipad']}")

    # Test A: Radar Exposure vs Ridge Shadow Occlusion
    # Place Kestrel 1 directly in front of Site Beta's current beam with clear LOS
    exposed_info = page.evaluate("""() => {
        const g = window.__LANTERN_GAME__;
        const site = g.radar.sites[1]; // Site Beta
        const dir = site.beamDir.clone().normalize();
        const p = site.dishPos.clone().addScaledVector(dir, 140);
        p.y = Math.max(p.y, g.terrain.getHeight(p.x, p.z) + 55);
        g.flight.placeAt(p.x, p.y, p.z, 0, 90);
        g.flight.autopilotInput = { turn: 0, pitch: 0, throttle: 0.0 };
        const los = g.terrain.hasLineOfSight(site.dishPos.x, site.dishPos.y, site.dishPos.z, p.x, p.y, p.z, 22);
        return { los, x: p.x, y: p.y, z: p.z };
    }""")
    page.wait_for_timeout(1500)
    det_after_expose = page.evaluate("() => ({ det: window.__LANTERN_GAME__.radar.detection, exposed: window.__LANTERN_GAME__.radar.isExposed })")
    results["radar_exposed_max"] = det_after_expose["det"]
    page.screenshot(path=os.path.join(SHOTS_DIR, "03_radar_beam.png"))
    print("Radar expose test:", exposed_info, det_after_expose)

    # Now place Kestrel 1 behind the mountain ridge behind Site Beta (same range, terrain blocks LOS!)
    shadow_info = page.evaluate("""() => {
        const g = window.__LANTERN_GAME__;
        const site = g.radar.sites[1];
        // Move behind the western mountain wall (x - 240, low altitude)
        const sx = site.x - 220;
        const sz = site.z;
        const sy = g.terrain.getHeight(sx, sz) + 32;
        g.flight.placeAt(sx, sy, sz, 0, 90);
        const los = g.terrain.hasLineOfSight(site.dishPos.x, site.dishPos.y, site.dishPos.z, sx, sy, sz, 22);
        return { los, sx, sy, sz };
    }""")
    page.wait_for_timeout(1600)
    det_after_shadow = page.evaluate("() => ({ det: window.__LANTERN_GAME__.radar.detection, exposed: window.__LANTERN_GAME__.radar.isExposed })")
    results["radar_shadow_cleared"] = (not shadow_info["los"]) and (not det_after_shadow["exposed"]) and (det_after_shadow["det"] < det_after_expose["det"])
    print("Radar shadow test:", shadow_info, det_after_shadow)

    # Test B: Decoy Wing
    decoy_res = page.evaluate("""() => {
        const g = window.__LANTERN_GAME__;
        const ok = g.triggerDecoy();
        return { ok, usesLeft: g.radar.decoyUsesLeft, timeLeft: g.radar.decoyTimeLeft, det: g.radar.detection };
    }""")
    results["decoy_ok"] = decoy_res["ok"] and decoy_res["usesLeft"] == 0 and decoy_res["timeLeft"] > 18
    print("Decoy test:", decoy_res)

    # Test C: Checkpoint Retry
    page.evaluate("() => window.__LANTERN_GAME__.triggerCheckpointRetry('Terrain Impact')")
    page.wait_for_timeout(400)
    retrying_state = page.evaluate("() => window.__LANTERN_GAME__.state")
    page.wait_for_function("() => window.__LANTERN_GAME__.state === 'playing'", timeout=6000)
    restored_state = page.evaluate("() => ({ state: window.__LANTERN_GAME__.state, z: window.__LANTERN_GAME__.flight.pos.z })")
    results["checkpoint_retry_ok"] = (retrying_state == "retrying") and (restored_state["state"] == "playing")
    print("Checkpoint retry test:", retrying_state, restored_state)

    # Test D: Full Stage 1 Autopilot Run (genuine steering through all 4 landmarks to results!)
    page.evaluate("() => { window.__LANTERN_GAME__.startMission(); }")
    page.wait_for_function("() => window.__LANTERN_GAME__.state === 'playing'", timeout=6000)

    # Install clean steering autopilot in page that flies from clue 0 -> 1 -> 2 -> 3
    page.evaluate("""() => {
        const g = window.__LANTERN_GAME__;
        window.__AP_TIMER__ = setInterval(() => {
            if (g.state !== 'playing') return;
            const target = g.getCurrentTargetPos();
            const pos = g.flight.pos;
            const dx = target.x - pos.x;
            const dz = target.z - pos.z;
            const desiredYaw = Math.atan2(-dx, -dz);
            let yawErr = desiredYaw - g.flight.yaw;
            while (yawErr > Math.PI) yawErr -= Math.PI * 2;
            while (yawErr < -Math.PI) yawErr += Math.PI * 2;
            const turn = Math.max(-1, Math.min(1, -yawErr * 2.2));

            // Keep safe terrain clearance (45m AGL or target height + 32m)
            const fwdX = pos.x - Math.sin(g.flight.yaw) * 70;
            const fwdZ = pos.z - Math.cos(g.flight.yaw) * 70;
            const groundAhead = Math.max(g.terrain.getHeight(pos.x, pos.z), g.terrain.getHeight(fwdX, fwdZ), g.terrain.waterLevel);
            const desiredY = Math.max(groundAhead + 42, target.y + 28);
            const altErr = desiredY - pos.y;
            const desiredPitch = Math.max(-0.35, Math.min(0.45, altErr * 0.015));
            const pitch = Math.max(-1, Math.min(1, (desiredPitch - g.flight.pitch) * 3.5));

            // Use Decoy Wing once around Ironveil Gorge if exposed
            if (g.radar.detection > 45 && g.radar.decoyUsesLeft > 0) g.triggerDecoy();
            if (g.radar.samLocked && g.flight.flaresLeft > 0) g.triggerFlares();

            g.flight.autopilotInput = { turn, pitch, throttle: 0.92 };
        }, 50);
    }""")

    seen_clues = set()
    shot_clue = False
    shot_smoke = False
    t0 = time.time()
    while time.time() - t0 < 90:
        st = page.evaluate("() => ({ state: window.__LANTERN_GAME__.state, clue: window.__LANTERN_GAME__.clueIndex, z: Math.round(window.__LANTERN_GAME__.flight.pos.z) })")
        seen_clues.add(st["clue"])
        if st["clue"] >= 2 and not shot_clue:
            page.screenshot(path=os.path.join(SHOTS_DIR, "04_clue.png"))
            shot_clue = True
            print("Shot 04_clue.png captured at clue", st["clue"])
        if st["state"] == "handoff" and not shot_smoke:
            page.wait_for_timeout(1200)
            page.screenshot(path=os.path.join(SHOTS_DIR, "05_smoke_find.png"))
            shot_smoke = True
            print("Shot 05_smoke_find.png captured during Lantern 2 handoff!")
        if st["state"] == "results":
            page.wait_for_timeout(500)
            page.screenshot(path=os.path.join(SHOTS_DIR, "06_results.png"))
            results["autopilot_completed"] = True
            results["medal"] = page.text_content("#result-medal")
            results["stored_best_medal"] = page.evaluate("() => localStorage.getItem('lantern_light_best_medal_s1')")
            print("Shot 06_results.png captured | Medal:", results["medal"])
            break
        page.wait_for_timeout(350)

    page.evaluate("() => { if (window.__AP_TIMER__) clearInterval(window.__AP_TIMER__); }")
    results["autopilot_clues_reached"] = sorted(list(seen_clues))
    ctx.close()

    # 2. iPhone Landscape 844x390
    ctx2 = browser.new_context(viewport={"width": 844, "height": 390}, has_touch=True, is_mobile=True)
    p2 = ctx2.new_page()
    p2.on("console", lambda m: results["iphone_errors"].append(m.text) if m.type == "error" else None)
    p2.on("pageerror", lambda e: results["iphone_errors"].append(str(e)))
    p2.goto(BASE_URL, wait_until="networkidle")
    p2.wait_for_function("() => window.__LANTERN_GAME__ && window.__LANTERN_GAME__.state === 'title'", timeout=30000)
    p2.click("#btn-launch")
    p2.wait_for_function("() => window.__LANTERN_GAME__.state === 'playing'", timeout=10000)
    p2.wait_for_timeout(1200)
    results["fps_iphone"] = p2.evaluate("() => window.__LANTERN_GAME__.currentFps")
    p2.screenshot(path=os.path.join(SHOTS_DIR, "iphone_flight.png"))
    ctx2.close()

    browser.close()

server.shutdown()

# 3. Build 3x2 Contact Sheet at /workspace/lantern-light-shots.png
panels = [
    ("01_title.png", "1. Title Screen"),
    ("02_flight.png", "2. Low-Level Valley Flight"),
    ("03_radar_beam.png", "3. Ashfall Radar Beam & Tracking"),
    ("04_clue.png", "4. Sparrow Radio Clue & Rope Bridge"),
    ("05_smoke_find.png", "5. Orange Smoke & Lantern 2 Handoff"),
    ("06_results.png", "6. Mission Complete & Medal"),
]

tw, th = 512, 384
sheet = Image.new("RGB", (tw * 3, th * 2), (10, 16, 26))
draw = ImageDraw.Draw(sheet)

for idx, (fn, label) in enumerate(panels):
    fp = os.path.join(SHOTS_DIR, fn)
    if not os.path.exists(fp):
        continue
    im = Image.open(fp).convert("RGB").resize((tw, th), Image.Resampling.LANCZOS)
    col = idx % 3
    row = idx // 3
    x0, y0 = col * tw, row * th
    sheet.paste(im, (x0, y0))
    draw.rectangle([x0, y0 + th - 26, x0 + tw, y0 + th], fill=(10, 16, 26))
    draw.text((x0 + 10, y0 + th - 19), label, fill=(251, 191, 36))

sheet.save("/workspace/lantern-light-shots.png")
print("Contact sheet saved to /workspace/lantern-light-shots.png")
print("RESULTS:", results)
