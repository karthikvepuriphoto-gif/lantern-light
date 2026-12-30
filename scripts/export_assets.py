import os, sys, json, math
import bpy
import numpy as np

sys.path.insert(0, "/workspace/himalaya-rescue")
import terrain_gen

OUT_MODELS = "/workspace/lantern-light/public/models"
OUT_DATA = "/workspace/lantern-light/public/data"
os.makedirs(OUT_MODELS, exist_ok=True)
os.makedirs(OUT_DATA, exist_ok=True)

# 1. Generate heightmap matching terrain_gen.py + Stage 1 landmarks
WORLD_SIZE = terrain_gen.WORLD_SIZE  # 2200.0
GRID_RES = 200  # 200x200 = 40,000 verts (~79k tris on High, 100x100 on Low)
terrain_gen.GRID_RES = GRID_RES
X, Y, H = terrain_gen.generate_heightmap()

# Sculpt Stage 1 landmarks cleanly along the Tsering Gap -> Ironveil Pass valley:
# Landmark 1: Frozen Lake basin around Y = -480
lx = float(terrain_gen.valley_center_x(-480.0))
ly = -480.0
d_lake = np.sqrt(((X - lx) / 115.0) ** 2 + ((Y - ly) / 130.0) ** 2)
lake_blend = np.exp(-(d_lake ** 3.2))
H = H * (1.0 - lake_blend) + 12.0 * lake_blend

# Landmark 2: Twin Peaks flanking Y = -120
tvcx = float(terrain_gen.valley_center_x(-120.0))
for px, py, rad, ph in [(tvcx - 210.0, -120.0, 155.0, 390.0), (tvcx + 215.0, -110.0, 155.0, 395.0)]:
    dp = np.sqrt((X - px) ** 2 + (Y - py) ** 2)
    peak = np.maximum(0.0, 1.0 - dp / rad) ** 1.35 * ph
    H = np.maximum(H, peak)

# Landmark 3: Broken Rope Bridge canyon walls at Y = +210 (ensure clear gorge channel)
bvcx = float(terrain_gen.valley_center_x(210.0))
# Keep river floor clear under bridge, flank with rocky abutments at +/- 75m
for bx in [bvcx - 78.0, bvcx + 78.0]:
    db = np.sqrt(((X - bx) / 36.0) ** 2 + ((Y - 210.0) / 42.0) ** 2)
    ab_blend = np.exp(-(db ** 3.0))
    H = H * (1.0 - ab_blend) + np.maximum(H, 86.0) * ab_blend

# Landmark 4: Sparrow's Rescue Ledge at Y = +520 (western snow shoulder overlooking pass)
svcx = float(terrain_gen.valley_center_x(520.0))
sx, sy, sz = svcx - 88.0, 520.0, 108.0
d_sp = np.sqrt((X - sx) ** 2 + (Y - sy) ** 2)
sp_blend = np.exp(-((d_sp / 44.0) ** 3.0))
H = H * (1.0 - sp_blend) + sz * sp_blend

# Save heightmap as Float32 binary (row-major [iy, ix], iy=0 -> Y=-1100, ix=0 -> X=-1100)
H32 = H.astype(np.float32)
H32.tofile(os.path.join(OUT_DATA, "heightmap.bin"))

tq = terrain_gen.TerrainQuery(X, Y, H)

meta = {
    "worldSize": float(WORLD_SIZE),
    "gridRes": int(GRID_RES),
    "waterLevel": float(terrain_gen.WATER_LEVEL),
    "minH": float(H32.min()),
    "maxH": float(H32.max()),
    "landmarks": {
        "start": {"x": float(terrain_gen.valley_center_x(-860.0)), "y": -860.0, "h": tq.height(float(terrain_gen.valley_center_x(-860.0)), -860.0)},
        "frozenLake": {"x": lx, "y": ly, "h": float(terrain_gen.WATER_LEVEL)},
        "twinPeaks": {"x": tvcx, "y": -120.0, "h": tq.height(tvcx, -120.0), "westX": tvcx - 210.0, "eastX": tvcx + 215.0},
        "ropeBridge": {"x": bvcx, "y": 210.0, "h": 86.0, "leftX": bvcx - 75.0, "rightX": bvcx + 75.0},
        "sparrowSite": {"x": sx, "y": sy, "h": sz}
    },
    "samSites": []
}

# Position 4 SAM/radar sites on elevated ridges with clear terrain shadows below them
sam_specs = [
    ("Site Alpha", float(terrain_gen.valley_center_x(-340.0)) + 165.0, -340.0),
    ("Site Beta",  float(terrain_gen.valley_center_x(-30.0))  - 165.0,  -30.0),
    ("Site Gamma", float(terrain_gen.valley_center_x(210.0))  + 155.0,  210.0),
    ("Site Delta", float(terrain_gen.valley_center_x(410.0))  + 160.0,  410.0),
]
for name, rx, ry in sam_specs:
    rh = tq.height(rx, ry)
    meta["samSites"].append({"name": name, "x": rx, "y": ry, "h": rh})

with open(os.path.join(OUT_DATA, "heightmap_meta.json"), "w") as f:
    json.dump(meta, f, indent=2)

print("Heightmap exported:", H32.shape, "min/max:", meta["minH"], meta["maxH"])

# 2. Export GLBs from himalaya_rescue.blend
bpy.ops.wm.open_mainfile(filepath="/workspace/himalaya-rescue/himalaya_rescue.blend")

