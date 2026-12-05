"""Small, dependency-light geospatial helpers (numpy only).

Used so the pipeline runs on any laptop without GDAL: GeoPackage read/write
(OGC GeoPackage 1.2 binary geometry + WKB), UTM zone 42N <-> WGS 84
(Kruger series, sub-millimetre accuracy), polygon rasterisation and exact
pixel-edge vectorisation of raster regions.
"""
import math
import sqlite3
import struct

import numpy as np

# --------------------------------------------------------------------------- WKB
def _rd_wkb(b, o=0):
    end = '<' if b[o] == 1 else '>'
    gt, = struct.unpack_from(end + 'I', b, o + 1)
    gt %= 1000
    o += 5
    if gt == 1:
        x, y = struct.unpack_from(end + 'dd', b, o)
        return ('Point', (x, y)), o + 16

    def ring(o):
        n, = struct.unpack_from(end + 'I', b, o); o += 4
        pts = np.frombuffer(b, dtype=end + 'f8', count=2 * n, offset=o).reshape(n, 2)
        return pts.copy(), o + 16 * n
    if gt == 2:
        r, o = ring(o); return ('LineString', r), o
    if gt == 3:
        n, = struct.unpack_from(end + 'I', b, o); o += 4
        rings = []
        for _ in range(n):
            r, o = ring(o); rings.append(r)
        return ('Polygon', rings), o
    if gt in (4, 5, 6):
        n, = struct.unpack_from(end + 'I', b, o); o += 4
        parts = []
        for _ in range(n):
            g, o = _rd_wkb(b, o); parts.append(g[1])
        return ({4: 'MultiPoint', 5: 'MultiLineString', 6: 'MultiPolygon'}[gt], parts), o
    raise ValueError(f'unsupported WKB type {gt}')


def gpkg_geom_to_shape(blob):
    """Decode a GeoPackage binary geometry into (type, coords)."""
    flags = blob[3]
    env = (flags >> 1) & 7
    off = 8 + {0: 0, 1: 32, 2: 48, 3: 48, 4: 64}[env]
    return _rd_wkb(blob, off)[0]


def read_gpkg(path, table=None):
    """Return list of dicts (attributes + 'geometry') from a GeoPackage layer."""
    con = sqlite3.connect(path)
    if table is None:
        table = con.execute("select table_name from gpkg_contents where data_type='features'").fetchone()[0]
    gcol = con.execute('select column_name from gpkg_geometry_columns where table_name=?', (table,)).fetchone()[0]
    cur = con.execute(f'select * from "{table}"')
    names = [d[0] for d in cur.description]
    out = []
    for row in cur:
        rec = dict(zip(names, row))
        g = rec.pop(gcol)
        rec['geometry'] = gpkg_geom_to_shape(g) if g else None
        out.append(rec)
    con.close()
    return out


def _wkb_ring(pts):
    pts = np.asarray(pts, dtype='<f8')
    return struct.pack('<I', len(pts)) + pts.tobytes()


def wkb_multipolygon(polys):
    """polys: list of polygons, each a list of rings (Nx2 arrays, closed)."""
    out = struct.pack('<BII', 1, 6, len(polys))
    for rings in polys:
        out += struct.pack('<BII', 1, 3, len(rings))
        for r in rings:
            out += _wkb_ring(r)
    return out


def gpkg_blob(wkb, srs_id, xy):
    xy = np.asarray(xy)
    env = struct.pack('<dddd', xy[:, 0].min(), xy[:, 0].max(), xy[:, 1].min(), xy[:, 1].max())
    # magic 'GP', version 0, flags: little endian (1) + envelope type 1 (xy) << 1
    return b'GP' + bytes([0, 0b00000011]) + struct.pack('<i', srs_id) + env + wkb


UTM42N_WKT = ('PROJCS["WGS 84 / UTM zone 42N",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,'
              '298.257223563,AUTHORITY["EPSG","7030"]],AUTHORITY["EPSG","6326"]],PRIMEM["Greenwich",0,'
              'AUTHORITY["EPSG","8901"]],UNIT["degree",0.0174532925199433,AUTHORITY["EPSG","9122"]],'
              'AUTHORITY["EPSG","4326"]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],'
              'PARAMETER["central_meridian",69],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],'
              'PARAMETER["false_northing",0],UNIT["metre",1,AUTHORITY["EPSG","9001"]],AXIS["Easting",EAST],'
              'AXIS["Northing",NORTH],AUTHORITY["EPSG","32642"]]')
