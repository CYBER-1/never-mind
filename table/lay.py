"""Lays the table: every plate, dish and glass, modelled in Blender and photographed from
straight above, once for each of five places where the lamp can hang and once at dusk.

The page never shows one of these photographs as it is. It mixes them, so that light and
shadows move when the lamp moves (see src/cloth/table.glsl.js). For that it needs two things
from each photograph: what the object itself gives back to the eye, and how much light still
reaches the cloth under and around it. Blender's shadow catcher delivers exactly these two. The
glass is different, because light also goes through it: it is photographed on a black cloth and
on a white one, and the difference between the two is what it does to the cloth.

    python table/lay.py <folder> [names] [--spp 160] [--threads 3] [--look]

All lengths are centimetres.
"""
import argparse
import math
import os
import pathlib
import random
import sys

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector, noise
from PIL import Image

HERE = pathlib.Path(__file__).resolve().parent
LAMP_HIGH, LAMP_FAR = 62.0, 55.0
LAMPS = {"over": (0, 0), "north": (0, LAMP_FAR), "east": (LAMP_FAR, 0), "south": (0, -LAMP_FAR), "west": (-LAMP_FAR, 0)}


# ---------------------------------------------------------------- shapes

def shape(name, verts, faces, mat, smooth=True):
    m = bpy.data.meshes.new(name)
    m.from_pydata([tuple(v) for v in verts], [], faces)
    b = bmesh.new()
    b.from_mesh(m)
    bmesh.ops.recalc_face_normals(b, faces=b.faces)
    b.to_mesh(m)
    b.free()
    if smooth:
        m.shade_smooth()
    m.materials.append(mat)
    o = bpy.data.objects.new(name, m)
    bpy.context.collection.objects.link(o)
    return o


def lathe(name, profile, mat, n=220, fold=None, at=(0, 0, 0)):
    """profile: (radius, height) from one end to the other. fold(angle, height): factor on the radius, x and y."""
    verts, faces, rings = [], [], []
    for r, z in profile:
        if r < 1e-6:
            rings.append([len(verts)])
            verts.append((at[0], at[1], at[2] + z))
            continue
        ring = []
        for k in range(n):
            a = 2 * math.pi * k / n
            f = fold(a, z) if fold else (1, 1)
            ring.append(len(verts))
            verts.append((at[0] + r * math.cos(a) * f[0], at[1] + r * math.sin(a) * f[1], at[2] + z))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for k in range(n):
            j = (k + 1) % n
            q = (a[k % len(a)], a[j % len(a)], b[j % len(b)], b[k % len(b)])
            q = tuple(dict.fromkeys(q))
            if len(q) > 2:
                faces.append(q)
    return shape(name, verts, faces, mat)


def rounded(points, steps=7):
    """The same line with its corners rounded off, for profiles."""
    p = [Vector(q) for q in points]
    out = [p[0]]
    for i in range(1, len(p) - 1):
        a, b, c = p[i - 1], p[i], p[i + 1]
        r = 0.5 * min((a - b).length, (c - b).length)
        u, v = b + (a - b).normalized() * r, b + (c - b).normalized() * r
        out += [(u * (1 - t) ** 2 + b * 2 * t * (1 - t) + v * t * t) for t in (k / steps for k in range(steps + 1))]
    out.append(p[-1])
    return [tuple(q) for q in out]


def relief(name, inside, height, box, step, mat, at=(0, 0, 0), turn=0.0):
    """A thing seen only from above: a height for every point where inside(x, y) < 0."""
    x = np.arange(box[0], box[1] + step, step)
    y = np.arange(box[2], box[3] + step, step)
    X, Y = np.meshgrid(x, y)
    D = inside(X, Y)
    gy, gx = np.gradient(D, step)
    g = np.maximum(np.hypot(gx, gy), 0.2)
    near = (D > -0.3 * step) & (D < 1.3 * step)                           # the edge itself is put on the line
    X2, Y2 = np.where(near, X - D * gx / g ** 2, X), np.where(near, Y - D * gy / g ** 2, Y)
    Z = np.where(near, height(X2, Y2, np.minimum(D, 0) * 0), height(X2, Y2, np.minimum(D, 0)))
    keep = D < 1.3 * step
    number = np.full(D.shape, -1)
    number[keep] = np.arange(keep.sum())
    quads = np.stack([number[:-1, :-1], number[:-1, 1:], number[1:, 1:], number[1:, :-1]], -1).reshape(-1, 4)
    middle = (D[:-1, :-1] + D[1:, 1:] + D[:-1, 1:] + D[1:, :-1]).reshape(-1) / 4
    quads = quads[(quads >= 0).all(1) & (middle < 0.15 * step)]
    o = shape(name, np.stack([X2[keep], Y2[keep], Z[keep]], -1), [tuple(q) for q in quads.tolist()], mat)
    o.matrix_world = Matrix.Translation(at) @ Matrix.Rotation(turn, 4, "Z")
    return o


