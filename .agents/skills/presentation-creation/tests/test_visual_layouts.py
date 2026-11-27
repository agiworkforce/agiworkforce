import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
import zipfile
import xml.etree.ElementTree as ET

SCRIPTS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "scripts")
sys.path.insert(0, SCRIPTS)
sys.dont_write_bytecode = True
import deck_check  # noqa: E402
import deckicons  # noqa: E402
import deckkit  # noqa: E402
import selfcheck  # noqa: E402

A = "{%s}" % deckkit.NS_A
P = "{%s}" % deckkit.NS_P


def slide_root(path, number):
    with zipfile.ZipFile(path) as z:
        return ET.fromstring(z.read("ppt/slides/slide%d.xml" % number))


def shape_names(root):
    return [n.get("name") for n in root.iter(P + "cNvPr")]


class Space(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix="deckkit-visual-")
        self.addCleanup(shutil.rmtree, self.dir, True)

    def save(self, deck, name="d.pptx"):
        out = os.path.join(self.dir, name)
        deck.save(out)
        return out

    def assert_clean(self, out, slides=None):
        result = deck_check.analyse(out, expect_slides=slides, require_notes=True)
        self.assertEqual(result["errors"], [], result["errors"])
        return result


class PaletteRules(unittest.TestCase):
    def test_there_are_eight_to_ten_named_palettes_and_each_passes_every_rule(self):
        self.assertGreaterEqual(len(deckkit.PALETTES), 8)
        self.assertLessEqual(len(deckkit.PALETTES), 10)
        for name, base in deckkit.PALETTES.items():
            self.assertEqual(sorted(base), sorted(deckkit.PALETTE_KEYS), name)
            colors = deckkit.resolve_palette(name)
            for fg, bg, need in deckkit.CONTRAST_RULES:
                self.assertGreaterEqual(deckkit.contrast(colors[fg], colors[bg]), need, "%s: %s on %s" % (name, fg, bg))

    def test_six_hex_colours_make_a_custom_palette(self):
        colors = deckkit.resolve_palette({"deep": "#1B3A5C", "bg": "FFFFFF", "surface": "EEF2F7", "ink": "111A24",
                                          "accent": "1F5E99", "accent2": "B04A12"})
        self.assertEqual(colors["deep"], "1B3A5C")
        self.assertIn("muted", colors)

    def test_old_key_names_still_work(self):
        base = dict(deckkit.PALETTES["ocean"])
        base["dark"] = base.pop("deep")
        base["soft"] = base.pop("surface")
        self.assertEqual(deckkit.resolve_palette(base)["deep"], deckkit.PALETTES["ocean"]["deep"])

    def test_a_custom_palette_missing_a_colour_is_refused(self):
        base = dict(deckkit.PALETTES["ocean"])
        del base["surface"]
        with self.assertRaisesRegex(deckkit.PaletteError, "surface"):
            deckkit.resolve_palette(base)

    def test_a_pale_deep_fill_is_refused(self):
        with self.assertRaisesRegex(deckkit.PaletteError, "on deep"):
            deckkit.resolve_palette(dict(deckkit.PALETTES["ocean"], deep="7FA7C9"))

    def test_an_accent_too_light_for_white_glyphs_is_refused(self):
        with self.assertRaisesRegex(deckkit.PaletteError, "bg on accent"):
            deckkit.resolve_palette(dict(deckkit.PALETTES["ocean"], accent="7FB2E5"))

    def test_bad_hex_is_refused(self):
        with self.assertRaises(deckkit.PaletteError):
            deckkit.resolve_palette(dict(deckkit.PALETTES["ocean"], accent="blue"))


