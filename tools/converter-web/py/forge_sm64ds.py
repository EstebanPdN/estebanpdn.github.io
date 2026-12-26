"""Super Mario 64 DS: the desktop converter's own packer, told to report to the page."""
import json
from pathlib import Path
import sys

import forge_process


def convert(source, output, report):
    forge_process.install()
    from sm64ds import core
    from sm64ds.native import bank_cook
    made, last = set(), None

    def tell(label, done, total):
        nonlocal last
        state = label, core.overall_percent(label, done, total)
        if state != last:
            last = state
            report(*state)

    def note(event, args):
        # The packer looks at its processes; here they have ended before it can.
        if event == 'open' and isinstance(args[0], str) and args[0].endswith(('.nmd', '.nim')) and 'w' in (args[1] or ''):
            if args[0] not in made:
                made.add(args[0])
                tell('Cooking native banks', min(len(made), bank_cook.BANK_COUNT), bank_cook.BANK_COUNT)

    sys.addaudithook(note)
    result = core.convert(Path(source), Path(output), tell)
    return json.dumps({key: result[key] for key in ('bytes', 'sha256')})
