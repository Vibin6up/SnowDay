"""Teacher, day zero continued: a class, picture cards for 25."""
from lib import *
GOOGLE.on()
with Page("laptop", "/teach/", inject=GIS) as b:
    run(b, """
    wait 2
    google g-teach-new1 newteacher@school.example Robin Teacher school.example
    wait 3
    press New class
    wait 1
    ev [].map.call(document.querySelectorAll('input,select'),e=>e.id+'|'+e.name+'|'+e.type)
    """)
    ids = b.ev("[].map.call(document.querySelectorAll('main input[type=text],main input:not([type])'),e=>e.id)")
    print(ids)
    run(b, f"""
    type #{ids[0]} :: Mitten Room
    pressx 1
    press Make the class
    wait 2
    dump
    labels
    pic teach-class-made
    press Go to the class
    wait 2
    dump
    labels
    pic teach-classpage
    """)
