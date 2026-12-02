import sys
import tempfile
import time
import unittest
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import recalc  # noqa: E402
import safexml  # noqa: E402
from openpyxl import Workbook  # noqa: E402

DOCTYPE_PART = b'<?xml version="1.0"?><!DOCTYPE a SYSTEM "file:///etc/passwd"><a/>'
ENTITY_PART = b'<?xml version="1.0"?><!DOCTYPE a [<!ENTITY e "x">]><a>&e;</a>'
EXTERNAL_PART = b'<?xml version="1.0"?><!DOCTYPE a [<!ENTITY e SYSTEM "file:///etc/passwd">]><a>&e;</a>'
PI_PART = b'<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><a/>'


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

    def test_malformed_xml_is_a_parse_error(self):
        with self.assertRaises(safexml.ParseError) as caught:
            safexml.fromstring(b"<a>")
        self.assertNotIsInstance(caught.exception, safexml.UnsafeXMLError)


class Workbooks(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory(prefix="safexml-test-")
        self.addCleanup(self.dir.cleanup)
        self.book = Path(self.dir.name) / "book.xlsx"
        workbook = Workbook()
        workbook.active.title = "Budget"
        workbook.active["A1"] = "Rent & food"
        workbook.active["B1"] = "=SUM(1,2)"
        workbook.create_sheet("Notes")
        workbook.save(self.book)

    def test_every_part_of_a_real_workbook_parses_as_the_standard_parser_does(self):
        with zipfile.ZipFile(self.book) as archive:
            parts = [n for n in archive.namelist() if n.endswith((".xml", ".rels"))]
            self.assertGreater(len(parts), 5)
            for name in parts:
                data = archive.read(name)
                self.assertEqual(safexml.tostring(safexml.fromstring(data)),
                                 safexml.tostring(safexml.ElementTree.fromstring(data)), name)

    def test_sheet_parts_reads_a_normal_workbook(self):
        with zipfile.ZipFile(self.book) as archive:
            self.assertEqual(recalc.sheet_parts(archive),
                             {"Budget": "xl/worksheets/sheet1.xml", "Notes": "xl/worksheets/sheet2.xml"})

    def test_sheet_parts_refuses_a_workbook_part_with_entities(self):
        hostile = Path(self.dir.name) / "hostile.xlsx"
        with zipfile.ZipFile(self.book) as source, zipfile.ZipFile(hostile, "w") as target:
            for item in source.infolist():
                data = source.read(item.filename)
                if item.filename == "xl/workbook.xml":
                    data = billion_laughs()
                target.writestr(item, data)
        with zipfile.ZipFile(hostile) as archive, self.assertRaises(safexml.UnsafeXMLError):
            recalc.sheet_parts(archive)


if __name__ == "__main__":
    unittest.main()
