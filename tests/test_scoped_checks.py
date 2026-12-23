"""Runs the scoped check suite, which needs Node, under pytest."""

import shutil
import subprocess
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent


@unittest.skipUnless(shutil.which("node"), "node is required to load the pi extension")
class TestScopedChecks(unittest.TestCase):
    def test_node_suite(self):
        proc = subprocess.run(
            [shutil.which("node"), "--test", "tests/scoped-checks.mjs"],
            cwd=REPO_ROOT, capture_output=True, text=True, timeout=300,
        )
        self.assertEqual(proc.returncode, 0, proc.stdout[-8000:] + proc.stderr[-2000:])


if __name__ == "__main__":
    unittest.main()
