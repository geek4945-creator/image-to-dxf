"""Signs tab (b13) browser tests: layout, text, size, bridges, mounting holes, every design exports clean (3 formats),
send to editor, imported DXF / picture layers (weld vs subtract), presets, help, reset, iPhone overflow, light/dark."""
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _webctx import *
import ezdxf

IMG = os.path.join(HERE, "test_image.png")
VER = json.load(open(os.path.join(HERE, "..", "docs", "version.json")))
FORMATS = ["r2000", "torchmate", "r12"]


def rings_of(doc):
    out = []
    for e in doc.modelspace():
        t = e.dxftype()
        if t == "LWPOLYLINE":
            out.append([(float(x), float(y)) for x, y in e.get_points("xy")])
        elif t == "POLYLINE":
            out.append([(float(v.dxf.location.x), float(v.dxf.location.y)) for v in e.vertices])
    return out


def inside(pt, ring):
    x, y = pt; c = False; n = len(ring)
    for i in range(n):
        a, b = ring[i], ring[i - 1]
        if (a[1] > y) != (b[1] > y) and x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]:
            c = not c
    return c


def depths(rings):
    bbs = [(min(p[0] for p in r), min(p[1] for p in r), max(p[0] for p in r), max(p[1] for p in r)) for r in rings]
    ds = []
    for i, r in enumerate(rings):
        pt = r[0]; d = 0
        for j, q in enumerate(rings):
            if i == j: continue
            b = bbs[j]
            if pt[0] < b[0] or pt[0] > b[2] or pt[1] < b[1] or pt[1] > b[3]: continue
            if inside(pt, q): d += 1
        ds.append(d)
    return ds


def box(rings):
    xs = [p[0] for r in rings for p in r]; ys = [p[1] for r in rings for p in r]
    return min(xs), min(ys), max(xs), max(ys)


def mk_dxfs(tmp):
    a = ezdxf.new("R2010"); a.units = ezdxf.units.IN; m = a.modelspace()
    m.add_lwpolyline([(0, 0), (6, 0), (6, 3), (0, 3)], close=True)          # 6 x 3 plate-ish rectangle
    pa = os.path.join(tmp, "layer_a.dxf"); a.saveas(pa)
    b = ezdxf.new("R2010"); b.units = ezdxf.units.IN; m = b.modelspace()
    m.add_circle((0, 0), 1.5); m.add_circle((0, 0), 0.5)                      # ring: 3 in across with a 1 in hole
    m.add_lwpolyline([(1.5, -0.1), (4, -0.1), (4, 0.1), (1.5, 0.1)], close=True)   # a bar sticking out
    pb = os.path.join(tmp, "layer_b.dxf"); b.saveas(pb)
    return pa, pb


