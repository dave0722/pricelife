import bpy
import bmesh
import math
import os
from mathutils import Vector, Matrix

OUT_VEH = "/workspace/pricelife-upgrade-repo/public/road/models/vehicles"
OUT_AIR = "/workspace/pricelife-upgrade-repo/public/road/models/air"
os.makedirs(OUT_VEH, exist_ok=True)
os.makedirs(OUT_AIR, exist_ok=True)

def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def make_mat(name, color, metallic=0.1, roughness=0.45, alpha=1.0, emission=None, emission_strength=0.0):
    m = bpy.data.materials.new(name=name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if alpha < 0.99:
        bsdf.inputs["Alpha"].default_value = alpha
        m.blend_method = 'BLEND' if hasattr(m, 'blend_method') else 'HASHED'
    if emission is not None and emission_strength > 0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return m

def add_obj(name, bm, mat, loc=(0,0,0), rot=(0,0,0), bevel=0.0, smooth=True, parent=None):
    if bevel > 0 and len(bm.edges) > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=2, affect='EDGES', clamp_overlap=True)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    mesh = bpy.data.meshes.new(name + "_mesh")
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        for p in mesh.polygons:
            p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    obj.location = loc
    obj.rotation_euler = rot
    if parent:
        obj.parent = parent
    return obj