WGS84_WKT = ('GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563,AUTHORITY["EPSG","7030"]],'
             'AUTHORITY["EPSG","6326"]],PRIMEM["Greenwich",0,AUTHORITY["EPSG","8901"]],UNIT["degree",'
             '0.0174532925199433,AUTHORITY["EPSG","9122"]],AUTHORITY["EPSG","4326"]]')


def write_gpkg_polygons(path, table, columns, rows, srs_id=32642):
    """Write a MultiPolygon layer to a new GeoPackage.

    columns: list of (name, sqltype); rows: list of (attr_tuple, polys)."""
    import os
    if os.path.exists(path):
        os.remove(path)
    con = sqlite3.connect(path)
    con.execute('PRAGMA application_id = 1196444487')   # 'GPKG'
    con.execute('PRAGMA user_version = 10200')
    con.executescript("""
    CREATE TABLE gpkg_spatial_ref_sys (srs_name TEXT NOT NULL, srs_id INTEGER PRIMARY KEY, organization TEXT NOT NULL,
      organization_coordsys_id INTEGER NOT NULL, definition TEXT NOT NULL, description TEXT);
    CREATE TABLE gpkg_contents (table_name TEXT NOT NULL PRIMARY KEY, data_type TEXT NOT NULL, identifier TEXT UNIQUE,
      description TEXT DEFAULT '', last_change DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      min_x DOUBLE, min_y DOUBLE, max_x DOUBLE, max_y DOUBLE, srs_id INTEGER,
      CONSTRAINT fk_gc_r_srs_id FOREIGN KEY (srs_id) REFERENCES gpkg_spatial_ref_sys(srs_id));
    CREATE TABLE gpkg_geometry_columns (table_name TEXT NOT NULL, column_name TEXT NOT NULL, geometry_type_name TEXT NOT NULL,
      srs_id INTEGER NOT NULL, z TINYINT NOT NULL, m TINYINT NOT NULL,
      CONSTRAINT pk_geom_cols PRIMARY KEY (table_name, column_name),
      CONSTRAINT fk_gc_tn FOREIGN KEY (table_name) REFERENCES gpkg_contents(table_name),
      CONSTRAINT fk_gc_srs FOREIGN KEY (srs_id) REFERENCES gpkg_spatial_ref_sys (srs_id));
    """)
    con.executemany('INSERT INTO gpkg_spatial_ref_sys VALUES (?,?,?,?,?,?)', [
        ('Undefined cartesian SRS', -1, 'NONE', -1, 'undefined', None),
        ('Undefined geographic SRS', 0, 'NONE', 0, 'undefined', None),
        ('WGS 84 geodetic', 4326, 'EPSG', 4326, WGS84_WKT, None),
        ('WGS 84 / UTM zone 42N', 32642, 'EPSG', 32642, UTM42N_WKT, None)])
    coldef = ', '.join(f'"{n}" {t}' for n, t in columns)
    con.execute(f'CREATE TABLE "{table}" (fid INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, geom MULTIPOLYGON, {coldef})')
    allxy = []
    ins = f'INSERT INTO "{table}" (geom, {", ".join(chr(34)+n+chr(34) for n, _ in columns)}) VALUES (?{", ?" * len(columns)})'
    for attrs, polys in rows:
        xy = np.vstack([r for p in polys for r in p])
        allxy.append([xy[:, 0].min(), xy[:, 1].min(), xy[:, 0].max(), xy[:, 1].max()])
        con.execute(ins, (gpkg_blob(wkb_multipolygon(polys), srs_id, xy), *attrs))
    bb = np.array(allxy) if allxy else np.zeros((1, 4))
    con.execute('INSERT INTO gpkg_contents (table_name, data_type, identifier, min_x, min_y, max_x, max_y, srs_id) '
                'VALUES (?,?,?,?,?,?,?,?)', (table, 'features', table, bb[:, 0].min(), bb[:, 1].min(),
                                             bb[:, 2].max(), bb[:, 3].max(), srs_id))
    con.execute('INSERT INTO gpkg_geometry_columns VALUES (?,?,?,?,0,0)', (table, 'geom', 'MULTIPOLYGON', srs_id))
    con.commit()
    con.close()


