"""The table as the guest sees it from their chair, with the tablet behind the plate. One photograph, for the film.

The camera stands on the axis of the screen, so the screen is an exact rectangle in the middle of the picture and the
film can move into it without a cut.

    python table/scene.py <folder with plain.png and talking.png> <picture on the screen> <out.png> [--wide 1280] [--spp 60]
"""
import argparse
import math
import pathlib
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import lay  # noqa: E402
from clean import Cleaner  # noqa: E402

LEAN, FAR, SHARE = math.radians(20), 118.0, 0.36          # how far the tablet leans back, the camera's distance, the screen's part of the picture
WIDE, HIGH, LOW = 28.8, 16.2, 1.6                          # the screen in cm, and how high its lower edge is


def put(make, at, turn=0.0, size=1.0):
    """Lays a thing with one of the builders of lay.py and moves it to its place."""
    had = set(bpy.data.objects)
    make()
    move = Matrix.Translation(at) @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Scale(size, 4)
    for o in set(bpy.data.objects) - had:
        if o.type == "LIGHT":
            continue
        o.matrix_world = move @ o.matrix_world


def plain(name, colour, rough=0.5, **more):
    return lay.Nodes(name).set(Base_Color=colour, Roughness=rough, **more).mat


def box(name, size, mat, move, bevel=0.0):
    x, y, z = (s / 2 for s in size)
    o = lay.shape(name, [(a * x, b * y, c * z) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], mat, False)
    if bevel:
        b = o.modifiers.new("round", "BEVEL")
        b.width, b.segments = bevel, 5
    o.matrix_world = move
    return o


def slab(name, wide, high, round_, thick, mat, move):
    """A flat thing with round corners, like a tablet."""
    ring = []
    for cx, cy, a in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        ring += [(cx * (wide / 2 - round_) + round_ * math.cos(math.radians(a + k * 7.5)), cy * (high / 2 - round_) + round_ * math.sin(math.radians(a + k * 7.5))) for k in range(13)]
    n, verts, faces = len(ring), [], []
    for z, s in ((0, 0.12), (thick * 0.25, 0), (thick * 0.75, 0), (thick, 0.12)):
        verts += [(x * (1 - 2 * s * min(thick, 0.5) / wide), y * (1 - 2 * s * min(thick, 0.5) / high), z) for x, y in ring]
    for r in range(3):
        faces += [(r * n + k, r * n + (k + 1) % n, (r + 1) * n + (k + 1) % n, (r + 1) * n + k) for k in range(n)]
    faces += [tuple(range(n))[::-1], tuple(range(3 * n, 4 * n))]
    o = lay.shape(name, verts, faces, mat, False)
    o.matrix_world = move
    return o


def cloth(picture):
    """Indigo linen with the folds of the cupboard still in it."""
    n = 420
    x, y = np.meshgrid(np.linspace(-105, 105, n), np.linspace(-66, 78, n))
    z = np.zeros_like(x)
    for k in (-64, -32, 0, 32, 64):
        z += 0.5 * np.exp(-((x - k) / 1.1) ** 2)
    for k in (-42, -4, 34, 70):
        z += 0.42 * np.exp(-((y - k) / 1.1) ** 2)
    r = np.random.default_rng(3)
    for _ in range(26):
        a, f, p = r.uniform(0, math.pi), r.uniform(0.05, 0.16), r.uniform(0, 7)
        z += 0.035 * np.sin((x * math.cos(a) + y * math.sin(a)) * f * 2 + p)
    edge = np.maximum(0, np.maximum(np.abs(x) - 96, np.maximum(-y - 58, y - 70)))
    z -= edge ** 1.6 * 0.9
    m = lay.Nodes("linen")
    t = m.t.nodes.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(str(picture))
    t.image.colorspace_settings.name = "Non-Color"
    c = m.add("Mapping", {"Vector": m.add("TexCoord").outputs["Object"], "Scale": (1 / 21.0, 1 / 21.0, 1)}).outputs[0]
    m.t.links.new(c, t.inputs[0])
    grey = m.add("SeparateColor", {"Color": t.outputs[0]}).outputs[0]
    m.set(Base_Color=m.steps(grey, [(0.1, (0.010, 0.019, 0.070)), (0.5, (0.036, 0.062, 0.19)), (0.9, (0.10, 0.15, 0.36))]), Roughness=0.86, Specular_IOR_Level=0.25, Sheen_Weight=0.25)
    m.bump(grey, 0.8, 0.14)
    f = [(j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i) for j in range(n - 1) for i in range(n - 1)]
    return lay.shape("cloth", np.stack([x, y, z - 0.32], -1).reshape(-1, 3), f, m.mat)