class Icons(unittest.TestCase):
    def test_at_least_forty_icons_compile_to_native_geometry(self):
        names = deckicons.names()
        self.assertGreaterEqual(len(names), 40)
        for wanted in ("leaf", "sprout", "recycle", "bin", "home", "people", "calendar", "clock", "pin", "heart",
                       "lightbulb", "chart", "coin", "shield", "check", "cross", "arrow", "truck", "book", "phone",
                       "mail", "globe", "sun", "drop", "tools", "star", "flag", "megaphone", "handshake"):
            self.assertIn(wanted, names)
        for name in names:
            geom, stroke = deckicons.geometry(name)
            root = ET.fromstring('<r xmlns:a="%s">%s</r>' % (deckkit.NS_A, geom))
            paths = list(root.iter(A + "path"))
            self.assertTrue(paths, name)
            for path in paths:
                self.assertEqual((path.get("w"), path.get("h")), ("2400", "2400"), name)
                self.assertTrue(len(list(path)) > 1, name)
            if any(p.get("fill") == "none" for p in paths):
                self.assertIsNotNone(stroke, name)

    def test_holes_wind_against_their_outline_so_any_fill_rule_cuts_them(self):
        for name in deckicons.names():
            for layer in deckicons.ICONS[name]["layers"]:
                if layer[0] != "f":
                    continue
                subs = deckicons.orient(deckicons.parse(layer[1]))
                closed = [s for s in subs if s["closed"]]
                for sub in closed:
                    probe = deckicons._centroid(sub)
                    depth = sum(1 for o in closed if o is not sub and abs(deckicons._area(o)) > abs(deckicons._area(sub))
                                and deckicons._inside(probe, o))
                    self.assertEqual(deckicons._area(sub) > 0, depth % 2 == 0, name)

    def test_aliases_and_spelling_resolve(self):
        self.assertEqual(deckicons.resolve("Trash"), "bin")
        self.assertEqual(deckicons.resolve("location"), "pin")
        self.assertEqual(deckicons.resolve(" Lightbulb "), "lightbulb")

    def test_unknown_icon_names_list_the_choices(self):
        with self.assertRaisesRegex(deckkit.DeckError, "choose from .*leaf"):
            deckkit.Deck().cards("T", [("unicorn", "A", "b"), ("leaf", "B", "c")], notes="n")

    def test_bad_path_data_is_refused(self):
        with self.assertRaises(deckicons.IconError):
            deckicons.parse("L 1 2")
        with self.assertRaises(deckicons.IconError):
            deckicons.parse("M 1")

    def test_icons_take_the_palette_colour_and_scale_their_stroke(self):
        deck = deckkit.Deck(palette="plum")
        deck.cards("Two things", [("check", "One", "First"), ("leaf", "Two", "Second")], notes="n")
        shapes = deck.slides[0].shapes
        check = next(x for x in shapes if 'name="Card 1 mark icon"' in x)
        self.assertIn('<a:schemeClr val="bg1"/>', check)
        width = int(re.search(r'<a:ln w="(\d+)"', check).group(1))
        size = int(re.search(r'<a:ext cx="(\d+)"', check).group(1))
        self.assertAlmostEqual(width, 3.2 / 24 * size, delta=2)


