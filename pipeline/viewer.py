"""Assets for the web review map in app/: imagery overlays, image chips, small JSON files."""
import json
import math

import numpy as np
from PIL import Image, ImageDraw

from . import config as C
from . import geo


def true_colour(refl):
    rgb = refl[..., [2, 1, 0]]
    rgb = np.clip(np.nan_to_num(rgb) / 0.30, 0, 1) ** (1 / 1.5)
    return (rgb * 255).astype("uint8")


def _merc_y(lat):
    return np.log(np.tan(np.pi / 4 + np.radians(lat) / 2))


def _merc_lat(y):
    return np.degrees(2 * np.arctan(np.exp(y)) - np.pi / 2)


def overlay_bounds(shape):
    g = geo.Grid(C.GRID_X0, C.GRID_Y0, C.RES, shape)
    xs = [g.x0, g.x0 + shape[1] * C.RES]
    ys = [g.y0 - shape[0] * C.RES, g.y0]
    X, Y = np.meshgrid(xs, ys)
    lon, lat = geo.utm42n_to_lonlat(X.ravel(), Y.ravel())
    return float(lon.min()), float(lat.min()), float(lon.max()), float(lat.max())


def reproject_to_mercator(img, shape):
    """Nearest-neighbour warp of a UTM-grid image to a Web Mercator grid (for Leaflet)."""
    west, south, east, north = overlay_bounds(shape)
    H, W = shape
    out_w, out_h = W, H
    lon = np.linspace(west, east, out_w, endpoint=False) + (east - west) / out_w / 2
    my = np.linspace(_merc_y(north), _merc_y(south), out_h, endpoint=False) + (_merc_y(south) - _merc_y(north)) / out_h / 2
    lat = _merc_lat(my)
    LON, LAT = np.meshgrid(lon, lat)
    x, y = geo.lonlat_to_utm42n(LON, LAT)
    col = np.floor((x - C.GRID_X0) / C.RES).astype(int)
    row = np.floor((C.GRID_Y0 - y) / C.RES).astype(int)
    ok = (row >= 0) & (row < H) & (col >= 0) & (col < W)
    out = np.zeros((out_h, out_w) + img.shape[2:], img.dtype)
    out[ok] = img[row[ok], col[ok]]
    return out, (west, south, east, north)


def write_overlays(refl1, refl2, out_dir):
    out_dir.mkdir(parents=True, exist_ok=True)
    bounds = None
    for name, refl in (("s2_2023-08-17.jpg", refl1), ("s2_2025-08-16.jpg", refl2)):
        warped, bounds = reproject_to_mercator(true_colour(refl), refl.shape[:2])
        Image.fromarray(warped).save(out_dir / name, quality=82, optimize=True)
    return bounds


def _thin_edge(mask):
    """Boundary pixels of a boolean mask (inner edge, 1 px)."""
    m = np.pad(mask, 1)
    inner = m[2:, 1:-1] & m[:-2, 1:-1] & m[1:-1, 2:] & m[1:-1, :-2]
    return mask & ~inner


