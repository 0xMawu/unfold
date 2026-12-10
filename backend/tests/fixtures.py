"""Synthetic floor plans used by the tests (and handy for manual demos)."""
import cv2
import numpy as np


def synthetic_plan_png(with_noise: bool = True) -> bytes:
    """A 10 m x 8 m two-bedroom-ish plan at 100 px/m with 0.2 m (20 px) walls, door gaps and annotations."""
    img = np.full((1000, 1200), 255, np.uint8)
    ox, oy, s = 100, 100, 100
    t = 20

    def wall(x0, y0, x1, y1):
        cv2.rectangle(img, (ox + int(x0 * s), oy + int(y0 * s)), (ox + int(x1 * s), oy + int(y1 * s)), 0, -1)

    # exterior 10 x 8 m, front door gap on the bottom wall from x=4.5..5.4, window in the top wall x=1.5..2.7
    wall(0, 0, 1.5, t / s); wall(2.7, 0, 10, t / s)
    for k in (2, 10, 18):  # window glazing lines
        cv2.line(img, (ox + 150, oy + k), (ox + 270, oy + k), 0, 1)
    wall(0, 8 - t / s, 4.5, 8); wall(5.4, 8 - t / s, 10, 8)
    wall(0, 0, t / s, 8); wall(10 - t / s, 0, 10, 8)
    # interior wall at x=6 with a door gap y=3..3.9; interior wall at y=4 from x=0..6 with gap x=2..2.9
    wall(6, 0, 6 + t / s, 3); wall(6, 3.9, 6 + t / s, 8)
    wall(0, 4, 2, 4 + t / s); wall(2.9, 4, 6, 4 + t / s)
    if with_noise:
        cv2.putText(img, "LIVING 24m2", (300, 700), cv2.FONT_HERSHEY_SIMPLEX, 0.8, 0, 1)
        cv2.putText(img, "BED 1", (300, 300), cv2.FONT_HERSHEY_SIMPLEX, 0.8, 0, 1)
        cv2.line(img, (100, 950), (1100, 950), 0, 1)  # dimension line
        cv2.ellipse(img, (ox + 450, oy + 800), (90, 90), 0, 180, 270, 0, 1)  # door swing
    ok, buf = cv2.imencode(".png", img)
    assert ok
    return buf.tobytes()


def synthetic_plan_dxf() -> bytes:
    import io
    import ezdxf

    doc = ezdxf.new(units=4)  # millimetres
    msp = doc.modelspace()
    doc.layers.add("A-WALL")
    for a, b in [((0, 0), (8000, 0)), ((8000, 0), (8000, 6000)), ((8000, 6000), (0, 6000)), ((0, 6000), (0, 0)),
                 ((4000, 0), (4000, 2500)), ((4000, 3400), (4000, 6000))]:
        msp.add_line(a, b, dxfattribs={"layer": "A-WALL"})
    msp.add_text("KITCHEN", dxfattribs={"layer": "A-TEXT"})
    s = io.StringIO()
    doc.write(s)
    return s.getvalue().encode("utf-8")
