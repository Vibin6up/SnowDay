"""Teacher: print the 25 cards, and read the printout (PDF made by the browser's own print)."""
from lib import *
import base64
GOOGLE.on()
with Page("laptop", "/teach/", inject=GIS + "window.print=function(){window.__printed=(window.__printed||0)+1};") as b:
    run(b, """
    wait 2
    google g-teach-new1 newteacher@school.example Robin Teacher school.example
    wait 3
    press Mitten Room
    wait 2
    dump main
    labels main button,main a
    pic teach-roster
    press Print cards
    wait 2
    dump main
    labels
    """)
    run(b, """
    press Show the 25 cards
    wait 2
    dump main
    labels
    pic teach-cards-screen
    press Print
    wait 1
    ev window.__printed
    """)
    pdf = b.cdp("Page.printToPDF", {"printBackground": False, "paperWidth": 8.5, "paperHeight": 11})
    data = pdf.get("data") or pdf.get("value", {}).get("data")
    out = os.path.join(SHOTS, "cards-printout.pdf"); open(out, "wb").write(base64.b64decode(data)); print("PDF", out, os.path.getsize(out))
