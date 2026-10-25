"""DXF import (Hard 1.5 b11): sample files made with ezdxf are imported in the browser, checked for shape count, real size
in inches and holes, then re-exported (ezdxf audit clean, same bounding box)."""
import math, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _webctx import *
import ezdxf
from ezdxf import bbox as ebbox

SAMPLES = {}


def make_samples():
    # 1) R2000 LWPOLYLINE with bulges: 6 x 4 in rounded rectangle (r 0.5) + 1 in circle hole made of two bulge arcs
    d = ezdxf.new("R2000"); d.header["$INSUNITS"] = 1; m = d.modelspace(); b = math.tan(math.pi / 8)
    m.add_lwpolyline([(0.5, 0, 0, 0, 0), (5.5, 0, 0, 0, b), (6, 0.5, 0, 0, 0), (6, 3.5, 0, 0, b), (5.5, 4, 0, 0, 0), (0.5, 4, 0, 0, b), (0, 3.5, 0, 0, 0), (0, 0.5, 0, 0, b)], format="xyseb", close=True)
    m.add_lwpolyline([(2.5, 2, 0, 0, 1), (3.5, 2, 0, 0, 1)], format="xyseb", close=True)
    SAMPLES["lw"] = (d, 2, 1, 6.0, 4.0)
    # 2) R12 POLYLINE, no $INSUNITS -> read as inches: 8 x 5 plate with a 2 x 1 slot
    d = ezdxf.new("R12"); m = d.modelspace()
    m.add_polyline2d([(10, 10), (18, 10), (18, 15), (10, 15)], close=True)
    m.add_polyline2d([(13, 12), (15, 12), (15, 13), (13, 13)], close=True)
    SAMPLES["r12"] = (d, 2, 1, 8.0, 5.0)
    # 3) loose LINE + ARC obround 120 x 40 mm (segments shuffled / reversed) with a CIRCLE hole, $INSUNITS = mm
    d = ezdxf.new("R2000"); d.header["$INSUNITS"] = 4; m = d.modelspace()
    m.add_arc((100, 20), 20, 270, 90); m.add_line((20, 40), (100, 40)); m.add_circle((60, 20), 10)
    m.add_line((20, 0), (100, 0)); m.add_arc((20, 20), 20, 90, 270)
    SAMPLES["loose"] = (d, 2, 1, 120 / 25.4, 40 / 25.4)
    # 4) closed spline + an INSERT of a block (1 in square, scaled 2, rotated 90) + an ELLIPSE
    d = ezdxf.new("R2000"); d.header["$INSUNITS"] = 1; m = d.modelspace()
    m.add_open_spline([(0, 0), (3, -1), (6, 2), (5, 5), (2, 6), (-1, 3), (0, 0)], degree=3)            # control points (how CAD saves splines)
    m.add_rational_spline([(14, 0), (16, 0), (16, 2)], [1, 0.70710678, 1], degree=2)                   # rational: exact quarter circle r 2 ...
    m.add_line((16, 2), (14, 2)); m.add_line((14, 2), (14, 0))                                         # ... closed by two lines
    blk = d.blocks.new("SQ", base_point=(0.5, 0.5)); blk.add_lwpolyline([(0, 0), (1, 0), (1, 1), (0, 1)], close=True)
    m.add_blockref("SQ", (10, 2), dxfattribs={"xscale": 2, "yscale": 2, "rotation": 90})
    m.add_ellipse((10, 6), major_axis=(1.5, 0), ratio=0.5)
    e = ebbox.extents(m, fast=False)
    SAMPLES["spline"] = (d, 4, 0, e.size.x, e.size.y)
    for k, (doc, *_) in SAMPLES.items():
        p = os.path.join(TMP, f"sample-{k}.dxf"); doc.saveas(p); SAMPLES[k] = (p,) + SAMPLES[k][1:]


def imp(c, path, via="input"):
    p = c.page
    p.evaluate("document.getElementById('status').textContent=''")
    if via == "input":
        c.click_btn("#srcDxf"); p.set_input_files("#dxfIn", path)
    else:                                  # drop onto the existing image drop area
        txt = open(path).read()
        p.evaluate("""([t,n])=>{const dt=new DataTransfer(); dt.items.add(new File([t],n,{type:''}));
          document.getElementById('drop').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt}));}""", [txt, os.path.basename(path)])
    p.wait_for_function("document.getElementById('status').textContent.startsWith('Imported')", timeout=20000); c.settle(300)


def ext(doc):
    xs, ys = [], []
    for e in doc.modelspace():
        if e.dxftype() == "LWPOLYLINE": pts = [(x, y) for x, y in e.get_points("xy")]
        elif e.dxftype() == "POLYLINE": pts = [(v.dxf.location.x, v.dxf.location.y) for v in e.vertices]
        else: continue
        xs += [x for x, _ in pts]; ys += [y for _, y in pts]
    return max(xs) - min(xs), max(ys) - min(ys)


