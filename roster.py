"""Roster domain and deterministic, bounded daily coverage planner."""
from calendar import monthrange
from collections import Counter
from datetime import date, timedelta
import re

COLLECTIONS = ("employees", "brands", "processes", "pods", "allocations", "rules", "holidays", "absences")


def seed():
    pods = [{"id": f"p{i+1}", "name": n, "lead": f"e{i*8+1}"}
            for i, n in enumerate(["Atlas", "Beacon", "Cedar", "Delta"])]
    employees = [{"id": f"e{i+1}", "name": n, "pod": f"p{i//8+1 if i < 32 else (i-32)%4+1}",
                  "weeklyOff": [(i+2) % 7], "preferredOff": [6] if i % 3 == 0 else []}
                 for i, n in enumerate([
                     "Aarav Shah", "Meera Nair", "Kabir Rao", "Anaya Mehta",
                     "Rohan Das", "Isha Kapoor", "Dev Patel", "Tara Joshi",
                     "Neel Singh", "Diya Menon", "Arjun Kulkarni", "Nisha Bose",
                     "Vivek Sethi", "Riya Jain", "Aditya Pillai", "Sana Khan",
                     "Om Desai", "Priya Rao", "Karan Gill", "Anika Roy",
                     "Ishaan Shah", "Pooja Nair", "Rahul Mehta", "Avni Das",
                     "Manav Suri", "Sia Patel", "Dhruv Verma", "Kavya Iyer",
                     "Ravi Bhat", "Nora Ali", "Zoya Mir", "Aditi Sen",
                     "Farah Malik", "Vihaan Roy", "Lina Dutta", "Kiran Bedi"])]
    names = ["Luma Skin", "Northline", "Mori Home", "Velvet Leaf", "Solstice Co",
             "Urban Fern", "Kindred Tea", "Orbit Gear", "Saffron Lane", "Pine & Loom",
             "Daywell", "Aster Goods", "Bloom Vessel", "Copper Trail", "Nook Supply",
             "Halo Nutrition", "Everfield", "Mint Harbor", "Cove Studio", "Wildwell"]
    brands = [{"id": f"b{i+1}", "name": n, "pod": f"p{i//5+1}",
               "weekdays": list(range(7)) if i % 3 == 0 else list(range(6)) if i % 3 == 1 else list(range(5)),
               "holidayClosed": i % 3 != 0} for i, n in enumerate(names)]
    processes = [{"id": f"s{i+1}", "name": n} for i, n in enumerate(
        ["Customer Support", "Abandoned Cart Conversions (ACC)", "Retention", "Non-Delivery Report (NDR)"])]
    allocations, rules = [], []
    for i, b in enumerate(brands):
        services = ["s1", ["s2", "s4", "s3", "s4"][i % 4]]
        for s in services:
            rules.append({"id": f"r{i+1}-{s}", "brand": b["id"], "process": s,
                          "weekdays": list(range(7)) if s == "s1" else list(range(6)),
                          "holidayClosed": s != "s1", "minimum": 2 if i >= 16 and s == "s1" else 1})
        if i < 16:
            allocations.append({"id": f"a{i+1}", "employee": f"e{i+1}", "brand": b["id"], "processes": services, "kind": "Primary"})
            # Shared relief pool is eligible when the dedicated desk is off.
            for j in range(8):
                allocations.append({"id": f"rel{i+1}-{j+1}", "employee": f"e{29+j}",
                                    "brand": b["id"], "processes": services, "kind": "Relief"})
        elif i < 20:
            base = 17 + (i-16)*3
            for j, ss in enumerate([[services[0]], [services[1]], services]):
                allocations.append({"id": f"a{i+1}-{j}", "employee": f"e{base+j}",
                                    "brand": b["id"], "processes": ss, "kind": "Primary"})
            for j in range(8):
                allocations.append({"id": f"rel{i+1}-{j+1}", "employee": f"e{29+j}",
                                    "brand": b["id"], "processes": services, "kind": "Relief"})
    return dict(employees=employees, brands=brands, processes=processes, pods=pods,
                allocations=allocations, rules=rules,
                holidays=[{"id": "h1", "date": "2026-12-25", "name": "Christmas Day"},
                          {"id": "h2", "date": "2027-01-26", "name": "Republic Day"},
                          {"id": "h3", "date": "2027-03-26", "name": "Spring holiday"}],
                absences=[{"id": "l1", "employee": "e2", "date": "2027-01-12", "type": "Leave"},
                          {"id": "l2", "employee": "e19", "date": "2027-01-15", "type": "Comp-off"}])


def days(month):
    if not isinstance(month, str) or not re.fullmatch(r"\d{4}-\d{2}", month):
        raise ValueError("Month must use YYYY-MM.")
    first = date.fromisoformat(month + "-01")
    return [(first + timedelta(days=i)).isoformat() for i in range(monthrange(first.year, first.month)[1])]


