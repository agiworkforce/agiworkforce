import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import sheetkit  # noqa: E402

PROMPT = "Create an Excel spreadsheet of a monthly budget with rent 1200, groceries 400.50 and transport 150, and a total row that uses a formula."


def build(out, work_dir=sheetkit.WORK_DIR):
    return sheetkit.ledger(
        out,
        "Monthly Budget",
        [("Category", "text"), ("Monthly amount", "money")],
        [("Rent", 1200), ("Groceries", "400.50"), ("Transport", 150)],
        locale="en-US",
        work_dir=work_dir,
    )


if __name__ == "__main__":
    build(sys.argv[1] if len(sys.argv) > 1 else "/home/user/Monthly_Budget.xlsx")