def rod(name, points, radii, mat, n=14):
    pts, verts, faces = [Vector(p) for p in points], [], []
    side = None
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        if side is None:
            side = d.cross(Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((0, 1, 0))).normalized()
        side = (side - d * side.dot(d)).normalized()
        up, r = d.cross(side), radii[i] if hasattr(radii, "__len__") else radii
        verts += [p + (side * math.cos(a) + up * math.sin(a)) * r for a in (2 * math.pi * k / n for k in range(n))]
    for i in range(len(pts) - 1):
        faces += [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for k in range(n)]
    faces += [tuple(range(n)), tuple(range((len(pts) - 1) * n, len(pts) * n))]
    return shape(name, verts, faces, mat)


def lump(name, size, rough, scale, mat, seed, detail=5, cut=None):
    """A round thing that nobody would call a ball: a potato, a roll."""
    b = bmesh.new()
    bmesh.ops.create_icosphere(b, subdivisions=detail, radius=1)
    shift = Vector((seed * 17.3, seed * 5.1, seed * 9.7))
    for v in b.verts:
        d = v.co.normalized()
        k = 1 + rough * noise.fractal(d * scale + shift, 1.0, 2.0, 4) + rough * 0.8 * noise.noise(d * 0.9 + shift)
        if cut:
            k *= cut(d)
        v.co = Vector((d.x * size[0], d.y * size[1], d.z * size[2])) * k
    m = bpy.data.meshes.new(name)
    b.to_mesh(m)
    b.free()
    m.shade_smooth()
    m.materials.append(mat)
    o = bpy.data.objects.new(name, m)
    bpy.context.collection.objects.link(o)
    return o


# ---------------------------------------------------------------- materials

class Nodes:
    def __init__(self, name):
        self.mat = bpy.data.materials.new(name)
        self.mat.use_nodes = True
        self.t = self.mat.node_tree
        self.p = next(n for n in self.t.nodes if n.type == "BSDF_PRINCIPLED")

    def set(self, **k):
        for a, v in k.items():
            i = self.p.inputs[a.replace("_", " ")]
            if hasattr(v, "node"):
                self.t.links.new(v, i)
            else:
                i.default_value = (*v, 1) if isinstance(v, tuple) and len(v) == 3 and i.type == "RGBA" else v
        return self

    def add(self, kind, inputs=None, **k):
        n = self.t.nodes.new("ShaderNode" + kind)
        for a, v in k.items():
            setattr(n, a, v)
        for a, v in (inputs or {}).items():
            if hasattr(v, "node"):
                self.t.links.new(v, n.inputs[a])
            else:
                n.inputs[a].default_value = v
        return n

    def spots(self, scale, detail=6, rough=0.6, where="Object", stretch=None):
        c = self.add("TexCoord").outputs[where]
        if stretch:
            c = self.add("Mapping", {"Vector": c, "Scale": stretch}).outputs[0]
        return self.add("TexNoise", {"Vector": c, "Scale": scale, "Detail": detail, "Roughness": rough}).outputs["Fac"]

    def steps(self, value, stops):
        r = self.add("ValToRGB", {"Fac": value})
        e = r.color_ramp.elements
        while len(e) < len(stops):
            e.new(0.5)
        for x, (at, c) in zip(e, stops):
            x.position, x.color = at, (*c, 1)
        return r.outputs["Color"]

    def bump(self, value, strength, distance):
        self.set(Normal=self.add("Bump", {"Height": value, "Strength": strength, "Distance": distance}).outputs[0])
        return self


def china(picture=None, size=1.0, tint=(0.86, 0.85, 0.82)):
    m = Nodes("china").set(Roughness=0.1, Specular_IOR_Level=0.5)
    if picture:
        c = m.add("TexCoord").outputs["Object"]
        c = m.add("Mapping", {"Vector": c, "Scale": (1 / size, 1 / size, 1), "Location": (0.5, 0.5, 0)}).outputs[0]
        img = m.add("TexImage", {"Vector": c}, image=bpy.data.images.load(str(picture)), extension="EXTEND", interpolation="Cubic")
        deep = m.add("Gamma", {"Color": img.outputs["Color"], "Gamma": 1.25})                    # the ink sinks into the glaze
        ink = m.add("MixRGB", {"Fac": 1.0, "Color1": (*tint, 1), "Color2": deep.outputs[0]}, blend_type="MULTIPLY")
        m.set(Base_Color=ink.outputs[0])
    else:
        m.set(Base_Color=tint)
    return m.mat


def silver():
    m = Nodes("silver").set(Base_Color=(0.83, 0.81, 0.77), Metallic=1.0)
    v = m.spots(1.6, 5, 0.65)
    return m.set(Roughness=m.add("MapRange", {"Value": v, "To Min": 0.13, "To Max": 0.3}).outputs[0]).mat


# ---------------------------------------------------------------- the things on the table

def plate(radius, picture, flat=0.71, deep=1.7):
    f = radius * flat
    p = rounded([(f * 0.86, 0), (f * 0.9, 0), (f * 0.99, 0.32), (radius * 0.99, deep - 0.18), (radius, deep), (radius * 0.988, deep + 0.12), (f * 1.03, 0.98), (f * 0.95, 0.5), (0, 0.42)])
    return lathe("plate", p, china(picture, 2 * radius / 0.98), n=300)


