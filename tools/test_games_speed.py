#!/usr/bin/env python3
"""The town and every game on a slow computer, against tests/perf/games-budget.json (G-56). About 8 minutes.
This is tools/perf_games.py as a test: tools/qa/run.py and the nightly list find it by its name. All switches and what
the numbers mean are in the head of that file."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from qa import driver
import perf_games

if __name__ == "__main__": driver.main(perf_games.main)
