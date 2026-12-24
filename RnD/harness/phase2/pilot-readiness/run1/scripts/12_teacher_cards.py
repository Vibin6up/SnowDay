"""Teacher: picture cards for 25."""
from lib import *
GOOGLE.on()
NAMES = "Acorn Adams\\nBirch Baker\\nCedar Cole\\nBadger Bell\\nBramble Burr\\nComet Cane\\nCricket Clay\\nFrostle Finn\\nSnizzle Snow\\nMibbet Moss\\nFlurry Field\\nFrost Fenn\\nGosling Gray\\nHeron Hale\\nWuffin Wool\\nPobbin Pike\\nToffle Tarn\\nMarten Mead\\nNutmeg North\\nOtter Oake\\nPebble Pond\\nPine Peak\\nPlover Pell\\nSparrow Spry\\nAcorn Ames"
owner = Person("seed-owner")
try: print("RULE", owner("POST", "/owner/domain-rules", {"domain": "student.school.example", "outcome": "student", "note": "audit"}))
except Exception as e: print("RULE", e)
with Page("laptop", "/teach/", inject=GIS) as b:
    run(b, """
    wait 2
    google g-teach-new1 newteacher@school.example Robin Teacher school.example
    wait 3
    press Mitten Room
    wait 2
    press Code and class
    wait 1
    press Add students
    wait 1
    dump main
    labels main button,main a,main textarea,[role=dialog] button,[role=dialog] textarea
    """)
    run(b, f"""
    type textarea :: {NAMES}
    press Next
    wait 2
    dump main
    pic teach-addpreview
    press Add 25 students
    wait 3
    dump main
    labels main button,main a
    pic teach-added
    press Print cards
    wait 2
    dump main
    labels main button,main a,[role=dialog] button
    press Show the 25 cards
    wait 2
    dump main
    labels
    pic teach-cards-screen
    """)
