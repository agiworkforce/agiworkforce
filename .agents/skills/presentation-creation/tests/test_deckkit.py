import importlib.util
import io
import json
import os
import re
import shutil
import stat
import struct
import subprocess
import sys
import tempfile
import unittest
import zipfile
import zlib
import xml.etree.ElementTree as ET

SCRIPTS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "scripts")
sys.path.insert(0, SCRIPTS)
sys.dont_write_bytecode = True
import deck_check  # noqa: E402
import deckkit  # noqa: E402
import edit_deck  # noqa: E402
import render_deck  # noqa: E402
import selfcheck  # noqa: E402


png_bytes = selfcheck.png_bytes
SINK = selfcheck.EVERY_LAYOUT_SLIDES


class Workspace(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix="deckkit-test-")
        self.addCleanup(shutil.rmtree, self.dir, True)

    def path(self, name):
        return os.path.join(self.dir, name)

    def kitchen_sink(self, name="sink.pptx"):
        out = self.path(name)
        deck = selfcheck.build_every_layout(out, self.path("photo.png"))
        return out, deck


class Palettes(unittest.TestCase):
    def test_built_in_palettes_meet_contrast_rules(self):
        for name in deckkit.PALETTES:
            colors = deckkit.resolve_palette(name)
            self.assertGreaterEqual(deckkit.contrast(colors["ink"], colors["bg"]), 7.0, name)
            self.assertGreaterEqual(deckkit.contrast(colors["bg"], colors["accent"]), 4.5, name)

    def test_low_contrast_custom_palette_is_refused(self):
        bad = dict(deckkit.PALETTES["evergreen"], muted="BBBBBB")
        with self.assertRaises(deckkit.PaletteError):
            deckkit.resolve_palette(bad)

    def test_unknown_palette_name_is_refused(self):
        with self.assertRaises(deckkit.PaletteError):
            deckkit.resolve_palette("neon")


class Metrics(unittest.TestCase):
    def test_width_uses_arial_advance_widths(self):
        self.assertAlmostEqual(deckkit.text_width("Hello", 10), 22.78, places=2)
        self.assertGreater(deckkit.text_width("Hello", 10, bold=True), deckkit.text_width("Hello", 10))

    def test_wrapping_counts_lines(self):
        text = "word " * 40
        self.assertEqual(deckkit.count_lines(text.strip(), 20, False, 10000), 1)
        self.assertGreater(deckkit.count_lines(text.strip(), 20, False, 300), 3)

    def test_long_word_is_split_across_lines(self):
        self.assertGreater(deckkit.count_lines("x" * 200, 20, False, 100), 5)