class Layouts(Space):
    def test_title_slide_draws_a_ringed_icon_on_the_deep_fill(self):
        deck = deckkit.Deck()
        deck.title_slide("From scraps to soil", "A program", icon="sprout", notes="n")
        out = self.save(deck)
        self.assert_clean(out, 1)
        names = shape_names(slide_root(out, 1))
        for name in ("Hero ring", "Hero circle", "Hero icon"):
            self.assertIn(name, names)
        title = next(s for s in slide_root(out, 1).iter(P + "sp") if s.find(P + "nvSpPr/" + P + "cNvPr").get("name") == "Title")
        ext = title.find(P + "spPr/" + A + "xfrm/" + A + "ext")
        self.assertEqual(int(ext.get("cx")), deckkit.HERO_TEXT_W)

    def test_every_new_layout_passes_the_checker_in_every_palette(self):
        for palette in deckkit.PALETTES:
            deck = deckkit.Deck(palette=palette)
            deck.title_slide("Title", "Sub", icon="star", notes="n")
            deck.figure_points("A figure and its reasons", "30%", "of the thing", [("bin", "One", "Line"), ("leaf", "Two", "Line"),
                                                                                    ("cloud", "Three", "Line")], notes="n")
            deck.cards("Cards", [("heart", "One", "Line"), ("star", "Two", "Line"), ("sun", "Three", "Line"),
                                 ("flag", "Four", "Line")], notes="n")
            deck.steps("Steps", [(None, "One", "Line"), ("pin", "Two", "Line"), (None, "Three", "Line")], notes="n")
            deck.yes_no("Yes and no", ("Yes", ["a", "b"]), ("No", ["c", "d", "e"]), notes="n")
            deck.section("Section", "Kicker", icon="target", notes="n")
            deck.closing("Thanks", ["Line"], actions=[("mail", "Write", "Soon"), (None, "Call", "Today")], notes="n")
            out = self.save(deck, palette + ".pptx")
            result = self.assert_clean(out, 7)
            self.assertEqual(result["warnings"], [], palette)
            self.assertEqual(result["layouts"], ["Title", "Figure and Points", "Cards", "Steps", "Yes and No", "Section", "Closing"])

    def test_no_text_in_the_new_layouts_is_below_the_body_floor(self):
        out = os.path.join(self.dir, "f.pptx")
        selfcheck.build_fixture(out)
        for number in range(1, 6):
            root = slide_root(out, number)
            for sp in root.iter(P + "sp"):
                name = sp.find(P + "nvSpPr/" + P + "cNvPr").get("name")
                if name == "Slide Number":
                    continue
                for rpr in sp.iter(A + "rPr"):
                    if rpr.get("sz"):
                        self.assertGreaterEqual(int(rpr.get("sz")), deckkit.MIN_BODY_PT * 100, (number, name))

    def test_counts_outside_each_layout_range_are_refused(self):
        deck = deckkit.Deck()
        with self.assertRaises(deckkit.DeckError):
            deck.cards("T", [("leaf", "a", "b")], notes="n")
        with self.assertRaises(deckkit.DeckError):
            deck.cards("T", [("leaf", "a", "b")] * 5, notes="n")
        with self.assertRaises(deckkit.DeckError):
            deck.steps("T", [(None, "a", "b")] * 6, notes="n")
        with self.assertRaises(deckkit.DeckError):
            deck.figure_points("T", "1", "x", [("leaf", "a", "b")], notes="n")
        with self.assertRaises(deckkit.DeckError):
            deck.yes_no("T", ("Yes", []), ("No", ["a"]), notes="n")
        with self.assertRaises(deckkit.DeckError):
            deck.closing("T", actions=[("a", "b")] * 4, notes="n")
        with self.assertRaises(deckkit.DeckError):
            deck.closing("T", icon="leaf", actions=[("a", "b")], notes="n")
        self.assertEqual(deck.slides, [])

    def test_text_that_cannot_fit_raises_instead_of_shrinking(self):
        long = "word " * 60
        with self.assertRaises(deckkit.FitError):
            deckkit.Deck().cards("T", [("leaf", "Head", long * 3), ("leaf", "Head", "b")], notes="n")
        with self.assertRaises(deckkit.FitError):
            deckkit.Deck().steps("T", [(None, "a", long)] * 4, notes="n")
        with self.assertRaises(deckkit.FitError):
            deckkit.Deck().figure_points("T", "123456789012", "x", [("leaf", "a", "b")] * 2, notes="n")
        with self.assertRaises(deckkit.FitError):
            deckkit.Deck().yes_no("T", ("Yes", [long] * 6), ("No", ["a"]), notes="n")

    def test_yes_and_no_marks_sit_on_the_first_line_of_each_item(self):
        deck = deckkit.Deck()
        deck.yes_no("T", ("Yes", ["Short", "A much longer item that will wrap onto a second line for sure", "Third"]),
                    ("No", ["x"]), notes="n")
        out = self.save(deck)
        root = slide_root(out, 1)
        boxes = {}
        for sp in root.iter(P + "sp"):
            name = sp.find(P + "nvSpPr/" + P + "cNvPr").get("name")
            off = sp.find(P + "spPr/" + A + "xfrm/" + A + "off")
            ext = sp.find(P + "spPr/" + A + "xfrm/" + A + "ext")
            if off is not None:
                boxes[name] = (int(off.get("y")), int(ext.get("cy")))
        top = boxes["Yes items"][0]
        centres = [boxes["Yes item %d mark" % k][0] + boxes["Yes item %d mark" % k][1] / 2.0 - top for k in (1, 2, 3)]
        size = int(re.search(r'name="Yes items".*?sz="(\d+)"', "".join(deck.slides[0].shapes)).group(1)) / 100.0
        line = size * deckkit.LINE_FACTOR * 12700
        self.assertAlmostEqual(centres[0], line / 2.0, delta=2)
        self.assertAlmostEqual(centres[1] - centres[0], line + 10 * 12700, delta=2)
        self.assertAlmostEqual(centres[2] - centres[1], 2 * line + 10 * 12700, delta=2)

    def test_headings_can_be_serif_through_the_theme(self):
        deck = deckkit.Deck(headings="serif")
        deck.title_slide("Title", notes="n")
        out = self.save(deck)
        with zipfile.ZipFile(out) as z:
            theme = z.read("ppt/theme/theme1.xml").decode()
        self.assertIn('<a:majorFont><a:latin typeface="Times New Roman"/>', theme)
        self.assertIn('<a:minorFont><a:latin typeface="Arial"/>', theme)
        with self.assertRaises(deckkit.DeckError):
            deckkit.Deck(headings="script")

    def test_a_title_that_strands_one_word_is_warned_about(self):
        deck = deckkit.Deck()
        deck.bullets("Food scraps do more good in the soil than in the bin", ["a"], notes="n")
        self.assertTrue(any("one word alone" in w for w in deck.warnings), deck.warnings)

    def test_two_text_only_slides_in_a_row_are_warned_about(self):
        deck = deckkit.Deck()
        deck.bullets("One", ["a"], notes="n")
        deck.two_columns("Two", ("L", ["a"]), ("R", ["b"]), notes="n")
        self.save(deck)
        self.assertTrue(any("both text only" in w for w in deck.warnings), deck.warnings)

    def test_content_starts_under_the_title_it_actually_has(self):
        one, two = deckkit.Deck(), deckkit.Deck()
        one.cards("Short", [("leaf", "a", "b"), ("leaf", "c", "d")], notes="n")
        two.cards("A much longer title that is certain to wrap across two full lines of the slide at this size",
                  [("leaf", "a", "b"), ("leaf", "c", "d")], notes="n")
        y = lambda d: int(re.search(r'name="Card 1".*?<a:off x="\d+" y="(\d+)"', d.slides[0].shapes[1]).group(1))
        self.assertLess(y(one), y(two))


