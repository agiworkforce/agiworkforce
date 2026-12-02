import json
import os
import shutil
import sys
import tempfile
import time
import unittest
import zipfile

SCRIPTS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "scripts")
sys.path.insert(0, SCRIPTS)
sys.dont_write_bytecode = True
import deck_check  # noqa: E402
import safexml  # noqa: E402
import selfcheck  # noqa: E402

DOCTYPE_PART = b'<?xml version="1.0"?><!DOCTYPE a SYSTEM "file:///etc/passwd"><a/>'
ENTITY_PART = b'<?xml version="1.0"?><!DOCTYPE a [<!ENTITY e "x">]><a>&e;</a>'
EXTERNAL_PART = b'<?xml version="1.0"?><!DOCTYPE a [<!ENTITY e SYSTEM "file:///etc/passwd">]><a>&e;</a>'
PI_PART = b'<?xml version="1.0"?><?mso-application progid="Word.Document"?><a/>'


def billion_laughs():
    entities = ['<!ENTITY lol0 "lol">']
    for level in range(1, 10):
        entities.append('<!ENTITY lol%d "%s">' % (level, ("&lol%d;" % (level - 1)) * 10))
    return ('<?xml version="1.0"?><!DOCTYPE lolz [%s]><lolz>&lol9;</lolz>' % "".join(entities)).encode()


class Refusal(unittest.TestCase):
    def assert_refused(self, data):
        with self.assertRaises(safexml.UnsafeXMLError):
            safexml.fromstring(data)

    def test_a_doctype_is_refused(self):
        self.assert_refused(DOCTYPE_PART)

    def test_an_entity_declaration_is_refused(self):
        self.assert_refused(ENTITY_PART)
        self.assert_refused(EXTERNAL_PART)

    def test_a_processing_instruction_is_refused(self):
        self.assert_refused(PI_PART)

    def test_a_utf16_doctype_is_refused(self):
        self.assert_refused(ENTITY_PART.decode().replace('"1.0"', '"1.0" encoding="UTF-16"').encode("utf-16"))

    def test_billion_laughs_is_refused_quickly(self):
        started = time.perf_counter()
        self.assert_refused(billion_laughs())
        self.assertLess(time.perf_counter() - started, 0.5)

    def test_the_refusal_is_a_parse_error(self):
        self.assertTrue(issubclass(safexml.UnsafeXMLError, safexml.ParseError))

    def test_malformed_xml_is_a_parse_error(self):
        with self.assertRaises(safexml.ParseError) as caught:
            safexml.fromstring(b"<a>")
        self.assertNotIsInstance(caught.exception, safexml.UnsafeXMLError)


class Equivalence(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix="safexml-test-")
        self.addCleanup(shutil.rmtree, self.dir, True)
        self.deck = os.path.join(self.dir, "fixture.pptx")
        selfcheck.build_fixture(self.deck)

    def test_every_part_of_a_real_deck_parses_as_the_standard_parser_does(self):
        with zipfile.ZipFile(self.deck) as archive:
            parts = [n for n in archive.namelist() if n.endswith((".xml", ".rels"))]
            self.assertGreater(len(parts), 10)
            for name in parts:
                data = archive.read(name)
                self.assertEqual(safexml.tostring(safexml.fromstring(data)),
                                 safexml.tostring(safexml.ElementTree.fromstring(data)), name)

    def test_deck_check_reports_a_hostile_part_instead_of_parsing_it(self):
        hostile = os.path.join(self.dir, "hostile.pptx")
        with zipfile.ZipFile(self.deck) as source, zipfile.ZipFile(hostile, "w") as target:
            for item in source.infolist():
                data = source.read(item.filename)
                if item.filename == "ppt/slides/slide1.xml":
                    data = billion_laughs()
                target.writestr(item, data)
        problems = deck_check.validate_package(hostile)
        self.assertTrue(any("ppt/slides/slide1.xml" in detail and "refused" in detail for _, detail in problems), problems)

    def test_the_cli_reports_a_hostile_package_part_as_a_package_error(self):
        hostile = os.path.join(self.dir, "hostile-types.pptx")
        with zipfile.ZipFile(self.deck) as source, zipfile.ZipFile(hostile, "w") as target:
            for item in source.infolist():
                data = source.read(item.filename)
                if item.filename == "ppt/presentation.xml":
                    data = EXTERNAL_PART
                target.writestr(item, data)
        out = os.path.join(self.dir, "out.json")
        with open(out, "w") as handle:
            stdout, sys.stdout = sys.stdout, handle
            try:
                code = deck_check.main([hostile])
            finally:
                sys.stdout = stdout
        with open(out) as handle:
            result = json.load(handle)
        self.assertEqual(code, 1)
        self.assertFalse(result["ok"])
        self.assertTrue(any(e["check"] == "package" and "refused" in e["detail"] for e in result["errors"]), result)


if __name__ == "__main__":
    unittest.main()