def body(widths):
    """The outline of a piece of cutlery: half its width at each place along it."""
    ys, ws = np.array([a for a, _ in widths]), np.array([b for _, b in widths])
    fine = np.linspace(ys[0], ys[-1], 600)
    w = np.interp(fine, ys, ws)
    k = np.hanning(41)
    w = np.convolve(np.pad(w, 20, "edge"), k / k.sum(), "valid")
    w *= np.sqrt(np.clip((fine - ys[0]) / 0.5, 0, 1)) * np.sqrt(np.clip((ys[-1] - fine) / 0.45, 0, 1)) ** 0.8
    return lambda x, y: (np.abs(x) - np.interp(y, fine, w, left=-1, right=-1)) * 0.96


def fork(at, turn=0.0):
    b = body([(0, 0.5), (1.5, 0.62), (4, 0.42), (9, 0.24), (11.5, 0.3), (13.2, 1.02), (14.5, 1.2), (19.4, 1.18), (20, 1.1)])

    def inside(x, y):
        d = b(x, y)
        for c in (-0.62, 0.0, 0.62):
            gap = 0.115 + 0.05 * np.clip((y - 14.6) / 5, 0, 1)
            d = np.maximum(d, np.minimum(gap - np.abs(x - c), np.where(y > 14.6, 9, -9)) if False else np.where(y > 14.4, gap - np.hypot(x - c, np.minimum(y - 14.6, 0)), -9))
        for c in (-1.0, -0.31, 0.31, 1.0):
            pass
        return d

    def high(x, y, d):
        along = 0.35 + 1.15 * np.exp(-((y - 12.2) / 3.4) ** 2) + 0.35 * np.exp(-((y - 20.5) / 1.6) ** 2)
        return along + 0.17 * np.sqrt(np.clip(-d / 0.22, 0, 1)) - 0.05 * np.clip(1 - np.abs(x) / 0.3, 0, 1) * (y < 9)
    return relief("fork", inside, high, (-1.6, 1.6, -0.2, 20.2), 0.045, silver(), at, turn)


def spoon(at, turn=0.0, size=1.0):
    b = body([(0, 0.46), (1.5, 0.6), (4, 0.4), (9.5, 0.23), (12.2, 0.27), (13.0, 0.5), (14.0, 1.35), (15.6, 1.98), (17.2, 2.0), (18.8, 1.45), (19.8, 0.7), (20, 0.4)])

    def high(x, y, d):
        inner = np.hypot(x / 1.95, (y - 16.5) / 3.35)
        along = 0.35 + 0.75 * np.exp(-((y - 12.4) / 2.6) ** 2)
        bowl = 0.95 - 0.75 * np.clip(1 - inner ** 2, 0, 1)
        t = np.clip((y - 12.6) / 1.3, 0, 1)
        return along * (1 - t) + bowl * t + 0.13 * np.sqrt(np.clip(-d / 0.2, 0, 1))
    o = relief("spoon", b, high, (-2.4, 2.4, -0.2, 20.2), 0.035, silver(), at, turn)
    o.scale = (size,) * 3
    return o


def knife(at, turn=0.0):
    def inside(x, y):
        left = np.interp(y, [0, 0.5, 8.6, 9.2, 10, 19, 21, 22], [0.2, 0.62, 0.58, 0.5, 0.5, 0.52, 0.4, -0.3])
        right = np.interp(y, [0, 0.5, 8.6, 9.2, 10, 14, 19, 21, 22], [0.2, 0.62, 0.58, 0.55, 0.85, 1.05, 0.95, 0.5, -0.25])
        return np.maximum(x - right, -x - left) * 0.95

    def high(x, y, d):
        handle = np.clip((9.4 - y) / 0.6, 0, 1)
        return 0.22 + handle * 0.36 * np.sqrt(np.clip(-d / 0.55, 0, 1)) + (1 - handle) * 0.16 * np.clip(-d / 0.5, 0, 1)
    return relief("knife", inside, high, (-1.0, 1.4, -0.1, 22.1), 0.045, silver(), at, turn)


def napkin(at, size, turn=0.0, tint=(0.70, 0.64, 0.53)):
    n, verts, faces = 150, [], []
    m = Nodes("napkin").set(Base_Color=tint, Roughness=0.95, Sheen_Weight=0.25)
    c = m.add("TexCoord").outputs["Object"]
    weave = m.add("TexImage", {"Vector": m.add("Mapping", {"Vector": c, "Scale": (0.07, 0.07, 1)}).outputs[0]}, image=bpy.data.images.load("/root/ref/ph/linen/Displacement.png"))
    m.bump(weave.outputs["Color"], 0.9, 0.12)
    for j in range(n + 1):
        for i in range(n + 1):
            u, v = i / n - 0.5, j / n - 0.5
            p = Vector((u * size[0], v * size[1], 0))
            w = 0.18 * noise.noise(p * 0.16 + Vector((3, at[0], 1))) + 0.08 * noise.noise(p * 0.5)
            edge = min(0.5 - abs(u), 0.5 - abs(v)) * 2
            fold = 0.12 * math.exp(-((u - 0.02) * size[0] / 0.5) ** 2) + (0.12 if u > 0.02 else 0)
            verts.append((p.x + 0.16 * noise.noise(p * 0.2 + Vector((9, 9, 9))), p.y + 0.16 * noise.noise(p * 0.2), 0.06 + 0.5 * min(1, edge * 14) ** 0.5 + w + fold))
    for j in range(n):
        for i in range(n):
            a = j * (n + 1) + i
            faces.append((a, a + 1, a + n + 2, a + n + 1))
    o = shape("napkin", verts, faces, m.mat)
    o.matrix_world = Matrix.Translation(at) @ Matrix.Rotation(turn, 4, "Z")
    return o