def main(c):
    p = c.page; p.on("dialog", lambda d: d.accept()); p.set_default_timeout(10000)
    p.goto(URL); p.evaluate("__i2d.tab('all')")
    for k, (path, n, holes, w, h) in SAMPLES.items():
        imp(c, path, "drop" if k == "loose" else "input")
        got = c.st("[S.paths.length, S.items.filter(i=>i.hole).length, S.vec.wIn, S.vec.hIn, S.lines.length]")
        c.ok(f"{k}: {n} closed cuts, {holes} hole(s), no loose lines", got[0] == n and got[1] == holes and got[4] == 0, got)
        c.ok(f"{k}: real size {w:.4f} x {h:.4f} in", abs(got[2] - w) < 0.003 and abs(got[3] - h) < 0.003, got)
        so = p.text_content("#sizeOut"); mw, mh = map(float, re.search(r"measure ([\d.]+) × ([\d.]+) in", so).groups())
        c.ok(f"{k}: size readout shows the file size", abs(mw - w) < 0.0015 and abs(mh - h) < 0.0015, so)
        doc = c.export_doc(); ew, eh = ext(doc)
        c.ok(f"{k}: export audit clean, same size", abs(ew - w) < 0.003 and abs(eh - h) < 0.003 and doc.header.get("$INSUNITS") == 1, (ew, eh))
    # fit-point-only spline (no control points stored): approximated through the fit points
    d = ezdxf.new("R2000"); d.header["$INSUNITS"] = 1; d.modelspace().add_spline(fit_points=[(0, 0), (3, 1), (5, 4), (2, 6), (-1, 3), (0, 0)])
    fp = os.path.join(TMP, "sample-fit.dxf"); d.saveas(fp); e = ebbox.extents(d.modelspace(), fast=False); imp(c, fp); fw, fh = c.st("[S.vec.wIn,S.vec.hIn]")
    c.ok("fit-point spline: one closed cut within 2 % of CAD size", c.st("S.paths.length") == 1 and abs(c.st("S.vec.wIn") / e.size.x - 1) < 0.02 and abs(c.st("S.vec.hIn") / e.size.y - 1) < 0.02, (c.st("[S.vec.wIn,S.vec.hIn]"), e.size))
    # TorchMate re-export + round trip of our own export
    p.locator("#dxfFmt").select_option("torchmate"); c.settle(100)
    path = c.download(); d = read_dxf(path); ew, eh = ext(d)
    c.ok("TorchMate export of an import keeps size", abs(ew - fw) < 0.003 and abs(eh - fh) < 0.003, (ew, eh))
    p.locator("#dxfFmt").select_option("r2000"); c.settle(100)
    imp(c, path)
    c.ok("re-import of our own export: same count and size", c.st("S.paths.length") == 1 and abs(c.st("S.vec.wIn") - fw) < 0.003 and abs(c.st("S.vec.hIn") - fh) < 0.003)
    # existing tools work on imported cuts
    imp(c, SAMPLES["lw"][0])
    p.locator("#insideFirst").check(); c.settle(300)
    pl = polys(c.export_doc()); b0 = bbox([pl[0]])
    c.ok("inner cut first on an import", len(pl) == 2 and b0[2] - b0[0] < 1.5, b0)
    p.locator("#tabsAll").check(); c.settle(300)
    c.ok("tabs on imported outer cut", c.st("S.plan.stats.tabs") >= 1, c.st("S.plan.stats"))
    p.locator("#tabsAll").uncheck(); p.locator("#insideFirst").uncheck(); p.locator("#showOrder").uncheck(); c.settle(200)
    p.click("#list li[data-id='1']"); c.settle(200)
    doc = c.export_doc(); c.ok("deselecting the hole removes it from the export", len(polys(doc)) == 1)
    p.click("#list li[data-id='1']"); c.settle(200)
    p.evaluate("(()=>{const e=document.getElementById('threshold');e.value=40;e.dispatchEvent(new Event('input',{bubbles:true}))})()"); c.settle(600)
    c.ok("processing sliders do not re-trace an import", c.st("S.paths.length") == 2 and abs(c.st("S.vec.wIn") - 6) < 1e-9)
    p.locator("#unit").select_option("mm"); c.settle(400)
    pl = polys(c.export_doc()); b = bbox(pl)
    c.ok("units mm: import exports 152.4 x 101.6 mm", abs(b[2] - b[0] - 152.4) < 0.05 and abs(b[3] - b[1] - 101.6) < 0.05, b)
    p.locator("#unit").select_option("in"); c.settle(400)
    c.click_btn("#resetDefaults"); c.settle(600)
    so = p.text_content("#sizeOut"); c.ok("reset keeps the import at 1:1", "6.000 × 4.000 in" in so, so)
    c.settle(800); p.evaluate("__i2d.tab('history')")
    p.wait_for_function("document.querySelectorAll('#histList .hitem').length>=4", timeout=10000)
    c.ok("import saved to history", p.locator("#histList .hitem b", has_text="sample-lw.dxf").count() >= 1)
    it = p.locator("#histList .hitem", has_text="sample-spline.dxf").first; it.scroll_into_view_if_needed(); it.locator("button[data-act=open]").click()
    p.wait_for_function("document.getElementById('status').textContent.startsWith('Reopened')", timeout=20000); c.settle(300)
    c.ok("history reopens a DXF", c.st("S.vec&&S.paths.length") == 4)
    p.evaluate("__i2d.tab('all')")
    # a picture after a DXF gets the user's own size settings back
    p.set_input_files("#fileIn", os.path.join(HERE, "test_image.png"))
    p.wait_for_function("document.getElementById('status').textContent.startsWith('Traced')", timeout=20000); c.settle(300)
    c.ok("image after DXF: size mode restored, traced normally", p.input_value("#sizeBy") == "width" and not c.st("S.vec") and c.count() > 0, p.input_value("#sizeBy"))
    # binary DXF -> clear message
    bp = os.path.join(TMP, "bin.dxf"); open(bp, "wb").write(b"AutoCAD Binary DXF\r\n\x1a\x00" + b"\x00" * 40)
    c.click_btn("#srcDxf"); p.set_input_files("#dxfIn", bp); c.settle(500)
    c.ok("binary DXF explained", "binary DXF" in p.text_content("#status"), p.text_content("#status"))


if __name__ == "__main__":
    make_samples()
    run(main, "DXF import")
