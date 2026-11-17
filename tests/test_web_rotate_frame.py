"""Hard 1.5 b12: straighten / rotate / flip (raster + imported DXF), auto-straighten, level line, frame shapes
(auto-fit, fixed size, plate, weld, add / remove), detect & remove an existing border. 4 contexts (desktop / iPhone x light / dark)."""
import math, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _webctx import *
import ezdxf
from PIL import Image, ImageDraw

IMG = os.path.join(HERE, "test_image.png")
TILT = 7.0
SHAPES = ["rect", "round", "ellipse", "circle", "stadium", "hexagon", "octagon", "diamond", "star", "heart", "shield", "arch", "poly"]


def make_files():
    # tilted rectangle (photo of a plate taken at an angle) with a small hole
    im = Image.new("L", (900, 700), 255); d = ImageDraw.Draw(im)
    cx, cy, w, h, a = 450, 350, 520, 300, math.radians(TILT)
    rot = lambda x, y: (cx + x * math.cos(a) - y * math.sin(a), cy + x * math.sin(a) + y * math.cos(a))
    d.polygon([rot(-w / 2, -h / 2), rot(w / 2, -h / 2), rot(w / 2, h / 2), rot(-w / 2, h / 2)], fill=0)
    d.ellipse([430, 330, 470, 370], fill=255)
    im = im.resize((900, 700)); p1 = os.path.join(TMP, "tilted.png"); im.save(p1)
    # picture with a border ring around three shapes
    im = Image.new("L", (800, 600), 255); d = ImageDraw.Draw(im)
    d.rectangle([20, 20, 780, 580], fill=0); d.rectangle([60, 60, 740, 540], fill=255)
    d.rectangle([150, 150, 300, 300], fill=0); d.ellipse([400, 150, 600, 350], fill=0); d.polygon([(200, 480), (350, 480), (275, 360)], fill=0)
    p2 = os.path.join(TMP, "bordered.png"); im.save(p2)
    # DXF: 6 x 4 in plate with a 1 in round hole (+ a plate-with-cut-outs DXF for border removal)
    doc = ezdxf.new("R2000"); doc.header["$INSUNITS"] = 1; m = doc.modelspace()
    m.add_lwpolyline([(0, 0), (6, 0), (6, 4), (0, 4)], close=True); m.add_circle((1.5, 2), 0.5)
    p3 = os.path.join(TMP, "plate.dxf"); doc.saveas(p3)
    doc = ezdxf.new("R2000"); doc.header["$INSUNITS"] = 1; m = doc.modelspace()
    m.add_lwpolyline([(0, 0), (10, 0), (10, 8), (0, 8)], close=True); m.add_lwpolyline([(0.5, 0.5), (9.5, 0.5), (9.5, 7.5), (0.5, 7.5)], close=True)
    m.add_lwpolyline([(2, 2), (4, 2), (4, 4), (2, 4)], close=True); m.add_circle((7, 5), 1)
    p4 = os.path.join(TMP, "ring.dxf"); doc.saveas(p4)
    return p1, p2, p3, p4


def ents(doc):
    out = []
    for e in doc.modelspace():
        if e.dxftype() == "LWPOLYLINE": out.append(([(x, y) for x, y in e.get_points("xy")], e.dxf.layer))
        elif e.dxftype() == "POLYLINE": out.append(([(v.dxf.location.x, v.dxf.location.y) for v in e.vertices], e.dxf.layer))
    return out


def bb(pts):
    xs = [x for x, _ in pts]; ys = [y for _, y in pts]
    return (min(xs), min(ys), max(xs), max(ys))


def ext(el):
    b = bb([p for q, _ in el for p in q]); return b[2] - b[0], b[3] - b[1]


def isframe(el, ab):
    return [q for q, _ in el if (lambda b: b[0] < ab[0] - 0.01 or b[1] < ab[1] - 0.01 or b[2] > ab[2] + 0.01 or b[3] > ab[3] + 0.01)(bb(q))]


