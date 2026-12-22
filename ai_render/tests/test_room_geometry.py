"""Geometry tests: a synthetic camera photographs a known room; the floor shape must recover it."""
import sys
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import room_geometry as rg  # noqa: E402

W, H = 1024, 768
U, V = 450.0, 380.0


def synthetic_camera(yaw_deg=8.0, pitch_deg=12.0, cam=(220.0, 470.0, 140.0), fov=rg.DEFAULT_FOV_DEG):
    """Camera looking at the back wall; returns a projector (u, v, h) -> pixel."""
    f = 0.5 * max(W, H) / np.tan(np.radians(fov) / 2)
    # World axes in an unrotated camera frame (X right, Y down, Z forward).
    e_u, e_v, e_up = np.array([1.0, 0, 0]), np.array([0, 0, -1.0]), np.array([0, -1.0, 0])
    yaw, pitch = np.radians(yaw_deg), np.radians(pitch_deg)
    R_yaw = np.array([[np.cos(yaw), 0, -np.sin(yaw)], [0, 1, 0], [np.sin(yaw), 0, np.cos(yaw)]])
    R_pitch = np.array([[1, 0, 0], [0, np.cos(pitch), -np.sin(pitch)], [0, np.sin(pitch), np.cos(pitch)]])
    R = R_pitch @ R_yaw
    e_u, e_v, e_up = R @ e_u, R @ e_v, R @ e_up
    uc, vc, hc = cam

    def project(u, v, h=0.0):
        p = (u - uc) * e_u + (v - vc) * e_v + (h - hc) * e_up
        return (f * p[0] / p[2] + W / 2, f * p[1] / p[2] + H / 2)

    return project


@pytest.mark.parametrize("yaw,pitch", [(0, 10), (8, 12), (-15, 20), (5, 3)])
def test_recovers_camera_and_projection(yaw, pitch):
    project = synthetic_camera(yaw, pitch)
    quad = [project(0, 0), project(U, 0), project(U, 300), project(0, 300)]
    cam = rg.FloorCamera.from_quad(quad, W, H, U)
    pos = cam.camera_position()
    assert pos["height_cm"] == pytest.approx(140, rel=0.02)
    assert pos["v_cm"] == pytest.approx(470, rel=0.02)
    assert pos["u_cm"] == pytest.approx(220, rel=0.02)
    assert not cam.warnings
    rng = np.random.default_rng(1)
    for u, v, h in zip(rng.uniform(0, U, 20), rng.uniform(0, V, 20), rng.uniform(0, 200, 20)):
        got = cam.project_uvh(u, v, h)
        want = project(u, v, h)
        assert np.hypot(got[0] - want[0], got[1] - want[1]) < 1.5


def test_front_points_anywhere_on_the_side_edges():
    project = synthetic_camera(6, 14)
    a = rg.FloorCamera.from_quad([project(0, 0), project(U, 0), project(U, 150), project(0, 150)], W, H, U)
    b = rg.FloorCamera.from_quad([project(0, 0), project(U, 0), project(U, 380), project(0, 320)], W, H, U)
    for u, v, h in [(100, 100, 0), (300, 250, 90), (50, 350, 180)]:
        pa, pb = a.project_uvh(u, v, h), b.project_uvh(u, v, h)
        assert np.hypot(pa[0] - pb[0], pa[1] - pb[1]) < 1.0


def test_bad_shapes_are_explained():
    with pytest.raises(rg.GeometryError, match="spread apart"):
        rg.FloorCamera.from_quad([(300, 400), (700, 400), (650, 760), (350, 760)], W, H, U)
    with pytest.raises(rg.GeometryError, match="parallel"):
        rg.FloorCamera.from_quad([(300, 400), (700, 400), (700, 760), (300, 760)], W, H, U)
    with pytest.raises(rg.GeometryError, match="above"):
        rg.FloorCamera.from_quad([(300, 700), (700, 700), (900, 300), (100, 300)], W, H, U)


def test_wrong_corners_warn_about_camera_height():
    cam = rg.FloorCamera.from_quad([(300, 700), (700, 700), (1100, 768), (-100, 768)], W, H, U)
    assert any("above the floor" in w or "back wall" in w for w in cam.warnings)


def piece(pid, u1, v1, u2, v2, height=80, flat=False):
    return {"id": pid, "footprint": [[u1, v1], [u2, v1], [u2, v2], [u1, v2]], "height_cm": height, "flat": flat}


def test_outlines_order_and_skips():
    project = synthetic_camera(4, 12)
    cam = rg.FloorCamera.from_quad([project(0, 0), project(U, 0), project(U, 300), project(0, 300)], W, H, U)
    pieces = [
        piece("sofa", 100, 0, 320, 95, 85),
        piece("table", 160, 140, 260, 200, 45),
        piece("rug", 90, 80, 330, 250, flat=True),
        piece("behind", 100, 480, 200, 520, 50),          # behind the camera (camera at v=470)
        piece("tiny", 10, 10, 12, 12, 2),
    ]
    outlines, skipped = rg.layout_outlines(cam, pieces)
    assert [o.id for o in outlines] == ["rug", "sofa", "table"]
    reasons = {s["id"]: s["reason"] for s in skipped}
    assert reasons["behind"] == "behind the camera" and reasons["tiny"] == "too small in the photo"
    # The sofa's outline sits on the back part of the floor, above the table's.
    sofa, table = outlines[1], outlines[2]
    assert max(p[1] for p in sofa.polygon) < max(p[1] for p in table.polygon)
    guide = rg.draw_guide(Image.new("RGB", (W, H), (200, 190, 170)), cam, outlines, {"sofa": "Sofa"}, V)
    assert guide.size == (W, H)


def test_quad_from_floor_mask_recovers_the_floor():
    project = synthetic_camera(0, 14)
    quad = [project(0, 0), project(U, 0), project(U, 300), project(0, 300)]
    mask_img = Image.new("L", (W, H), 0)
    from PIL import ImageDraw
    ImageDraw.Draw(mask_img).polygon(quad, fill=255)
    mask = np.array(mask_img) > 0
    mask[500:600, 400:600] = False                      # furniture hiding part of the floor
    found = rg.quad_from_floor_mask(mask)
    assert found is not None
    cam = rg.FloorCamera.from_quad(rg.to_pixels(found, W, H), W, H, U)
    assert cam.camera_position()["height_cm"] == pytest.approx(140, rel=0.1)
    for u, v in [(50, 50), (400, 200)]:
        got, want = cam.project_uvh(u, v), project(u, v)
        assert np.hypot(got[0] - want[0], got[1] - want[1]) < 12


def test_no_floor_means_no_guess():
    assert rg.quad_from_floor_mask(np.zeros((100, 100), bool)) is None