class Fixture(Space):
    def test_the_composting_fixture_is_five_clean_visual_slides(self):
        out = os.path.join(self.dir, "compost.pptx")
        deck = selfcheck.build_fixture(out)
        result = self.assert_clean(out, 5)
        self.assertEqual(result["warnings"], [])
        self.assertEqual(deck.warnings, [])
        self.assertEqual(result["layouts"], selfcheck.FIXTURE_LAYOUTS)
        titles = []
        for number in range(1, 6):
            root = slide_root(out, number)
            sp = next(s for s in root.iter(P + "sp") if s.find(P + "nvSpPr/" + P + "nvPr/" + P + "ph") is not None)
            titles.append("".join(t.text for t in sp.iter(A + "t")))
        self.assertEqual(titles, selfcheck.FIXTURE_TITLES)
        kinds = [s.kind for s in deck.slides]
        self.assertFalse(any(a in deckkit.TEXT_ONLY and b in deckkit.TEXT_ONLY for a, b in zip(kinds, kinds[1:])))


class CheckerUnderlay(Space):
    def test_text_over_a_card_is_checked_against_the_card(self):
        deck = deckkit.Deck()
        deck.yes_no("T", ("Yes", ["a"]), ("No", ["b"]), notes="n")
        out = self.save(deck)
        surface = deck.colors["surface"]
        with zipfile.ZipFile(out) as z:
            parts = {n: z.read(n) for n in z.namelist()}
        xml = parts["ppt/slides/slide1.xml"].decode()
        head = re.search(r'name="Yes heading".*?</p:sp>', xml).group(0)
        parts["ppt/slides/slide1.xml"] = xml.replace(head, head.replace('<a:schemeClr val="tx1"/>', '<a:srgbClr val="%s"/>'
                                                                         % deckkit.mix(surface, "000000", 0.9))).encode()
        bad = os.path.join(self.dir, "bad.pptx")
        with zipfile.ZipFile(bad, "w") as z:
            for name, data in parts.items():
                z.writestr(name, data)
        errors = deck_check.analyse(bad)["errors"]
        self.assertTrue(any(e["check"] == "contrast" and e["shape"] == "Yes heading" for e in errors), errors)

    def test_fixed_line_spacing_is_used_for_overflow(self):
        deck = deckkit.Deck()
        deck.cards("T", [("leaf", "Head", "Body"), ("leaf", "Head", "Body")], notes="n")
        out = self.save(deck)
        with zipfile.ZipFile(out) as z:
            parts = {n: z.read(n) for n in z.namelist()}
        xml = parts["ppt/slides/slide1.xml"].decode()
        parts["ppt/slides/slide1.xml"] = xml.replace('<a:spcPts val="2400"/></a:lnSpc>', '<a:spcPts val="40000"/></a:lnSpc>').encode()
        bad = os.path.join(self.dir, "tall.pptx")
        with zipfile.ZipFile(bad, "w") as z:
            for name, data in parts.items():
                z.writestr(name, data)
        errors = deck_check.analyse(bad)["errors"]
        self.assertTrue(any(e["check"] == "overflow" for e in errors), errors)