class Building(Workspace):
    def test_every_layout_builds_a_valid_package(self):
        out, deck = self.kitchen_sink()
        self.assertEqual(deck_check.validate_package(out), [])
        with zipfile.ZipFile(out) as z:
            names = z.namelist()
            self.assertEqual(names[0], "[Content_Types].xml")
            for name in names:
                if name.endswith((".xml", ".rels")):
                    ET.fromstring(z.read(name))
            self.assertEqual(len([n for n in names if re.match(r"ppt/slideLayouts/slideLayout\d+\.xml$", n)]), len(deck.layouts))
            slides = [n for n in names if re.match(r"ppt/slides/slide\d+\.xml$", n)]
            notes = [n for n in names if re.match(r"ppt/notesSlides/notesSlide\d+\.xml$", n)]
            self.assertEqual(len(notes), len(slides))

    def test_layouts_are_real_and_named(self):
        out, deck = self.kitchen_sink()
        result = deck_check.analyse(out)
        expected = ["Title", "Section", "Title and Content", "Two Columns", "Image with Caption", "Big Number", "Quote",
                    "Title Only", "Title Only", "Title Only", "Title Only", "Title Only", "Cards", "Steps", "Figure and Points",
                    "Yes and No", "Closing"]
        self.assertEqual(result["layouts"], expected)
        self.assertEqual({l.name for l in deck.layouts}, {"Title", "Section", "Title and Content", "Two Columns", "Image with Caption",
                                                          "Big Number", "Quote", "Closing", "Title Only", "Cards", "Steps",
                                                          "Figure and Points", "Yes and No"})

    def test_kitchen_sink_passes_its_own_checks(self):
        out, _ = self.kitchen_sink()
        result = deck_check.analyse(out, expect_slides=SINK, require_notes=True)
        self.assertEqual(result["errors"], [], json.dumps(result["errors"], indent=1))

    def test_build_is_deterministic(self):
        a, _ = self.kitchen_sink("a.pptx")
        b, _ = self.kitchen_sink("b.pptx")
        with open(a, "rb") as fa, open(b, "rb") as fb:
            self.assertEqual(fa.read(), fb.read())

    def test_slide_numbers_and_footer_are_fields_on_content_slides(self):
        out, _ = self.kitchen_sink()
        with zipfile.ZipFile(out) as z:
            slide = z.read("ppt/slides/slide3.xml").decode()
            title = z.read("ppt/slides/slide1.xml").decode()
        self.assertIn('type="slidenum"', slide)
        self.assertIn("Footer text", slide)
        self.assertNotIn('type="slidenum"', title)

    def test_notes_are_written(self):
        out, _ = self.kitchen_sink()
        info = edit_deck.inspect(out)
        self.assertTrue(all(s["notes"] == "Speaker notes for this slide." for s in info["slides"]))

    def test_text_is_escaped_and_bold_markup_becomes_runs(self):
        deck = deckkit.Deck()
        deck.bullets("Fish & chips <tasty>", ["**Bold** & plain <b>"], notes="n")
        out = self.path("esc.pptx")
        deck.save(out)
        with zipfile.ZipFile(out) as z:
            root = ET.fromstring(z.read("ppt/slides/slide1.xml"))
        text = [t.text for t in root.iter("{%s}t" % deckkit.NS_A)]
        self.assertIn("Fish & chips <tasty>", text)
        self.assertIn("Bold", text)
        self.assertIn(" & plain <b>", text)
        self.assertEqual(len(list(root.iter("{%s}rPr" % deckkit.NS_A))) >= 3, True)

    def test_a_deck_without_slides_is_refused(self):
        with self.assertRaises(deckkit.DeckError):
            deckkit.Deck().save(self.path("none.pptx"))


class Fitting(Workspace):
    def test_overlong_title_raises(self):
        with self.assertRaises(deckkit.FitError):
            deckkit.Deck().bullets("word " * 60, ["a"], notes="n")

    def test_body_shrinks_but_never_below_the_floor(self):
        deck = deckkit.Deck()
        deck.bullets("Fits", ["A moderately long bullet that wraps across a couple of lines for sure " * 2] * 5, notes="n")
        body = deck.slides[0].shapes[1]
        sizes = [int(v) for v in re.findall(r'sz="(\d+)"', body)]
        self.assertTrue(all(s >= deckkit.MIN_BODY_PT * 100 for s in sizes), sizes)
        with self.assertRaises(deckkit.FitError):
            deckkit.Deck().bullets("Too much", ["A moderately long bullet that wraps across a couple of lines " * 3] * 9, notes="n")

    def test_dense_slide_is_warned_about(self):
        deck = deckkit.Deck()
        deck.bullets("Dense", ["word " * 12] * 6, notes="n")
        self.assertTrue(any("words" in w for w in deck.warnings))

    def test_missing_notes_are_warned_about(self):
        deck = deckkit.Deck()
        deck.bullets("No notes", ["a"])
        self.assertTrue(any("notes" in w for w in deck.warnings))

    def test_empty_bullets_are_refused(self):
        with self.assertRaises(deckkit.DeckError):
            deckkit.Deck().bullets("Nothing", [], notes="n")


