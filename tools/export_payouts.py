#!/usr/bin/env python3
"""Write server/payouts.json: what each game pays, for the server's check of coin events (server/src/Sync/Rules.php).

Usage:  python3 tools/export_payouts.py           write the file
        python3 tools/export_payouts.py --check   change nothing; exit 1 when the file no longer matches

The numbers have one home, tests/payouts.json, which the play-through test keeps true. The server cannot read that file
on the host (only the contents of server/ are uploaded), so this copies the part it needs. Run it in the same commit as
any change of a payout. server/tests/sync/ fails while the two differ.
"""
import json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOURCE = os.path.join(ROOT, "tests", "payouts.json")
OUT = os.path.join(ROOT, "server", "payouts.json")


def wanted():
    with open(SOURCE, encoding="utf-8") as fh:
        games = json.load(fh)["games"]
    data = {
        "about": "Made by tools/export_payouts.py from tests/payouts.json. Never edit by hand.",
        "games": {g: {k: p[k] for k in ("answers", "ones", "finish")} for g, p in sorted(games.items())},
    }
    return json.dumps(data, indent=1) + "\n"


def main(args):
    text = wanted()
    if "--check" in args:
        try:
            with open(OUT, encoding="utf-8") as fh:
                same = fh.read() == text
        except OSError:
            same = False
        print("server/payouts.json is up to date" if same else "server/payouts.json is out of date: run python3 tools/export_payouts.py")
        return 0 if same else 1
    with open(OUT, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(text)
    print("wrote server/payouts.json")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