def main(c):
    p = c.page
    p.on("dialog", lambda d: d.accept()); p.set_default_timeout(15000)
    p.goto(URL)
    p.evaluate("localStorage.removeItem('i2d.signs.cur')")
    p.goto(URL)
    S = lambda js, *a: p.evaluate(js, *a)
    # ---- tab: its own tab, separate from everything else
    c.ok("Signs tab button exists", p.locator("#tab_signs").count() == 1)
    c.click_btn("#tab_signs"); p.wait_for_function("window.I2D_SIGNS && I2D_SIGNS.ready()"); c.settle(900)
    c.ok("own tab: sign panel + preview visible, trace panels hidden", p.locator("#s-signs").is_visible() and p.locator("#signView").is_visible() and p.locator("#s-proc").is_hidden() and p.locator("#s-frame").is_hidden() and p.locator("#view").is_hidden())
    c.ok("other tabs hide the sign panel", (c.click_btn("#tab_frame") or True) and p.locator("#s-signs").is_hidden() and p.locator("#signView").is_hidden())
    c.click_btn("#tab_all"); c.ok("'All' tab does not mix the signs in", p.locator("#s-signs").is_hidden() and p.locator("#s-fold").is_visible())
    c.click_btn("#tab_signs"); c.settle(500)
    c.ok("version is b13", VER["build"].endswith("b13") and VER["build"] in p.text_content("#verBuild"), p.text_content("#verBuild"))
    # ---- gallery
    cards = p.locator("#sgGallery .sgcard"); c.ok("design gallery has 13 cards", cards.count() == 13, cards.count())
    c.settle(2500)
    ink = S("[...document.querySelectorAll('#sgGallery .sgcard svg')].filter(s=>s.querySelector('path.sgsolid')&&s.querySelector('path.sgsolid').getAttribute('d').length>200).length")
    c.ok("every card has a rendered thumbnail", ink == 13, ink)
    # ---- text renders, dimensions in inches
    c.ok("preview path drawn", S("document.querySelector('#sgSvg path.sgsolid').getAttribute('d').length") > 500)
    c.ok("dimension labels show inches", "16 in" in p.text_content("#sgDimW") and "7 in" in p.text_content("#sgDimH"), (p.text_content("#sgDimW"), p.text_content("#sgDimH")))
    r = S("(()=>{const r=__lastSign; return {W:r.W,H:r.H,n:r.rings.length,letters:r.info.letters}})()")
    c.ok("name sign is 16 x 7 in with letters", abs(r["W"] - 16) < 0.01 and abs(r["H"] - 7) < 0.01 and r["letters"] >= 8, r)
    p.fill("#sgW", "20"); c.settle(500); p.select_option("#sgBy", "width"); c.settle(500)
    r = S("({W:__lastSign.W,H:__lastSign.H})"); c.ok("width locked at 20 in, height follows the text", abs(r["W"] - 20) < 0.01 and 2 < r["H"] < 40, r)
    p.select_option("#sgBy", "both"); p.fill("#sgW", "12"); p.fill("#sgH", "5"); c.settle(500)
    r = S("({W:__lastSign.W,H:__lastSign.H})"); c.ok("both set: 12 x 5 in", abs(r["W"] - 12) < 0.01 and abs(r["H"] - 5) < 0.01, r)
    # ---- islands bridged vs dropped
    p.fill(".sgline .sgt", "BOOP 4698"); c.settle(500)
    d = c.download("#sgDl"); doc = read_dxf(d); rg = rings_of(doc); dp = depths(rg)
    c.ok("auto-bridge: no loose island (no ring nested two deep)", max(dp) <= 1, max(dp))
    isl = S("__lastSign.info.islands"); c.ok("centres were detected and bridged", isl >= 7 and S("__lastSign.info.looseLeft") == 0, isl)
    p.select_option("#sgBridge", "drop"); c.settle(500)
    rg = rings_of(read_dxf(c.download("#sgDl"))); dp = depths(rg)
    c.ok("let-them-drop: centres are loose islands", max(dp) >= 2 and sum(1 for x in dp if x == 2) >= 7, sorted(set(dp)))
    p.select_option("#sgBridge", "auto"); p.select_option("#sgBn", "2"); c.settle(500)
    c.ok("two bridges per centre", S("__lastSign.info.bridges") >= 2 * S("__lastSign.info.islands") - 4, S("[__lastSign.info.bridges,__lastSign.info.islands]"))
    p.select_option("#sgBn", "1")
    # ---- mounting holes
    p.select_option("#sgMount", "none"); c.settle(300); n0 = S("__lastSign.rings.length")
    p.select_option("#sgMount", "four"); c.settle(500)
    rg = rings_of(read_dxf(c.download("#sgDl"))); holes = [r for r in rg if abs((max(x for x, _ in r) - min(x for x, _ in r)) - 0.375) < 0.01 and abs((max(y for _, y in r) - min(y for _, y in r)) - 0.375) < 0.01]
    c.ok("4 mounting holes of 0.375 in", len(holes) == 4 and S("__lastSign.rings.length") == n0 + 4, (len(holes), S("__lastSign.rings.length"), n0))
    p.select_option("#sgMount", "top2"); c.settle(400); c.ok("2 top holes", S("__lastSign.info.holes") == 2)
    p.select_option("#sgMount", "side2"); c.settle(400); c.ok("2 side holes", S("__lastSign.info.holes") == 2)
    p.select_option("#sgMount", "none")
    # ---- fonts
    bad = S("""(()=>{const out=[]; ['archivo','alfa','anton','rye','lobster','saira','stardos'].forEach(f=>{ const cfg=I2D_SIGNS.readCfg(); cfg.font=f; cfg.lines=[{t:'BOP 8 Ag',size:100,weight:'reg',font:''}]; const r=I2D_SIGNS.compute(cfg); if(!(r.rings.length>=6)||r.info.looseLeft) out.push([f,r.rings.length,r.info.looseLeft]); }); return out; })()""")
    c.ok("all 7 bundled fonts render and bridge", bad == [], bad)
    # ---- help bubbles on every control
    miss = S("""[...document.querySelectorAll('#s-signs input[id], #s-signs select[id], #s-signs button[id]')].filter(e=>!(e.nextElementSibling&&e.nextElementSibling.classList.contains('hlp'))&&!(e.closest('label')&&e.closest('label').querySelector('button.hlp'))).map(e=>e.id)""")
    c.ok("help bubble on every control", miss == [], miss)
    c.click_btn("#s-signs button.hlp >> nth=3"); c.settle(150); c.ok("help bubble opens", p.locator(".bubble:visible").count() == 1); p.keyboard.press("Escape")
    # ---- every design: clean audit, bounds, inner first, no loose islands, three formats
    ids = S("I2D_SIGNS.presets.map(x=>x.id)")
    for k, pid in enumerate(ids):
        c.click_btn(f"#sgGallery .sgcard[data-id={pid}]"); c.settle(450)
        cfg = S("(id)=>I2D_SIGNS.presetCfg(id)", pid); fmts = FORMATS if (c.tag == "desktop-light" or pid in ("name", "ranch", "raised")) else [FORMATS[k % 3]]
        for f in fmts:
            p.select_option("#sgFmt", f); c.settle(80)
            doc = read_dxf(c.download("#sgDl")); rg = rings_of(doc)
            c.ok(f"{pid}/{f}: closed cuts present", len(rg) >= 5, len(rg))
            if f == "torchmate": c.ok(f"{pid}: TorchMate single CUT layer, AC1009", doc.dxfversion == "AC1009" and {e.dxf.layer for e in doc.modelspace()} == {"CUT"})
            if f == "r12": c.ok(f"{pid}: R12 AC1009", doc.dxfversion == "AC1009")
            if f == "r2000": c.ok(f"{pid}: R2000", doc.dxfversion == "AC1015", doc.dxfversion)
            b = box(rg); w, h = b[2] - b[0], b[3] - b[1]
            ew, eh = {"ribbon": (20, 12), "raised": (18, None)}.get(pid, (cfg["W"], cfg["H"]))
            c.ok(f"{pid}/{f}: bounds {ew} x {eh}", abs(w - ew) < 0.02 and (eh is None or abs(h - eh) < 0.02), (round(w, 3), round(h, 3)))
            dp = depths(rg)
            c.ok(f"{pid}/{f}: no loose islands", max(dp) <= 1, max(dp))
            if f == "r2000":
                c.ok(f"{pid}: inner cuts first, outer plate last", all(dp[i] >= dp[i + 1] for i in range(len(dp) - 1)) and dp[-1] == 0, dp[:3] + dp[-3:])
                c.ok(f"{pid}: single piece", S("__lastSign.info.parts") == 1, S("__lastSign.warn"))
    p.select_option("#sgFmt", "r2000")
    # ---- raised: a rail joins the letters; plate shapes
    c.click_btn("#sgGallery .sgcard[data-id=name]"); c.settle(400)
    for sh in ["rect", "round", "arch", "ellipse", "circle", "stadium", "hexagon", "octagon", "diamond", "shield"]:
        p.select_option("#sgShape", sh); c.settle(300)
        rg = rings_of(read_dxf(c.download("#sgDl"))); c.ok(f"plate shape {sh} exports clean, centres bridged", len(rg) >= 5 and max(depths(rg)) <= 1 and S("__lastSign.info.looseLeft") == 0, (len(rg), S("__lastSign.warn")))
    # ---- send to editor
    c.click_btn("#sgGallery .sgcard[data-id=address]"); c.settle(500)
    n = S("__lastSign.rings.length"); c.click_btn("#sgSend")
    p.wait_for_function("document.getElementById('status').textContent.startsWith('The sign is open') || document.getElementById('status').classList.contains('err')", timeout=20000); c.settle(500)
    c.ok("send to editor: Trace tab opens with the cuts", S("document.body.dataset.tab") == "trace" and c.count() >= n - 2, (c.count(), n))
    ext = c.st("S.vec&&S.vec.wIn"); c.ok("editor has the sign at 14 in wide", ext and abs(ext - 14) < 0.02, ext)
    d = c.export_doc(); bb = bbox(polys(d)); c.ok("main editor exports the sign (14 x 8 in)", abs(bb[2] - bb[0] - 14) < 0.02 and abs(bb[3] - bb[1] - 8) < 0.02, bb)
    c.click_btn("#tab_signs"); c.settle(500)
    # ---- layers: two ezdxf DXFs + text, weld vs subtract
    pa, pb = mk_dxfs(TMP)
    p.evaluate("I2D_SIGNS.setCfg(I2D_SIGNS.presetCfg('plain'))"); p.select_option("#sgShape", "rect"); p.fill("#sgW", "20"); p.fill("#sgH", "10"); p.fill(".sgline .sgt", "HI")
    p.select_option("#sgFit", "fixed"); p.fill("#sgCap", "2"); p.fill("#sgTy", "3"); c.settle(500)
    base = S("__lastSign.rings.length")
    p.set_input_files("#sgImpDxf", [pa, pb]); c.settle(1200)
    c.ok("two imported layers listed", p.locator("#sgItems .sgitem").count() == 2, p.locator("#sgItems .sgitem").count())
    names = S("I2D_SIGNS.state.items.map(i=>i.name)"); c.ok("layer names from the files", names == ["layer_a", "layer_b"], names)
    ws = S("I2D_SIGNS.state.items.map(i=>+i.w.toFixed(3))"); c.ok("DXF layers keep their real size (6 in and 5.5 in wide)", abs(ws[0] - 6) < 0.01 and abs(ws[1] - 5.5) < 0.01, ws)
    def setrow(i, cls, v):
        loc = p.locator(f"#sgItems .sgitem:nth-child({i}) .{cls}"); loc.fill(str(v)); c.settle(350)
    setrow(1, "iy", -1.5); setrow(2, "ix", -7); setrow(2, "iy", 1)
    rg = rings_of(read_dxf(c.download("#sgDl"))); b = box(rg)
    c.ok("cut-out layers add cuts, plate stays 20 x 10", len(rg) > base + 2 and abs(b[2] - b[0] - 20) < 0.02 and abs(b[3] - b[1] - 10) < 0.02, (len(rg), base, b))
    c.ok("6 x 3 rectangle cut out of the plate", any(abs((max(x for x, _ in r) - min(x for x, _ in r)) - 6) < 0.02 and abs((max(y for _, y in r) - min(y for _, y in r)) - 3) < 0.02 for r in rg))
    c.ok("no loose islands with layers (ring centre bridged)", max(depths(rg)) <= 1 and S("__lastSign.info.looseLeft") == 0, (max(depths(rg)), S("__lastSign.info.looseLeft")))
    # move layer A beyond the right edge, weld vs subtract
    # hide B so only A matters
    p.locator("#sgItems .sgitem:nth-child(2) .iv").uncheck(); c.settle(300)
    setrow(1, "ix", 11)
    rg = rings_of(read_dxf(c.download("#sgDl"))); b = box(rg)
    c.ok("subtract at the edge: notch, outline stays 20 in wide", abs(b[2] - b[0] - 20) < 0.02, b)
    d_sub = depths(rg)
    p.locator("#sgItems .sgitem:nth-child(1) .im").select_option("weld"); c.settle(500)
    doc = read_dxf(c.download("#sgDl")); rg = rings_of(doc); b = box(rg)
    c.ok("weld: art joins the plate, outline grows to 24 in", abs(b[2] - b[0] - 24) < 0.02 and abs(b[3] - b[1] - 10) < 0.02, b)
    c.ok("weld: one piece, clean audit", S("__lastSign.info.parts") == 1 and max(depths(rg)) <= 1)
    p.locator("#sgItems .sgitem:nth-child(1) .im").select_option("separate"); setrow(1, "ix", 14); c.settle(400)
    rg = rings_of(read_dxf(c.download("#sgDl"))); b = box(rg)
    c.ok("separate part: own closed cut beside the plate", abs(b[2] - b[0] - 27) < 0.05 and not S("__lastSign.warn.length"), (b, S("__lastSign.warn")))
    p.locator("#sgItems .sgitem:nth-child(1) .im").select_option("subtract"); setrow(1, "ix", 0)
    # layer B ops: show, rotate, mirror, scale, reorder, move
    p.locator("#sgItems .sgitem:nth-child(2) .iv").check(); setrow(2, "iw", 4); setrow(2, "ir", 90); p.locator("#sgItems .sgitem:nth-child(2) .imr").check(); c.settle(300)
    it = S("I2D_SIGNS.state.items[1]"); c.ok("layer B scaled to 4 in, rotated 90, mirrored", abs(it["w"] - 4) < 1e-6 and it["rot"] == 90 and it["mir"] is True, it)
    p.locator("#sgItems .sgitem:nth-child(2) .iup").click(); c.settle(300)
    c.ok("reorder moves layer B first", S("I2D_SIGNS.state.items.map(i=>i.name)") == ["layer_b", "layer_a"])
    x0 = S("I2D_SIGNS.state.items[0].x"); p.locator("#sgItems .sgitem:nth-child(1) .in[data-d='1,0']").click(); c.settle(300)
    c.ok("nudge moves the layer 0.25 in", abs(S("I2D_SIGNS.state.items[0].x") - x0 - 0.25) < 1e-6)
    rg = rings_of(read_dxf(c.download("#sgDl"))); c.ok("two layers + text export clean", max(depths(rg)) <= 1 and S("__lastSign.info.looseLeft") == 0)
    # picture layer and trace-tab layer
    nprev = S("__lastSign.rings.length")
    p.set_input_files("#sgImpImg", IMG); c.settle(1500)
    c.ok("picture imported as a traced layer", S("I2D_SIGNS.state.items.length") == 3 and S("I2D_SIGNS.state.items[2].kind") == "image", S("I2D_SIGNS.state.items.map(i=>i.kind)"))
    rg = rings_of(read_dxf(c.download("#sgDl"))); c.ok("picture layer exports clean", len(rg) > nprev and max(depths(rg)) <= 1, (len(rg), nprev, max(depths(rg))))
    # save design with the imported layers, reset, load
    p.fill("#sgPresetName", "T1"); c.click_btn("#sgPSave"); c.settle(300)
    c.click_btn("#sgReset"); c.settle(500)
    c.ok("tab reset: back to the starting design, no layers", S("I2D_SIGNS.state.items.length") == 0 and S("I2D_SIGNS.state.lines[0].t") == "YOUR NAME" and abs(S("__lastSign.W") - 16) < 0.01)
    p.select_option("#sgPSel", "T1"); c.click_btn("#sgPLoad"); c.settle(900)
    c.ok("saved design brings the imported layers back", S("I2D_SIGNS.state.items.length") == 3 and S("I2D_SIGNS.state.items[0].mp.length") > 0 and S("I2D_SIGNS.state.lines[0].t") == "HI", S("I2D_SIGNS.state.items.map(i=>i.name)"))
    c.click_btn("#sgPDel"); c.settle(200)
    # persistence across reload
    p.fill(".sgline .sgt", "KEEP ME"); c.settle(900)
    p.goto(URL); p.evaluate("__i2d.tab('signs')"); p.wait_for_function("window.I2D_SIGNS && I2D_SIGNS.ready()"); c.settle(600)
    c.ok("sign is remembered after a reload", S("I2D_SIGNS.state.lines[0].t") == "KEEP ME", S("I2D_SIGNS.state.lines[0].t"))
    # pick up the Trace tab contours
    p.set_input_files("#fileIn", IMG); p.wait_for_function("document.getElementById('status').textContent.startsWith('Traced')", timeout=20000); c.settle(400)
    c.click_btn("#tab_signs"); c.settle(400); c.click_btn("#sgImpEd"); c.settle(800)
    c.ok("'From Trace tab' adds the traced contours as a layer", S("I2D_SIGNS.state.items.some(i=>i.kind==='editor')"), S("document.getElementById('status').textContent"))
    # ---- add a built-in decoration, delete it
    n = S("I2D_SIGNS.state.items.length"); p.select_option("#sgAddMotif", "pine"); c.click_btn("#sgAddBtn"); c.settle(500)
    c.ok("decoration added as a layer", S("I2D_SIGNS.state.items.length") == n + 1)
    p.locator("#sgItems .sgitem:last-child .idel").click(); c.settle(300); c.ok("layer deleted", S("I2D_SIGNS.state.items.length") == n)
    # ---- global reset also resets the Signs tab
    c.click_btn("#sgGallery .sgcard[data-id=family]"); c.settle(400)
    p.evaluate("__i2d.reset(true)"); c.settle(900)
    c.ok("global reset returns the Signs tab to the starting design", S("I2D_SIGNS.state.lines[0].t") == "YOUR NAME" and abs(S("__lastSign.W") - 16) < 0.01, S("I2D_SIGNS.state.lines[0].t"))
    # ---- millimetres
    c.click_btn("#tab_signs"); p.select_option("#sgUnit", "mm"); c.settle(700)
    c.ok("width field converted to mm", abs(float(p.input_value("#sgW")) - 406.4) < 0.1, p.input_value("#sgW"))
    rg = rings_of(read_dxf(c.download("#sgDl"))); b = box(rg); c.ok("mm export: 406.4 x 177.8", abs(b[2] - b[0] - 406.4) < 0.1 and abs(b[3] - b[1] - 177.8) < 0.1, b)
    p.select_option("#sgUnit", "in"); c.settle(500)
    # ---- iPhone: no horizontal overflow, controls inside the viewport
    c.click_btn("#tab_signs"); c.settle(400)
    ov = S("document.documentElement.scrollWidth - innerWidth"); c.ok("no horizontal overflow", ov <= 1, ov)
    out = S("""[...document.querySelectorAll('#s-signs *, #signView *')].filter(e=>{const r=e.getBoundingClientRect(); return r.width>0&&r.height>0&&(r.right>innerWidth+1||r.left<-1)&&!e.closest('svg')}).map(e=>(e.id||e.className||e.tagName)+':'+Math.round(e.getBoundingClientRect().right)).slice(0,6)""")
    c.ok("every control inside the viewport", out == [], out)
    if c.mobile:
        sm = S("[...document.querySelectorAll('#s-signs button:not(.hlp), #s-signs select, #s-signs input[type=text]')].filter(e=>{const r=e.getBoundingClientRect(); return r.width>0&&r.height<30}).map(e=>e.id||e.className).slice(0,5)")
        c.ok("touch targets are not tiny", len(sm) <= 4, sm)


if __name__ == "__main__":
    run(main, "Signs b13")
