"""Parse Office package XML with the standard library, refusing DTDs first. Standard library only.

OOXML parts never carry a document type declaration. A part that declares a DOCTYPE, an
entity, an external entity reference or a processing instruction is refused by an expat
pass before the tree parser reads it. Without a DTD no entity can be defined, so entity
expansion (billion laughs) and external entity resolution cannot happen. Expat decodes the
declared encoding itself, so a UTF-16 part is checked the same way as a UTF-8 one.

This is the only module in the skill that imports the standard xml package. Every script
parses, escapes and unescapes through it. presentation-creation and spreadsheet-creation
each ship a byte-identical copy, because each skill reaches the sandbox on its own.
"""
from __future__ import annotations

from xml.etree import ElementTree
from xml.parsers import expat
from xml.sax.saxutils import escape, unescape

Element = ElementTree.Element
ParseError = ElementTree.ParseError
tostring = ElementTree.tostring

__all__ = ["Element", "ElementTree", "ParseError", "UnsafeXMLError", "check", "escape", "fromstring",
           "tostring", "unescape"]


class UnsafeXMLError(ParseError):
    """Package XML that declares a DTD, an entity or a processing instruction."""


def _refuse(what):
    def handler(*_args):
        raise UnsafeXMLError("package XML %s and is refused" % what)
    return handler


def check(data):
    """Raise UnsafeXMLError for a DTD, entity or processing instruction, ParseError if malformed."""
    parser = expat.ParserCreate()
    parser.StartDoctypeDeclHandler = _refuse("declares a document type")
    parser.EntityDeclHandler = _refuse("declares an entity")
    parser.UnparsedEntityDeclHandler = _refuse("declares an entity")
    parser.NotationDeclHandler = _refuse("declares a notation")
    parser.ExternalEntityRefHandler = _refuse("references an external entity")
    parser.ProcessingInstructionHandler = _refuse("contains a processing instruction")
    try:
        parser.Parse(data, True)
    except expat.ExpatError as exc:
        error = ParseError(str(exc))
        error.code = exc.code
        error.position = (exc.lineno, exc.offset)
        raise error from None


def fromstring(data):
    """Parse one package part after check() has refused any DTD, entity or processing instruction."""
    check(data)
    return ElementTree.fromstring(data)
