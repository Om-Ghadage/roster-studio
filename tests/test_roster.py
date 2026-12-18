import copy
import unittest

from roster import Model, days, generate, inspect, seed, validate_master


class PlannerTests(unittest.TestCase):
    def setUp(self):
        self.master = seed()

    def test_sample_structure_and_months(self):
        validate_master(self.master)
        self.assertGreaterEqual(len(self.master["employees"]), 30)
        self.assertIn("Abandoned Cart Conversions (ACC)",
                      [p["name"] for p in self.master["processes"]])
        primary_counts = [sum(a["brand"] == b["id"] and a["kind"] == "Primary"
                              for a in self.master["allocations"]) for b in self.master["brands"]]
        self.assertEqual(primary_counts.count(1), 16)
        self.assertEqual(primary_counts.count(3), 4)
        self.assertEqual(len(days("2028-02")), 29)
        for month in ("2026-12", "2027-01", "2027-02", "2027-03"):
            with self.subTest(month=month):
                plan = generate(self.master, month)
                self.assertEqual(inspect(self.master, month, plan), [])
                pairs = [(a["day"], a["employee"]) for a in plan if a["brand"]]
                self.assertEqual(len(pairs), len(set(pairs)))

    def test_calendars_intersect_and_holidays_are_process_specific(self):
        model = Model(self.master)
        holiday = "2027-01-26"
        demand = model.demand(holiday)
        self.assertIn(("b1", "s1"), demand)
        self.assertNotIn(("b2", "s1"), demand)
        self.assertNotIn(("b1", "s2"), demand)
        self.assertNotIn(("b3", "s1"), model.demand("2027-01-17"))

    def test_absence_creates_gap_then_repair_finds_relief(self):
        month = "2027-01"
        plan = generate(self.master, month)
        assignment = next(a for a in plan if a["brand"] == "b1")
        self.master["absences"].append({"id": "new", "employee": assignment["employee"],
                                        "date": assignment["day"], "type": "Leave"})
        issues = inspect(self.master, month, plan)
        self.assertTrue(any(i["type"] == "unavailable" for i in issues))
        self.assertTrue(any(i["type"] == "gap" for i in issues))
        repaired = generate(self.master, month, plan)
        self.assertEqual(inspect(self.master, month, repaired), [])
        self.assertFalse(any(a["day"] == assignment["day"] and a["employee"] == assignment["employee"]
                             and a["brand"] for a in repaired))

    def test_impossible_demand_is_reported(self):
        self.master["rules"][0]["minimum"] = 100
        issues = inspect(self.master, "2027-01", generate(self.master, "2027-01"))
        self.assertTrue(any(i["type"] == "gap" and i["required"] == 100 for i in issues))

    def test_locked_off_is_preserved_during_repair(self):
        plan = generate(self.master, "2027-01")
        a = plan[0]
        a.update(brand=None, locked=True)
        repaired = generate(self.master, "2027-01", plan)
        self.assertIn({"day": a["day"], "employee": a["employee"], "brand": None, "locked": True}, repaired)

    def test_invalid_manual_assignment_and_overlap_are_flagged(self):
        model = Model(self.master)
        day = "2027-01-04"
        row = {"employee": "e1", "brand": "b1"}
        issues = model.inspect_day(day, [row, row, {"employee": "e2", "brand": "b20"}])
        self.assertTrue(any(i["type"] == "overlap" for i in issues))
        self.assertTrue(any(i["type"] == "allocation" for i in issues))

    def test_directory_references_and_duplicates(self):
        bad = copy.deepcopy(self.master)
        bad["allocations"].append(dict(bad["allocations"][0], id="duplicate"))
        with self.assertRaisesRegex(ValueError, "Only one allocation"):
            validate_master(bad)
        bad = copy.deepcopy(self.master)
        bad["employees"] = bad["employees"][1:]
        with self.assertRaises(ValueError):
            validate_master(bad)

    def test_new_pod_can_be_created_before_lead_assignment(self):
        self.master["pods"].append({"id": "new", "name": "New pod", "lead": None})
        validate_master(self.master)

    def test_bad_month_rejected(self):
        for month in ("2027-13", "2027-1", "invalid"):
            with self.assertRaises(ValueError):
                days(month)


if __name__ == "__main__":
    unittest.main()