class Charts(Workspace):
    def test_chart_xml_holds_the_data_and_an_embedded_workbook(self):
        out, _ = self.kitchen_sink()
        with zipfile.ZipFile(out) as z:
            chart = ET.fromstring(z.read("ppt/charts/chart1.xml"))
            values = [v.text for v in chart.iter("{%s}v" % deckkit.NS_C)]
            self.assertIn("80.0", values)
            self.assertIn("Households", values)
            workbook = zipfile.ZipFile(io.BytesIO(z.read("ppt/embeddings/Microsoft_Excel_Sheet1.xlsx")))
            sheet = workbook.read("xl/worksheets/sheet1.xml").decode()
            self.assertIn("Households", sheet)
            self.assertIn("<v>80.0</v>", sheet)
            ET.fromstring(sheet)
            rels = z.read("ppt/charts/_rels/chart1.xml.rels").decode()
            self.assertIn("embeddings/Microsoft_Excel_Sheet1.xlsx", rels)

    def test_all_chart_kinds_have_series(self):
        out, _ = self.kitchen_sink()
        with zipfile.ZipFile(out) as z:
            for i in range(1, 5):
                root = ET.fromstring(z.read("ppt/charts/chart%d.xml" % i))
                self.assertTrue(list(root.iter("{%s}ser" % deckkit.NS_C)))
            kinds = [z.read("ppt/charts/chart%d.xml" % i).decode() for i in range(1, 5)]
        self.assertIn("<c:barChart>", kinds[0])
        self.assertIn('<c:barDir val="bar"/>', kinds[1])
        self.assertIn("<c:lineChart>", kinds[2])
        self.assertIn("<c:pieChart>", kinds[3])

    def test_bad_chart_input_is_refused(self):
        deck = deckkit.Deck()
        with self.assertRaises(deckkit.DeckError):
            deck.chart("t", "column", ["a", "b"], {"s": [1]}, notes="n")
        with self.assertRaises(deckkit.DeckError):
            deck.chart("t", "column", ["a"], {"s": ["x"]}, notes="n")
        with self.assertRaises(deckkit.DeckError):
            deck.chart("t", "pie", list("abcdefg"), {"s": [1] * 7}, notes="n")
        with self.assertRaises(deckkit.DeckError):
            deck.chart("t", "scatter", ["a"], {"s": [1]}, notes="n")

    def test_chart_text_is_never_smaller_than_the_floor(self):
        out, _ = self.kitchen_sink()
        with zipfile.ZipFile(out) as z:
            for i in range(1, 5):
                sizes = [int(s) for s in re.findall(r'sz="(\d+)"', z.read("ppt/charts/chart%d.xml" % i).decode())]
                self.assertTrue(sizes and min(sizes) >= 1200, sizes)


class Tables(Workspace):
    def test_table_is_native_with_right_aligned_numbers(self):
        out, _ = self.kitchen_sink()
        with zipfile.ZipFile(out) as z:
            slide = z.read("ppt/slides/slide12.xml").decode()
        self.assertIn("<a:tbl>", slide)
        self.assertIn('algn="r"', slide)
        widths = [int(w) for w in re.findall(r'<a:gridCol w="(\d+)"', slide)]
        self.assertEqual(sum(widths), deckkit.CONTENT_W)

    def test_table_that_is_too_tall_is_refused(self):
        with self.assertRaises(deckkit.FitError):
            deckkit.Deck().table("Long", ["A", "B"], [["row", "value"]] * 30, notes="n")

    def test_ragged_rows_are_refused(self):
        with self.assertRaises(deckkit.DeckError):
            deckkit.Deck().table("Ragged", ["A", "B"], [["only one"]], notes="n")


class Images(Workspace):
    def test_cover_crop_fills_the_box_without_stretching(self):
        l, t, r, b = deckkit.cover_crop(1600, 900, 100, 100)
        self.assertEqual((t, b), (0, 0))
        self.assertAlmostEqual((100000 - l - r) / 100000.0 * 1600, 900, delta=2)
        l, t, r, b = deckkit.cover_crop(900, 1600, 100, 100)
        self.assertEqual((l, r), (0, 0))

    def test_image_size_reads_png_and_jpeg_headers(self):
        self.assertEqual(deckkit.image_size(png_bytes(30, 20)), (30, 20))
        jpeg = b"\xff\xd8\xff\xc0\x00\x11\x08\x00\x14\x00\x1e" + b"\x00" * 20
        self.assertEqual(deckkit.image_size(jpeg), (30, 20))
        with self.assertRaises(deckkit.DeckError):
            deckkit.image_size(b"GIF89a....")

    def test_alt_text_is_required(self):
        photo = self.path("p.png")
        with open(photo, "wb") as fh:
            fh.write(png_bytes(40, 30))
        with self.assertRaises(deckkit.DeckError):
            deckkit.Deck().image("t", photo, "c", notes="n")

    def test_stretched_picture_is_caught(self):
        out, _ = self.kitchen_sink()
        mutated = mutate(out, self.path("stretch.pptx"), "ppt/slides/slide5.xml", r'<a:srcRect[^>]*/>', '<a:srcRect l="0" t="0" r="0" b="0"/>')
        checks = [e["check"] for e in deck_check.analyse(mutated)["errors"]]
        self.assertIn("stretched_image", checks)