def heap(count, radius, floor, area, seed, tries=60):
    """Puts round things into a dish, one after the other, each where it lies lowest. The first one lies in the middle."""
    rnd, done = random.Random(seed), [(area[0] * 0.06, -area[1] * 0.05, floor + radius * 0.8, radius)]
    for _ in range(count):
        r, best = radius * rnd.uniform(0.86, 1.14), None
        for _ in range(tries):
            a, q = rnd.uniform(0, 2 * math.pi), math.sqrt(rnd.random())
            x, y = area[0] * q * math.cos(a), area[1] * q * math.sin(a)
            z = floor + r * 0.8
            for X, Y, Z, R in done:
                d = math.hypot(x - X, y - Y)
                if d < (r + R) * 0.98:
                    z = max(z, Z + 0.78 * math.sqrt(max(0, (r + R) ** 2 - d * d)))
            if best is None or z < best[2] - 1e-6:
                best = (x, y, z, r)
        done.append(best)
    return done


def setting(prints):
    plate(13.2, prints / "plain.png")
    napkin((-18.2, 0.4, 0), (8.2, 21.5), 0.02)
    fork((-18.0, -10.0, 0.62), 0.02)
    knife((16.6, -10.6, 0.05), -0.015)
    spoon((20.3, -9.6, 0.05), -0.02)


def talking(prints):
    plate(17.0, prints / "talking.png", flat=0.725, deep=1.9)


def potatoes(prints):
    fold = lambda a, z: (1.42, 1.0)                                              # noqa: E731
    lathe("dish", rounded([(8.4, 0), (8.8, 0), (10.6, 2.6), (11.6, 3.7), (11.75, 3.9), (11.5, 4.0), (10.2, 3.0), (8.6, 0.9), (0, 0.7)]), china(), fold=fold)
    oil = Nodes("oil").set(Base_Color=(0.42, 0.20, 0.05), Roughness=0.5, Specular_IOR_Level=0.2)
    lathe("oil", [(8.9, 1.25), (8, 1.2), (0, 1.2)], oil.mat, fold=fold)
    m = Nodes("potato").set(Roughness=0.42, Subsurface_Weight=0.25, Subsurface_Radius=(1, 0.5, 0.2), Subsurface_Scale=0.5, Coat_Weight=0.5, Coat_Roughness=0.16)
    big, small = m.spots(0.55, 5, 0.6, "Generated"), m.spots(7, 8, 0.75, "Generated")
    mix = m.add("Math", {0: big, 1: small}, operation="ADD").outputs[0]
    m.set(Base_Color=m.steps(m.add("Math", {0: mix, 1: 0.5}, operation="MULTIPLY").outputs[0], [(0.36, (0.20, 0.075, 0.016)), (0.46, (0.50, 0.23, 0.05)), (0.56, (0.74, 0.44, 0.13)), (0.68, (0.84, 0.60, 0.25))]))
    m.bump(small, 0.35, 0.25)
    rnd = random.Random(4)
    for k, (x, y, z, r) in enumerate(heap(33, 2.3, 0.7, (12.6, 7.8), 11)):
        o = lump(f"potato{k}", (r * rnd.uniform(1.1, 1.4), r * rnd.uniform(0.8, 0.98), r * 0.82), 0.12, 1.3, m.mat, k)
        o.matrix_world = Matrix.Translation((x, y, z)) @ Matrix.Rotation(rnd.uniform(0, 6.3), 4, "Z") @ Matrix.Rotation(rnd.uniform(-0.4, 0.4), 4, "X")
    green = Nodes("rosemary").set(Base_Color=(0.055, 0.10, 0.03), Roughness=0.6).mat
    dep = bpy.context.evaluated_depsgraph_get()
    dep.update()
    for k in range(9):
        a, q = rnd.uniform(0, 6.3), rnd.uniform(0.1, 0.8)
        x, y, t, pts = 12 * q * math.cos(a), 7.5 * q * math.sin(a), rnd.uniform(0, 6.3), []
        for i in range(9):
            px, py = x + math.cos(t) * i * 0.62, y + math.sin(t + i * 0.05) * i * 0.62
            hit, at, *_ = bpy.context.scene.ray_cast(dep, Vector((px, py, 40)), Vector((0, 0, -1)))
            pts.append((px, py, (at.z if hit else 3) + 0.16))
        rod("stem", pts, 0.075, green, 8)
        for i in range(1, 9):
            for s in (-1, 1):
                b, c = Vector(pts[i]), t + s * rnd.uniform(0.6, 1.1)
                rod("needle", [b, b + Vector((math.cos(c) * 0.62, math.sin(c) * 0.62, 0.22)), b + Vector((math.cos(c) * 1.25, math.sin(c) * 1.25, 0.16))], [0.07, 0.08, 0.02], green, 6)