# ------------------------------------------------------------------ UTM <-> WGS84
_A, _F = 6378137.0, 1 / 298.257223563
_N = _F / (2 - _F)
_AA = _A / (1 + _N) * (1 + _N**2 / 4 + _N**4 / 64)
_ALPHA = (_N / 2 - 2 * _N**2 / 3 + 5 * _N**3 / 16, 13 * _N**2 / 48 - 3 * _N**3 / 5, 61 * _N**3 / 240)
_BETA = (_N / 2 - 2 * _N**2 / 3 + 37 * _N**3 / 96, _N**2 / 48 + _N**3 / 15, 17 * _N**3 / 480)
_DELTA = (2 * _N - 2 * _N**2 / 3 - 2 * _N**3, 7 * _N**2 / 3 - 8 * _N**3 / 5, 56 * _N**3 / 15)
_K0, _FE, _LON0 = 0.9996, 500000.0, math.radians(69.0)   # zone 42N


def utm42n_to_lonlat(x, y):
    x = np.asarray(x, float); y = np.asarray(y, float)
    xi = y / (_K0 * _AA)
    eta = (x - _FE) / (_K0 * _AA)
    xi_p, eta_p = xi.copy(), eta.copy()
    for j, b in enumerate(_BETA, 1):
        xi_p -= b * np.sin(2 * j * xi) * np.cosh(2 * j * eta)
        eta_p -= b * np.cos(2 * j * xi) * np.sinh(2 * j * eta)
    chi = np.arcsin(np.sin(xi_p) / np.cosh(eta_p))
    lat = chi.copy()
    for j, d in enumerate(_DELTA, 1):
        lat += d * np.sin(2 * j * chi)
    lon = _LON0 + np.arctan2(np.sinh(eta_p), np.cos(xi_p))
    return np.degrees(lon), np.degrees(lat)


def lonlat_to_utm42n(lon, lat):
    lon = np.radians(np.asarray(lon, float)); lat = np.radians(np.asarray(lat, float))
    e = math.sqrt(_F * (2 - _F))
    t = np.sinh(np.arctanh(np.sin(lat)) - e * np.arctanh(e * np.sin(lat)))
    dl = lon - _LON0
    xi_p = np.arctan2(t, np.cos(dl)); eta_p = np.arctanh(np.sin(dl) / np.sqrt(1 + t**2))
    xi, eta = xi_p.copy(), eta_p.copy()
    for j, a in enumerate(_ALPHA, 1):
        xi += a * np.sin(2 * j * xi_p) * np.cosh(2 * j * eta_p)
        eta += a * np.cos(2 * j * xi_p) * np.sinh(2 * j * eta_p)
    return _FE + _K0 * _AA * eta, _K0 * _AA * xi


# ------------------------------------------------------------- raster <-> vector
class Grid:
    """North-up raster grid: origin = top-left corner, square pixels."""
    def __init__(self, x0, y0, res, shape):
        self.x0, self.y0, self.res, self.shape = x0, y0, res, shape

    def rowcol(self, x, y):
        return (np.floor((self.y0 - np.asarray(y)) / self.res).astype(int),
                np.floor((np.asarray(x) - self.x0) / self.res).astype(int))

    def xy(self, row, col):           # pixel corner coords -> map
        return self.x0 + np.asarray(col) * self.res, self.y0 - np.asarray(row) * self.res


def rasterize_polygon(rings, grid):
    """Boolean mask of pixel centres inside a polygon (even-odd over all rings)."""
    from matplotlib.path import Path
    h, w = grid.shape
    cx = grid.x0 + (np.arange(w) + 0.5) * grid.res
    cy = grid.y0 - (np.arange(h) + 0.5) * grid.res
    mask = np.zeros((h, w), bool)
    for r in rings:
        p = Path(r)
        X, Y = np.meshgrid(cx, cy)
        mask ^= p.contains_points(np.c_[X.ravel(), Y.ravel()]).reshape(h, w)
    return mask


def _ring_area(r):
    x, y = r[:, 0], r[:, 1]
    return 0.5 * np.sum(x[:-1] * y[1:] - x[1:] * y[:-1])