def mutate(src, dst, part, pattern, replacement, count=1):
    with zipfile.ZipFile(src) as zin, zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED) as zout:
        for info in zin.infolist():
            data = zin.read(info.filename)
            if info.filename == part:
                text, n = re.subn(pattern, replacement, data.decode("utf-8"), count=count)
                assert n, "pattern %r not found in %s" % (pattern, part)
                data = text.encode("utf-8")
            zout.writestr(info, data)
    return dst


class Checker(Workspace):
    def setUp(self):
        super().setUp()
        self.base, _ = self.kitchen_sink()

    def errors(self, deck, **kw):
        return [e["check"] for e in deck_check.analyse(deck, **kw)["errors"]]

    def test_tiny_text_is_an_error(self):
        out = mutate(self.base, self.path("m.pptx"), "ppt/slides/slide3.xml", r"<a:r><a:rPr lang=\"en-US\"", '<a:r><a:rPr lang="en-US" sz="800"')
        self.assertIn("min_font", self.errors(out))

    def test_empty_placeholder_is_an_error(self):
        out = mutate(self.base, self.path("m.pptx"), "ppt/slides/slide2.xml", r"<a:t>Three things moved</a:t>", "<a:t></a:t>")
        self.assertIn("empty_placeholder", self.errors(out))

    def test_leftover_wording_is_an_error(self):
        out = mutate(self.base, self.path("m.pptx"), "ppt/slides/slide2.xml", r"Three things moved", "Click to add text")
        self.assertIn("leftover_text", self.errors(out))

    def test_low_contrast_is_an_error(self):
        out = mutate(self.base, self.path("m.pptx"), "ppt/slides/slide3.xml", r'<a:rPr lang="en-US" dirty="0"/><a:t>Pricing',
                     '<a:rPr lang="en-US" dirty="0"><a:solidFill><a:srgbClr val="F2F2F2"/></a:solidFill></a:rPr><a:t>Pricing')
        self.assertIn("contrast", self.errors(out))

    def test_overflow_is_caught(self):
        out = mutate(self.base, self.path("m.pptx"), "ppt/slides/slide3.xml", r'<a:rPr lang="en-US" dirty="0"/>',
                     '<a:rPr lang="en-US" sz="7200" dirty="0"/>', count=0)
        self.assertIn("overflow", self.errors(out))

    def test_shape_past_the_slide_edge_is_an_error(self):
        out = mutate(self.base, self.path("m.pptx"), "ppt/slides/slide8.xml", r'<p:xfrm><a:off x="\d+" y="\d+"/>', '<p:xfrm><a:off x="11000000" y="1783080"/>')
        self.assertIn("out_of_bounds", self.errors(out))

    def test_overlapping_shapes_are_an_error(self):
        out = mutate(self.base, self.path("m.pptx"), "ppt/slides/slide8.xml", r'<a:off x="\d+" y="\d+"/><a:ext cx="\d+" cy="\d+"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/>',
                     '<a:off x="900000" y="1500000"/><a:ext cx="9000000" cy="900000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/>')
        self.assertIn("overlap", self.errors(out))

    def test_wrong_slide_count_is_an_error(self):
        self.assertIn("slide_count", self.errors(self.base, expect_slides=5))

    def test_missing_notes_are_reported(self):
        deck = deckkit.Deck()
        deck.bullets("No notes", ["a"])
        out = self.path("nn.pptx")
        deck.save(out)
        self.assertIn("notes", [w["check"] for w in deck_check.analyse(out)["warnings"]])
        self.assertIn("notes", self.errors(out, require_notes=True))

    def test_clean_deck_has_no_errors(self):
        self.assertEqual(self.errors(self.base), [])

    def test_cli_exit_codes(self):
        run = subprocess.run([sys.executable, os.path.join(SCRIPTS, "deck_check.py"), self.base], stdout=subprocess.PIPE)
        self.assertEqual(run.returncode, 0)
        self.assertTrue(json.loads(run.stdout)["ok"])
        bad = subprocess.run([sys.executable, os.path.join(SCRIPTS, "deck_check.py"), self.base, "--expect-slides", "2"], stdout=subprocess.PIPE)
        self.assertEqual(bad.returncode, 1)

    def test_a_broken_file_reports_instead_of_crashing(self):
        path = self.path("junk.pptx")
        with open(path, "wb") as fh:
            fh.write(b"not a zip")
        run = subprocess.run([sys.executable, os.path.join(SCRIPTS, "deck_check.py"), path], stdout=subprocess.PIPE)
        self.assertEqual(run.returncode, 1)
        self.assertFalse(json.loads(run.stdout)["ok"])