def beans(prints):
    lathe("bowl", rounded([(5.2, 0), (5.6, 0), (9.6, 3.6), (11.2, 5.4), (11.35, 5.6), (11.1, 5.7), (9.3, 4.2), (5.4, 1.0), (0, 0.8)]), china())
    m = Nodes("bean").set(Roughness=0.3, Subsurface_Weight=0.15, Subsurface_Radius=(0.3, 0.8, 0.15), Subsurface_Scale=0.4, Coat_Weight=0.4, Coat_Roughness=0.12)
    tint = m.add("ObjectInfo").outputs["Random"]
    m.set(Base_Color=m.steps(m.add("Math", {0: m.spots(0.5, 4), 1: tint}, operation="MULTIPLY").outputs[0], [(0.05, (0.045, 0.12, 0.015)), (0.3, (0.085, 0.20, 0.025)), (0.6, (0.16, 0.30, 0.05))]))
    rnd, done = random.Random(9), []
    for k in range(66):
        best = None
        for _ in range(26):
            a, q, t = rnd.uniform(0, 6.3), 5.6 * math.sqrt(rnd.random()), rnd.gauss(0.5, 0.75)
            long, bend = rnd.uniform(4.2, 5.8), rnd.uniform(-0.07, 0.07)
            pts = [(q * math.cos(a) + math.cos(t + bend * i) * i * long / 6, q * math.sin(a) + math.sin(t + bend * i) * i * long / 6) for i in range(-6, 7)]
            if max(math.hypot(*p) for p in pts) > 9.3:
                continue
            z = 1.35
            for X, Y, Z in done:
                d = min((x - X) ** 2 + (y - Y) ** 2 for x, y in pts[::3])
                if d < 0.9:
                    z = max(z, Z + 0.62)
            wall = max(0, max(math.hypot(*p) for p in pts) - 6.2) * 0.85
            z = max(z, 1.2 + wall)
            if best is None or z < best[0]:
                best = (z, pts)
        if best is None:
            continue
        z, pts = best
        done += [(x, y, z) for x, y in pts]
        rod(f"bean{k}", [(x, y, z + 0.12 * math.sin(i * 0.9 + k)) for i, (x, y) in enumerate(pts)], [0.06, 0.2, 0.34, 0.4, 0.42, 0.4, 0.43, 0.4, 0.42, 0.4, 0.33, 0.2, 0.07], m.mat, 12)
    nut = Nodes("almond").set(Base_Color=(0.78, 0.60, 0.38), Roughness=0.5, Subsurface_Weight=0.2, Subsurface_Scale=0.3).mat
    dep = bpy.context.evaluated_depsgraph_get()
    dep.update()
    for k in range(34):
        a, q, t = rnd.uniform(0, 6.3), 7.6 * math.sqrt(rnd.random()), rnd.uniform(0, 6.3)
        x, y = q * math.cos(a), q * math.sin(a)
        hit, at, *_ = bpy.context.scene.ray_cast(dep, Vector((x, y, 40)), Vector((0, 0, -1)))
        o = lump("flake", (0.85, 0.5, 0.07), 0.08, 1.2, nut, k, 3)
        o.matrix_world = Matrix.Translation((x, y, at.z + 0.1)) @ Matrix.Rotation(t, 4, "Z") @ Matrix.Rotation(rnd.uniform(-0.35, 0.35), 4, "X")