def write_chips(refl1, refl2, lab, queue, site_index, out_dir, n, out_px=480):
    """Before/after crops for the top-n sites.

    Each PNG is [image | image with site outline] side by side. The crop keeps at
    least ~500 m of surroundings so roads and settlements stay recognisable; the
    10 m pixels are enlarged with Lanczos smoothing and the outline is drawn as a
    thin line at the enlarged resolution. Returns {site_id: [lon, lat, extent_m]}
    (square chip centre and side), used to align high-resolution context imagery."""
    out_dir.mkdir(parents=True, exist_ok=True)
    t1, t2 = true_colour(refl1), true_colour(refl2)
    H, W = lab.shape
    info = {}
    for q in queue[:n]:
        i = site_index[q["site_id"]]
        sl = q["_slice"]
        r0, r1, c0, c1 = sl[0].start, sl[0].stop, sl[1].start, sl[1].stop
        size = max(r1 - r0, c1 - c0, 30) + 20          # >= 50 px = 500 m square
        size = min(size, min(H, W))
        rc, cc = (r0 + r1) // 2, (c0 + c1) // 2
        R0 = int(np.clip(rc - size // 2, 0, H - size))
        C0 = int(np.clip(cc - size // 2, 0, W - size))
        m = lab[R0:R0 + size, C0:C0 + size] == i
        scale = max(1, int(math.ceil(out_px / size)))
        big_mask = np.kron(m, np.ones((scale, scale), bool))
        edge = _thin_edge(big_mask)
        edge = edge | np.roll(edge, 1, 0) | np.roll(edge, 1, 1)   # 2 px line
        for tag, img in (("2023", t1), ("2025", t2)):
            crop = Image.fromarray(img[R0:R0 + size, C0:C0 + size]).resize((size * scale, size * scale), Image.LANCZOS)
            plain = np.asarray(crop)
            outline = plain.copy()
            outline[edge] = [255, 0, 200]
            Image.fromarray(np.concatenate([plain, outline], axis=1)).save(out_dir / f"{q['site_id']}_{tag}.jpg", quality=85, optimize=True)
        x = C.GRID_X0 + (C0 + size / 2) * C.RES
        y = C.GRID_Y0 - (R0 + size / 2) * C.RES
        lon, lat = geo.utm42n_to_lonlat(x, y)
        info[q["site_id"]] = [round(float(lon), 6), round(float(lat), 6), size * C.RES]
    return info


def contact_sheet(refl1, refl2, rows, lab, g, path, title_key):
    """One tile per point: 2023 | 2025 with the point marked; caption with category."""
    t1, t2 = true_colour(refl1), true_colour(refl2)
    tiles = []
    half = 25
    for r in rows:
        rr, cc = g.rowcol(r["x"], r["y"])
        pair = []
        for img in (t1, t2):
            pad = np.pad(img, ((half, half), (half, half), (0, 0)))
            crop = pad[rr:rr + 2 * half + 1, cc:cc + 2 * half + 1].copy()
            m = np.pad(lab, half)[rr:rr + 2 * half + 1, cc:cc + 2 * half + 1] > 0
            e = m & ~(np.pad(m, 1)[2:, 1:-1] & np.pad(m, 1)[:-2, 1:-1] & np.pad(m, 1)[1:-1, 2:] & np.pad(m, 1)[1:-1, :-2])
            crop[e] = [255, 0, 200]
            crop[half, half - 3:half + 4] = [255, 40, 40]
            crop[half - 3:half + 4, half] = [255, 40, 40]
            pair.append(crop)
        tile = Image.fromarray(np.concatenate([pair[0], np.full((2 * half + 1, 2, 3), 255, "uint8"), pair[1]], 1))
        tile = tile.resize((tile.width * 3, tile.height * 3), Image.NEAREST)
        canvas = Image.new("RGB", (tile.width, tile.height + 30), "white")
        canvas.paste(tile, (0, 30))
        d = ImageDraw.Draw(canvas)
        d.text((4, 2), f"{r['point_id']}  ref={r[title_key]}", fill="black")
        d.text((4, 15), f"{r['category']}  {r.get('site_id', '')}", fill="black")
        tiles.append(canvas)
    cols = 4
    w, h = tiles[0].size
    sheet = Image.new("RGB", (cols * w + (cols - 1) * 6, math.ceil(len(tiles) / cols) * (h + 6)), "white")
    for k, t in enumerate(tiles):
        sheet.paste(t, ((k % cols) * (w + 6), (k // cols) * (h + 6)))
    sheet.save(path, optimize=True)


def write_json(path, obj):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, separators=(",", ":"), ensure_ascii=False)


def overview_figure(refl1, refl2, lab, rank_of_label, path):
    """docs figure: 2023 | 2025 with candidate sites (top 20 red, top 100 orange, rest magenta)."""
    t1, t2 = true_colour(refl1), true_colour(refl2).copy()
    m = lab > 0
    edge = m & ~(np.pad(m, 1)[2:, 1:-1] & np.pad(m, 1)[:-2, 1:-1] & np.pad(m, 1)[1:-1, 2:] & np.pad(m, 1)[1:-1, :-2])
    rk = rank_of_label[lab]
    t2[m] = (0.55 * t2[m] + 0.45 * np.array([255, 0, 200])).astype("uint8")
    t2[edge & (rk <= 100)] = [255, 160, 0]
    t2[edge & (rk <= 20)] = [255, 30, 30]
    H, W = lab.shape
    im = Image.fromarray(np.concatenate([t1, np.full((H, 20, 3), 255, "uint8"), t2], 1))
    im = im.resize((im.width // 2, im.height // 2), Image.LANCZOS)
    d = ImageDraw.Draw(im)
    d.text((10, 10), f"Sentinel-2 {C.PERIOD_1}", fill="white")
    d.text((W // 2 + 20, 10), f"Sentinel-2 {C.PERIOD_2} + candidate sites (red: rank 1-20, orange: 21-100)", fill="white")
    im.save(path, quality=85, optimize=True)