def parts_of(path):
    with zipfile.ZipFile(path) as z:
        return {n: z.read(n) for n in z.namelist() if not n.endswith("/")}


class Editing(Workspace):
    def setUp(self):
        super().setUp()
        self.base, _ = self.kitchen_sink()

    def run_edit(self, *args):
        out = self.path("edited.pptx")
        pkg = edit_deck.Pkg(self.base)
        return pkg, out

    def test_replace_touches_only_the_slides_that_change(self):
        pkg = edit_deck.Pkg(self.base)
        result = edit_deck.replace_text(pkg, {"Quarterly review": "Annual review", "Missing text": "x"})
        out = self.path("r.pptx")
        pkg.save(out)
        self.assertEqual(result["not_found"], ["Missing text"])
        before, after = parts_of(self.base), parts_of(out)
        changed = [n for n in before if before[n] != after[n]]
        self.assertEqual(changed, ["ppt/slides/slide1.xml"])
        self.assertEqual(list(before), list(after))
        self.assertEqual(deck_check.validate_package(out), [])

    def test_set_text_keeps_formatting_and_replaces_paragraphs(self):
        pkg = edit_deck.Pkg(self.base)
        edit_deck.set_text(pkg, 3, "Body", ["First new line", {"text": "Sub line", "lvl": 1}])
        out = self.path("s.pptx")
        pkg.save(out)
        info = edit_deck.inspect(out)
        body = [s for s in info["slides"][2]["shapes"] if s["name"] == "Body"][0]
        self.assertEqual(body["text"], ["First new line", "Sub line"])
        self.assertEqual(deck_check.analyse(out)["errors"], [])

    def test_unknown_shape_or_slide_is_reported(self):
        pkg = edit_deck.Pkg(self.base)
        with self.assertRaises(edit_deck.EditError):
            edit_deck.set_text(pkg, 3, "Nope", ["x"])
        with self.assertRaises(edit_deck.EditError):
            edit_deck.delete_slide(pkg, 99)

    def test_delete_removes_the_slide_and_its_parts(self):
        pkg = edit_deck.Pkg(self.base)
        edit_deck.delete_slide(pkg, 8)
        out = self.path("d.pptx")
        pkg.save(out)
        result = deck_check.analyse(out)
        self.assertEqual(result["slides"], SINK - 1)
        after = parts_of(out)
        self.assertNotIn("ppt/charts/chart1.xml", after)
        self.assertNotIn("ppt/embeddings/Microsoft_Excel_Sheet1.xlsx", after)
        self.assertEqual([e for e in result["errors"] if e["check"] == "package"], [])
        self.assertEqual(edit_deck.inspect(out)["layouts"], edit_deck.inspect(self.base)["layouts"])

    def test_master_and_theme_are_untouched_by_every_edit(self):
        before = parts_of(self.base)
        keep = [n for n in before if "slideMaster" in n or "slideLayout" in n or n.startswith("ppt/theme/")]
        pkg = edit_deck.Pkg(self.base)
        edit_deck.replace_text(pkg, {"Results": "Outcomes"})
        edit_deck.duplicate_slide(pkg, 8)
        edit_deck.move_slide(pkg, 2, 1)
        edit_deck.delete_slide(pkg, 5)
        edit_deck.add_slide(pkg, "Title and Content", {"title": "Added", "body": ["one"]})
        out = self.path("all.pptx")
        pkg.save(out)
        after = parts_of(out)
        for name in keep:
            self.assertEqual(before[name], after[name], name)
        self.assertEqual(deck_check.validate_package(out), [])

    def test_duplicate_copies_the_chart_and_its_workbook(self):
        pkg = edit_deck.Pkg(self.base)
        edit_deck.duplicate_slide(pkg, 8)
        out = self.path("dup.pptx")
        pkg.save(out)
        after = parts_of(out)
        self.assertIn("ppt/charts/chart5.xml", after)
        self.assertEqual(deck_check.analyse(out)["slides"], SINK + 1)
        self.assertEqual(deck_check.validate_package(out), [])
        self.assertEqual(edit_deck.inspect(out)["slides"][8]["shapes"][0]["text"], edit_deck.inspect(out)["slides"][7]["shapes"][0]["text"])

    def test_move_reorders(self):
        pkg = edit_deck.Pkg(self.base)
        edit_deck.move_slide(pkg, SINK, 1)
        out = self.path("mv.pptx")
        pkg.save(out)
        self.assertEqual(edit_deck.inspect(out)["slides"][0]["layout"], "Closing")

    def test_add_slide_uses_the_decks_own_layout(self):
        pkg = edit_deck.Pkg(self.base)
        edit_deck.add_slide(pkg, "Two Columns", {"title": "Added", "idx:13": "Left head", "idx:1": ["l1", "l2"], "idx:14": "Right head", "idx:2": ["r1"]}, after=2)
        out = self.path("add.pptx")
        pkg.save(out)
        info = edit_deck.inspect(out)
        self.assertEqual(info["slides"][2]["layout"], "Two Columns")
        self.assertEqual(deck_check.analyse(out)["errors"], [])
        with self.assertRaises(edit_deck.EditError):
            edit_deck.add_slide(edit_deck.Pkg(self.base), "No Such Layout", {"title": "x"})

    def test_set_notes_updates_and_creates(self):
        pkg = edit_deck.Pkg(self.base)
        edit_deck.set_notes(pkg, 1, "Changed notes")
        out = self.path("n.pptx")
        pkg.save(out)
        self.assertEqual(edit_deck.inspect(out)["slides"][0]["notes"], "Changed notes")
        added = edit_deck.Pkg(out)
        edit_deck.add_slide(added, "Title and Content", {"title": "T", "body": "b"})
        edit_deck.set_notes(added, SINK + 1, "Fresh notes")
        out2 = self.path("n2.pptx")
        added.save(out2)
        self.assertEqual(edit_deck.inspect(out2)["slides"][SINK]["notes"], "Fresh notes")
        self.assertEqual(deck_check.validate_package(out2), [])

    def test_add_refuses_content_the_layout_cannot_take(self):
        pkg = edit_deck.Pkg(self.base)
        with self.assertRaises(edit_deck.EditError) as caught:
            edit_deck.add_slide(pkg, "Title Only", {"title": "T", "body": ["x"]})
        self.assertIn("body", str(caught.exception))
        with self.assertRaises(edit_deck.EditError):
            edit_deck.add_slide(pkg, "Title Only", {"idx:99": "x"})

    def with_sections(self):
        out = self.path("sections.pptx")
        ids = re.findall(r'<p:sldId id="(\d+)"', parts_of(self.base)["ppt/presentation.xml"].decode())
        half = len(ids) // 2
        make = lambda chunk: "".join('<p14:sldId id="%s"/>' % i for i in chunk)
        ext = ('<p:extLst><p:ext uri="{521415D9-36F7-43E2-AB2F-B90AF26B5E84}"><p14:sectionLst xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main">'
               '<p14:section name="One" id="{11111111-1111-1111-1111-111111111111}"><p14:sldIdLst>%s</p14:sldIdLst></p14:section>'
               '<p14:section name="Two" id="{22222222-2222-2222-2222-222222222222}"><p14:sldIdLst>%s</p14:sldIdLst></p14:section>'
               '</p14:sectionLst></p:ext></p:extLst>' % (make(ids[:half]), make(ids[half:])))
        mutate(self.base, out, "ppt/presentation.xml", r"</p:presentation>", ext + "</p:presentation>")
        return out, ids

    def section_ids(self, path):
        text = parts_of(path)["ppt/presentation.xml"].decode()
        return re.findall(r'<p14:sldId id="(\d+)"', text), re.findall(r'<p:sldId id="(\d+)"', text)

    def test_deleting_a_slide_removes_it_from_the_section_list(self):
        deck, ids = self.with_sections()
        pkg = edit_deck.Pkg(deck)
        edit_deck.delete_slide(pkg, 2)
        out = self.path("sd.pptx")
        pkg.save(out)
        in_sections, in_list = self.section_ids(out)
        self.assertNotIn(ids[1], in_sections)
        self.assertEqual(sorted(in_sections), sorted(in_list))

    def test_added_and_duplicated_slides_join_a_section(self):
        deck, ids = self.with_sections()
        pkg = edit_deck.Pkg(deck)
        edit_deck.add_slide(pkg, "Title and Content", {"title": "Added", "body": ["x"]}, after=3)
        edit_deck.duplicate_slide(pkg, 1)
        out = self.path("sa.pptx")
        pkg.save(out)
        in_sections, in_list = self.section_ids(out)
        self.assertEqual(sorted(in_sections), sorted(in_list))
        self.assertEqual(len(in_list), len(ids) + 2)

    def test_moving_in_a_deck_with_sections_is_refused(self):
        deck, _ = self.with_sections()
        with self.assertRaises(edit_deck.EditError):
            edit_deck.move_slide(edit_deck.Pkg(deck), 2, 1)

    def test_sub_bullets_carry_an_explicit_size(self):
        info = parts_of(self.base)["ppt/slides/slide4.xml"].decode()
        self.assertIn('sz="2200"', info)

    def test_cli_refuses_to_overwrite_the_original(self):
        run = subprocess.run([sys.executable, os.path.join(SCRIPTS, "edit_deck.py"), "delete", self.base, self.base, "--slide", "1"],
                             stdout=subprocess.PIPE)
        self.assertEqual(run.returncode, 1)
        self.assertFalse(json.loads(run.stdout)["ok"])

    def test_cli_replace_round_trip(self):
        out = self.path("cli.pptx")
        run = subprocess.run([sys.executable, os.path.join(SCRIPTS, "edit_deck.py"), "replace", self.base, out, "--map", '{"Results": "Outcomes"}'],
                             stdout=subprocess.PIPE)
        self.assertEqual(run.returncode, 0, run.stdout)
        self.assertEqual(edit_deck.inspect(out)["slides"][1]["shapes"][0]["text"], ["Outcomes"])


