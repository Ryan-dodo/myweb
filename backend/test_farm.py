import sqlite3
import unittest
from unittest.mock import patch

from farm import CROPS, stock, open_season, DAY, HTTPException, Move, growth, play, pet, lifespan, load, save


RADISH = 3*3600


class FarmTest(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.executescript("CREATE TABLE users(id,username); INSERT INTO users VALUES(1,'A'),(2,'B');")
        self.now = 1000
        from farm import init_bomb_trial
        with self.db:
            init_bomb_trial(self.db, self.now)
        for uid in (1, 2):
            self.act(uid, "adopt")

    def act(self, uid, action, **args):
        with self.db:
            return play(self.db, uid, Move(action=action, **args), self.now)

    def test_soil_upgrades(self):
        self.act(1,"open_sow",crop="萝卜")
        with self.db:
            f = load(self.db,1)
            f.pop("soils")
            f["coins"] = 500000
            save(self.db,1,f)
        with self.assertRaises(HTTPException):
            self.act(1,"upgrade_soil",soil=0)
        for i in range(1,8):
            self.act(1,"open",plot=i)
        with self.assertRaises(HTTPException):
            self.act(1,"upgrade_soil",soil=0,quote=1000)
        before = self.act(1,"open",plot=8)["me"]["coins"]
        for level, base in enumerate((1000,4000,16000)):
            for i in range(9):
                if i:
                    with self.assertRaises(HTTPException):
                        self.act(1,"upgrade_soil",soil=level,plot=i,quote=base)
                self.act(1,"upgrade_soil",soil=level,plot=i,quote=base+i*base//4)
                if i==0:
                    with self.assertRaises(HTTPException):
                        self.act(1,"upgrade_soil",soil=level+1,quote=base*4)
        with self.assertRaises(HTTPException):
            self.act(1,"upgrade_soil",soil=3)
        self.assertEqual(load(self.db,1)["coins"],before-378000)
        self.assertIn(self.act(1,"water")["me"]["plots"][0]["stock"][0],range(12,21))
        self.now += RADISH
        self.act(1,"harvest")
        self.act(1,"sow",crop="萝卜")
        self.act(2,"water_friend",target=1)
        self.now += RADISH
        visit = self.act(2,"view",target=1)["visit"]
        self.assertEqual(visit["soils"][:2],[3,3])
        count, available = visit["plots"][0]["stock"]
        self.assertIn(count,range(96,161,8))
        self.assertEqual(available,count-3)
        self.assertEqual(self.act(1,"harvest")["me"]["soils"][0],3)

    def test_boards_and_hunger(self):
        original = self.act(1,"view")["boards"]
        with self.db:
            f = load(self.db,2)
            f.update(coins=777,bond=40,first_meal=False)
            save(self.db,2,f)
        self.assertEqual(self.act(2,"view")["boards"], original)
        self.now += 3*DAY
        boards = self.act(1,"view")["boards"]
        self.assertEqual(boards["coins"][0],dict(name="B",value=777))
        self.assertEqual(len(boards["level"]),2)
        self.assertEqual(boards["bond"][0],dict(name="B",value=37))
        for _ in range(2):
            self.assertEqual(self.act(2,"view")["me"]["pet"]["bond"],37)
        self.now += DAY
        self.assertEqual(self.act(2,"view")["me"]["pet"]["bond"],34)
        self.act(1,"feed_friend",target=2)
        self.now += 2*DAY
        self.assertGreater(self.act(2,"view")["me"]["pet"]["bond"],34)
        self.now += 50*DAY
        self.assertEqual(self.act(2,"view")["me"]["pet"]["bond"],0)

    def magic_plot(self, name):
        from farm import daily_seed
        while daily_seed(int((self.now+28800)//DAY)) != name:
            self.now += DAY
        self.act(1,"open_sow",crop=name)
        if name != "晨露·橙子":
            self.act(1,"water")
        return load(self.db,1)["plots"][0]

    def test_magic_rotation(self):
        from farm import MAGIC
        self.now = DAY-28801
        m = self.act(1,"view")["magic"]
        name = m["today"]
        with self.assertRaises(HTTPException):
            self.act(1,"open_sow",crop=next(n for n in MAGIC if n!=name))
        self.act(1,"open_sow",crop=name)
        with self.assertRaises(HTTPException):
            self.act(1,"open_sow",plot=1,crop=name)
        self.now += 1
        m = self.act(1,"view")["magic"]
        self.assertFalse(m["used"])
        self.assertNotEqual(m["today"],name)
        self.act(1,"open_sow",plot=1,crop=m["today"])
        self.assertEqual(load(self.db,1)["plots"][0]["crop"],name)

    def test_magic_fruits(self):
        from farm import MAGIC
        for name,(unit,hours,_,_) in MAGIC.items():
            with self.subTest(name=name):
                self.db.execute("DELETE FROM farms WHERE uid=1")
                self.db.commit()
                self.act(1,"adopt")
                p = self.magic_plot(name)
                self.assertEqual(p["ready"],self.now+hours*3600)
                self.now = p["ready"]
                if name=="坚固·榴莲":
                    with self.assertRaises(HTTPException):
                        self.act(2,"steal",target=1)
                if name=="回春·苹果":
                    self.act(1,"open_sow",plot=1,crop="萝卜")
                    self.act(1,"water",plot=1)
                f = self.act(1,"harvest")["me"]
                item = f["basket"][name]
                self.assertEqual(item["value"],item["count"]*unit)
                if name=="繁荣·草莓": self.assertEqual(f["coins"],388)
                if name=="黄金·西瓜": self.assertEqual(unit,8)
                if name=="丰饶·蓝莓": self.assertIn(item["count"],range(24,41,2))
                if name=="满穗·葡萄": self.assertEqual(item["count"],20)
                if name=="幸运·菠萝": self.assertIn(f["coins"],range(138,339))
                if name=="暖心·蜜桃": self.assertEqual(f["bond"],20)
                if name=="晨露·橙子": self.assertEqual(f["coins"],148)
                if name=="回春·苹果": self.assertEqual(f["plots"][1]["ready"],self.now+7200)

    def test_magic_expiry(self):
        self.now = self.magic_plot("繁荣·草莓")["ready"]+3600
        self.assertEqual(self.act(1,"harvest")["me"]["coins"],88)

    def test_offline_bananas(self):
        p = self.magic_plot("灵巧·香蕉")
        self.now = p["ready"]+3599
        self.assertTrue(self.act(2,"view",target=1)["visit"]["plots"][0])
        self.now += 1
        self.assertFalse(self.act(2,"view",target=1)["visit"]["plots"][0])
        self.assertEqual(self.act(1,"view")["me"]["basket"][p["crop"]]["count"],p["units"])

    def test_crop_balance(self):
        for count in range(12,21):
            previous, rate = 0, float("inf")
            for crop,(cost,unit,seconds,_) in CROPS.items():
                self.assertGreaterEqual(seconds, RADISH)
                self.assertLessEqual(seconds, 6*3600)
                net = unit*count-cost
                self.assertGreater(net, previous)
                self.assertLess(net/seconds, rate)
                previous, rate = net, net/seconds
                left, available = stock(dict(crop=crop, units=count))
                self.assertGreaterEqual((left-available)*unit, cost)
                self.assertLess((left-available-1)*unit, cost)

    @patch("farm.secrets.randbelow", return_value=0)
    def test_competing_raids(self, _):
        self.plant(0)
        with self.db:
            owner = load(self.db,2)
            self.assertIn(owner["plots"][0]["units"],range(12,21))
            owner["plots"][0]["units"] = 4
            save(self.db,2,owner)
        self.db.executescript("INSERT INTO users VALUES(3,'C')")
        self.act(3,"adopt")
        with self.assertRaises(HTTPException):
            self.act(1,"weed",target=2)
        self.now += RADISH
        fights = [self.act(uid,"steal",target=2)["me"]["battle"] for uid in (1,3)]
        self.now += 7
        first, second = [self.act(uid,"finish",token=b["token"])["me"]
                         for uid,b in zip((1,3),fights)]
        self.assertEqual(first["basket"]["萝卜"]["count"],1)
        self.assertFalse(second.get("basket"))
        self.assertEqual(self.act(2,"harvest")["me"]["basket"]["萝卜"],dict(count=3,value=6))

    def test_neighbor_order_and_inactivity(self):
        self.db.execute("INSERT INTO users VALUES(3,'C')")
        self.db.commit()
        self.act(3,"adopt")
        def listing():
            return self.act(1,"view")["neighbors"]
        self.assertEqual([n["id"] for n in listing()], [3,2,-1])
        self.act(2,"view",entering=True)
        self.act(3,"view")  # background refresh
        self.assertEqual([n["id"] for n in listing()], [2,3,-1])
        self.now += 6*DAY
        self.assertFalse(listing()[0]["inactive"])
        self.act(3,"view",entering=True)
        self.now += DAY
        rows = listing()
        self.assertEqual([n["id"] for n in rows], [3,-1,2])
        self.assertTrue(rows[-1]["inactive"])
        self.assertNotIn("entry_rank",rows[-1])
        self.assertEqual(self.act(1,"visit",target=2)["visit"]["id"],2)
        self.assertTrue(listing()[-1]["inactive"])
        self.act(2,"view",entering=True)
        self.assertEqual([n["id"] for n in listing()], [2,3,-1])

    def test_welcome_gift(self):
        self.db.executescript("INSERT INTO users VALUES(3,'C'),(4,'D'); INSERT INTO farm_gifts VALUES(3),(4);")
        self.assertTrue(self.act(3,"view")["gift"])
        f = self.act(3,"adopt")["me"]
        self.assertEqual((f["coins"],f["pet"]["level"],f["pet"]["waiting"]),(888,6,True))
        self.assertFalse(self.db.execute("SELECT 1 FROM farm_gifts WHERE uid=3").fetchone())
        with self.assertRaises(HTTPException):
            self.act(3,"adopt")
        self.now += 10*DAY
        self.assertEqual(self.act(3,"feed")["me"]["pet"]["level"],6)
        self.assertEqual(self.act(3,"switch",dog=2)["me"]["pet"]["level"],1)
        self.act(4,"adopt")
        self.assertEqual(self.act(4,"switch",dog=2)["me"]["pet"]["level"],1)
        self.assertEqual(self.act(4,"feed")["me"]["pet"]["level"],1)
        self.assertEqual(self.act(1,"view")["me"]["coins"],100)

    def test_cleanup(self):
        self.act(1,"visit",target=2)
        self.assertNotIn("trash",load(self.db,2))
        self.act(1,"playdate",target=2)
        host = self.act(2,"view")["me"]
        trash = host["trash"]
        self.assertIn(len(trash), range(3,7))
        self.assertEqual(len(set(t["cell"] for t in trash)),len(trash))
        self.assertIn("弄乱",host["events"][0]["text"])
        self.assertEqual(self.act(2,"open")["me"]["coins"],host["coins"])
        self.act(2,"clean",token=trash[0]["id"])
        self.now += DAY
        self.assertEqual(self.act(2,"view")["me"]["trash"],trash[1:])
        for item in trash:
            self.act(2,"clean",token=item["id"])
        self.assertEqual(self.act(2,"open")["me"]["coins"],host["coins"]-10)

    def test_playdate_and_bond(self):
        with self.assertRaises(HTTPException):
            self.act(1,"rename",nickname="   ")
        self.act(1,"rename",nickname="可乐")
        for _ in range(5):
            self.act(1,"pat")
        with self.assertRaises(HTTPException):
            self.act(1,"pat")
        self.act(1,"playdate",target=2)
        self.assertEqual(self.act(2,"view")["me"]["guest"]["name"],"可乐")
        self.assertGreaterEqual(self.act(2,"view")["me"]["pet"]["bond"],3)
        self.assertEqual(load(self.db,1)["away_until"], self.now + 10800)
        self.now += 10799
        self.assertIn("guest",self.act(2,"view")["me"])
        with self.assertRaises(HTTPException):
            self.act(1,"playdate",target=-1)
        self.now += 1
        self.assertNotIn("guest",self.act(2,"view")["me"])
        with self.assertRaises(HTTPException):
            self.act(1,"playdate",target=2)
        self.now += DAY
        self.assertEqual(self.act(1,"pat")["me"]["social"]["pats"],1)
        self.act(1,"playdate",target=2)

    def test_neighbor_help(self):
        self.act(2,"open_sow",crop="番茄")
        self.assertEqual(self.act(1,"water_friend",target=2)["me"]["coins"],102)
        with self.assertRaises(HTTPException):
            self.act(1,"bath",target=2)
        self.db.executescript("INSERT INTO users VALUES(3,'C')")
        self.act(3,"adopt")
        self.act(3,"weed",target=2)
        self.assertEqual(load(self.db,2)["plots"][0]["ready"],self.now+4*3600*.8)
        self.act(2,"feed")
        self.now += DAY
        self.assertEqual(self.act(1,"feed_friend",target=2)["me"]["coins"],92)
        self.assertEqual(load(self.db,2)["fed"],self.now)
        self.act(3,"guard",target=2)
        self.assertTrue(self.act(2,"view")["me"]["pet"]["guarded"])
        self.now += DAY
        self.act(1,"bath",target=2)
        self.assertFalse(self.act(2,"view")["me"]["pet"]["guarded"])
        with self.assertRaises(HTTPException):
            self.act(1,"playdate",target=1)

    def plant(self, i):
        self.act(2, "open", plot=i)
        self.act(2, "plant", plot=i, crop="萝卜")
        self.act(2, "water", plot=i)

    def test_old_raid_timeout_returns_both_reservations(self):
        self.plant(0)
        self.now += RADISH+10
        b = self.act(1,"steal",target=2)["me"]["battle"]
        with self.db:
            for uid in (1,2):
                f = load(self.db,uid)
                f["coins"] -= 5
                if uid == 1:
                    f["battle"]["stake"] = 5
                save(self.db,uid,f)
        self.now += 30
        me = self.act(1,"finish",token=b["token"])["me"]
        self.assertFalse(me["outcome"]["won"])
        self.assertEqual(me["coins"],100)
        self.assertEqual(load(self.db,2)["coins"],85)
        self.assertFalse(me.get("basket"))

    def test_bomb_cutover(self):
        from farm import init_bomb_trial, food_bonus
        with self.db:
            init_bomb_trial(self.db, self.now+3000)
        self.plant(0)
        self.now += 3599
        b = self.act(1,"duel",target=2)["me"]["battle"]
        self.assertTrue(b["bomb_trial"])
        self.now += 7
        with patch("farm.secrets.randbelow",return_value=0):
            self.assertFalse(self.act(1,"finish",token=b["token"],positions=b["drops"])["me"]["outcome"]["won"])
        self.now = 1000+RADISH+1
        b = self.act(1,"steal",target=2)["me"]["battle"]
        self.assertFalse(b["bomb_trial"])
        self.assertIn(len(b["bombs"]), (1,2,3))
        for n in range(len(b["bombs"])+1):
            positions = [(9 if x>50 else 91) if i in b["bombs"][n:] else x
                         for i,x in enumerate(b["drops"])]
            self.assertEqual(food_bonus(b,positions),15-10*n)

    def test_growth(self):
        self.assertAlmostEqual(growth(2*DAY), DAY*1.3)
        self.assertEqual(growth(3*DAY), growth(5*DAY))
        self.act(1,"feed")
        self.now += 4*DAY
        self.assertEqual(self.act(1,"view")["me"]["pet"]["speed"], 0)
        self.assertEqual(self.act(1,"feed")["me"]["pet"]["speed"], 100)

    @patch("farm.secrets.randbelow", side_effect=[99, 49])
    @patch("farm.secrets.choice", side_effect=lambda seq: seq[0])
    def test_fights(self, _, choice):
        for i in range(2):
            self.plant(i)
        self.now += RADISH+1
        for i in range(2):
            battle = self.act(1,"steal",target=2,plot=i)["me"]["battle"]
            self.now += 7
            result = self.act(1,"finish", token=battle["token"], positions=[])
            self.assertEqual(result["me"]["coins"],100)
            with self.assertRaises(HTTPException):
                self.act(1,"steal",target=2,plot=i)
            self.assertEqual(load(self.db,2)["coins"],50)
        self.assertEqual(result["me"]["basket"]["萝卜"], {"count":1,"value":2})
        self.assertEqual(self.act(1,"sell_basket")["me"]["coins"],102)
        with self.assertRaises(HTTPException):
            self.act(1,"sell_basket")
        owner = self.act(2,"harvest",plot=1)["me"]
        self.assertEqual(owner["coins"],50)
        self.assertEqual(owner["basket"]["萝卜"], {"count":11,"value":22})
        self.assertEqual(self.act(2,"sell",plot=0)["me"]["coins"],50)
        self.assertEqual(self.act(2,"sell_basket")["me"]["coins"],96)

    @patch("farm.secrets.randbelow", return_value=90)
    def test_limit(self, _):
        with self.db:
            owner = load(self.db, 2)
            owner["coins"] = 5000
            save(self.db, 2, owner)
        for i in range(6):
            self.plant(i)
        self.now += RADISH
        for i in range(10):
            battle = self.act(1,"duel",target=2)["me"]["battle"]
            self.now += 7
            self.act(1,"finish",token=battle["token"])
        with self.assertRaises(HTTPException):
            self.act(1,"duel",target=2)
        for i in range(6):
            battle = self.act(1,"steal",target=2,plot=i)["me"]["battle"]
            self.now += 7
            f = self.act(1,"finish",token=battle["token"])["me"]
            self.assertEqual((f["coins"],f["used"]),(50,10))
        with self.assertRaises(HTTPException):
            self.act(1,"steal",target=2,plot=5)
        self.now = DAY-28800
        self.assertEqual(self.act(1,"steal",target=2,plot=5)["me"]["used"],0)

    def test_anniversary(self):
        f = load(self.db, 1)
        total = lifespan(self.now)
        for seconds, expected in [(0,1),(total-1,99),(total,100),(total*2,100)]:
            f.update(fed=self.now+seconds, xp=seconds)
            self.assertEqual(pet(f, f["fed"])["level"], expected)

    def test_land(self):
        with self.assertRaises(HTTPException):
            self.act(1, "open", plot=1)
        self.assertEqual(self.act(1, "open")["me"]["coins"], 90)
        self.assertEqual(self.act(1, "open", plot=1)["me"]["coins"], 60)
        with self.assertRaises(HTTPException):
            self.act(1, "open", plot=2)

    def test_pet_change(self):
        self.act(1,"feed")
        for level in (1, 2, 3, 4, 5, 6, 7, 18, 100):
            with self.db:
                f = load(self.db, 1)
                f.update(dog=0, xp=lifespan(f["birth"])*(level-1)**2/9801)
                save(self.db, 1, f)
            changed = self.act(1,"switch",dog=3)["me"]
            self.assertEqual(changed["pet"]["level"], max(1, level-5))
            self.assertEqual(changed["fed"], self.now)
            self.assertEqual(self.act(1,"view")["me"]["pet"]["dog"],3)
            with self.assertRaises(HTTPException):
                self.act(1,"switch",dog=3)

    def test_opening_only_once(self):
        from farm import NPC
        self.plant(0)
        original = load(self.db, NPC)
        self.act(1, "duel", target=NPC)
        with self.db:
            open_season(self.db)
        self.assertEqual(load(self.db, NPC), original)
        for uid in (1,2):
            self.assertIsNone(self.act(uid,"view")["me"])
        fresh = self.act(1,"adopt",dog=4)["me"]
        self.assertEqual((fresh["coins"],fresh["pet"]["level"],fresh["used"]),(100,1,0))
        self.assertEqual(fresh["plots"], [None]*9)
        self.act(1,"open")
        with self.db:
            open_season(self.db)
        self.assertEqual(self.act(1,"view")["me"]["coins"],90)
        self.assertEqual(self.db.execute("SELECT count(*) FROM users").fetchone()[0],2)

    def test_sow_and_confirm(self):
        f = self.act(1, "open_sow", crop="萝卜")["me"]
        self.assertEqual(f["coins"], 85)
        p = f["plots"][0]
        self.assertNotIn("ready",p)
        for action in ("sow","replace"):
            with self.assertRaises(HTTPException):
                self.act(1, action, crop="番茄")
        self.assertEqual(load(self.db,1)["plots"][0],p)
        self.now += 90
        watered = self.act(1, "water")["me"]
        self.assertEqual(watered["plots"][0]["ready"], self.now+RADISH)
        self.assertEqual(watered["coins"],85)
        self.now += RADISH+1
        changed = self.act(1, "replace", crop="番茄", previous=p["id"])["me"]
        self.assertEqual(changed["coins"],78)
        self.assertNotIn("ready",changed["plots"][0])
        self.assertEqual(self.act(1,"water")["me"]["plots"][0]["ready"],self.now+4*3600)
        with self.assertRaises(HTTPException):
            self.act(1, "replace", crop="南瓜", previous=p["id"])
        self.assertEqual(load(self.db,1)["coins"],78)

    def test_shorter_season(self):
        from farm import shorten_existing_crops
        with self.db:
            f = load(self.db,1)
            f["plots"][0] = dict(crop="南瓜",id="abc",ready=self.now+24*3600,units=13)
            save(self.db,1,f)
            for _ in range(2):
                shorten_existing_crops(self.db,self.now)
        self.assertEqual(load(self.db,1)["plots"][0]["ready"],self.now+3*3600)
        self.now += 3*3600
        self.assertEqual(self.act(1,"harvest")["me"]["basket"]["南瓜"]["value"],143)
        self.act(1,"sow",crop="南瓜")
        with patch("farm.secrets.choice", return_value=13):
            self.act(1,"water")
        self.now += 6*3600
        self.act(1,"harvest")
        self.assertEqual(self.act(1,"sell_basket")["me"]["coins"],100-11+143+45.5)

    def test_sow_rollback(self):
        with self.db:
            f = load(self.db,1)
            f["coins"] = 60
            save(self.db,1,f)
        self.act(1,"open_sow",crop="南瓜")
        with self.assertRaises(HTTPException):
            self.act(1,"open_sow",plot=1,crop="南瓜")
        f=load(self.db,1)
        self.assertEqual(f["coins"],39)
        self.assertIsNone(f["plots"][1])

    def test_first_meal(self):
        self.now += 4*DAY
        before = self.act(1,"switch",dog=1)["me"]
        self.assertTrue(before["pet"]["waiting"])
        self.assertEqual(before["pet"]["progress"],0)
        after = self.act(1,"feed")["me"]
        self.assertEqual(after["coins"],90)
        self.assertEqual(after["pet"]["progress"],0)
        self.assertEqual(after["pet"]["speed"],100)
        with self.assertRaises(HTTPException):
            self.act(1,"feed")
        self.now += 3600
        self.assertGreater(self.act(1,"view")["me"]["pet"]["progress"],0)

    def test_existing_pet(self):
        with self.db:
            f = load(self.db,1)
            del f["first_meal"]
            save(self.db,1,f)
        self.now += 3600
        me = self.act(1,"view")["me"]
        self.assertFalse(me["pet"]["waiting"])
        self.assertGreater(me["pet"]["progress"],0)
        self.assertEqual(me["coins"],100)

    @patch("farm.secrets.randbelow", return_value=0)
    def test_grandpa_rotation(self, _):
        from farm import NPC, NPC_CYCLE, tend_grandpa, ripe, stock
        with self.db:
            for t in range(self.now,self.now+NPC_CYCLE*2,30):
                tend_grandpa(self.db,t)
                npc = load(self.db,NPC)
                mature = [p for p in npc["plots"] if ripe(p,t)]
                self.assertIn(len(mature),range(3,6))
                self.assertTrue(all(stock(p)[1] for p in mature))
                for p in npc["plots"]:
                    if not ripe(p,t) and not p.get("weeded"):
                        delta = (p["ready"]-t)*.2
                        p["ready"] -= delta
                        p["hold"] += delta
                        p["weeded"] = True
                save(self.db,NPC,npc)
        self.now += 90*DAY
        plots = self.act(1,"view",target=NPC)["visit"]["plots"]
        self.assertIn(sum(p["can"] for p in plots), (3,4))

    @patch("farm.secrets.randbelow", return_value=0)
    def test_grandpa_restock(self, _):
        from farm import NPC
        with self.db:
            npc = load(self.db,NPC)
            npc["plots"][0]["units"] = 4
            save(self.db,NPC,npc)
        battle = self.act(1,"steal",target=NPC)["me"]["battle"]
        self.now += 7
        self.act(1,"finish",token=battle["token"])
        self.assertFalse(self.act(1,"view",target=NPC)["visit"]["plots"][0]["can"])
        self.assertTrue(self.act(2,"view",target=NPC)["visit"]["plots"][0]["can"])
        self.assertNotEqual(load(self.db,NPC)["plots"][0]["id"],battle["id"])

    @patch("farm.secrets.randbelow", return_value=0)
    def test_grandpa_harvest(self, _):
        from farm import NPC
        self.plant(0)
        neighbor = load(self.db,2)
        visit = self.act(1,"view",target=NPC)["visit"]
        self.assertEqual(visit["name"],"NPC老爷爷")
        self.assertTrue(visit["plots"][0]["can"])
        battle = self.act(1,"steal",target=NPC)["me"]["battle"]
        self.now += 7
        self.assertEqual(self.act(1,"finish",token=battle["token"])["me"]["coins"],100)
        self.assertTrue(self.act(2,"view",target=NPC)["visit"]["plots"][0]["can"])
        self.now += 601
        self.assertFalse(self.act(1,"view",target=NPC)["visit"]["plots"][0]["can"])
        self.now += RADISH
        self.assertFalse(self.act(1,"view",target=NPC)["visit"]["plots"][0]["can"])
        self.now += DAY*30
        pet = self.act(1,"view",target=NPC)["visit"]["pet"]
        self.assertEqual(pet["speed"],100)
        self.assertGreater(pet["level"],1)
        self.assertEqual(load(self.db,2),neighbor)

    @patch("farm.secrets.randbelow", return_value=0)
    def test_grandpa_defends(self, _):
        from farm import NPC
        battle = self.act(1,"steal",target=NPC)["me"]["battle"]
        self.now += 7
        self.assertEqual(self.act(1,"finish",token=battle["token"])["me"]["coins"],100)

    @patch("farm.secrets.randbelow",return_value=0)
    def test_visit_and_duel(self,_):
        f = self.act(1,"visit",target=2)["me"]
        self.assertIsNone(f["battle"])
        self.assertEqual(f["used"],0)
        self.act(1,"view",target=2)
        events = self.act(2,"view")["me"]["events"]
        self.assertEqual(len(events),1)
        battle = self.act(1,"duel",target=2)["me"]["battle"]
        self.now += 7
        self.assertEqual(self.act(1,"finish",token=battle["token"])["me"]["coins"],105)
        defender = self.act(2,"read",seen=events[0]["id"])["me"]
        self.assertEqual(len(defender["events"]),2)
        self.assertEqual(defender["coins"],95)
        self.assertEqual(defender["used"],0)
        self.assertFalse(self.act(2,"read",seen=defender["serial"])["me"]["events"])

    def test_timeout(self):
        self.act(1,"duel",target=2)
        self.now += 30
        self.assertEqual(self.act(2,"view")["me"]["coins"],105)
        self.assertEqual(self.act(1,"view")["me"]["coins"],95)
        self.assertIsNone(load(self.db,1)["battle"])

    def test_daily_reward(self):
        self.assertEqual(self.act(1,"checkin")["me"]["coins"],120)
        with self.assertRaises(HTTPException):
            self.act(1,"checkin")
        self.now = DAY-28800
        self.assertEqual(self.act(1,"checkin")["me"]["coins"],142)
        self.now += 2*DAY
        self.assertEqual(self.act(1,"checkin")["me"]["streak"],1)
        for _ in range(8):
            self.now += DAY
            d = self.act(1,"checkin")
        self.assertEqual((d["reward"],d["me"]["streak"]),(32,9))

    @patch("farm.secrets.randbelow",return_value=99)
    def test_debt_and_catches(self,_):
        from farm import food_bonus
        self.assertEqual(food_bonus({"drops":[50]*11},[50]*11),15)
        self.assertEqual(food_bonus({"drops":[9,91]},[9,91]),3)
        self.assertEqual(food_bonus({"drops":[9,91]},[9,81]),1)
        with self.db:
            for uid in (1,2):
                f = load(self.db,uid)
                f["coins"]=0
                save(self.db,uid,f)
        b = self.act(1,"duel",target=2)["me"]["battle"]
        self.now += 7
        self.assertEqual(self.act(1,"finish",token=b["token"])["me"]["coins"],-5)
        self.assertEqual(load(self.db,2)["coins"],5)
        with self.assertRaises(HTTPException):
            self.act(1,"open")


    @patch("farm.secrets.randbelow",return_value=99)
    def test_free_raid_loss(self,_):
        self.plant(0)
        self.now += RADISH+10
        with self.db:
            f = load(self.db,1)
            f["coins"] = 0
            save(self.db,1,f)
        b = self.act(1,"steal",target=2)["me"]["battle"]
        self.now += 7
        f = self.act(1,"finish",token=b["token"])["me"]
        self.assertFalse(f["outcome"]["won"])
        self.assertEqual(f["coins"],0)
        self.assertEqual(load(self.db,2)["coins"],85)
        self.assertNotIn("outcome",self.act(1,"dismiss",token=b["token"])["me"])
        self.act(2,"sell")
        self.act(2,"sow",crop="萝卜")
        self.act(2,"water")
        self.now += RADISH+10
        with self.assertRaises(HTTPException):
            self.act(1,"steal",target=2)

    def test_update_receipt(self):
        self.act(1,"read_updates",seen=10)
        self.act(1,"read_updates",seen=9)
        self.assertEqual(self.act(1,"view")["me"]["farm_seen"],10)
        self.assertNotIn("farm_seen",self.act(2,"view")["me"])
