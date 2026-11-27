from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import docxdocs  # noqa: E402

PROMPT = "Write a one-page Word document: an agenda for a 30-minute weekly team sync."


def build(out_path: str, locale: str | None = None, check: bool = True, work_dir: str | None = None):
    return docxdocs.agenda(
        out_path,
        "Weekly Team Sync",
        [
            (3, "Welcome and check-in", "Facilitator", "One win from last week"),
            (5, "Last week's action items", "Owners", "Done, blocked or moved"),
            (10, "Team updates", "Everyone", "Progress, next step, blockers"),
            (7, "Discussion topic", "Topic owner", "Decide or assign a next step"),
            (3, "Action item recap", "Note-taker", "Read back owners and dates"),
            (2, "Wrap-up", "Facilitator", "Confirm the next meeting"),
        ],
        duration=30,
        purpose="Share progress, clear blockers and agree on next steps.",
        locale=locale,
        check=check,
        work_dir=work_dir,
    )


if __name__ == "__main__":
    build(sys.argv[1] if len(sys.argv) > 1 else "/home/user/Weekly_Team_Sync_Agenda.docx")
