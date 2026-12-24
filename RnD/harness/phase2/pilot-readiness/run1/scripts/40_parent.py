"""A parent of a pilot student: sign up, wait; (after the owner's yes) what the page offers."""
import sys
from lib import *
size = sys.argv[1] if len(sys.argv) > 1 else "laptop"; phase = sys.argv[2] if len(sys.argv) > 2 else "signup"
GOOGLE.on()
with Page(size, "/teach/", inject=GIS) as b:
    run(b, """
    wait 2
    google g-parent-1 pat.parent@mail.example Pat Parent
    wait 2
    """)
    if phase == "signup":
        run(b, """
        dump
        press I'm a parent
        wait 1
        dump
        labels input,button,a,label
        ev document.querySelector('input[type=checkbox]').click()
        wait 1
        labels button
        pic parent-%s-consent
        """ % size)
        btn = [v[1] for v in b.vis("button") if v[1].startswith("Make")]
        print("BTN", btn)
        if btn: b.press(btn[0])
        run(b, """
        wait 2
        dump
        labels
        pic parent-%s-waiting
        """ % size)
    else:
        run(b, """
        wait 2
        dump
        labels
        pic parent-%s-home
        """ % size)