def wait_traced(c, prefix=("Traced", "Imported")):
    c.page.wait_for_function("(()=>{const t=document.getElementById('status').textContent;return %s})()" % "||".join(f"t.startsWith('{p}')" for p in prefix), timeout=20000)
    c.settle(250)


def press(c, sel, prefix=("Traced", "Imported")):
    c.page.evaluate("document.getElementById('status').textContent=''")
    c.click_btn(sel); wait_traced(c, prefix)


def main(c):
    p = c.page; p.on("dialog", lambda d: d.accept()); p.set_default_timeout(15000)
    tilted, bordered, plate, ring = FILES
    c.load(IMG)
    c.ok("straighten panel in the Trace tab", p.evaluate("(__i2d.tab('trace'), !document.getElementById('s-rot').classList.contains('tabhide'))"))
    c.ok("help bubbles on rotate controls", p.locator("#s-rot button.hlp").count() >= 6)
    p.evaluate("__i2d.tab('all')")
    p.locator("#sizeBy").select_option("dpi"); c.settle(300)
    W0, H0, n0 = c.st("[S.W,S.H,S.paths.length]")
    e0 = ext(ents(c.export_doc()))
    press(c, "#rotR")
    W1, H1, n1 = c.st("[S.W,S.H,S.paths.length]"); e1 = ext(ents(c.export_doc()))
    c.ok("90° right swaps pixel size, keeps shape count", (W1, H1) == (H0, W0) and n1 == n0, (W0, H0, n0, W1, H1, n1))
    c.ok("90° right swaps DXF width / height", abs(e1[0] - e0[1]) < 0.02 and abs(e1[1] - e0[0]) < 0.02, (e0, e1))
    press(c, "#rotL")
    c.ok("90° left undoes 90° right", c.st("[S.W,S.H,S.paths.length,S.rot.q]") == [W0, H0, n0, 0])
    press(c, "#rot180")
    W2, H2, n2 = c.st("[S.W,S.H,S.paths.length]"); e2 = ext(ents(c.export_doc()))
    c.ok("180° keeps size and count", (W2, H2, n2) == (W0, H0, n0) and abs(e2[0] - e0[0]) < 0.02 and abs(e2[1] - e0[1]) < 0.02, (e2, e0))
    # the top-left rectangle of the test image is now bottom-right
    r = c.st("(()=>{const b=S.items.map(i=>i.bbox).filter(b=>b[2]-b[0]>190&&b[2]-b[0]<215&&b[3]-b[1]>140&&b[3]-b[1]<160);return b[0]})()")
    c.ok("180° moves the top-left rectangle to the bottom-right", r and r[0] > 500 and r[1] > 350, r)
    press(c, "#rotReset"); press(c, "#flipH")
    r = c.st("(()=>{const b=S.items.map(i=>i.bbox).filter(b=>b[2]-b[0]>190&&b[2]-b[0]<215&&b[3]-b[1]>140&&b[3]-b[1]<160);return b[0]})()")
    c.ok("flip horizontal mirrors left/right, same size and count", c.st("[S.W,S.H,S.paths.length]") == [W0, H0, n0] and r and r[0] > 500 and r[1] < 100, r)
    press(c, "#flipV")
    c.ok("flip H + flip V = 180°", c.st("[S.rot.fh,S.rot.fv,S.paths.length]") == [True, True, n0])
    press(c, "#flipH"); press(c, "#flipV")
    c.ok("flipping twice returns to the original", c.st("[S.rot.q,S.rot.fh,S.rot.fv,S.rot.fine]") == [0, False, False, 0])
    p.evaluate("document.getElementById('status').textContent=''")
    p.fill("#rotFine", "10"); p.locator("#rotFine").dispatch_event("change"); wait_traced(c)
    W3, H3, n3 = c.st("[S.W,S.H,S.paths.length]")
    expW = math.ceil(W0 * math.cos(math.radians(10)) + H0 * math.sin(math.radians(10)))
    c.ok("fine angle 10°: canvas grows to keep the corners, count kept", abs(W3 - expW) <= 1 and H3 > H0 and n3 == n0, (W3, H3, expW, n3, n0))
    c.ok("slider follows the number box", p.input_value("#rotFineR") == "10")
    c.ok("rotation stored in the settings snapshot (history)", p.evaluate("I2D15.collectSettings().v.rotFine") == "10")
    p.locator("#rotGridOn").check(); c.ok("grid overlay shows", p.locator("#rotGrid").is_visible()); p.locator("#rotGridOn").uncheck()
    # crop + re-trace still work after rotating
    p.evaluate("__i2d.S.cropSel=[50,50,400,300]; document.getElementById('cropApply').disabled=false"); p.evaluate("document.getElementById('status').textContent=''")
    c.click_btn("#cropApply"); wait_traced(c)
    c.ok("crop works on the rotated picture", c.st("S.crop!==null&&S.W===350&&S.paths.length>0"), c.st("[S.crop,S.W,S.paths.length]"))
    press(c, "#rotReset")
    c.ok("reset rotation restores the original (and clears the crop)", c.st("[S.W,S.H,S.paths.length,S.crop]") == [W0, H0, n0, None])
    # auto-straighten
    p.locator("#sizeBy").select_option("width"); c.settle(200)
    p.evaluate("document.getElementById('status').textContent=''"); p.set_input_files("#fileIn", tilted); wait_traced(c)
    press(c, "#rotAuto")
    fine = c.st("S.rot.fine"); big = c.st("(()=>{let k=0;S.paths.forEach((q,i)=>{ if(q.length&&S.items[i].area>S.items[k].area) k=i;});return I2D_ROT.vectorAngle([S.paths[k]],[])})()")
    c.ok(f"auto-straighten recovers the {TILT}° tilt within 0.5°", abs(abs(fine) - TILT) < 0.5, fine)
    c.ok("after auto-straighten the plate edges are level (<0.5°)", big and abs(big["angle"]) < 0.5, big)
    c.ok("auto-straighten keeps plate + hole", c.st("S.paths.length") == 2, c.st("S.paths.length"))
    # level line: drag along a line 4° below horizontal -> picture turned -4°
    press(c, "#rotReset")
    c.click_btn("#rotLevel"); x0, y0 = 150, 200; L = 500
    p.evaluate("document.getElementById('status').textContent=''")
    c.drag_img((x0, y0), (x0 + L * math.cos(math.radians(4)), y0 + L * math.sin(math.radians(4))), steps=6); wait_traced(c)
    fine = c.st("S.rot.fine")
    c.ok("level line turns the picture by the drawn angle", abs(fine + 4) < 0.6, fine)
    c.ok("level tool returns to Contours", c.st("S.tool") == "contour")
    # ---------------------------------------------------------------- frames
    p.evaluate("document.getElementById('status').textContent=''"); p.set_input_files("#fileIn", IMG); wait_traced(c)
    p.locator("#sizeBy").select_option("width"); p.fill("#width", "10"); p.locator("#width").dispatch_event("change"); c.settle(500)
    base = ents(c.export_doc()); ab = bb([q for pl, _ in base for q in pl])
    p.locator("#frStyle").select_option("band"); p.fill("#frOff", "0.5"); p.fill("#frW", "0.5"); p.locator("#frW").dispatch_event("input")
    c.click_btn("#frAddBtn"); c.settle(300)
    c.ok("Add frame button switches the frame on", p.is_checked("#frOn") and p.locator("#svg .frame").count() >= 1)
    fmts = ["r2000", "torchmate", "r12"] if c.tag == "desktop-light" else ["r2000"]
    for k in SHAPES:
        p.locator("#frShape").select_option(k); c.settle(250)
        for f in fmts:
            p.locator("#dxfFmt").select_option(f); c.settle(150)
            el = ents(c.export_doc()); frame = isframe(el, ab) if f == "r2000" else None
            ob = bb([pt for q, _ in el for pt in q])
            if f == "r2000":
                fb = bb([pt for q in frame for pt in q]) if frame else None
                okb = fb and fb[0] <= ab[0] - 0.99 and fb[1] <= ab[1] - 0.99 and fb[2] >= ab[2] + 0.99 and fb[3] >= ab[3] + 0.99
                last = bb(el[-1][0])
                c.ok(f"frame {k}: 2 frame cuts, encloses art by offset+width, outer cut last", len(frame) == 2 and okb and abs(last[2] - last[0] - (fb[2] - fb[0])) < 1e-6, (len(frame or []), fb, ab))
                if k == "circle": c.ok("circle frame is round", abs((fb[2] - fb[0]) - (fb[3] - fb[1])) < 0.02, fb)
            else:
                c.ok(f"frame {k} {f}: audit clean, art + 2 rings, same bounds", len(el) == len(base) + 2 and ob[2] - ob[0] > ab[2] - ab[0] + 1.9, (len(el), ob))
    p.locator("#dxfFmt").select_option("r2000"); c.settle(100)
    # corner rounding + polygon sides + star options
    p.locator("#frShape").select_option("hexagon"); c.settle(200)
    c.ok("corner rounding shown for polygons", p.locator("#frCrRow").is_visible())
    n_sharp = c.page.evaluate("__i2d.frame().rings[0].length"); p.fill("#frCr", "0.3"); p.locator("#frCr").dispatch_event("input"); c.settle(200)
    c.ok("corner rounding adds arcs", p.evaluate("__i2d.frame().rings[0].length") > n_sharp * 3)
    p.fill("#frCr", "0"); p.locator("#frCr").dispatch_event("input")
    p.locator("#frShape").select_option("poly"); p.fill("#frSides", "7"); p.locator("#frSides").dispatch_event("input"); c.settle(200)
    c.ok("polygon N=7", p.evaluate("__i2d.frame().rings[0].length") == 7)
    # fixed size
    p.locator("#frShape").select_option("rect"); p.locator("#frFit").select_option("fixed"); p.fill("#frFW", "13"); p.fill("#frFH", "10"); p.locator("#frFH").dispatch_event("input"); c.settle(300)
    el = ents(c.export_doc()); fb = bb([pt for q in isframe(el, ab) for pt in q])
    c.ok("fixed size frame: outside 13 x 10 in", abs(fb[2] - fb[0] - 13) < 0.01 and abs(fb[3] - fb[1] - 10) < 0.01, fb)
    p.locator("#frShape").select_option("star"); c.settle(300)
    c.ok("art bigger than a fixed star frame -> warning", "does not fit" in p.text_content("#frNote"), p.text_content("#frNote"))
    p.locator("#frFit").select_option("auto"); p.locator("#frShape").select_option("octagon"); c.settle(200)
    # solid plate
    p.locator("#frStyle").select_option("single"); c.settle(250)
    el = ents(c.export_doc()); c.ok("solid plate: one outer frame cut", len(isframe(el, ab)) == 1 and len(el) == len(base) + 1)
    # weld
    p.locator("#frStyle").select_option("band"); p.locator("#frShape").select_option("rect"); p.fill("#frOff", "0"); p.locator("#frWeld").check(); c.settle(300)
    el = ents(c.export_doc()); c.ok("weld: art touching the frame is merged into it", len(el) < len(base) + 2 and len(isframe(el, ab)) >= 1, (len(el), len(base)))
    p.locator("#frWeld").uncheck(); c.settle(200)
    el = ents(c.export_doc()); c.ok("without weld the touching art stays separate", len(el) == len(base) + 2, len(el))
    p.fill("#frOff", "0.5"); p.locator("#frOff").dispatch_event("input"); c.settle(200)
    # tabs + table passes with a frame
    p.locator("#tabsAll").check(); c.settle(300)
    c.ok("tabs still planned with a frame", c.st("S.plan&&S.plan.stats.tabs>0"))
    p.locator("#tabsAll").uncheck(); c.settle(200)
    c.click_btn("#frRemoveBtn"); c.settle(300)
    el = ents(c.export_doc())
    c.ok("Remove frame: no frame in the DXF, art unchanged", not isframe(el, ab) and len(el) == len(base) and not p.is_checked("#frOn"))
    # ---------------------------------------------------------------- detect & remove an existing border
    p.evaluate("document.getElementById('status').textContent=''"); p.set_input_files("#fileIn", bordered); wait_traced(c)
    n = c.st("S.paths.length"); c.click_btn("#frDetect"); c.settle(300)
    c.ok("detect border (picture): ring of 2 cuts switched off", c.st("S.selected.size") == n - 2 and n == 5, (n, c.st("S.selected.size")))
    el = ents(c.export_doc()); c.ok("border gone from the DXF", len(el) == 3)
    c.click_btn("#undoEdit"); c.settle(200); c.ok("undo brings the border back", c.st("S.selected.size") == n)
    # ---------------------------------------------------------------- DXF import: vector rotate / flip
    c.click_btn("#srcDxf"); p.evaluate("document.getElementById('status').textContent=''"); p.set_input_files("#dxfIn", ring); wait_traced(c, ("Imported",))
    c.click_btn("#frDetect"); c.settle(300)
    el = ents(c.export_doc()); c.ok("detect border (DXF): only the two inner shapes remain", len(el) == 2, len(el))
    c.click_btn("#srcDxf"); p.evaluate("document.getElementById('status').textContent=''"); p.set_input_files("#dxfIn", plate); wait_traced(c, ("Imported",))
    press(c, "#rotR", ("DXF", "Imported", "Rotated"))
    c.settle(300); v = c.st("[S.vec.wIn,S.vec.hIn,S.paths.length]"); el = ents(c.export_doc()); w, h = ext(el)
    c.ok("DXF rotate 90°: 4 x 6 in, 2 cuts, vector (not re-traced)", abs(v[0] - 4) < 1e-6 and abs(v[1] - 6) < 1e-6 and v[2] == 2 and abs(w - 4) < 0.002 and abs(h - 6) < 0.002, (v, w, h))
    hole = [bb(q) for q, _ in el if bb(q)[2] - bb(q)[0] < 1.5][0]
    c.ok("DXF rotate 90° right: hole moved to the top", hole[1] > 3.5, hole)
    c.click_btn("#flipV"); c.settle(800)
    el = ents(c.export_doc()); hole = [bb(q) for q, _ in el if bb(q)[2] - bb(q)[0] < 1.5][0]
    c.ok("DXF flip vertical: hole at the bottom, size kept", hole[3] < 2.5 and abs(ext(el)[0] - 4) < 0.002, hole)
    c.click_btn("#rotReset"); c.settle(500); p.fill("#rotFine", "30"); p.locator("#rotFine").dispatch_event("change"); c.settle(800)
    el = ents(c.export_doc()); w, h = ext(el); a = math.radians(30)
    c.ok("DXF fine 30°: exact rotated bounds", abs(w - (6 * math.cos(a) + 4 * math.sin(a))) < 0.003 and abs(h - (6 * math.sin(a) + 4 * math.cos(a))) < 0.003 and len(el) == 2, (w, h))
    if c.mobile:
        for t in ("trace", "frame"):
            p.evaluate(f"__i2d.tab('{t}')"); c.settle(150)
            c.ok(f"iPhone: no sideways overflow on the {t} tab", p.evaluate("document.documentElement.scrollWidth") <= 391, p.evaluate("document.documentElement.scrollWidth"))
        p.evaluate("__i2d.tab('all')")
    c.click_btn("#rotReset"); c.settle(500)
    w, h = ext(ents(c.export_doc())); c.ok("DXF reset rotation: back to 6 x 4", abs(w - 6) < 0.002 and abs(h - 4) < 0.002, (w, h))


if __name__ == "__main__":
    FILES = make_files()
    run(main, "rotate + frame")