def bread(prints):
    bpy.ops.import_scene.gltf(filepath="/root/ref/ph/basket/wicker_basket_01.gltf")
    parts = [o for o in bpy.context.scene.objects if o.type == "MESH" and "basket" in o.name.lower()]
    points = [o.matrix_world @ Vector(c) for o in parts for c in o.bound_box]
    low, high = [min(p[i] for p in points) for i in range(3)], [max(p[i] for p in points) for i in range(3)]
    print("basket", [round(a, 3) for a in low], [round(a, 3) for a in high])
    k = 31 / max(high[0] - low[0], high[1] - low[1])
    move = Matrix.Diagonal((k, k, min(k, 9.0 / (high[2] - low[2])), 1)) @ Matrix.Translation((-(low[0] + high[0]) / 2, -(low[1] + high[1]) / 2, -low[2]))
    for o in parts:
        o.matrix_world = move @ o.matrix_world
    wide, deep = k * (high[0] - low[0]) / 2, k * (high[1] - low[1]) / 2
    m = Nodes("crust").set(Roughness=0.55, Subsurface_Weight=0.15, Subsurface_Radius=(1, 0.5, 0.25), Subsurface_Scale=0.4)
    big, small = m.spots(1.6, 6, 0.6, "Generated"), m.spots(13, 9, 0.75, "Generated")
    up = m.add("SeparateXYZ", {"Vector": m.add("TexCoord").outputs["Generated"]}).outputs["Z"]
    tone = m.add("Math", {0: m.add("Math", {0: up, 1: 0.55}, operation="MULTIPLY").outputs[0], 1: m.add("Math", {0: big, 1: 0.55}, operation="MULTIPLY").outputs[0]}, operation="ADD").outputs[0]
    base = m.steps(tone, [(0.35, (0.80, 0.58, 0.32)), (0.55, (0.66, 0.36, 0.12)), (0.72, (0.42, 0.17, 0.045)), (0.85, (0.24, 0.085, 0.022))])
    flour = m.steps(m.add("Math", {0: small, 1: up}, operation="MULTIPLY").outputs[0], [(0.50, (0, 0, 0)), (0.62, (1, 1, 1))])
    m.set(Base_Color=m.add("MixRGB", {"Fac": m.add("Math", {0: flour, 1: 0.55}, operation="MULTIPLY").outputs[0], "Color1": base, "Color2": (0.86, 0.80, 0.70, 1)}).outputs[0])
    m.bump(small, 0.5, 0.18)
    slash = lambda d: 1 - 0.13 * math.exp(-(d.x * 7 + 0.5 * math.sin(d.y * 3)) ** 2) * max(0, d.z) - 0.10 * math.exp(-(d.y * 7) ** 2) * max(0, d.z)  # noqa: E731
    cloth = Nodes("cloth").set(Base_Color=(0.78, 0.75, 0.68), Roughness=0.95, Sheen_Weight=0.2)
    cloth.bump(cloth.spots(9, 3), 0.15, 0.1)
    rings, n, verts = 44, 260, [(0, 0, 1.6)]
    for i in range(1, rings + 1):                                          # a cloth laid into the basket, its edge in waves
        q = i / rings
        for k in range(n):
            a = 2 * math.pi * k / n
            f = q * (abs(math.cos(a)) ** 5 + abs(math.sin(a)) ** 5) ** -0.2 * (0.9 + 0.02 * math.sin(a * 13 + 1) * q)
            x, y = wide * f * math.cos(a), deep * f * math.sin(a)
            verts.append((x, y, 1.6 + 6.6 * q ** 3 + (0.55 * math.sin(a * 9) + 0.35 * math.sin(a * 23 + 2)) * q ** 5 + 0.9 * noise.noise(Vector((x * 0.22, y * 0.22, 2))) + 0.3 * noise.noise(Vector((x * 0.6, y * 0.6, 5)))))
    faces = [(0, 1 + k, 1 + (k + 1) % n) for k in range(n)]
    faces += [(1 + i * n + k, 1 + i * n + (k + 1) % n, 1 + (i + 1) * n + (k + 1) % n, 1 + (i + 1) * n + k) for i in range(rings - 1) for k in range(n)]
    shape("cloth", verts, faces, cloth.mat)
    rnd = random.Random(3)
    for i, (x, y, z, r) in enumerate(heap(10, 3.9, 2.6, (wide * 0.6, deep * 0.58), 6, 90)):
        o = lump(f"roll{i}", (r * 1.12, r * 1.0, r * 0.74), 0.07, 1.4, m.mat, i + 30, 6, slash)
        o.matrix_world = Matrix.Translation((x, y, z * 0.86)) @ Matrix.Rotation(rnd.uniform(0, 6.3), 4, "Z") @ Matrix.Rotation(rnd.uniform(-0.25, 0.25), 4, "X")


def gravy(prints):
    def fold(a, z):
        spout = 0.42 * math.exp(-(((a + math.pi) % (2 * math.pi) - math.pi) / 0.34) ** 2) * min(1, z / 6)
        return ((1.38 + spout) * (1 + 0.05 * math.cos(a)), 1.0 - 0.25 * spout)
    lathe("saucer", rounded([(5.4, 0), (5.8, 0), (8.0, 1.0), (8.15, 1.15), (7.9, 1.22), (5.6, 0.4), (0, 0.35)]), china(prints / "plain.png", 23.5), fold=lambda a, z: (1.45, 1))
    lathe("boat", rounded([(3.2, 0.5), (3.6, 0.6), (5.1, 3.2), (5.0, 5.4), (5.25, 6.8), (5.35, 7.0), (5.05, 7.05), (4.72, 5.4), (4.8, 3.2), (3.0, 1.0), (0, 0.9)]), china(), fold=fold)
    sauce = Nodes("gravy").set(Base_Color=(0.16, 0.062, 0.016), Roughness=0.5, Specular_IOR_Level=0.16, Subsurface_Weight=0.35, Subsurface_Radius=(1, 0.35, 0.1), Subsurface_Scale=0.8)
    sauce.bump(sauce.spots(0.35, 3), 0.55, 0.6)
    lathe("gravy", [(4.62, 5.75), (4.4, 5.68), (3.5, 5.62), (0, 5.62)], sauce.mat, fold=fold)
    rod("handle", [(-6.7, 0, 6.5), (-8.2, 0, 7.6), (-9.8, 0, 7.3), (-10.4, 0, 5.8), (-9.6, 0, 3.9), (-7.2, 0, 2.6)], [0.5, 0.52, 0.5, 0.48, 0.45, 0.5], china(), 16)