def validate_master(m):
    if not isinstance(m, dict) or set(m) != set(COLLECTIONS):
        raise ValueError("All directory collections are required.")
    maps = {}
    for key in COLLECTIONS:
        rows = m[key]
        if not isinstance(rows, list) or len(rows) > 5000:
            raise ValueError(f"Invalid {key} list.")
        if any(not isinstance(r, dict) or not isinstance(r.get("id"), str) or not r["id"] for r in rows):
            raise ValueError(f"Every {key} record needs an ID.")
        maps[key] = {r["id"]: r for r in rows}
        if len(maps[key]) != len(rows):
            raise ValueError(f"Duplicate ID in {key}.")
    def ref(row, field, collection):
        if row.get(field) not in maps[collection]:
            raise ValueError(f"Unknown {field} in {row['id']}. Remove references first.")
    def weekdays(row, field):
        v = row.get(field)
        if not isinstance(v, list) or any(type(x) != int or not 0 <= x <= 6 for x in v) or len(set(v)) != len(v):
            raise ValueError(f"Invalid {field} in {row['id']}.")
    def valid_date(row):
        try:
            if date.fromisoformat(row["date"]).isoformat() != row["date"]:
                raise ValueError()
        except (KeyError, TypeError, ValueError):
            raise ValueError(f"Invalid date in {row['id']}.") from None
    for key in ("employees", "brands", "processes", "pods", "holidays"):
        for r in m[key]:
            if not isinstance(r.get("name"), str) or not r["name"].strip() or len(r["name"]) > 100:
                raise ValueError(f"A name of up to 100 characters is required in {key}.")
    for r in m["employees"]:
        ref(r, "pod", "pods")
        weekdays(r, "weeklyOff")
        weekdays(r, "preferredOff")
    for r in m["pods"]:
        if r.get("lead") is not None:
            ref(r, "lead", "employees")
        if r.get("lead") is not None and maps["employees"][r["lead"]]["pod"] != r["id"]:
            raise ValueError("A pod lead must belong to that pod.")
    for r in m["brands"]:
        ref(r, "pod", "pods")
        weekdays(r, "weekdays")
        if type(r.get("holidayClosed")) != bool:
            raise ValueError("Holiday closure must be true or false.")
    pairs = set()
    for r in m["allocations"]:
        ref(r, "employee", "employees")
        ref(r, "brand", "brands")
        p = r.get("processes")
        if not isinstance(p, list) or not p or len(set(p)) != len(p) or any(x not in maps["processes"] for x in p):
            raise ValueError("An allocation needs valid, distinct processes.")
        if r.get("kind") not in ("Primary", "Relief"):
            raise ValueError("Allocation kind must be Primary or Relief.")
        pair = (r["employee"], r["brand"])
        if pair in pairs:
            raise ValueError("Only one allocation per employee and brand is allowed.")
        pairs.add(pair)
    pairs = set()
    for r in m["rules"]:
        ref(r, "brand", "brands")
        ref(r, "process", "processes")
        weekdays(r, "weekdays")
        if type(r.get("holidayClosed")) != bool or type(r.get("minimum")) != int or not 1 <= r["minimum"] <= 100:
            raise ValueError("Coverage minimum must be 1–100 and holiday closure must be boolean.")
        pair = (r["brand"], r["process"])
        if pair in pairs:
            raise ValueError("Only one rule per brand and process is allowed.")
        pairs.add(pair)
    for r in m["holidays"]:
        valid_date(r)
    for r in m["absences"]:
        ref(r, "employee", "employees")
        valid_date(r)
        if r.get("type") not in ("Leave", "Comp-off", "Unavailable"):
            raise ValueError("Invalid absence type.")
    return m


