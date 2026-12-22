"""
Room geometry for the AI render: where each piece of the floor plan lands in the photo.

Pure numpy + Pillow, no GPU, so it runs (and is tested) anywhere.

How it works
------------
The user lines up a four-point shape with the floor in their photo:

    BL ---------- BR      BL, BR: the back corners, where the back wall meets the floor
     /            \\
    FL            FR      FL, FR: any points further along the side walls' floor edges
                          (usually below or beside the photo)

With a typical phone camera's field of view, that shape fixes the floor plane:

  * the side edges meet at a vanishing point: the direction "into the room" (d_z)
  * the back edge lies in a plane through the camera; the wall direction is
    perpendicular to d_z inside that plane (d_x)
  * the floor's normal is d_x x d_z, and the back edge's real length (a wall of
    the floor plan) sets the scale in centimetres

After that, any point of the floor plan (u along the back wall, v from the back
wall towards the camera, height above the floor) can be projected into the
photo, so each piece gets an outline at its real size, in perspective.

Plan coordinates used here ("view" coordinates, in cm):
    u: 0 at the back-left corner, increasing to the right, up to U (back wall length)
    v: 0 at the back wall, increasing towards the camera, up to V (room depth)
"""

from dataclasses import dataclass, field
from typing import Dict, List, Optional, Sequence, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

Point = Tuple[float, float]

DEFAULT_FOV_DEG = 65.0       # horizontal FOV across the long side of a typical phone photo
NEAR_CM = 10.0               # points closer to the camera than this can't be drawn
MIN_VISIBLE_SHARE = 0.25     # skip a piece if less than this share of it is in the photo
MIN_AREA_SHARE = 0.0015      # skip a piece smaller than this share of the photo


class GeometryError(ValueError):
    """The floor shape can't describe a real floor (the message says why, in plain words)."""


# --------------------------------------------------------------------------- #
# Small helpers
# --------------------------------------------------------------------------- #
def _h(p: Point) -> np.ndarray:
    return np.array([p[0], p[1], 1.0])


def _unit(v: np.ndarray) -> np.ndarray:
    n = np.linalg.norm(v)
    if n < 1e-12:
        raise GeometryError("The floor shape is too small or its points overlap.")
    return v / n


def default_quad() -> List[Point]:
    """A reasonable starting shape (normalised 0-1 image coordinates) for a photo facing a wall."""
    return [(0.22, 0.52), (0.78, 0.52), (1.18, 1.0), (-0.18, 1.0)]


def polygon_area(points: Sequence[Point]) -> float:
    if len(points) < 3:
        return 0.0
    xs = np.array([p[0] for p in points])
    ys = np.array([p[1] for p in points])
    return float(abs(np.dot(xs, np.roll(ys, 1)) - np.dot(ys, np.roll(xs, 1))) / 2)


def convex_hull(points: Sequence[Point]) -> List[Point]:
    pts = sorted(set((float(x), float(y)) for x, y in points))
    if len(pts) <= 2:
        return pts

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

    lower, upper = [], []
    for p in pts:
        while len(lower) >= 2 and cross(lower[-2], lower[-1], p) <= 0:
            lower.pop()
        lower.append(p)
    for p in reversed(pts):
        while len(upper) >= 2 and cross(upper[-2], upper[-1], p) <= 0:
            upper.pop()
        upper.append(p)
    return lower[:-1] + upper[:-1]


def clip_to_rect(points: Sequence[Point], width: float, height: float) -> List[Point]:
    """Sutherland-Hodgman clip of a polygon to the image rectangle."""
    def clip(poly, inside, cut):
        out = []
        for i, cur in enumerate(poly):
            prev = poly[i - 1]
            if inside(cur):
                if not inside(prev):
                    out.append(cut(prev, cur))
                out.append(cur)
            elif inside(prev):
                out.append(cut(prev, cur))
        return out

    def at_x(x):
        return lambda a, b: (x, a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]))

    def at_y(y):
        return lambda a, b: (a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]), y)

    poly = list(points)
    for inside, cut in (
        (lambda p: p[0] >= 0, at_x(0)), (lambda p: p[0] <= width, at_x(width)),
        (lambda p: p[1] >= 0, at_y(0)), (lambda p: p[1] <= height, at_y(height)),
    ):
        if not poly:
            break
        poly = clip(poly, inside, cut)
    return poly