def pie(prints):
    ripple = lambda a, z: (1 + 0.018 * math.cos(a * 34) * min(1, z / 2),) * 2                   # noqa: E731
    lathe("dish", rounded([(9.6, 0), (10, 0), (12.4, 3.2), (13.5, 3.6), (13.6, 3.8), (13.3, 3.85), (12.1, 3.5), (9.8, 0.9), (0, 0.8)]), china(tint=(0.62, 0.20, 0.13)), n=476, fold=ripple)
    jam = Nodes("cherry").set(Base_Color=(0.26, 0.009, 0.014), Roughness=0.16, Subsurface_Weight=0.4, Subsurface_Radius=(1, 0.08, 0.05), Subsurface_Scale=0.6, Coat_Weight=0.5, Coat_Roughness=0.08)
    jam.bump(jam.spots(1.1, 4), 0.8, 0.5)
    lathe("jam", [(11.8, 3.0), (6, 3.05), (0, 3.1)], jam.mat)
    rnd = random.Random(2)
    for k, (x, y, z, r) in enumerate(heap(210, 0.9, 2.6, (10.9, 10.9), 21, 20)):
        o = lump("cherry", (r, r, r * 0.9), 0.05, 1.0, jam.mat, k, 3)
        o.matrix_world = Matrix.Translation((x, y, min(z, 3.7)))
    m = Nodes("pastry").set(Roughness=0.42, Subsurface_Weight=0.2, Subsurface_Radius=(1, 0.55, 0.25), Subsurface_Scale=0.35, Coat_Weight=0.3, Coat_Roughness=0.25)
    v, fine = m.spots(0.5, 6, 0.65), m.spots(6, 6, 0.7)
    m.set(Base_Color=m.steps(m.add("Math", {0: v, 1: m.add("Math", {0: fine, 1: 0.35}, operation="MULTIPLY").outputs[0]}, operation="ADD").outputs[0], [(0.45, (0.80, 0.52, 0.22)), (0.65, (0.70, 0.37, 0.11)), (0.85, (0.42, 0.17, 0.04))]))
    m.bump(fine, 0.4, 0.12)
    wide, gap = 1.75, 3.15
    for way in (0, 1):
        for i in range(-3, 4):
            c = i * gap + (0.25 if way else -0.2)
            half = math.sqrt(max(0, 12.0 ** 2 - c * c))
            if half < 3:
                continue
            n, verts, faces = 80, [], []
            for j in range(n + 1):
                s = -half + 2 * half * j / n
                weave = math.cos(math.pi * (s - (0.25 if not way else -0.2)) / gap) * (1 if (i + way) % 2 else -1)
                z = 4.0 + 0.36 * weave - 0.5 * (abs(s) / 12.0) ** 8
                for q in range(9):
                    e = (q / 8 - 0.5) * wide * (1 + 0.05 * noise.noise(Vector((s * 0.7, i, way))))
                    top = z + 0.34 * math.sqrt(max(0, 1 - (2 * abs(q / 8 - 0.5)) ** 3)) + 0.05 * noise.noise(Vector((s, e, i * 3 + way)))
                    verts.append((s, c + e, top) if way else (c + e, s, top))
            faces = [(j * 9 + q, j * 9 + q + 1, (j + 1) * 9 + q + 1, (j + 1) * 9 + q) for j in range(n) for q in range(8)]
            shape("strip", verts, faces, m.mat)
    crimp = lambda a, z: (1 + 0.022 * math.cos(a * 38),) * 2                                    # noqa: E731
    lathe("crust", rounded([(11.3, 3.4), (11.5, 4.3), (12.3, 4.75), (13.1, 4.3), (13.3, 3.7)]), m.mat, n=456, fold=crimp)


def glass(prints):
    m = Nodes("glass").set(Base_Color=(1, 1, 1), Roughness=0.0, Transmission_Weight=1.0, IOR=1.5).mat
    w = Nodes("water").set(Base_Color=(0.97, 1, 1), Roughness=0.0, Transmission_Weight=1.0, IOR=1.33).mat
    lathe("glass", rounded([(0, 0), (2.9, 0), (3.1, 0.15), (3.35, 4), (3.75, 9.3), (3.8, 9.45), (3.68, 9.5), (3.52, 9.2), (3.1, 4), (2.8, 1.1), (0, 0.9)], 5), m, n=180)
    lathe("water", rounded([(0, 0.91), (2.79, 1.12), (3.085, 4), (3.32, 6.6), (3.2, 6.45), (2.9, 6.4), (0, 6.4)], 5), w, n=180)


def tap(prints):
    spoon((0, -9.5, 0.6), 0.0, 0.92)


THINGS = {                      # name: (what lays it, wide, high in cm, pixels per cm, glass)
    "setting": (setting, 58, 44, 15, False),
    "talking": (talking, 50, 50, 17, False),
    "potatoes": (potatoes, 50, 40, 15, False),
    "bread": (bread, 52, 46, 15, False),
    "gravy": (gravy, 44, 34, 15, False),
    "beans": (beans, 42, 42, 15, False),
    "pie": (pie, 44, 44, 15, False),
    "glass": (glass, 34, 34, 18, True),
    "tap": (tap, 20, 30, 17, False),
    "empty": (lambda prints: None, 72, 72, 3, True),          # the bare table: how much light there is to begin with
}


# ---------------------------------------------------------------- the photographer

