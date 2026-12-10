#!/usr/bin/env python3
"""
Bake crisp 512x512 and 1024x1024 stylized WebP surface textures for Snow Day.
Outputs under d:/snow-day/snow-day/assets/textures/:
  - snow_detail.webp  (512x512 RGB: R=wind dunes slope, G=powder micro-facets, B=hollow AO)
  - wood_micro.webp   (512x512 RGB: R/G=tangent slope XY, B=plank groove AO + grain variation)
  - stone_micro.webp  (512x512 RGB: R/G=tangent slope XY, B=mortar AO + mica highlight)
  - fabric_micro.webp (512x512 RGB: R/G=tangent slope XY, B=cable-knit wool depth/sheen)
  - foliage_micro.webp(512x512 RGB: R/G=tangent slope XY, B=pine needle cluster depth)
  - plaza_cobble.webp (1024x1024 RGBA: concentric painted alpine flagstone plaza with bevels, AO, frost)
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT_DIR = Path(__file__).resolve().parent.parent / "assets" / "textures"


def periodic_value_noise(n: int, px: int, py: int, seed: int) -> np.ndarray:
    """Smooth quintic periodic value noise tile of resolution n x n with lattice (px, py)."""
    rng = np.random.default_rng(seed)
    grid = rng.uniform(-1.0, 1.0, (py, px)).astype(np.float32)

    u = (np.arange(n, dtype=np.float32) / n) * px
    v = (np.arange(n, dtype=np.float32) / n) * py
    x0 = np.floor(u).astype(np.int32)
    y0 = np.floor(v).astype(np.int32)
    tx = u - x0
    ty = v - y0
    sx = tx * tx * tx * (tx * (tx * 6.0 - 15.0) + 10.0)
    sy = ty * ty * ty * (ty * (ty * 6.0 - 15.0) + 10.0)

    x0m = x0 % px
    x1m = (x0 + 1) % px
    y0m = y0 % py
    y1m = (y0 + 1) % py

    a = grid[np.ix_(y0m, x0m)]
    b = grid[np.ix_(y0m, x1m)]
    c = grid[np.ix_(y1m, x0m)]
    d = grid[np.ix_(y1m, x1m)]

    ab = a + (b - a) * sx[None, :]
    cd = c + (d - c) * sx[None, :]
    return ab + (cd - ab) * sy[:, None]


def periodic_sample(arr: np.ndarray, u: np.ndarray, v: np.ndarray) -> np.ndarray:
    """Bilinear periodic sample of arr at normalized coordinates u, v in [0, 1)."""
    h, w = arr.shape
    fx = (u % 1.0) * w
    fy = (v % 1.0) * h
    x0 = np.floor(fx).astype(np.int32) % w
    y0 = np.floor(fy).astype(np.int32) % h
    x1 = (x0 + 1) % w
    y1 = (y0 + 1) % h
    tx = fx - np.floor(fx)
    ty = fy - np.floor(fy)
    a = arr[y0, x0]
    b = arr[y0, x1]
    c = arr[y1, x0]
    d = arr[y1, x1]
    return (a + (b - a) * tx) * (1.0 - ty) + (c + (d - c) * tx) * ty


def height_to_normal_rgb(H: np.ndarray, rough: np.ndarray, strength: float = 165.0) -> Image.Image:
    """Encode periodic height gradients in R, G (centered at 128) and roughness/AO modulation in B."""
    dx = np.roll(H, -1, axis=1) - np.roll(H, 1, axis=1)
    dy = np.roll(H, -1, axis=0) - np.roll(H, 1, axis=0)
    r = np.clip(128.0 + dx * strength, 0, 255).astype(np.uint8)
    g = np.clip(128.0 + dy * strength, 0, 255).astype(np.uint8)
    b = np.clip(128.0 + rough * 112.0, 0, 255).astype(np.uint8)
    return Image.fromarray(np.stack([r, g, b], axis=-1), mode="RGB")


def bake_snow_detail(N: int = 512) -> Image.Image:
    y, x = np.mgrid[0:N, 0:N].astype(np.float32) / N
    wx = periodic_value_noise(N, 3, 3, 11)
    wy = periodic_value_noise(N, 3, 3, 23)
    du = x + wx * 0.07 + wy * 0.025
    dv = y + wy * 0.06 - wx * 0.025

    n_a1 = periodic_value_noise(N, 2, 5, 31)
    n_a2 = periodic_value_noise(N, 4, 9, 47)
    sastrugi = (
        0.60 * periodic_sample(n_a1, du, dv)
        + 0.28 * periodic_sample(n_a2, du, dv)
        + 0.16 * np.sin((du * 2.0 + dv * 3.0) * 2.0 * np.pi)
    )
    powder = (
        0.46 * periodic_value_noise(N, 18, 18, 73)
        + 0.34 * periodic_value_noise(N, 36, 36, 89)
        + 0.20 * periodic_value_noise(N, 72, 72, 103)
    )
    rng = np.random.default_rng(131)
    powder += rng.uniform(-0.08, 0.08, (N, N)).astype(np.float32)

    sh_a = (np.roll(sastrugi, -1, axis=1) - np.roll(sastrugi, 1, axis=1)) * 0.85 + (
        np.roll(sastrugi, -1, axis=0) - np.roll(sastrugi, 1, axis=0)
    ) * 0.45
    sh_a = sh_a * 3.4 + sastrugi * 0.22

    sh_b = (np.roll(powder, -1, axis=1) - np.roll(powder, 1, axis=1)) * 0.85 + (
        np.roll(powder, -1, axis=0) - np.roll(powder, 1, axis=0)
    ) * 0.45
    sh_b = sh_b * 0.82 + powder * 0.44

    r = np.clip(128.0 + sh_a * 124.0, 22, 242).astype(np.uint8)
    g = np.clip(128.0 + sh_b * 124.0, 4, 255).astype(np.uint8)
    b = np.clip(128.0 + sastrugi * 48.0, 32, 232).astype(np.uint8)
    return Image.fromarray(np.stack([r, g, b], axis=-1), mode="RGB")


def bake_wood_micro(N: int = 512) -> Image.Image:
    y, x = np.mgrid[0:N, 0:N].astype(np.float32) / N
    warp = periodic_value_noise(N, 4, 8, 17) * 0.09 + periodic_value_noise(N, 8, 16, 19) * 0.03
    # 4 vertical alpine cedar planks with per-plank phase offset & beveled grooves
    plank_idx = np.floor(x * 4.0)
    plank_f = (x * 4.0) % 1.0
    rng = np.random.default_rng(503)
    plank_phase = np.array([0.0, 0.37, 0.71, 0.19], dtype=np.float32)[plank_idx.astype(np.int32) % 4]

    rings = np.sin(((x * 13.0 + plank_phase) + warp * 5.2) * 2.0 * np.pi)
    knots = np.exp(-(((x - 0.37) ** 2) * 220.0 + ((y - 0.62) ** 2) * 95.0)) * 0.85
    knots += np.exp(-(((x - 0.82) ** 2) * 240.0 + ((y - 0.24) ** 2) * 110.0)) * 0.75
    fine_fiber = periodic_value_noise(N, 64, 12, 41) * 0.32 + periodic_value_noise(N, 128, 24, 59) * 0.18

    # Beveled plank seam
    edge_dist = np.minimum(plank_f, 1.0 - plank_f)
    bevel = np.clip(edge_dist / 0.055, 0.0, 1.0)
    groove = -(1.0 - bevel) * 0.75

    H = rings * 0.36 + fine_fiber * 0.35 + knots * 0.45 + groove
    rough = rings * 0.32 + fine_fiber * 0.4 + (bevel - 0.75) * 0.5 + periodic_value_noise(N, 8, 4, 53) * 0.25
    return height_to_normal_rgb(H, rough, strength=195.0)


def bake_stone_micro(N: int = 512) -> Image.Image:
    y, x = np.mgrid[0:N, 0:N].astype(np.float32) / N
    rng = np.random.default_rng(701)
    # Periodic Worley/Voronoi river stones (4x4 lattice tiled with 3x3 wrap)
    gx, gy = 5, 5
    pts = []
    tones = []
    for iy in range(gy):
        for ix in range(gx):
            px = (ix + 0.18 + rng.uniform(0.0, 0.64)) / gx
            py = (iy + 0.18 + rng.uniform(0.0, 0.64)) / gy
            pts.append((px, py))
            tones.append(rng.uniform(-0.55, 0.55))

    d1 = np.full((N, N), 1e9, dtype=np.float32)
    d2 = np.full((N, N), 1e9, dtype=np.float32)
    cell_tone = np.zeros((N, N), dtype=np.float32)

    for idx, (px, py) in enumerate(pts):
        # Shortest toroidal distance
        dx = np.abs(x - px)
        dx = np.minimum(dx, 1.0 - dx)
        dy = np.abs(y - py)
        dy = np.minimum(dy, 1.0 - dy)
        dist = np.sqrt(dx * dx + dy * dy) * gx
        closer1 = dist < d1
        d2 = np.where(closer1, d1, np.minimum(d2, dist))
        d1 = np.where(closer1, dist, d1)
        cell_tone = np.where(closer1, tones[idx], cell_tone)

    edge = d2 - d1  # 0 at mortar border, ~0.45 at stone center
    pillow = np.tanh(edge * 4.5) * 0.85
    chip = periodic_value_noise(N, 16, 16, 113) * 0.26 + periodic_value_noise(N, 48, 48, 127) * 0.16
    mica = (periodic_value_noise(N, 64, 64, 149) > 0.58).astype(np.float32) * 0.35

    H = pillow * 0.85 + chip * 0.28
    rough = (np.clip(edge * 2.8, 0.0, 1.0) - 0.55) * 0.72 + cell_tone * 0.32 + mica
    return height_to_normal_rgb(H, rough, strength=210.0)


def bake_fabric_micro(N: int = 512) -> Image.Image:
    y, x = np.mgrid[0:N, 0:N].astype(np.float32) / N
    # Cozy braided winter cable-knit + soft wool fuzz
    cols = 16.0
    rows = 24.0
    u_c = (x * cols) % 1.0
    rib = np.cos((u_c - 0.5) * np.pi)
    braid_a = np.sin(((u_c - 0.5) * 1.4 + y * rows * 0.5) * 2.0 * np.pi)
    braid_b = np.sin((-(u_c - 0.5) * 1.4 + y * rows * 0.5) * 2.0 * np.pi)
    knit = np.maximum(braid_a, braid_b) * np.clip(rib, 0.0, 1.0)
    twill = np.sin(x * 32.0 * np.pi) * np.sin(y * 32.0 * np.pi) * 0.32
    fuzz = periodic_value_noise(N, 32, 32, 71) * 0.24 + periodic_value_noise(N, 64, 64, 83) * 0.14
    H = knit * 0.55 + twill * 0.4 + fuzz
    rough = knit * 0.45 + fuzz * 0.5
    return height_to_normal_rgb(H, rough, strength=175.0)


def bake_foliage_micro(N: int = 512) -> Image.Image:
    y, x = np.mgrid[0:N, 0:N].astype(np.float32) / N
    # Layered pine needle herringbone clusters
    n1 = np.sin((x * 16.0 + np.abs((y * 8.0) % 1.0 - 0.5) * 4.0) * 2.0 * np.pi) * 0.35
    n2 = np.sin((x * 22.0 - y * 14.0) * 2.0 * np.pi) * 0.24
    tuft = periodic_value_noise(N, 16, 16, 191) * 0.42 + periodic_value_noise(N, 48, 48, 211) * 0.26
    H = (n1 + n2 + tuft) * 0.62
    rough = tuft * 0.78 + n1 * 0.22
    return height_to_normal_rgb(H, rough, strength=180.0)


def bake_plaza_cobble(N: int = 1024) -> Image.Image:
    """Storybook painted 1024x1024 RGBA concentric flagstone plaza with bevel highlights, mortar AO & frost."""
    img = Image.new("RGBA", (N, N), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img, "RGBA")
    cx, cy = N * 0.5, N * 0.5
    rng = np.random.default_rng(2026)

    # Soft outer snow-blended mortar radial base
    y, x = np.mgrid[0:N, 0:N].astype(np.float32)
    r_px = np.sqrt((x - cx) ** 2 + (y - cy) ** 2) / (N * 0.5)
    base_rgba = np.zeros((N, N, 4), dtype=np.uint8)
    mortar_col = np.array([72, 84, 108], dtype=np.float32)
    # Feather between r=0.87..0.97 into alpha 0
    alpha = np.clip(1.0 - (r_px - 0.85) / 0.12, 0.0, 1.0)
    alpha = alpha * alpha * (3.0 - 2.0 * alpha)
    # Subtle grain on mortar
    grain = (periodic_value_noise(N, 48, 48, 911) * 10.0)
    for ch in range(3):
        base_rgba[:, :, ch] = np.clip(mortar_col[ch] + grain, 0, 255).astype(np.uint8)
    base_rgba[:, :, 3] = np.clip(alpha * 250.0, 0, 255).astype(np.uint8)
    img = Image.fromarray(base_rgba, mode="RGBA")
    draw = ImageDraw.Draw(img, "RGBA")

    stones = [
        (166, 178, 198),
        (182, 188, 200),
        (152, 166, 190),
        (194, 190, 184),
        (144, 158, 182),
        (196, 202, 214),
    ]

    # Center medallion stone rosette
    center_r = N * 0.072
    draw.ellipse((cx - center_r, cy - center_r, cx + center_r, cy + center_r), fill=(196, 204, 218, 255), outline=(42, 54, 78, 220), width=4)
    draw.ellipse((cx - center_r * 0.65, cy - center_r * 0.65, cx + center_r * 0.65, cy + center_r * 0.65), fill=(168, 180, 200, 255), outline=(235, 244, 255, 110), width=3)

    ring_start = int(N * 0.082)
    ring_step = int(N * 0.038)
    max_r = int(N * 0.435)

    for ri, rad in enumerate(range(ring_start, max_r, ring_step)):
        r_in = rad + 3.2
        r_out = rad + ring_step - 3.2
        circ = 2.0 * np.pi * (rad + ring_step * 0.5)
        count = max(14, int(round(circ / (N * 0.038))))
        off = (ri % 2) * (np.pi / count)
        # Fade outermost cobbles gently toward snow rim
        edge_fade = 1.0 - max(0.0, (rad - N * 0.36) / (N * 0.085))
        edge_alpha = int(np.clip(edge_fade, 0.18, 1.0) * 255)

        for i in range(count):
            a0 = off + (i / count) * 2.0 * np.pi + 0.015
            a1 = off + ((i + 1) / count) * 2.0 * np.pi - 0.015
            col = stones[int(rng.integers(0, len(stones)))]
            # Polygon vertices for rounded arc cobble
            steps = 5
            pts_out = [(cx + np.cos(a0 + (a1 - a0) * k / steps) * r_out, cy + np.sin(a0 + (a1 - a0) * k / steps) * r_out) for k in range(steps + 1)]
            pts_in = [(cx + np.cos(a0 + (a1 - a0) * k / steps) * r_in, cy + np.sin(a0 + (a1 - a0) * k / steps) * r_in) for k in range(steps, -1, -1)]
            poly = pts_out + pts_in

            # Soft dark AO drop under stone
            draw.polygon([(px + 1.8, py + 2.2) for px, py in poly], fill=(32, 42, 64, int(edge_alpha * 0.42)))
            draw.polygon(poly, fill=(col[0], col[1], col[2], edge_alpha))
            # Crisp upper-left sun bevel highlight
            draw.line(pts_out, fill=(238, 246, 255, int(edge_alpha * 0.36)), width=2)
            # Subtle inner frost pocket in mortar joints
            if rng.random() > 0.56:
                am = 0.5 * (a0 + a1)
                fx = cx + np.cos(am) * (r_in - 2.0)
                fy = cy + np.sin(am) * (r_in - 2.0)
                draw.ellipse((fx - 7, fy - 4, fx + 7, fy + 4), fill=(238, 247, 255, int(edge_alpha * 0.32)))

    return img


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    jobs = [
        ("snow_detail.webp", bake_snow_detail(512), 90),
        ("wood_micro.webp", bake_wood_micro(512), 90),
        ("stone_micro.webp", bake_stone_micro(512), 90),
        ("fabric_micro.webp", bake_fabric_micro(512), 90),
        ("foliage_micro.webp", bake_foliage_micro(512), 90),
        ("plaza_cobble.webp", bake_plaza_cobble(1024), 92),
    ]
    for name, img, qual in jobs:
        out = OUT_DIR / name
        img.save(out, format="WEBP", quality=qual, method=6)
        print(f"Wrote {name:20s} {img.size[0]}x{img.size[1]} {img.mode:4s} {out.stat().st_size / 1024:6.1f} KB")


if __name__ == "__main__":
    main()
