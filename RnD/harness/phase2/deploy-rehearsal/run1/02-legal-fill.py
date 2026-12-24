#!/usr/bin/env python3
"""Fill the fake legal values file in stages, as the owner would. Usage: 02-legal-fill.py FILE STAGE
   STAGE: blanks (site blanks only) | pages (plus the five site pages approved) | words (plus every paragraph) | paper (everything)"""
import json, sys
f, stage = sys.argv[1], sys.argv[2]
d = json.load(open(f))
PAPER = {"google_client_id", "game_address"} | {k for k in d["blanks"] if k.startswith("letter_")}
fake = {"date_on_pages": "January 2, 2027", "operator_name": "Example Operator", "operator_address": "1 Example Street, Example Town, IN 00000",
        "operator_phone": "555-0100", "privacy_email": "privacy@game.example", "parents_agree": "a note sent home by the teacher",
        "backup_place": "none yet", "state": "Indiana", "licence_words": "-", "limits_words": "-", "teacher_code_record_kept": "2 years",
        "invitations_kept": "Until the class is deleted", "request_notes_kept": "2 years", "second_contact": "A Second Person, 555-0101",
        "host_encrypts_data": "Yes, the host says stored data is encrypted", "host_logs": "Address and time, kept 30 days"}
order = ["blanks", "pages", "words", "paper"]; n = order.index(stage)
for k in d["blanks"]:
    if k in fake: d["blanks"][k] = fake[k]
    elif n >= 3: d["blanks"][k] = "Example " + k
if n >= 1:
    for p in d["approved_pages"]:
        if n >= 3 or p not in ("it-sheet.html", "school-letter-optional.html"): d["approved_pages"][p] = "2026-12-30"
if n >= 2:
    for w in d["approved_words"]: d["approved_words"][w] = "2026-12-30"
json.dump(d, open(f, "w"), indent=2, ensure_ascii=False)
