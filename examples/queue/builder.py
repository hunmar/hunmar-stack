"""Deterministic stand-ins for a builder. Run in a copy of project/."""

import argparse
import sys
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("variant", choices=("good", "bug"))
    args = parser.parse_args()
    if not sys.stdin.isatty():
        sys.stdin.buffer.read()  # Accept the same prompt stream as a live agent.
    path = Path("scheduler.py")
    source = path.read_text(encoding="utf-8")
    if source.count("waiting[:3]") != 1:
        raise SystemExit("Expected a fresh copy of the queue project")
    slots = "max(0, 3 - running)" if args.variant == "good" else "3 - running"
    path.write_text(source.replace("waiting[:3]", f"waiting[:{slots}]"), encoding="utf-8")
    print(f"Updated scheduler.py using {slots} free slots.")


if __name__ == "__main__":
    main()
