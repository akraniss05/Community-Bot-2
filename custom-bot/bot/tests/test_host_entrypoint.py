import importlib.util
import pathlib
import sys
import unittest
from unittest.mock import patch

ROOT = pathlib.Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("host_entrypoint", ROOT / "main.py")
entrypoint = importlib.util.module_from_spec(spec)
spec.loader.exec_module(entrypoint)


class HostingEntryPointTests(unittest.TestCase):
    def test_runs_real_bot_as_main(self):
        previous = sys.path[:]
        try:
            with patch.object(entrypoint.runpy, "run_path") as run:
                entrypoint.main()
                run.assert_called_once_with(str(ROOT / "bot" / "main.py"), run_name="__main__")
                self.assertEqual(sys.path[0], str(ROOT / "bot"))
        finally:
            sys.path[:] = previous

    def test_root_requirements_reference(self):
        self.assertEqual((ROOT / "requirements.txt").read_text().strip(), "-r bot/requirements.txt")
        self.assertTrue((ROOT / "bot" / "requirements.txt").is_file())