class Rendering(Workspace):
    def fake_tool(self, name, body):
        path = self.path(name)
        with open(path, "w") as fh:
            fh.write("#!/bin/sh\n" + body)
        os.chmod(path, os.stat(path).st_mode | stat.S_IEXEC)
        return path

    def test_missing_tools_are_reported_not_crashed(self):
        out, _ = Building.kitchen_sink(self)
        report = render_deck.render(out, self.path("r"), 60, "no-such-soffice", "no-such-pdftoppm", 5, False)
        self.assertFalse(report["ok"])
        self.assertIn("missing tools", report["problems"][0])

    def test_commands_are_arguments_and_pages_are_counted(self):
        out, deck = Building.kitchen_sink(self)
        soffice = self.fake_tool("fake-soffice", 'for a in "$@"; do last="$a"; done; prev=""; outdir=""; for a in "$@"; do if [ "$prev" = "--outdir" ]; then outdir="$a"; fi; prev="$a"; done; base=$(basename "$last" .pptx); echo pdf > "$outdir/$base.pdf"\n')
        pages = len(deck.slides)
        pdftoppm = self.fake_tool("fake-pdftoppm", 'for a in "$@"; do last="$a"; done; i=1; while [ $i -le %d ]; do echo png > "$last-$i.png"; i=$((i+1)); done\n' % pages)
        report = render_deck.render(out, self.path("r"), 60, soffice, pdftoppm, 30, False)
        self.assertTrue(report["ok"], report)
        self.assertEqual(len(report["images"]), pages)
        self.assertTrue(report["pdf"].endswith("sink.pdf"))

    def test_page_count_mismatch_is_a_problem(self):
        out, _ = Building.kitchen_sink(self)
        soffice = self.fake_tool("fake-soffice", 'for a in "$@"; do last="$a"; done; prev=""; outdir=""; for a in "$@"; do if [ "$prev" = "--outdir" ]; then outdir="$a"; fi; prev="$a"; done; base=$(basename "$last" .pptx); echo pdf > "$outdir/$base.pdf"\n')
        pdftoppm = self.fake_tool("fake-pdftoppm", 'for a in "$@"; do last="$a"; done; echo png > "$last-1.png"\n')
        report = render_deck.render(out, self.path("r"), 60, soffice, pdftoppm, 30, False)
        self.assertFalse(report["ok"])
        self.assertIn("rendered 1 pages", report["problems"][0])