def make_clean_pbr(name, color, metallic=0.0, roughness=0.5, emission=None, emission_strength=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission is not None and emission_strength > 0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = 'BLEND'
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat

def collect_hierarchy(root):
    objs = [root]
    for child in root.children:
        objs.extend(collect_hierarchy(child))
    return objs

def export_root_glb(root_name, out_path, skip_substrings=(), material_overrides=None):
    root = bpy.data.objects.get(root_name)
    if not root:
        raise RuntimeError(f"Missing object {root_name}")
    orig_loc = root.location.copy()
    orig_rot = root.rotation_euler.copy()
    root.animation_data_clear()
    for c in list(root.constraints):
        root.constraints.remove(c)
    root.location = (0.0, 0.0, 0.0)
    root.rotation_euler = (0.0, 0.0, 0.0)
    root.scale = (1.0, 1.0, 1.0)
    bpy.context.view_layer.update()

    bpy.ops.object.select_all(action='DESELECT')
    objs = collect_hierarchy(root)
    kept = []
    for o in objs:
        if any(s in o.name for s in skip_substrings):
            continue
        if material_overrides and o.type == 'MESH':
            for key, mat in material_overrides.items():
                if key in o.name:
                    o.data.materials.clear()
                    o.data.materials.append(mat)
                    break
        o.select_set(True)
        kept.append(o)

    bpy.context.view_layer.objects.active = root
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format='GLB',
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_materials='EXPORT',
        export_animations=False,
    )
    root.location = orig_loc
    root.rotation_euler = orig_rot
    total_tris = sum(len(o.data.loop_triangles) if o.type == 'MESH' and (o.data.calc_loop_triangles() or True) else 0 for o in kept)
    print(f"Exported {out_path}: {len(kept)} objs, {total_tris} tris")

# Clean glTF-friendly PBR materials matching the Blender stills
m_jet_metal = make_clean_pbr("Kestrel_Metal", (0.72, 0.75, 0.79), metallic=0.88, roughness=0.26)
m_jet_dark  = make_clean_pbr("Kestrel_Dark", (0.14, 0.16, 0.19), metallic=0.75, roughness=0.38)
m_jet_canopy = make_clean_pbr("Kestrel_Canopy", (0.88, 0.65, 0.20), metallic=0.92, roughness=0.10)
m_jet_stripe = make_clean_pbr("Kestrel_Orange", (0.95, 0.34, 0.06), metallic=0.20, roughness=0.35)
m_jet_burn   = make_clean_pbr("Kestrel_Burner", (1.0, 0.55, 0.15), metallic=0.0, roughness=0.2, emission=(1.0, 0.52, 0.12), emission_strength=4.5)

export_root_glb(
    "Kestrel_1",
    os.path.join(OUT_MODELS, "kestrel1.glb"),
    skip_substrings=("Vortex",),
    material_overrides={
        "Canopy": m_jet_canopy,
        "Stripe": m_jet_stripe,
        "Afterburner": m_jet_burn,
        "Nozzle": m_jet_dark,
        "Radome": m_jet_dark,
        "Fuselage": m_jet_metal,
        "Wing": m_jet_metal,
        "TailFin": m_jet_metal,
        "Canard": m_jet_metal,
    }
)

m_heli_white = make_clean_pbr("Lantern_White", (0.90, 0.91, 0.93), metallic=0.25, roughness=0.32)
m_heli_orange = make_clean_pbr("Lantern_Orange", (0.96, 0.36, 0.05), metallic=0.20, roughness=0.30)
m_heli_glass = make_clean_pbr("Lantern_Glass", (0.08, 0.12, 0.18), metallic=0.85, roughness=0.12)
m_heli_dark = make_clean_pbr("Lantern_Dark", (0.12, 0.13, 0.15), metallic=0.70, roughness=0.45)
m_heli_strobe = make_clean_pbr("Lantern_Strobe", (1.0, 0.8, 0.2), emission=(1.0, 0.75, 0.15), emission_strength=4.0)

export_root_glb(
    "Lantern_2",
    os.path.join(OUT_MODELS, "lantern2.glb"),
    skip_substrings=("RotorBlurDisc",),
    material_overrides={
        "RescueBand": m_heli_orange,
        "TailFin": m_heli_orange,
        "CockpitGlass": m_heli_glass,
        "Strobe": m_heli_strobe,
        "Cabin": m_heli_white,
        "TailBoom": m_heli_white,
        "EngineNacelle": m_heli_dark,
        "Blade": m_heli_dark,
        "Skid": m_heli_dark,
        "Strut": m_heli_dark,
        "RotorMast": m_heli_dark,
    }
)

m_sam_concrete = make_clean_pbr("SAM_Concrete", (0.28, 0.29, 0.31), metallic=0.05, roughness=0.85)
m_sam_steel = make_clean_pbr("SAM_Steel", (0.22, 0.24, 0.22), metallic=0.65, roughness=0.45)
m_sam_beacon = make_clean_pbr("SAM_Beacon", (1.0, 0.15, 0.10), emission=(1.0, 0.12, 0.08), emission_strength=5.0)

export_root_glb(
    "Ashfall_SAM_EastFlank",
    os.path.join(OUT_MODELS, "sam_site.glb"),
    material_overrides={
        "Bunker": m_sam_concrete,
        "WarningBeacon": m_sam_beacon,
        "Radar": m_sam_steel,
        "Tube": m_sam_steel,
    }
)
