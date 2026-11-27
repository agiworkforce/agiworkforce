# Worked example: "Write a one-page Word document: an agenda for a 30-minute weekly team sync."

What a correct run does, in order. `scripts/example_agenda.py` is step 2 and is covered by the tests.

1. Plan (no tool call): one page, graphite palette. A title, a shaded details box with fill-in lines for date, time, facilitator and note-taker, one purpose line, a timed table that adds up to 30 minutes, an action-item table with empty rows, ruled notes lines. No invented team names or topics.
2. One `execute_code` cell: the call in `example_agenda.py` with the output `/home/user/Weekly_Team_Sync_Agenda.docx`. It prints one JSON line with `"pages": 1`, `"problems": []`, and `"blanks": ["Date", "Time", "Facilitator", "Note-taker"]`. Items that do not add up to `duration` raise an error naming the total.
3. Call `render_pages` with `Weekly_Team_Sync_Agenda.docx` and look at the page: title and subtitle, the accent rule, the shaded details box, the agenda table with an accent header band and six timed rows from 0:00 to 0:30, the action-item table with three empty rows, four notes lines, and clear space at the bottom.
4. If `problems` names a second page: shorten the notes column text or drop a notes line and rerun the same cell. Do not lower the font size.
5. Reply: "I made a one-page agenda for a 30-minute weekly team sync, with six timed items, an action-item table and space for notes. Fill in the date, time, facilitator and note-taker, and change the topics to fit your team; tell me your team's usual topics and I'll put them in."

In the sandbox the cell takes about a second once LibreOffice has started (about 6 seconds for the first start of a turn), so the whole run is one code cell and one look.
