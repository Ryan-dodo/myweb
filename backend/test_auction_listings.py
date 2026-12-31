import asyncio
import tempfile
import unittest
from unittest.mock import patch, AsyncMock
import auction_listings as a

CARD = """<dl data-bgfp=""><h4 data-fapaiid="1234"><a>住宅样例</a></h4>
<p>建筑面积80.53㎡ <i>|</i> 南山区</p><p>2027-01-03 10:00开始</p>
<p>起拍价<b>396</b>万</p><p>评估价 -- </p></dl>"""


class TestFeed(unittest.TestCase):
    def test_parse(self):
        row, = a.Page(CARD).rows
        self.assertEqual((row["price"],row["size"],row["estimate"]), (3960000,8053,None))
        self.assertEqual(row["start"],1798941600)
        for value in ["1,200万","0.12亿","12000000元"]:
            card=CARD.replace("<b>396</b>万",value)
            self.assertEqual(a.Page(card).rows[0]["price"],12000000)
        self.assertFalse(a.Page(CARD.replace("南山区","福田区")).rows)

    def test_crawl(self):
        with tempfile.TemporaryDirectory() as d, patch.object(a,"DB",d+"/test.db"), \
                patch.object(a.asyncio,"sleep",new_callable=AsyncMock) as wait:
            a.initialize()
            pages=["User-agent: *",CARD+'<a href="/fapai-a087/f11/">住宅</a>',CARD]
            with patch.object(a,"PATHS",{"南山":a.PATHS["南山"]}), patch.object(a,"read",side_effect=pages):
                asyncio.run(a.collect())
            self.assertEqual(wait.await_count,2)
            rows=a.snapshot()["rows"]
            self.assertEqual([r["kind"] for r in rows if r["id"]=="1234"],["住宅"])
            with patch.object(a,"read",side_effect=["User-agent: *","访问验证"]):
                with self.assertRaises(ValueError):
                    asyncio.run(a.collect())
            self.assertEqual(a.snapshot()["rows"],rows)

    def test_regions(self):
        self.assertEqual(len(a.PATHS),14)
        for region,path in a.PATHS.items():
            link=path.replace("f56","f11-f56")
            page=a.Page(CARD.replace("南山区",region)+f'<a href="{link}">住宅</a>',region)
            self.assertEqual(page.rows[0]["region"],region)
            self.assertEqual(page.links["住宅"],link)

    def test_demo_deadline(self):
        cutoff=a.datetime(2027,1,1,12,tzinfo=a.TZ).timestamp()
        self.assertEqual(len(a.demo(cutoff-1)["points"]),12)
        self.assertIsNone(a.demo(cutoff))
        self.assertIsNone(a.demo(cutoff+1))