def candle(at, high):
    brass = plain("brass", (0.72, 0.49, 0.2), 0.24, Metallic=1.0)
    wax = lay.Nodes("wax").set(Base_Color=(0.9, 0.84, 0.7), Roughness=0.45, Subsurface_Weight=0.6, Subsurface_Radius=(1.2, 0.7, 0.35), Subsurface_Scale=1.0).mat
    lay.lathe("holder", lay.rounded([(0, 0), (4.2, 0), (4.4, 0.5), (1.4, 1.2), (0.8, 3.5), (1.3, 5.4), (1.5, 6.6), (1.15, 6.7), (0, 6.6)]), brass, n=80, at=at)
    lay.lathe("candle", lay.rounded([(1.05, 6.2), (1.05, high), (0.8, high + 0.05), (0, high - 0.35)]), wax, n=60, at=at)
    m = bpy.data.materials.new("flame")
    m.use_nodes = True
    m.node_tree.nodes.clear()
    e, out = m.node_tree.nodes.new("ShaderNodeEmission"), m.node_tree.nodes.new("ShaderNodeOutputMaterial")
    e.inputs[0].default_value, e.inputs[1].default_value = (1.0, 0.50, 0.14, 1), 34
    m.node_tree.links.new(e.outputs[0], out.inputs[0])
    fire = lay.lathe("flame", [(0, high + 0.2), (0.34, high + 0.7), (0.44, high + 1.3), (0.3, high + 2.2), (0.12, high + 3.0), (0, high + 3.5)], m, n=40, at=at)
    d = bpy.data.lights.new("lamp", "POINT")
    d.energy, d.color, d.shadow_soft_size = 1500, (1.0, 0.52, 0.2), 0.6
    o = bpy.data.objects.new("glow", d)
    o.location = (at[0], at[1], high + 5.2)
    bpy.context.scene.collection.objects.link(o)
    for x in (fire, o):
        x.lightgroup = "candles"


def chair(at):
    wood = lay.Nodes("wood")
    grain = wood.spots(0.6, stretch=(1, 1, 0.08))
    wood.set(Base_Color=wood.steps(grain, [(0.2, (0.07, 0.03, 0.012)), (0.8, (0.19, 0.088, 0.036))]), Roughness=0.38)
    for x in (-19, 19):
        lay.rod("post", [(at[0] + x, at[1], -40), (at[0] + x, at[1] + 1, 0), (at[0] + x * 1.02, at[1] + 5, 30)], [1.7, 1.6, 1.3], wood.mat)
    for z, tall in ((3, 5), (13, 5.4), (24, 7)):
        box("slat", (37, 1.2, tall), wood.mat, Matrix.Translation((at[0], at[1] + 1.2 + z * 0.15, z)) @ Matrix.Rotation(-0.14, 4, "X"), 0.5)


