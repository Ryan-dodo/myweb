import tempfile
import unittest
from unittest.mock import patch

from fastapi import HTTPException, Response
import screws


class CheckpointTests(unittest.TestCase):
    def test_progress(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(screws,"DB",tmp+"/test.db"), \
                patch.object(screws,"identity") as identity:
            screws.initialize()
            win = screws.Win(uid=1,level=1)
            for uid in (None,2):
                identity.return_value = uid, False
                with self.assertRaises(HTTPException):
                    screws.advance(None,win)
            identity.return_value = 1, False
            with self.assertRaises(HTTPException):
                screws.advance(None,screws.Win(uid=1,level=3))
            for _ in range(2):
                self.assertEqual(screws.advance(None,win)["level"],2)
            screws.initialize()
            self.assertEqual(screws.progress(None,Response())["level"],2)
            identity.return_value = 2, False
            self.assertEqual(screws.progress(None,Response())["level"],1)