class Fixture(Workspace):
    def test_composting_fixture_matches_its_description(self):
        out = self.path("composting.pptx")
        selfcheck.build_fixture(out)
        result = deck_check.analyse(out, expect_slides=5, require_notes=True)
        self.assertEqual(result["errors"], [])
        self.assertEqual(result["warnings"], [])
        self.assertEqual(result["layouts"], selfcheck.FIXTURE_LAYOUTS)
        info = edit_deck.inspect(out)
        titles = [[s for s in sl["shapes"] if s["placeholder"] and s["placeholder"].startswith(("title", "ctrTitle"))][0]["text"][0] for sl in info["slides"]]
        self.assertEqual(titles, selfcheck.FIXTURE_TITLES)

    def test_selfcheck_runs_as_a_script_and_prints_one_json_object(self):
        run = subprocess.run([sys.executable, os.path.join(SCRIPTS, "selfcheck.py"), "--out", self.path("sc")], stdout=subprocess.PIPE)
        report = json.loads(run.stdout)
        self.assertEqual(run.returncode, 0, run.stdout)
        for key in ("environment", "fixture", "every_layout", "ok"):
            self.assertIn(key, report)


@unittest.skipUnless(importlib.util.find_spec("pptx"), "python-pptx is not installed")
class ReadBack(Workspace):
    def test_python_pptx_can_open_the_deck(self):
        from pptx import Presentation

        out, _ = self.kitchen_sink()
        prs = Presentation(out)
        self.assertEqual(len(prs.slides), SINK)
        self.assertEqual(prs.slides[2].shapes.title.text, "Revenue grew because renewals improved")
        self.assertTrue(prs.slides[7].shapes[1].has_chart)
        self.assertEqual(list(prs.slides[7].shapes[1].chart.plots[0].categories), ["Q1", "Q2", "Q3", "Q4"])
        self.assertTrue(prs.slides[11].shapes[1].has_table)
        self.assertEqual(prs.slides[0].notes_slide.notes_text_frame.text, "Speaker notes for this slide.")

    def test_python_pptx_reads_the_drawn_layouts(self):
        from pptx import Presentation
        from pptx.enum.shapes import MSO_SHAPE, MSO_SHAPE_TYPE

        out = self.path("compost.pptx")
        selfcheck.build_fixture(out)
        prs = Presentation(out)
        self.assertEqual(len(prs.slides), 5)
        shapes = {sh.name: sh for sh in prs.slides[1].shapes}
        self.assertTrue(shapes["Figure card"].text_frame.text.startswith("60%"))
        self.assertEqual(shapes["Point 1 mark"].auto_shape_type, MSO_SHAPE.OVAL)
        self.assertEqual(shapes["Point 1 mark icon"].shape_type, MSO_SHAPE_TYPE.FREEFORM)
        self.assertEqual(shapes["Point 1"].text_frame.paragraphs[0].runs[0].text, "Less trash")
        steps = {sh.name: sh for sh in prs.slides[2].shapes}
        self.assertEqual(steps["Arrow 1"].auto_shape_type, MSO_SHAPE.RIGHT_ARROW)
        closing = {sh.name: sh for sh in prs.slides[4].shapes}
        self.assertEqual(closing["Action 1"].auto_shape_type, MSO_SHAPE.ROUNDED_RECTANGLE)
        self.assertIn("Sign up", closing["Action 1"].text_frame.text)


if __name__ == "__main__":
    unittest.main()