def make_box(name, sx, sy, sz, mat, loc=(0,0,0), rot=(0,0,0), bevel=0.03, parent=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    return add_obj(name, bm, mat, loc=loc, rot=rot, bevel=bevel, smooth=True, parent=parent)

def make_cyl(name, r, depth, segs, mat, loc=(0,0,0), rot=(0,0,0), parent=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r, radius2=r, depth=depth)
    return add_obj(name, bm, mat, loc=loc, rot=rot, bevel=0.0, smooth=True, parent=parent)

def make_sculpted_profile(name, profile_yz, width_fn, mat, bevel=0.06, parent=None):
    """
    Create a sculpted vehicle hull along Blender Y (forward = -Y so glTF +Z is forward! Wait: Blender export +Y Up maps Blender -Y to glTF +Z!).
    Let's verify: Blender (X, Y, Z) -> glTF (X, Z, -Y).
    So in Blender:
      +X = left/right
      -Y = FRONT (+Z in glTF)
      +Y = REAR (-Z in glTF)
      +Z = UP (+Y in glTF)
    profile_yz: list of (y_pos, z_bottom, z_top) from front (-Y) to rear (+Y)
    width_fn: function(i, y, z_bot, z_top) -> (half_w_bot, half_w_top)
    """
    bm = bmesh.new()
    rings = []
    for i, (y, zb, zt) in enumerate(profile_yz):
        wb, wt = width_fn(i, y, zb, zt)
        # 4 verts per cross-section: BL, BR, TR, TL
        v0 = bm.verts.new((-wb, y, zb))
        v1 = bm.verts.new(( wb, y, zb))
        v2 = bm.verts.new(( wt, y, zt))
        v3 = bm.verts.new((-wt, y, zt))
        rings.append((v0, v1, v2, v3))
    bm.verts.ensure_lookup_table()
    # Cap front & back
    bm.faces.new([rings[0][0], rings[0][3], rings[0][2], rings[0][1]])
    bm.faces.new([rings[-1][0], rings[-1][1], rings[-1][2], rings[-1][3]])
    # Bridge rings
    for i in range(len(rings) - 1):
        a = rings[i]
        b = rings[i+1]
        for k in range(4):
            k2 = (k + 1) % 4
            bm.faces.new([a[k], a[k2], b[k2], b[k]])
    return add_obj(name, bm, mat, bevel=bevel, smooth=True, parent=parent)

def add_wheel(root, name, x, y, r, w, tire_mat, rim_mat, caliper_mat):
    # Wheel center at (x, y, r) in Blender -> glTF (x, r, -y)
    wheel_empty = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(wheel_empty)
    wheel_empty.location = (x, y, r)
    wheel_empty.parent = root

    # Rounded rubber tire (cylinder rotated 90 deg around Y so axle is X)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=18, radius1=r, radius2=r, depth=w)
    add_obj(name + "_tire", bm, tire_mat, rot=(0, math.pi/2, 0), bevel=min(0.04, w*0.18), smooth=True, parent=wheel_empty)

    # Alloy rim disc
    bm2 = bmesh.new()
    bmesh.ops.create_cone(bm2, cap_ends=True, cap_tris=False, segments=14, radius1=r*0.64, radius2=r*0.64, depth=w*1.04)
    add_obj(name + "_rim", bm2, rim_mat, rot=(0, math.pi/2, 0), bevel=0.01, smooth=True, parent=wheel_empty)

    # 5 alloy spokes (crossed bars)
    for sp in range(3):
        ang = sp * math.pi / 3
        make_box(f"{name}_sp{sp}", w*1.07, r*1.16, r*0.13, rim_mat, rot=(ang, 0, 0), bevel=0.005, parent=wheel_empty)

    # Brake caliper inside rim (sits slightly toward outer face)
    sign = 1 if x > 0 else -1
    make_box(name + "_caliper", w*0.35, r*0.32, r*0.42, caliper_mat, loc=(sign * w * 0.12, -r * 0.25, r * 0.18), bevel=0.01, parent=wheel_empty)

def build_ground_vehicle(cfg):
    clear_scene()
    slug = cfg["slug"]
    root = bpy.data.objects.new(slug + "_root", None)
    bpy.context.scene.collection.objects.link(root)

    # Materials
    body_mat = make_mat("body_paint", cfg["color"], metallic=cfg.get("metallic", 0.55), roughness=cfg.get("roughness", 0.24))
    accent_mat = make_mat("accent_paint", cfg.get("accent", (0.12, 0.13, 0.16)), metallic=0.35, roughness=0.38)
    trim_mat = make_mat("dark_trim", (0.08, 0.09, 0.11), metallic=0.2, roughness=0.65)
    chrome_mat = make_mat("chrome", (0.86, 0.89, 0.94), metallic=0.92, roughness=0.14)
    glass_mat = make_mat("cabin_glass", (0.07, 0.11, 0.16), metallic=0.15, roughness=0.06, alpha=0.58)
    interior_mat = make_mat("interior", (0.14, 0.13, 0.15), metallic=0.05, roughness=0.82)
    tire_mat = make_mat("tire_rubber", (0.05, 0.05, 0.06), metallic=0.05, roughness=0.86)
    rim_mat = make_mat("alloy_rim", cfg.get("rim_color", (0.76, 0.79, 0.84)), metallic=0.88, roughness=0.2)
    caliper_mat = make_mat("brake_caliper", cfg.get("caliper", (0.82, 0.12, 0.10)), metallic=0.45, roughness=0.32)
    hl_mat = make_mat("headlight_emit", (1.0, 0.97, 0.88), metallic=0.1, roughness=0.1, emission=(1.0, 0.97, 0.86), emission_strength=4.5)
    tl_mat = make_mat("taillight_emit", (0.95, 0.08, 0.08), metallic=0.1, roughness=0.15, emission=(1.0, 0.06, 0.06), emission_strength=3.2)
    bl_mat = make_mat("brakelight_emit", (1.0, 0.14, 0.08), metallic=0.1, roughness=0.12, emission=(1.0, 0.12, 0.06), emission_strength=4.2)

    L = cfg["length"]
    W = cfg["width"]
    H = cfg["height"]
    cl = cfg["clearance"]
    wr = cfg["wheel_r"]
    ww = cfg["wheel_w"]
    wf_y = -L * cfg.get("wf_ratio", 0.31)   # front axle (-Y = front)
    wr_y =  L * cfg.get("wr_ratio", 0.30)   # rear axle (+Y = rear)
    hw = W * 0.5

    # Lower body sculpted profile
    lower_prof = cfg["lower_profile"](L, H, cl)
    def lower_w(i, y, zb, zt):
        taper = 0.86 if (i == 0 or i == len(lower_prof) - 1) else 1.0
        return (hw * taper, hw * taper * 0.96)
    make_sculpted_profile("body", lower_prof, lower_w, body_mat, bevel=cfg.get("bevel", 0.07), parent=root)

    # Secondary livery / upper body / cargo box
    if "livery_white_mid" in cfg and cfg["livery_white_mid"]:
        # Police black-and-white doors/mid section
        white_mat = make_mat("police_white", (0.94, 0.95, 0.97), metallic=0.25, roughness=0.26)
        mid_len = L * 0.38
        make_box("livery_doors", W * 1.008, mid_len, (H * 0.42), white_mat, loc=(0, 0.02 * L, cl + H * 0.24), bevel=0.04, parent=root)

    if cfg.get("cargo_box"):
        # Box truck / Ambulance rear module
        bx_len = L * cfg["cargo_len"]
        bx_h = H - cl - 0.05
        bx_y = L * 0.5 - bx_len * 0.5 - 0.06
        box_mat = make_mat("cargo_mat", cfg.get("cargo_color", (0.93, 0.94, 0.96)), metallic=0.15, roughness=0.35)
        make_box("cargo_module", W * 1.02, bx_len, bx_h, box_mat, loc=(0, bx_y, cl + bx_h * 0.5 + 0.05), bevel=0.05, parent=root)
        if cfg.get("emergency_stripe"):
            red_mat = make_mat("em_red", (0.86, 0.09, 0.11), metallic=0.25, roughness=0.3)
            make_box("em_stripe", W * 1.03, bx_len * 0.98, bx_h * 0.18, red_mat, loc=(0, bx_y, cl + bx_h * 0.48), bevel=0.01, parent=root)

    # Sculpted Cabin / Greenhouse (with visible interior!)
    if "cabin_profile" in cfg:
        cab_prof = cfg["cabin_profile"](L, H, cl)
        cab_w_frac = cfg.get("cabin_w", 0.84)
        def cab_w(i, y, zb, zt):
            top_in = 0.82 if not cfg.get("boxy_cabin") else 0.94
            return (hw * cab_w_frac, hw * cab_w_frac * top_in)
        # Glass shell
        make_sculpted_profile("cabin_glass", cab_prof, cab_w, glass_mat, bevel=0.04, parent=root)

        # Roof cap in body paint (or white for police)
        roof_mat = make_mat("roof_white", (0.94, 0.95, 0.97), metallic=0.25, roughness=0.26) if cfg.get("livery_white_mid") else body_mat
        y_r0 = cab_prof[1][0]
        y_r1 = cab_prof[-2][0]
        z_rt = max(p[2] for p in cab_prof)
        roof_w = W * cab_w_frac * (0.92 if cfg.get("boxy_cabin") else 0.78)
        make_box("roof_panel", roof_w, abs(y_r1 - y_r0) * 0.96, 0.07, roof_mat, loc=(0, (y_r0 + y_r1) * 0.5, z_rt - 0.02), bevel=0.02, parent=root)

        # Visible Interior (dashboard, seats, steering wheel) inside cabin
        y_mid = (y_r0 + y_r1) * 0.5
        z_floor = cab_prof[0][1] + 0.04
        make_box("interior_dash", W * 0.66, 0.34, 0.28, interior_mat, loc=(0, y_r0 + 0.16, z_floor + 0.14), bevel=0.03, parent=root)
        make_cyl("steering_wheel", 0.15, 0.04, 12, trim_mat, loc=(-W * 0.20, y_r0 + 0.38, z_floor + 0.24), rot=(math.pi * 0.38, 0, 0), parent=root)
        for sx in (-W * 0.20, W * 0.20):
            make_box(f"seat_{sx:.1f}", W * 0.25, 0.32, 0.44, interior_mat, loc=(sx, y_mid + 0.08, z_floor + 0.22), rot=(0.18, 0, 0), bevel=0.04, parent=root)

    # Pickup open cargo bed recess
    if cfg.get("pickup_bed"):
        bed_len = L * 0.36
        bed_y = L * 0.5 - bed_len * 0.5 - 0.12
        make_box("bed_liner", W * 0.84, bed_len, 0.08, trim_mat, loc=(0, bed_y, cl + H * 0.34), bevel=0.02, parent=root)
        for sx in (-1, 1):
            make_box(f"bed_rail_{sx}", 0.08, bed_len, 0.24, body_mat, loc=(sx * (hw - 0.06), bed_y, cl + H * 0.44), bevel=0.02, parent=root)

    # Bumpers, Grille, Side Mirrors, Exhausts
    z_bump = cl + 0.16
    make_box("front_bumper", W * 0.96, 0.20, 0.24, trim_mat, loc=(0, -L * 0.49, z_bump), bevel=0.04, parent=root)
    make_box("rear_bumper", W * 0.96, 0.20, 0.24, trim_mat, loc=(0, L * 0.49, z_bump), bevel=0.04, parent=root)
    grille_mat = chrome_mat if cfg.get("chrome_grille") else trim_mat
    make_box("front_grille", W * 0.52, 0.08, H * 0.18, grille_mat, loc=(0, -L * 0.502, z_bump + H * 0.14), bevel=0.02, parent=root)

    # Side mirrors
    if not cfg.get("no_mirrors"):
        my = -L * 0.12
        mz = cl + H * 0.50
        for side, nm in ((-1, "mirror_L"), (1, "mirror_R")):
            make_box(nm, 0.18, 0.11, 0.09, body_mat, loc=(side * (hw + 0.07), my, mz), bevel=0.02, parent=root)

    # Exhaust tips
    for side in (-1, 1):
        make_cyl(f"exhaust_{side}", 0.055, 0.16, 10, chrome_mat, loc=(side * hw * 0.54, L * 0.50, cl + 0.09), rot=(math.pi/2, 0, 0), parent=root)

    # Spoiler / Muscle Scoop / Roof Rails / Bus AC / Police Push-bar & Lightbar
    if cfg.get("spoiler"):
        sy = L * 0.44
        sz = cl + H * 0.62
        make_box("spoiler_wing", W * 0.90, 0.24, 0.05, accent_mat, loc=(0, sy, sz + 0.14), rot=(0.12, 0, 0), bevel=0.015, parent=root)
        for sx in (-1, 1):
            make_box(f"spoiler_strut_{sx}", 0.05, 0.14, 0.16, accent_mat, loc=(sx * hw * 0.62, sy, sz + 0.05), bevel=0.01, parent=root)

    if cfg.get("hood_scoop"):
        make_box("hood_scoop", W * 0.28, L * 0.22, 0.11, accent_mat, loc=(0, -L * 0.27, cl + H * 0.53), bevel=0.025, parent=root)

    if cfg.get("roof_rails"):
        for sx in (-1, 1):
            make_box(f"roof_rail_{sx}", 0.05, L * 0.44, 0.06, chrome_mat, loc=(sx * hw * 0.68, L * 0.05, H + 0.03), bevel=0.015, parent=root)

    if cfg.get("bus_ac"):
        for ay in (-L * 0.18, L * 0.18):
            make_box(f"ac_pod_{ay:.1f}", W * 0.58, L * 0.20, 0.22, accent_mat, loc=(0, ay, H + 0.09), bevel=0.04, parent=root)
        led_mat = make_mat("bus_led", (1.0, 0.72, 0.12), emission=(1.0, 0.72, 0.12), emission_strength=3.0)
        make_box("bus_dest_led", W * 0.56, 0.05, 0.22, led_mat, loc=(0, -L * 0.495, H * 0.84), bevel=0.01, parent=root)

    if cfg.get("pushbar"):
        make_box("pushbar_main", W * 0.56, 0.14, 0.34, trim_mat, loc=(0, -L * 0.53, z_bump + 0.12), bevel=0.02, parent=root)

    if cfg.get("lightbar"):
        lb_z = cfg.get("lightbar_z", H + 0.07)
        lb_y = cfg.get("lightbar_y", -L * 0.02)
        red_emit = make_mat("lb_red", (1.0, 0.08, 0.12), emission=(1.0, 0.06, 0.12), emission_strength=6.0)
        blue_emit = make_mat("lb_blue", (0.10, 0.42, 1.0), emission=(0.08, 0.45, 1.0), emission_strength=6.0)
        make_box("lightbar_base", W * 0.58, 0.24, 0.05, trim_mat, loc=(0, lb_y, lb_z - 0.03), bevel=0.01, parent=root)
        make_box("lightbar_red", W * 0.26, 0.20, 0.11, red_emit, loc=(-W * 0.15, lb_y, lb_z + 0.03), bevel=0.02, parent=root)
        make_box("lightbar_blue", W * 0.26, 0.20, 0.11, blue_emit, loc=( W * 0.15, lb_y, lb_z + 0.03), bevel=0.02, parent=root)

    # Parented Headlights, Taillights & Brake Lights (flush on front/rear fascia)
    hl_z = cl + H * cfg.get("hl_z_frac", 0.34)
    tl_z = cl + H * cfg.get("tl_z_frac", 0.38)
    hl_w = W * 0.19
    for side, nm in ((-1, "L"), (1, "R")):
        make_box(f"headlight_{nm}", hl_w, 0.07, 0.13, hl_mat, loc=(side * hw * 0.68, -L * 0.495, hl_z), bevel=0.02, parent=root)
        make_box(f"taillight_{nm}", hl_w * 1.1, 0.07, 0.12, tl_mat, loc=(side * hw * 0.68,  L * 0.495, tl_z), bevel=0.02, parent=root)
        make_box(f"brakelight_{nm}", hl_w * 0.55, 0.07, 0.09, bl_mat, loc=(side * hw * 0.42,  L * 0.498, tl_z + 0.02), bevel=0.01, parent=root)

    # 4 Wheels (named wheel_FL, wheel_FR, wheel_RL, wheel_RR)
    wx = hw - ww * 0.38
    add_wheel(root, "wheel_FL", -wx, wf_y, wr, ww, tire_mat, rim_mat, caliper_mat)
    add_wheel(root, "wheel_FR",  wx, wf_y, wr, ww, tire_mat, rim_mat, caliper_mat)
    add_wheel(root, "wheel_RL", -wx, wr_y, wr, ww, tire_mat, rim_mat, caliper_mat)
    add_wheel(root, "wheel_RR",  wx, wr_y, wr, ww, tire_mat, rim_mat, caliper_mat)

    out_path = os.path.join(OUT_VEH, f"{slug}.glb")
    bpy.ops.export_scene.gltf(filepath=out_path, export_format='GLB', export_yup=True, export_materials='EXPORT')
    return out_path

# 15 Distinct Sculpted Ground Vehicle Definitions
GROUND_VEHICLES = [
    {
        "slug": "compact-hatchback", "length": 3.9, "width": 1.78, "height": 1.48, "clearance": 0.22,
        "wheel_r": 0.33, "wheel_w": 0.22, "color": (0.14, 0.58, 0.88), "caliper": (0.75, 0.78, 0.82),
        "lower_profile": lambda L,H,cl: [(-L*.50, cl+.08, cl+.48), (-L*.36, cl, cl+.58), (L*.36, cl, cl+.60), (L*.50, cl+.06, cl+.56)],
        "cabin_profile": lambda L,H,cl: [(-L*.20, cl+.56, cl+.64), (-L*.06, cl+.56, H), (L*.34, cl+.56, H*.98), (L*.46, cl+.54, cl+.66)],
    },
    {
        "slug": "family-sedan", "length": 4.65, "width": 1.84, "height": 1.44, "clearance": 0.22,
        "wheel_r": 0.34, "wheel_w": 0.23, "color": (0.72, 0.76, 0.82), "metallic": 0.65,
        "lower_profile": lambda L,H,cl: [(-L*.50, cl+.08, cl+.48), (-L*.34, cl, cl+.58), (L*.32, cl, cl+.60), (L*.50, cl+.08, cl+.56)],
        "cabin_profile": lambda L,H,cl: [(-L*.22, cl+.56, cl+.62), (-L*.06, cl+.56, H), (L*.18, cl+.56, H*.98), (L*.34, cl+.56, cl+.64)],
    },
    {
        "slug": "luxury-sedan", "length": 5.15, "width": 1.94, "height": 1.46, "clearance": 0.20,
        "wheel_r": 0.36, "wheel_w": 0.25, "color": (0.09, 0.11, 0.16), "metallic": 0.82, "roughness": 0.16,
        "chrome_grille": True, "rim_color": (0.88, 0.90, 0.95),
        "lower_profile": lambda L,H,cl: [(-L*.50, cl+.06, cl+.52), (-L*.32, cl, cl+.62), (L*.34, cl, cl+.62), (L*.50, cl+.08, cl+.58)],
        "cabin_profile": lambda L,H,cl: [(-L*.20, cl+.60, cl+.66), (-L*.04, cl+.60, H), (L*.22, cl+.60, H*.98), (L*.38, cl+.60, cl+.66)],
    },
    {
        "slug": "sports-coupe", "length": 4.48, "width": 1.92, "height": 1.28, "clearance": 0.16,
        "wheel_r": 0.35, "wheel_w": 0.26, "color": (0.90, 0.13, 0.16), "metallic": 0.72, "roughness": 0.18,
        "spoiler": True, "caliper": (0.95, 0.76, 0.08),
        "lower_profile": lambda L,H,cl: [(-L*.50, cl+.04, cl+.36), (-L*.30, cl, cl+.52), (L*.32, cl, cl+.56), (L*.50, cl+.08, cl+.52)],
        "cabin_profile": lambda L,H,cl: [(-L*.18, cl+.50, cl+.56), (0.0, cl+.50, H), (L*.22, cl+.50, H*.96), (L*.40, cl+.52, cl+.58)],
    },
    {
        "slug": "supercar", "length": 4.62, "width": 2.04, "height": 1.18, "clearance": 0.13,
        "wheel_r": 0.36, "wheel_w": 0.29, "color": (1.0, 0.48, 0.04), "metallic": 0.78, "roughness": 0.15,
        "spoiler": True, "accent": (0.06, 0.07, 0.09), "rim_color": (0.18, 0.20, 0.24), "caliper": (0.98, 0.22, 0.08),
        "lower_profile": lambda L,H,cl: [(-L*.50, cl+.02, cl+.28), (-L*.28, cl, cl+.46), (L*.26, cl, cl+.56), (L*.50, cl+.08, cl+.52)],
        "cabin_profile": lambda L,H,cl: [(-L*.24, cl+.44, cl+.50), (-L*.04, cl+.44, H), (L*.14, cl+.44, H*.97), (L*.36, cl+.50, cl+.56)],
    },
    {
        "slug": "muscle-car", "length": 4.82, "width": 1.96, "height": 1.36, "clearance": 0.18,
        "wheel_r": 0.36, "wheel_w": 0.28, "color": (0.10, 0.22, 0.62), "metallic": 0.68, "roughness": 0.20,
        "hood_scoop": True, "spoiler": True, "caliper": (0.92, 0.12, 0.12),
        "lower_profile": lambda L,H,cl: [(-L*.50, cl+.06, cl+.52), (-L*.32, cl, cl+.58), (L*.34, cl, cl+.60), (L*.50, cl+.08, cl+.58)],
        "cabin_profile": lambda L,H,cl: [(-L*.12, cl+.56, cl+.62), (L*.04, cl+.56, H), (L*.24, cl+.56, H*.98), (L*.42, cl+.58, cl+.62)],
    },
    {
        "slug": "modern-suv", "length": 4.78, "width": 1.96, "height": 1.78, "clearance": 0.30,
        "wheel_r": 0.41, "wheel_w": 0.27, "color": (0.18, 0.42, 0.36), "metallic": 0.58, "roof_rails": True,
        "lower_profile": lambda L,H,cl: [(-L*.50, cl+.08, cl+.62), (-L*.34, cl, cl+.72), (L*.36, cl, cl+.72), (L*.50, cl+.10, cl+.68)],
        "cabin_profile": lambda L,H,cl: [(-L*.20, cl+.70, cl+.76), (-L*.06, cl+.70, H), (L*.36, cl+.70, H*.99), (L*.47, cl+.68, cl+.78)],
    },
    {
        "slug": "luxury-suv", "length": 5.22, "width": 2.06, "height": 1.88, "clearance": 0.32,
        "wheel_r": 0.43, "wheel_w": 0.29, "color": (0.92, 0.93, 0.96), "metallic": 0.72, "roughness": 0.16,
        "chrome_grille": True, "roof_rails": True, "boxy_cabin": True, "rim_color": (0.86, 0.88, 0.92),
        "lower_profile": lambda L,H,cl: [(-L*.50, cl+.08, cl+.68), (-L*.34, cl, cl+.78), (L*.38, cl, cl+.78), (L*.50, cl+.10, cl+.74)],
        "cabin_profile": lambda L,H,cl: [(-L*.18, cl+.76, cl+.82), (-L*.05, cl+.76, H), (L*.40, cl+.76, H), (L*.48, cl+.74, cl+.84)],
    },
    {
        "slug": "pickup-truck", "length": 5.45, "width": 2.04, "height": 1.86, "clearance": 0.35,
        "wheel_r": 0.44, "wheel_w": 0.30, "color": (0.68, 0.16, 0.12), "metallic": 0.55,
        "pickup_bed": True, "chrome_grille": True,
        "lower_profile": lambda L,H,cl: [(-L*.50, cl+.08, cl+.68), (-L*.34, cl, cl+.76), (L*.40, cl, cl+.74), (L*.50, cl+.10, cl+.72)],
        "cabin_profile": lambda L,H,cl: [(-L*.20, cl+.74, cl+.80), (-L*.06, cl+.74, H), (L*.12, cl+.74, H), (L*.16, cl+.74, cl+.82)],
    },
    {
        "slug": "police-sedan", "length": 4.92, "width": 1.92, "height": 1.50, "clearance": 0.22,
        "wheel_r": 0.36, "wheel_w": 0.25, "color": (0.06, 0.07, 0.09), "metallic": 0.52, "roughness": 0.22,
        "livery_white_mid": True, "pushbar": True, "lightbar": True, "rim_color": (0.20, 0.22, 0.25),
        "lower_profile": lambda L,H,cl: [(-L*.50, cl+.08, cl+.50), (-L*.34, cl, cl+.60), (L*.34, cl, cl+.62), (L*.50, cl+.08, cl+.58)],
        "cabin_profile": lambda L,H,cl: [(-L*.20, cl+.58, cl+.64), (-L*.05, cl+.58, H), (L*.18, cl+.58, H*.98), (L*.35, cl+.58, cl+.66)],
    },
    {
        "slug": "police-suv", "length": 5.08, "width": 2.02, "height": 1.86, "clearance": 0.32,
        "wheel_r": 0.42, "wheel_w": 0.28, "color": (0.06, 0.07, 0.09), "metallic": 0.52, "roughness": 0.24,
        "livery_white_mid": True, "pushbar": True, "lightbar": True, "boxy_cabin": True, "rim_color": (0.18, 0.20, 0.24),
        "lower_profile": lambda L,H,cl: [(-L*.50, cl+.08, cl+.66), (-L*.34, cl, cl+.76), (L*.38, cl, cl+.76), (L*.50, cl+.10, cl+.72)],
        "cabin_profile": lambda L,H,cl: [(-L*.18, cl+.74, cl+.80), (-L*.05, cl+.74, H), (L*.38, cl+.74, H), (L*.47, cl+.72, cl+.82)],
    },
    {
        "slug": "delivery-van", "length": 5.40, "width": 2.06, "height": 2.38, "clearance": 0.28,
        "wheel_r": 0.39, "wheel_w": 0.26, "color": (0.92, 0.93, 0.95), "metallic": 0.22, "roughness": 0.34,
        "boxy_cabin": True, "cabin_w": 0.94,
        "lower_profile": lambda L,H,cl: [(-L*.50, cl+.06, cl+.66), (-L*.36, cl, cl+.82), (L*.42, cl, cl+.82), (L*.50, cl+.08, cl+.80)],
        "cabin_profile": lambda L,H,cl: [(-L*.42, cl+.80, cl+.92), (-L*.26, cl+.80, H), (L*.44, cl+.80, H), (L*.49, cl+.80, cl+.92)],
    },
    {
        "slug": "box-truck", "length": 6.60, "width": 2.28, "height": 2.95, "clearance": 0.36,
        "wheel_r": 0.45, "wheel_w": 0.30, "color": (0.20, 0.36, 0.62), "metallic": 0.35, "roughness": 0.36,
        "cargo_box": True, "cargo_len": 0.66, "cargo_color": (0.93, 0.94, 0.96), "boxy_cabin": True, "cabin_w": 0.92,
        "wf_ratio": 0.36, "wr_ratio": 0.28,
        "lower_profile": lambda L,H,cl: [(-L*.50, cl+.06, cl+.78), (-L*.42, cl, cl+.90), (L*.44, cl, cl+.50), (L*.50, cl+.08, cl+.48)],
        "cabin_profile": lambda L,H,cl: [(-L*.48, cl+.86, cl+.96), (-L*.42, cl+.86, H*.74), (-L*.20, cl+.86, H*.74), (-L*.17, cl+.86, cl+.90)],
    },
    {
        "slug": "city-bus", "length": 9.40, "width": 2.48, "height": 3.05, "clearance": 0.32,
        "wheel_r": 0.48, "wheel_w": 0.32, "color": (0.12, 0.48, 0.78), "metallic": 0.30, "roughness": 0.32,
        "boxy_cabin": True, "cabin_w": 0.98, "bus_ac": True, "wf_ratio": 0.33, "wr_ratio": 0.30,
        "hl_z_frac": 0.20, "tl_z_frac": 0.24,
        "lower_profile": lambda L,H,cl: [(-L*.50, cl+.04, cl+1.05), (-L*.46, cl, cl+1.12), (L*.46, cl, cl+1.12), (L*.50, cl+.06, cl+1.05)],
        "cabin_profile": lambda L,H,cl: [(-L*.49, cl+1.10, cl+1.25), (-L*.46, cl+1.10, H), (L*.46, cl+1.10, H), (L*.49, cl+1.10, cl+1.25)],
    },
    {
        "slug": "emergency-vehicle", "length": 6.10, "width": 2.22, "height": 2.68, "clearance": 0.32,
        "wheel_r": 0.43, "wheel_w": 0.28, "color": (0.94, 0.95, 0.97), "metallic": 0.30, "roughness": 0.28,
        "cargo_box": True, "cargo_len": 0.62, "cargo_color": (0.95, 0.95, 0.97), "emergency_stripe": True,
        "lightbar": True, "lightbar_z": 2.18, "lightbar_y": -1.75, "boxy_cabin": True, "cabin_w": 0.90,
        "wf_ratio": 0.34, "wr_ratio": 0.28,
        "lower_profile": lambda L,H,cl: [(-L*.50, cl+.06, cl+.76), (-L*.36, cl, cl+.86), (L*.44, cl, cl+.56), (L*.50, cl+.08, cl+.54)],
        "cabin_profile": lambda L,H,cl: [(-L*.34, cl+.84, cl+.94), (-L*.26, cl+.84, H*.78), (-L*.14, cl+.84, H*.78), (-L*.12, cl+.84, cl+.90)],
    },
]

def build_flying_craft(kind):
    clear_scene()
    root = bpy.data.objects.new(kind + "_root", None)
    bpy.context.scene.collection.objects.link(root)

    cyan = make_mat("thruster_cyan", (0.15, 0.92, 1.0), emission=(0.15, 0.92, 1.0), emission_strength=5.5)
    amber = make_mat("nav_amber", (1.0, 0.72, 0.12), emission=(1.0, 0.72, 0.12), emission_strength=5.0)
    red_nav = make_mat("nav_red", (1.0, 0.12, 0.12), emission=(1.0, 0.10, 0.12), emission_strength=5.5)
    green_nav = make_mat("nav_green", (0.12, 1.0, 0.35), emission=(0.10, 1.0, 0.32), emission_strength=5.0)
    hl = make_mat("air_hl", (1.0, 0.98, 0.90), emission=(1.0, 0.98, 0.90), emission_strength=5.0)
    glass = make_mat("air_glass", (0.06, 0.14, 0.24), metallic=0.25, roughness=0.06, alpha=0.68)
    dark = make_mat("air_dark", (0.10, 0.12, 0.16), metallic=0.65, roughness=0.32)

    if kind == "flying-car":
        hull = make_mat("fc_hull", (0.18, 0.52, 0.92), metallic=0.78, roughness=0.18)
        prof = [(-2.4, -0.25, 0.12), (-1.2, -0.35, 0.36), (1.3, -0.32, 0.42), (2.4, -0.20, 0.28)]
        make_sculpted_profile("hull", prof, lambda i,y,zb,zt: (0.95 if 0<i<3 else 0.72, 0.84 if 0<i<3 else 0.62), hull, bevel=0.07, parent=root)
        cprof = [(-1.1, 0.30, 0.38), (-0.2, 0.30, 0.82), (0.9, 0.30, 0.76), (1.6, 0.30, 0.40)]
        make_sculpted_profile("canopy", cprof, lambda i,y,zb,zt: (0.76, 0.58), glass, bevel=0.04, parent=root)
        for sx in (-1, 1):
            for sy in (-1.35, 1.35):
                make_cyl(f"pod_{sx}_{sy}", 0.36, 0.22, 14, dark, loc=(sx*1.12, sy, -0.14), parent=root)
                make_cyl(f"ring_{sx}_{sy}", 0.28, 0.08, 14, cyan, loc=(sx*1.12, sy, -0.24), parent=root)
            make_box(f"hl_{sx}", 0.36, 0.08, 0.10, hl, loc=(sx*0.52, -2.38, -0.02), bevel=0.01, parent=root)
            make_box(f"tl_{sx}", 0.44, 0.08, 0.10, red_nav, loc=(sx*0.52, 2.38, 0.06), bevel=0.01, parent=root)

    elif kind == "hover-compact":
        hull = make_mat("hc_hull", (0.94, 0.74, 0.10), metallic=0.62, roughness=0.22)
        prof = [(-1.6, -0.25, 0.24), (-0.7, -0.40, 0.52), (0.8, -0.36, 0.56), (1.6, -0.20, 0.36)]
        make_sculpted_profile("hull", prof, lambda i,y,zb,zt: (0.86 if 0<i<3 else 0.62, 0.78 if 0<i<3 else 0.54), hull, bevel=0.09, parent=root)
        make_box("visor", 1.32, 0.95, 0.42, glass, loc=(0, -0.35, 0.44), bevel=0.08, parent=root)
        for sx in (-1, 1):
            make_cyl(f"duct_{sx}", 0.28, 0.48, 14, dark, loc=(sx*0.64, 1.45, 0.02), rot=(math.pi/2, 0, 0), parent=root)
            make_cyl(f"glow_{sx}", 0.20, 0.08, 12, cyan, loc=(sx*0.64, 1.70, 0.02), rot=(math.pi/2, 0, 0), parent=root)
            make_box(f"hl_{sx}", 0.28, 0.06, 0.09, hl, loc=(sx*0.42, -1.58, 0.02), bevel=0.01, parent=root)
        make_box("rear_bar", 1.05, 0.06, 0.09, red_nav, loc=(0, 1.58, 0.26), bevel=0.01, parent=root)

    elif kind == "air-cruiser":
        hull = make_mat("ac_hull", (0.82, 0.86, 0.92), metallic=0.72, roughness=0.22)
        prof = [(-3.8, -0.45, 0.32), (-1.8, -0.70, 0.92), (1.8, -0.68, 0.95), (3.8, -0.36, 0.56)]
        make_sculpted_profile("fuselage", prof, lambda i,y,zb,zt: (1.35 if 0<i<3 else 0.85, 1.15 if 0<i<3 else 0.70), hull, bevel=0.10, parent=root)
        make_box("cockpit", 1.90, 1.40, 0.58, glass, loc=(0, -2.15, 0.62), bevel=0.08, parent=root)
        make_box("main_wings", 5.80, 1.65, 0.22, dark, loc=(0, 0.25, 0.05), bevel=0.04, parent=root)
        for sx in (-1, 1):
            make_cyl(f"eng_{sx}", 0.44, 1.65, 14, dark, loc=(sx*2.15, 0.55, -0.05), rot=(math.pi/2, 0, 0), parent=root)
            make_cyl(f"glow_{sx}", 0.34, 0.12, 14, cyan, loc=(sx*2.15, 1.40, -0.05), rot=(math.pi/2, 0, 0), parent=root)
            make_box(f"nav_{sx}", 0.18, 0.26, 0.16, red_nav if sx < 0 else green_nav, loc=(sx*2.92, 0.25, 0.05), bevel=0.02, parent=root)
        make_box("headlight_bar", 1.35, 0.08, 0.14, hl, loc=(0, -3.78, -0.08), bevel=0.02, parent=root)

    elif kind == "delivery-drone":
        hull = make_mat("dd_hull", (0.24, 0.28, 0.34), metallic=0.60, roughness=0.32)
        cargo = make_mat("dd_cargo", (0.96, 0.52, 0.08), metallic=0.22, roughness=0.40)
        make_box("core", 1.35, 1.45, 0.44, hull, loc=(0, 0, 0.32), bevel=0.07, parent=root)
        make_box("cargo_pod", 1.12, 1.25, 0.68, cargo, loc=(0, 0, -0.28), bevel=0.05, parent=root)
        make_cyl("sensor_lens", 0.20, 0.14, 12, cyan, loc=(0, -0.76, 0.30), rot=(math.pi/2, 0, 0), parent=root)
        for sx in (-1, 1):
            for sy in (-1, 1):
                make_box(f"arm_{sx}_{sy}", 0.18, 1.15, 0.12, dark, loc=(sx*0.85, sy*0.82, 0.36), rot=(0, 0, sx*sy*0.78), bevel=0.02, parent=root)
                make_cyl(f"shroud_{sx}_{sy}", 0.52, 0.18, 16, dark, loc=(sx*1.32, sy*1.28, 0.40), parent=root)
                make_cyl(f"rotor_{sx}_{sy}", 0.40, 0.05, 14, cyan, loc=(sx*1.32, sy*1.28, 0.42), parent=root)
                make_box(f"strobe_{sx}_{sy}", 0.12, 0.12, 0.10, amber, loc=(sx*1.32, sy*1.28, 0.54), bevel=0.02, parent=root)

    elif kind == "transport-craft":
        hull = make_mat("tc_hull", (0.34, 0.40, 0.46), metallic=0.58, roughness=0.36)
        stripe = make_mat("tc_stripe", (0.95, 0.68, 0.10), metallic=0.35, roughness=0.35)
        prof = [(-4.2, -0.75, 0.62), (-2.4, -0.95, 1.28), (2.8, -0.95, 1.32), (4.2, -0.60, 0.95)]
        make_sculpted_profile("hull", prof, lambda i,y,zb,zt: (1.55 if 0<i<3 else 1.15, 1.38 if 0<i<3 else 0.98), hull, bevel=0.09, parent=root)
        make_box("cockpit", 2.10, 1.20, 0.62, glass, loc=(0, -3.10, 0.72), bevel=0.06, parent=root)
        make_box("hazard_band", 3.16, 4.40, 0.24, stripe, loc=(0, 0.20, 0.12), bevel=0.02, parent=root)
        make_box("wing_bar", 6.20, 1.45, 0.30, dark, loc=(0, 0.40, 0.85), bevel=0.05, parent=root)
        for sx in (-1, 1):
            make_cyl(f"vtol_{sx}", 0.62, 1.95, 14, dark, loc=(sx*2.85, 0.45, 0.78), rot=(math.pi/2, 0, 0), parent=root)
            make_cyl(f"vtol_glow_{sx}", 0.48, 0.14, 14, cyan, loc=(sx*2.85, 1.46, 0.78), rot=(math.pi/2, 0, 0), parent=root)
            make_box(f"wing_nav_{sx}", 0.20, 0.30, 0.18, red_nav if sx < 0 else green_nav, loc=(sx*3.20, 0.40, 0.85), bevel=0.02, parent=root)
            make_box(f"hl_{sx}", 0.44, 0.10, 0.18, hl, loc=(sx*0.82, -4.18, -0.15), bevel=0.02, parent=root)
        make_box("tail_beacon", 1.80, 0.10, 0.18, red_nav, loc=(0, 4.18, 0.42), bevel=0.02, parent=root)

    out_path = os.path.join(OUT_AIR, f"{kind}.glb")
    bpy.ops.export_scene.gltf(filepath=out_path, export_format='GLB', export_yup=True, export_materials='EXPORT')
    return out_path

exported = []
for cfg in GROUND_VEHICLES:
    exported.append(build_ground_vehicle(cfg))
for kind in ["flying-car", "hover-compact", "air-cruiser", "delivery-drone", "transport-craft"]:
    exported.append(build_flying_craft(kind))

print(f"BLENDER_EXPORT_DONE count={len(exported)}")