def _point_in_ring(px, py, r):
    x, y = r[:-1, 0], r[:-1, 1]
    x2, y2 = r[1:, 0], r[1:, 1]
    c = ((y > py) != (y2 > py)) & (px < (x2 - x) * (py - y) / (y2 - y + 1e-300) + x)
    return bool(np.count_nonzero(c) % 2)


def _split_simple(ring):
    """Split a closed ring that touches itself at a vertex into simple closed rings.

    Pixel outlines of 8-connected regions can pinch at a corner (figure-8). OGC
    validity forbids a self-touching ring, but allows separate rings that touch
    at a point, so the loop between two visits of the same vertex is cut off."""
    out, path, seen = [], [], {}
    for pt in map(tuple, ring[:-1]):
        if pt in seen:
            i = seen[pt]
            loop = path[i:] + [pt]
            out.append(np.array(loop, float))
            for q in path[i + 1:]:
                seen.pop(q, None)
            path = path[:i + 1]
        else:
            seen[pt] = len(path)
            path.append(pt)
    out.append(np.array(path + [path[0]], float))
    return [r for r in out if len(r) >= 4 and abs(_ring_area(r)) > 0]


def vectorize_region(mask, row0, col0, grid):
    """Exact pixel-edge outline of a boolean region -> list of polygons (map coords).

    Rings follow pixel edges; diagonal (8-connected) neighbours become separate
    polygon parts that touch at a vertex, which is valid for a MultiPolygon."""
    m = np.pad(mask, 1)
    h, w = mask.shape
    nxt = {}
    rr, cc = np.nonzero(m[1:-1, 1:-1])
    for r, c in zip(rr, cc):
        R, C = r + 1, c + 1
        if not m[R - 1, C]: nxt.setdefault((c, r), []).append((c + 1, r))          # top, +x
        if not m[R, C + 1]: nxt.setdefault((c + 1, r), []).append((c + 1, r + 1))  # right, +y
        if not m[R + 1, C]: nxt.setdefault((c + 1, r + 1), []).append((c, r + 1))  # bottom, -x
        if not m[R, C - 1]: nxt.setdefault((c, r + 1), []).append((c, r))          # left, -y
    rings = []
    while nxt:
        start = next((k for k, v in nxt.items() if len(v) == 1), next(iter(nxt)))
        ring = [start]
        prev, cur = None, start
        while True:
            outs = nxt[cur]
            if len(outs) == 1 or prev is None:
                n = outs[0]
            else:  # pinch vertex: prefer the right turn (stay around the same pixel)
                dx, dy = cur[0] - prev[0], cur[1] - prev[1]
                right = (cur[0] - dy, cur[1] + dx)
                n = right if right in outs else outs[0]
            outs.remove(n)
            if not outs:
                del nxt[cur]
            prev, cur = cur, n
            if cur == start:
                ring.append(cur); break
            ring.append(cur)
        pts = np.array(ring, float)
        # drop collinear vertices
        keep = [0]
        for i in range(1, len(pts) - 1):
            a, b, c = pts[keep[-1]], pts[i], pts[i + 1]
            if (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) != 0:
                keep.append(i)
        keep.append(len(pts) - 1)
        pts = pts[keep]
        X, Y = grid.xy(pts[:, 1] + row0, pts[:, 0] + col0)
        rings.extend(_split_simple(np.c_[X, Y]))
    # traced rings run clockwise around filled area; flip so outers are CCW
    # (positive area) and holes CW, as GeoJSON / OGC expect
    rings = [r[::-1] for r in rings]
    outers = [r for r in rings if _ring_area(r) > 0]
    holes = [r for r in rings if _ring_area(r) < 0]
    polys = [[o] for o in outers]
    for hring in holes:
        # test point: just inside the hole, next to its first edge
        a, b = hring[0], hring[1]
        mx, my = (a + b) / 2
        d = (b - a) / np.linalg.norm(b - a)
        px, py = mx + d[1] * 0.25 * grid.res, my - d[0] * 0.25 * grid.res
        best = None
        for p in polys:
            if _point_in_ring(px, py, p[0]):
                if best is None or abs(_ring_area(p[0])) < abs(_ring_area(best[0])):
                    best = p
        (best if best is not None else polys[0]).append(hring)
    return polys