def studio(wide, high, px, spp, threads):
    s = bpy.context.scene
    s.render.engine, s.cycles.device = "CYCLES", "CPU"
    s.render.threads_mode, s.render.threads = "FIXED", threads
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = round(wide * px), round(high * px), 100
    s.render.film_transparent = True
    c = s.cycles
    c.samples, c.use_adaptive_sampling, c.adaptive_threshold, c.use_denoising = spp, True, 0.012, False
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces, c.transparent_max_bounces = 10, 3, 4, 10, 10
    c.caustics_refractive = c.caustics_reflective = True
    c.blur_glossy, c.sample_clamp_indirect, c.pixel_filter_type, c.filter_width = 0.3, 6.0, "BLACKMAN_HARRIS", 1.5
    s.view_settings.view_transform = "Raw"
    cam = bpy.data.cameras.new("eye")
    cam.type, cam.ortho_scale, cam.clip_end = "ORTHO", max(wide, high), 500
    eye = bpy.data.objects.new("eye", cam)
    eye.location = (0, 0, 120)
    s.collection.objects.link(eye)
    s.camera = eye
    w = bpy.data.worlds.new("room")
    s.world = w
    w.use_nodes = True
    layer = s.view_layers[0]
    layer.cycles.denoising_store_passes = True
    s.render.image_settings.media_type = "MULTI_LAYER_IMAGE"
    s.render.image_settings.file_format = "OPEN_EXR_MULTILAYER"
    s.render.image_settings.color_depth = "16"


def lamp(at):
    """A pendant lamp: a wide disc of milk glass, a little brighter in the middle where the bulb is."""
    for o in [o for o in bpy.context.scene.objects if o.type == "LIGHT"]:
        bpy.data.objects.remove(o)
    if at is None:
        return
    for size, power, z in ((16, 9000, LAMP_HIGH - 1), (42, 62000, LAMP_HIGH)):
        d = bpy.data.lights.new("lamp", "AREA")
        d.shape, d.size, d.energy, d.color = "DISK", size, power, (1, 1, 1)
        o = bpy.data.objects.new("lamp", d)
        o.location = (at[0], at[1], z)
        bpy.context.scene.collection.objects.link(o)


def room(strength):
    b = bpy.context.scene.world.node_tree.nodes["Background"]
    b.inputs[0].default_value, b.inputs[1].default_value = (1, 1, 1, 1), strength


def ground(kind):
    old = bpy.data.objects.get("ground")
    if old:
        bpy.data.objects.remove(old)
    m = Nodes("ground").set(Base_Color=(0.05, 0.07, 0.17) if kind == "catch" else (0, 0, 0) if kind == "black" else (0.8, 0.8, 0.8), Roughness=1.0, Specular_IOR_Level=0.0)
    o = shape("ground", [(-200, -200, 0), (200, -200, 0), (200, 200, 0), (-200, 200, 0)], [(0, 1, 2, 3)], m.mat, False)
    o.name = "ground"
    o.is_shadow_catcher = kind == "catch"


def shoot(file):
    import OpenEXR
    bpy.context.scene.render.filepath = file
    quiet = os.dup(1), os.dup(2)
    null = os.open(os.devnull, os.O_WRONLY)
    os.dup2(null, 1), os.dup2(null, 2)
    try:
        bpy.ops.render.render(write_still=True)
    finally:
        os.dup2(quiet[0], 1), os.dup2(quiet[1], 2)
        os.close(null)
    out = {}
    with OpenEXR.File(file, separate_channels=True) as f:
        for part in f.parts:
            for k, c in part.channels.items():
                out[k.split(".", 1)[1] if k.count(".") == 2 else k] = np.array(c.pixels, np.float32)
    os.remove(file)
    return out


def main():
    a = argparse.ArgumentParser()
    a.add_argument("out", type=pathlib.Path)
    a.add_argument("names", nargs="*")
    a.add_argument("--spp", type=int, default=160)
    a.add_argument("--threads", type=int, default=3)
    a.add_argument("--small", type=float, default=1.0)
    a.add_argument("--only", default="")
    o = a.parse_args()
    sys.path.insert(0, str(HERE))
    from clean import Cleaner
    clean = Cleaner()
    for name in o.names or THINGS:
        lay, wide, high, px, clear = THINGS[name]
        bpy.ops.wm.read_factory_settings(use_empty=True)
        studio(wide, high, px * o.small, o.spp * (3 if clear else 1), o.threads)
        if clear:                                                          # light goes in and out of glass and water many times
            c = bpy.context.scene.cycles
            c.max_bounces = c.transmission_bounces = 28
            c.sample_clamp_indirect = 0
        lay(o.out)
        for state in [*LAMPS, "dusk"]:
            if o.only and state not in o.only.split(","):
                continue
            lamp(LAMPS.get(state))
            room(1.0 if state == "dusk" else 0.24)
            done = {}
            for kind in ("black", "white") if clear else ("catch",):
                ground(kind)
                p = shoot(f"{o.out}/{name}-{state}-{kind}.exr")
                rgb = np.stack([p[f"Combined.{k}"] for k in "RGB"], -1)
                helps = dict(albedo=np.stack([p[f"Denoising Albedo.{k}"] for k in "RGB"], -1), normal=np.stack([p[f"Denoising Normal.{k}"] for k in "XYZ"], -1))
                done[kind] = clean(rgb, **helps)
                if kind == "catch":
                    done["alpha"] = clean(np.repeat(p["Combined.A"][..., None], 3, -1), **helps)[..., 0]
            np.savez(f"{o.out}/{name}-{state}.npz", **{k: v.astype(np.float16) for k, v in done.items()})
            print(name, state, {k: v.shape[:2] for k, v in done.items()}, flush=True)


if __name__ == "__main__":
    main()