# --------------------------------------------------------------------------- #
# Camera from the floor shape
# --------------------------------------------------------------------------- #
@dataclass
class FloorCamera:
    width: int
    height: int
    focal: float
    origin: np.ndarray      # 3D position of the back-left floor corner (camera coordinates, cm)
    eu: np.ndarray          # unit vector along the back wall (u)
    ev: np.ndarray          # unit vector from the back wall towards the camera (v)
    up: np.ndarray          # unit vector up from the floor
    back_length: float      # U, cm
    warnings: List[str] = field(default_factory=list)

    @classmethod
    def from_quad(cls, quad_px: Sequence[Point], width: int, height: int, back_length_cm: float,
                  fov_deg: float = DEFAULT_FOV_DEG) -> "FloorCamera":
        if len(quad_px) != 4:
            raise GeometryError("The floor shape needs exactly four points.")
        if back_length_cm <= 0:
            raise GeometryError("The back wall needs a length.")
        bl, br, fr, fl = quad_px
        f = 0.5 * max(width, height) / np.tan(np.radians(fov_deg) / 2)
        K = np.array([[f, 0, width / 2], [0, f, height / 2], [0, 0, 1.0]])
        K_inv = np.linalg.inv(K)

        if np.hypot(br[0] - bl[0], br[1] - bl[1]) < 4:
            raise GeometryError("The two back corners are on top of each other. Spread them along the back wall.")

        # Direction into the room: where the side edges meet.
        left_line = np.cross(_h(bl), _h(fl))
        right_line = np.cross(_h(br), _h(fr))
        vanishing = np.cross(left_line, right_line)
        d_z = K_inv @ vanishing
        if abs(vanishing[2]) < 1e-9 * np.linalg.norm(vanishing) or abs(d_z[2]) < 1e-6 * np.linalg.norm(d_z):
            raise GeometryError("The side edges of the floor shape are parallel. "
                                "They should spread apart towards the bottom of the photo.")
        d_z = _unit(d_z)
        if d_z[2] < 0:
            d_z = -d_z
        # The side edges must meet above the back edge (they spread apart towards the camera).
        vp = vanishing[:2] / vanishing[2]
        back_mid_y = (bl[1] + br[1]) / 2
        front_mid_y = (fl[1] + fr[1]) / 2
        if not (front_mid_y > back_mid_y):
            raise GeometryError("The back corners should be above the front points in the photo.")
        if vp[1] > back_mid_y:
            raise GeometryError("The side edges should spread apart towards the bottom of the photo, "
                                "not come together.")

        # Wall direction: in the plane through the camera and the back edge, perpendicular to d_z.
        back_plane = K.T @ np.cross(_h(bl), _h(br))
        d_x = _unit(np.cross(back_plane, d_z))
        normal = _unit(np.cross(d_x, d_z))

        r_bl, r_br = K_inv @ _h(bl), K_inv @ _h(br)
        if np.dot(normal, r_bl) < 0:
            normal = -normal
        t_bl, t_br = 1.0 / np.dot(normal, r_bl), 1.0 / np.dot(normal, r_br)
        if t_br <= 0:
            raise GeometryError("The back corners don't sit on one floor. Check the shape against the photo.")
        x_bl, x_br = t_bl * r_bl, t_br * r_br
        scale = back_length_cm / np.linalg.norm(x_br - x_bl)
        x_bl, x_br = x_bl * scale, x_br * scale
        eu = _unit(x_br - x_bl)
        ev = -d_z                          # back wall -> camera, along the floor
        up = -normal                       # camera side of the floor (n.X = c > 0 at the floor, 0 at the camera)
        cam = cls(width, height, f, x_bl, eu, ev, up, back_length_cm)
        cam.warnings = cam._sanity_warnings()
        return cam

    # ---- projection ------------------------------------------------------ #
    def world(self, u: float, v: float, h: float = 0.0) -> np.ndarray:
        return self.origin + u * self.eu + v * self.ev + h * self.up

    def project(self, point: np.ndarray) -> Optional[Point]:
        if point[2] < NEAR_CM:
            return None
        return (float(self.focal * point[0] / point[2] + self.width / 2),
                float(self.focal * point[1] / point[2] + self.height / 2))

    def project_uvh(self, u: float, v: float, h: float = 0.0) -> Optional[Point]:
        return self.project(self.world(u, v, h))

    # ---- what the shape says about the camera ---------------------------- #
    def camera_position(self) -> Dict[str, float]:
        rel = -self.origin
        return {"u_cm": float(rel @ self.eu), "v_cm": float(rel @ self.ev), "height_cm": float(rel @ self.up)}

    def _sanity_warnings(self) -> List[str]:
        pos = self.camera_position()
        warnings = []
        if not 40 <= pos["height_cm"] <= 260:
            warnings.append(
                f"This shape puts the camera {pos['height_cm'] / 100:.1f} m above the floor, which is unusual. "
                "Check that the back corners sit exactly where the back wall meets the floor.")
        if pos["v_cm"] < 50:
            warnings.append("This shape puts the camera almost at the back wall. Move the back corners up to the "
                            "back wall's bottom edge.")
        return warnings