class Model:
    def __init__(self, m):
        self.m = m
        self.employees = {e["id"]: e for e in m["employees"]}
        self.brands = {b["id"]: b for b in m["brands"]}
        self.holidays = {h["date"] for h in m["holidays"]}
        self.absent = {(a["employee"], a["date"]): a["type"] for a in m["absences"]}
        self.eligible = {(a["employee"], a["brand"]): set(a["processes"]) for a in m["allocations"]}
        self.relief = {(a["employee"], a["brand"]) for a in m["allocations"] if a["kind"] == "Relief"}

    def available(self, employee, day):
        e = self.employees.get(employee)
        return bool(e and date.fromisoformat(day).weekday() not in e["weeklyOff"]
                    and (employee, day) not in self.absent)

    def demand(self, day):
        weekday = date.fromisoformat(day).weekday()
        holiday = day in self.holidays
        return {(r["brand"], r["process"]): r["minimum"] for r in self.m["rules"]
                if weekday in self.brands[r["brand"]]["weekdays"] and weekday in r["weekdays"]
                and not (holiday and (r["holidayClosed"] or self.brands[r["brand"]]["holidayClosed"]))}

    def inspect_day(self, day, rows):
        demand = self.demand(day)
        count = Counter()
        seen = set()
        issues = []
        for a in rows:
            e, b = a.get("employee"), a.get("brand")
            if e in seen:
                issues.append({"type": "overlap", "day": day, "employee": e, "message": "Employee assigned more than once."})
                continue
            seen.add(e)
            if not self.available(e, day):
                issues.append({"type": "unavailable", "day": day, "employee": e, "message": "Employee is off or unavailable."})
                continue
            if (e, b) not in self.eligible:
                issues.append({"type": "allocation", "day": day, "employee": e, "message": "Employee is no longer eligible for this brand."})
                continue
            covered = {(b, p) for p in self.eligible[e, b]} & demand.keys()
            if not covered:
                issues.append({"type": "closed", "day": day, "employee": e, "message": "No assigned process operates on this day."})
            count.update(covered)
        for (b, p), n in demand.items():
            if count[b, p] < n:
                issues.append({"type": "gap", "day": day, "brand": b, "process": p,
                               "required": n, "actual": count[b, p], "message": f"Coverage {count[b,p]} of {n}."})
        return issues

    def plan_day(self, day, locked, previous, workload):
        demand = self.demand(day)
        assigned = {}
        for a in locked:
            if a.get("brand") and a.get("employee") not in assigned:
                assigned[a["employee"]] = a["brand"]
            elif a.get("employee") not in assigned:
                assigned[a["employee"]] = None
        locked_employees = set(assigned)
        coverage = Counter()
        def covers(e, b):
            return {(b, p) for p in self.eligible.get((e, b), ())} & demand.keys()
        for e, b in assigned.items():
            if b and self.available(e, day):
                coverage.update(covers(e, b))
        choices = {}
        for (e, b) in self.eligible:
            if e not in locked_employees and self.available(e, day):
                c = covers(e, b)
                if c:
                    choices[e, b] = c
        by_need = {k: [pair for pair, c in choices.items() if k in c] for k in demand}
        weekday = date.fromisoformat(day).weekday()
        def rank(pair, unmet):
            e, b = pair
            return (-len(choices[pair] & unmet), 0 if previous.get(e) == b else 1, pair in self.relief,
                    weekday in self.employees[e]["preferredOff"], workload[e], e, b)
        best = dict(assigned)
        best_score = sum(min(coverage[k], n) for k, n in demand.items())
        target = sum(demand.values())
        visits = 0
        def search(ignored):
            nonlocal best, best_score, visits
            visits += 1
            score = sum(min(coverage[k], n) for k, n in demand.items())
            if score > best_score:
                best, best_score = dict(assigned), score
            if score == target or visits > 6000:
                return score == target
            unmet = {k for k, n in demand.items() if coverage[k] < n and k not in ignored}
            if not unmet:
                return False
            options = {k: [pair for pair in by_need[k] if pair[0] not in assigned] for k in unmet}
            k = min(unmet, key=lambda x: (len(options[x]), x))
            for e, b in sorted(options[k], key=lambda p: rank(p, unmet)):
                assigned[e] = b
                c = choices[e, b]
                coverage.update(c)
                done = search(ignored)
                coverage.subtract(c)
                del assigned[e]
                if done or visits > 6000:
                    return done
            return search(ignored | {k})
        search(set())
        return [{"day": day, "employee": e, "brand": b, "locked": e in locked_employees}
                for e, b in sorted(best.items()) if b or e in locked_employees]


def generate(master, month, existing=None):
    model = Model(master)
    old = [a for a in (existing or []) if a.get("employee") in model.employees
           and (not a.get("brand") or a["brand"] in model.brands)]
    result, workload = [], Counter()
    for day in days(month):
        rows = [a for a in old if a["day"] == day]
        locks = [a for a in rows if a.get("locked")]
        previous = {a["employee"]: a.get("brand") for a in rows}
        planned = model.plan_day(day, locks, previous, workload)
        result.extend(planned)
        workload.update(a["employee"] for a in planned if a["brand"])
    return result


def inspect(master, month, assignments):
    model = Model(master)
    return [issue for day in days(month)
            for issue in model.inspect_day(day, [a for a in assignments if a["day"] == day and a.get("brand")])]


def preference_warnings(master, assignments):
    model = Model(master)
    return [{"day": a["day"], "employee": a["employee"], "brand": a["brand"],
             "message": "Working on a preferred day off."}
            for a in assignments if a.get("brand") and model.available(a["employee"], a["day"])
            and date.fromisoformat(a["day"]).weekday() in model.employees[a["employee"]]["preferredOff"]]
