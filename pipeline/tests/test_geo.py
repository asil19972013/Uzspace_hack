"""Unit tests for the geospatial helpers (no data pack needed)."""
import numpy as np

from pipeline import geo


def test_vectorize_area_matches_pixels():
    g = geo.Grid(0.0, 0.0, 10.0, (20, 20))
    rng = np.random.default_rng(1)
    for _ in range(200):
        m = rng.random((15, 15)) < 0.55
        polys = geo.vectorize_region(m, 0, 0, g)
        area = sum(geo._ring_area(r) for p in polys for r in p)
        assert abs(area - m.sum() * 100.0) < 1e-6
        for p in polys:
            assert geo._ring_area(p[0]) > 0                      # outer ring CCW
            assert all(geo._ring_area(h) < 0 for h in p[1:])     # holes CW
            assert all(np.allclose(r[0], r[-1]) for r in p)      # closed rings
            for r in p:                                          # simple rings: no vertex visited twice
                assert len({tuple(v) for v in r[:-1]}) == len(r) - 1


def test_hole_and_diagonal_pixel():
    g = geo.Grid(0.0, 0.0, 10.0, (6, 6))
    m = np.zeros((6, 6), bool)
    m[0:5, 0:5] = True
    m[2, 2] = False
    m[5, 5] = True        # 8-connected diagonal neighbour
    polys = geo.vectorize_region(m, 0, 0, g)
    assert len(polys) == 2
    assert sorted(len(p) for p in polys) == [1, 2]   # one polygon with a hole + one single pixel


def test_diagonal_holes_are_split():
    g = geo.Grid(0.0, 0.0, 10.0, (4, 4))
    m = np.array([[1, 1, 1, 1], [1, 0, 1, 1], [1, 1, 0, 1], [1, 1, 1, 1]], bool)
    (poly,) = geo.vectorize_region(m, 0, 0, g)
    assert len(poly) == 3                                       # outer + two holes touching at a point
    assert abs(sum(geo._ring_area(r) for r in poly) - 1400.0) < 1e-9


def test_utm_roundtrip():
    lon, lat = 69.4567, 41.2789
    x, y = geo.lonlat_to_utm42n(lon, lat)
    lon2, lat2 = geo.utm42n_to_lonlat(x, y)
    assert abs(lon2 - lon) < 1e-8 and abs(lat2 - lat) < 1e-8
    # known value: central meridian at the equator
    x0, y0 = geo.lonlat_to_utm42n(69.0, 0.0)
    assert abs(x0 - 500000.0) < 1e-6 and abs(y0) < 1e-6


def test_gpkg_roundtrip(tmp_path):
    sq = np.array([[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], float)
    path = tmp_path / "t.gpkg"
    geo.write_gpkg_polygons(path, "sites", [("site_id", "TEXT"), ("area_m2", "REAL")], [(("A", 100.0), [[sq]])])
    recs = geo.read_gpkg(path)
    assert recs[0]["site_id"] == "A"
    gtype, coords = recs[0]["geometry"]
    assert gtype == "MultiPolygon" and np.allclose(coords[0][0], sq)