# --------------------------------------------------------------------------- #
# Pieces
# --------------------------------------------------------------------------- #
@dataclass
class Outline:
    id: str
    polygon: List[Point]          # convex outline in photo pixels (unclipped)
    visible: List[Point]          # the part inside the photo
    depth: float                  # distance of the footprint's centre from the back wall (v), for drawing order
    flat: bool


def footprint_points(footprint: Sequence[Sequence[float]]) -> List[Tuple[float, float]]:
    return [(float(p[0]), float(p[1])) for p in footprint]


def piece_outline(cam: FloorCamera, piece: Dict) -> Tuple[Optional[Outline], Optional[str]]:
    """Photo outline of one piece, or (None, reason) if it can't be drawn."""
    base = footprint_points(piece["footprint"])
    flat = bool(piece.get("flat"))
    height = 1.0 if flat else float(piece.get("height_cm") or 80)
    corners = [(u, v, 0.0) for u, v in base] + ([] if flat else [(u, v, height) for u, v in base])
    projected = [cam.project_uvh(*c) for c in corners]
    if any(p is None for p in projected):
        return None, "behind the camera"
    polygon = convex_hull(projected)
    total = polygon_area(polygon)
    visible = clip_to_rect(polygon, cam.width, cam.height)
    shown = polygon_area(visible)
    if total <= 0 or shown <= 0:
        return None, "outside the photo"
    if shown < MIN_VISIBLE_SHARE * total:
        return None, "mostly outside the photo"
    if shown < MIN_AREA_SHARE * cam.width * cam.height:
        return None, "too small in the photo"
    depth = float(np.mean([v for _, v in base]))
    return Outline(piece["id"], polygon, visible, depth, flat), None


def layout_outlines(cam: FloorCamera, pieces: Sequence[Dict]) -> Tuple[List[Outline], List[Dict]]:
    """Outlines in drawing order (rugs first, then back to front) and the pieces that were skipped."""
    outlines, skipped = [], []
    for piece in pieces:
        outline, reason = piece_outline(cam, piece)
        if outline:
            outlines.append(outline)
        else:
            skipped.append({"id": piece["id"], "reason": reason})
    outlines.sort(key=lambda o: (not o.flat, o.depth))
    return outlines, skipped


def polygon_mask(size: Tuple[int, int], polygon: Sequence[Point], grow: int = 0) -> Image.Image:
    mask = Image.new("L", size, 0)
    if len(polygon) >= 3:
        ImageDraw.Draw(mask).polygon([tuple(p) for p in polygon], fill=255)
    if grow > 0:
        mask = mask.filter(ImageFilter.MaxFilter(grow * 2 + 1))
    return mask


def floor_outline(cam: FloorCamera, room_depth_cm: float) -> List[Point]:
    """The room's floor rectangle in the photo (for the guide), clipped to the part in front of the camera."""
    pos = cam.camera_position()
    v_max = min(room_depth_cm, max(10.0, pos["v_cm"] - NEAR_CM * 2))
    corners = [(0, 0), (cam.back_length, 0), (cam.back_length, v_max), (0, v_max)]
    pts = [cam.project_uvh(u, v) for u, v in corners]
    return [p for p in pts if p is not None]


# --------------------------------------------------------------------------- #
# Guide picture: the plan drawn on the photo
# --------------------------------------------------------------------------- #
GUIDE_COLOURS = [(196, 92, 60), (70, 110, 160), (90, 140, 80), (170, 120, 40), (130, 80, 150),
                 (40, 140, 140), (180, 70, 110), (110, 110, 60)]


