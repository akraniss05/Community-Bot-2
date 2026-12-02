"""Hosting entry point; the implementation remains in bot/main.py."""
from pathlib import Path
import runpy
import sys


def main():
    bot_dir = Path(__file__).resolve().parent / "bot"
    sys.path.insert(0, str(bot_dir))
    runpy.run_path(str(bot_dir / "main.py"), run_name="__main__")


if __name__ == "__main__":
    main()
