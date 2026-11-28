import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import pdfdocs

PROMPT = "Create a one-page PDF invoice for 3 hours of consulting at $120 an hour for a client named Acme Bakery."


def build(out, today=None):
    return pdfdocs.invoice(
        out,
        "Acme Bakery",
        [("Consulting services", 3, "120.00")],
        unit="Hours",
        currency="USD",
        locale="en-US",
        today=today,
    )


if __name__ == "__main__":
    build(sys.argv[1] if len(sys.argv) > 1 else "/home/user/Invoice_Acme_Bakery.pdf")