class SkillText(Space):
    def read(self, *parts):
        with open(os.path.join(os.path.dirname(SCRIPTS), *parts)) as fh:
            return fh.read()

    def test_the_skill_example_builds_a_clean_deck(self):
        skill = self.read("SKILL.md")
        code = re.search(r"```python\n(.*?)```", skill, re.S).group(1)
        deck_path = os.path.join(self.dir, "Composting_Program.pptx")
        code = code.replace("SKILL_DIR", repr(os.path.dirname(SCRIPTS))).replace("/home/user/Composting_Program.pptx", deck_path)
        script = os.path.join(self.dir, "example.py")
        with open(script, "w") as fh:
            fh.write(code + "\nprint(len(d.warnings))\n")
        run = subprocess.run([sys.executable, "-B", script], stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=120)
        self.assertEqual(run.returncode, 0, run.stderr.decode())
        self.assertEqual(run.stdout.decode().strip(), "0", run.stderr.decode())
        self.assert_clean(deck_path, 6)

    def test_the_icon_lists_match_the_kit(self):
        names = ", ".join(deckicons.names())
        self.assertIn("Icons: %s." % names, self.read("SKILL.md"))
        self.assertIn(names + ".", self.read("references", "api.md"))
        self.assertIn("%d pictograms" % len(deckicons.names()), self.read("references", "api.md"))

    def test_the_palette_table_matches_the_kit(self):
        skill = self.read("SKILL.md")
        listed = re.findall(r"^\| ([a-z]+) +\|", skill, re.M)
        self.assertEqual(sorted(listed), sorted(deckkit.PALETTES))


if __name__ == "__main__":
    unittest.main()