def main():
    a = argparse.ArgumentParser()
    a.add_argument("prints", type=pathlib.Path)
    a.add_argument("screen", type=pathlib.Path)
    a.add_argument("out", type=pathlib.Path)
    a.add_argument("--wide", type=int, default=1280)
    a.add_argument("--spp", type=int, default=60)
    a.add_argument("--threads", type=int, default=3)
    a.add_argument("--passes", type=int, default=1, help="as many exposures, each kept beside the picture until the last one is in")
    o = a.parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    lay.studio(16, 9, o.wide / 16, o.spp, o.threads)
    s, c = bpy.context.scene, bpy.context.scene.cycles
    s.render.film_transparent = False
    s.view_layers[0].lightgroups.add(name="candles")
    c.max_bounces, c.transmission_bounces, c.diffuse_bounces, c.glossy_bounces, c.caustics_refractive, c.caustics_reflective, c.adaptive_threshold = 12, 12, 3, 4, False, False, 0.02
    middle, axis = Vector((0, 0, LOW + HIGH / 2 * math.cos(LEAN))), Vector((0, -math.cos(LEAN), math.sin(LEAN)))
    turn = Matrix.Rotation(math.pi / 2 - LEAN, 4, "X")                   # from flat on the table to standing: its face looks at the guest
    face = Matrix.Translation(middle) @ turn
    eye = s.camera
    cam = eye.data
    cam.type, cam.sensor_width, cam.lens = "PERSP", 36, 36 * FAR * SHARE / WIDE
    cam.dof.use_dof, cam.dof.focus_distance, cam.dof.aperture_fstop, cam.clip_end = True, FAR, 0.026, 2000
    cam.dof.aperture_blades = 9
    eye.matrix_world = Matrix.Translation(middle + axis * FAR) @ turn

    p = o.prints
    cloth(pathlib.Path(lay.HERE).parent / "docs/table/linen.webp")
    put(lambda: lay.talking(p), (0, -33, 0))
    put(lambda: lay.tap(p), (24.5, -20, 0), -0.12)
    put(lambda: lay.glass(p), (22, -9, 0))
    for x in (-40, 40):
        put(lambda: lay.setting(p), (x, 52, 0), math.pi)
    put(lambda: lay.setting(p), (0, 52, 0), math.pi)
    put(lambda: lay.bread(p), (-35, 17, 0), -0.4)
    put(lambda: lay.pie(p), (35, 19, 0), 0.2)
    put(lambda: lay.potatoes(p), (-31, -14, 0), -0.3)
    put(lambda: lay.beans(p), (37, -16, 0), 0.4)
    put(lambda: lay.gravy(p), (-15, 30, 0), 0.6)
    candle((-25, 38, 0), 19)
    candle((23, 44, 0), 15)
    for x in (-42, 0, 42):
        chair((x, 88, 0))

    black = plain("bezel", (0.004, 0.004, 0.005), 0.12, Coat_Weight=1.0, Coat_Roughness=0.03)
    metal = plain("aluminium", (0.5, 0.51, 0.53), 0.3, Metallic=1.0)
    slab("back", WIDE + 2.0, HIGH + 2.0, 1.7, 0.62, metal, face @ Matrix.Translation((0, 0, -0.68)))
    slab("front", WIDE + 1.8, HIGH + 1.8, 1.6, 0.08, black, face @ Matrix.Translation((0, 0, -0.06)))
    lay.rod("stand", [face @ Vector((-6, 2, -0.8)), Vector((-7, 11, 0.4)), Vector((7, 11, 0.4)), face @ Vector((6, 2, -0.8))], 0.34, metal)
    m = bpy.data.materials.new("screen")
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    pic, glow, out = t.nodes.new("ShaderNodeTexImage"), t.nodes.new("ShaderNodeEmission"), t.nodes.new("ShaderNodeOutputMaterial")
    pic.image = bpy.data.images.load(str(o.screen.resolve()))
    glow.inputs[1].default_value = 1.35
    t.links.new(pic.outputs[0], glow.inputs[0])
    t.links.new(glow.outputs[0], out.inputs[0])
    q = lay.shape("screen", [(-WIDE / 2, -HIGH / 2, 0), (WIDE / 2, -HIGH / 2, 0), (WIDE / 2, HIGH / 2, 0), (-WIDE / 2, HIGH / 2, 0)], [(0, 1, 2, 3)], m, False)
    uv = q.data.uv_layers.new()
    for i, at in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]):
        uv.data[i].uv = at
    q.matrix_world = face @ Matrix.Translation((0, 0, 0.045))

    dark = plain("dark", (0.035, 0.018, 0.010), 0.7)
    box("floor", (900, 900, 1), dark, Matrix.Translation((0, 200, -76)))
    box("wall", (900, 1, 500), plain("wall", (0.10, 0.045, 0.03), 0.8), Matrix.Translation((0, 330, 100)))
    for size, power, z in ((16, 9000, 71), (38, 52000, 72)):
        d = bpy.data.lights.new("lamp", "AREA")
        d.shape, d.size, d.energy, d.color = "DISK", size, power, (1.0, 0.80, 0.55)
        l = bpy.data.objects.new("lamp", d)
        l.location = (0, 22, z)
        s.collection.objects.link(l)
    w = s.world.node_tree.nodes["Background"]
    w.inputs[0].default_value, w.inputs[1].default_value = (0.30, 0.42, 0.75, 1), 0.13

    kept = [o.out.with_name(f"{o.out.stem}-pass{n}.npz") for n in range(o.passes)]
    for n, to in enumerate(kept):
        if not to.exists():
            c.seed = 11 + n
            f = lay.shoot(f"{o.out}.exr")
            np.savez(to.with_suffix(".tmp.npz"), **{k: np.asarray(v, np.float16) for k, v in f.items() if k.startswith(("Combined", "Denoising"))})
            to.with_suffix(".tmp.npz").rename(to)
            print("exposure", n + 1, "of", o.passes, flush=True)
    many = [np.load(to) for to in kept]
    f = {k: sum(m[k].astype(np.float32) for m in many) / len(many) for k in many[0].files}
    clean, more = Cleaner(), dict(albedo=np.stack([f[f"Denoising Albedo.{k}"] for k in "RGB"], -1), normal=np.stack([f[f"Denoising Normal.{k}"] for k in "XYZ"], -1))
    whole, candles = (np.stack([f[f"{name}.{k}"] for k in "RGB"], -1) for name in ("Combined", "Combined_candles"))
    rest, candles = (np.maximum(clean(np.maximum(x, 0), **more), 0) for x in (whole - candles, candles))
    np.savez(o.out.with_suffix(".npz"), rest=rest.astype(np.float16), candles=candles.astype(np.float16))
    # Three photographs of one moment, so that the candles of the film can flicker: as it is, a little darker, a little brighter
    for name, much in (("", 4.5), ("-low", 2.7), ("-high", 6.3)):
        x = rest * 0.65 + candles * much
        x = np.clip(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0, 1)
        x = np.where(x <= 0.0031308, 12.92 * x, 1.055 * np.power(np.maximum(x, 1e-6), 1 / 2.4) - 0.055)
        Image.fromarray((x * 255 + 0.5).astype(np.uint8)).save(o.out.with_name(f"{o.out.stem}{name}{o.out.suffix}"))
    print("done", x.shape, float(rest.mean()), float(candles.mean()), flush=True)


if __name__ == "__main__":
    main()