def draw_guide(photo: Image.Image, cam: FloorCamera, outlines: Sequence[Outline], labels: Dict[str, str],
               room_depth_cm: float) -> Image.Image:
    base = photo.convert("RGB")
    overlay = Image.new("RGBA", base.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    floor = floor_outline(cam, room_depth_cm)
    if len(floor) == 4:
        draw.polygon(floor, outline=(255, 255, 255, 200), width=max(2, base.width // 400))
    for i, o in enumerate(outlines):
        colour = GUIDE_COLOURS[i % len(GUIDE_COLOURS)]
        draw.polygon(o.polygon, fill=colour + (90,), outline=colour + (255,), width=max(2, base.width // 350))
    out = Image.alpha_composite(base.convert("RGBA"), overlay)
    draw = ImageDraw.Draw(out)
    try:
        font = ImageFont.load_default(size=max(13, base.width // 70))
    except TypeError:  # Pillow < 10.1
        font = ImageFont.load_default()
    for i, o in enumerate(outlines):
        xs = [p[0] for p in o.visible]
        ys = [p[1] for p in o.visible]
        label = labels.get(o.id, o.id)
        x, y = sum(xs) / len(xs), min(ys) + (max(ys) - min(ys)) * 0.35
        box = draw.textbbox((x, y), label, anchor="mm", font=font)
        pad = max(4, base.width // 250)
        draw.rounded_rectangle([box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad], radius=pad,
                               fill=(35, 39, 29, 220))
        draw.text((x, y), label, fill=(248, 244, 236, 255), anchor="mm", font=font)
    return out.convert("RGB")


# --------------------------------------------------------------------------- #
# Auto-detect the floor shape from a floor mask (segmentation)
# --------------------------------------------------------------------------- #
def _robust_line(xs: np.ndarray, ys: np.ndarray) -> Optional[Tuple[float, float]]:
    """Least-squares y = a*x + b with two rounds of outlier rejection."""
    if len(xs) < 8:
        return None
    keep = np.ones(len(xs), bool)
    for _ in range(3):
        if keep.sum() < 8:
            return None
        a, b = np.polyfit(xs[keep], ys[keep], 1)
        res = np.abs(ys - (a * xs + b))
        mad = np.median(res[keep]) + 1e-6
        keep = res <= max(3.0 * mad, 2.0)
    a, b = np.polyfit(xs[keep], ys[keep], 1)
    return float(a), float(b)


def quad_from_floor_mask(mask: np.ndarray) -> Optional[List[Point]]:
    """
    Estimate the floor shape (normalised coordinates) from a boolean floor mask.
    Returns None when too little floor is visible to say anything.
    """
    h, w = mask.shape
    if mask.sum() < 0.03 * h * w:
        return None
    # Fill gaps left by furniture standing on the floor: below the floor's top in each column is floor.
    cols = np.where(mask.any(axis=0))[0]
    if len(cols) < w * 0.2:
        return None
    tops = np.array([np.argmax(mask[:, x]) for x in cols], dtype=float)
    lo, hi = np.percentile(cols, [12, 88])
    central = (cols >= lo) & (cols <= hi)
    back = _robust_line(cols[central].astype(float), tops[central])
    if back is None:
        return None
    a_back, b_back = back

    # Side edges: leftmost / rightmost floor pixel per row, where it doesn't touch the photo's border.
    rows = np.arange(int(np.clip(np.median(tops), 0, h - 1)), h)
    left_pts, right_pts = [], []
    margin = max(2, int(w * 0.01))
    for y in rows:
        xs = np.where(mask[y])[0]
        if len(xs) < 3:
            continue
        if xs[0] > margin:
            left_pts.append((y, xs[0]))
        if xs[-1] < w - 1 - margin:
            right_pts.append((y, xs[-1]))

    def side(points):
        if len(points) < max(10, 0.15 * len(rows)):
            return None
        ys, xs = np.array(points, float).T
        return _robust_line(ys, xs)  # x = c*y + d

    left, right = side(left_pts), side(right_pts)

    def meet(line):  # where a side edge x = c*y + d meets the back edge y = a*x + b
        c, d = line
        y = (a_back * d + b_back) / (1 - a_back * c)
        return c * y + d, y

    x_min, x_max = cols.min(), cols.max()
    # Without a visible side edge, assume it mirrors the other one, or a typical slope.
    typical = 1.1
    if left is None and right is None:
        bl = (float(x_min), a_back * x_min + b_back)
        br = (float(x_max), a_back * x_max + b_back)
        left, right = (-typical, bl[0] + typical * bl[1]), (typical, br[0] - typical * br[1])
    elif left is None:
        br = meet(right)
        bl = (float(x_min), a_back * x_min + b_back)
        left = (-right[0], bl[0] + right[0] * bl[1])
    elif right is None:
        bl = meet(left)
        br = (float(x_max), a_back * x_max + b_back)
        right = (-left[0], br[0] + left[0] * br[1])
    else:
        bl, br = meet(left), meet(right)
    if br[0] - bl[0] < w * 0.1:
        return None
    fl = (left[0] * h + left[1], float(h))
    fr = (right[0] * h + right[1], float(h))
    quad = [bl, br, fr, fl]
    return [(round(x / w, 4), round(y / h, 4)) for x, y in quad]


def to_pixels(quad_norm: Sequence[Sequence[float]], width: int, height: int) -> List[Point]:
    return [(float(x) * width, float(y) * height) for x, y in quad_norm]
