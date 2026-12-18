import io
import json
from pathlib import Path
import tempfile
import unittest

import server


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.old_db = server.DB
        server.DB = str(Path(self.temp.name) / "test.sqlite3")

    def tearDown(self):
        server.DB = self.old_db
        self.temp.cleanup()

    def request(self, path, payload=None):
        raw = json.dumps(payload).encode() if payload is not None else b""
        env = {"PATH_INFO": path, "REQUEST_METHOD": "POST" if payload is not None else "GET",
               "QUERY_STRING": "month=2027-01", "CONTENT_LENGTH": str(len(raw)),
               "wsgi.input": io.BytesIO(raw)}
        response = []
        body = b"".join(server.app(env, lambda status, headers: response.append((status, headers))))
        return int(response[0][0].split()[0]), json.loads(body)

    def payload(self, state, **extra):
        return {"month": "2027-01", "revision": state["roster"]["revision"],
                "masterRevision": state["masterRevision"], **extra}

    def test_initial_state_persists_and_can_publish(self):
        status, state = self.request("/api/state")
        self.assertEqual(status, 200)
        self.assertEqual(state["issues"], [])
        status, published = self.request("/api/publish", self.payload(state))
        self.assertEqual(status, 200)
        self.assertEqual(published["roster"]["status"], "Published")
        self.assertEqual(self.request("/api/state")[1]["roster"]["status"], "Published")

    def test_legacy_process_names_migrate_without_losing_roster(self):
        _, state = self.request("/api/state")
        original_assignments = state["roster"]["assignments"]
        master = state["master"]
        next(p for p in master["processes"] if p["id"] == "s2")["name"] = "Cart Recovery"
        next(p for p in master["processes"] if p["id"] == "s4")["name"] = "NDR Management"
        with server.connect() as conn:
            conn.execute("UPDATE master SET data=? WHERE id=1", (json.dumps(master),))
        _, migrated = self.request("/api/state")
        names = {p["id"]: p["name"] for p in migrated["master"]["processes"]}
        self.assertEqual(names["s2"], "Abandoned Cart Conversions (ACC)")
        self.assertEqual(names["s4"], "Non-Delivery Report (NDR)")
        self.assertEqual(migrated["roster"]["assignments"], original_assignments)

    def test_manual_edit_revalidates_and_blocks_publication(self):
        _, state = self.request("/api/state")
        a = state["roster"]["assignments"][0]
        status, edited = self.request("/api/edit", self.payload(
            state, day=a["day"], employee=a["employee"], brand=None))
        self.assertEqual(status, 200)
        self.assertTrue(edited["issues"])
        self.assertEqual(self.request("/api/publish", self.payload(edited))[0], 400)
        status, repaired = self.request("/api/generate", self.payload(edited))
        self.assertEqual(status, 200)
        self.assertEqual(repaired["issues"], [])
        self.assertTrue(any(x["day"] == a["day"] and x["employee"] == a["employee"]
                            and x["brand"] is None and x["locked"] for x in repaired["roster"]["assignments"]))

    def test_stale_revision_is_rejected(self):
        _, state = self.request("/api/state")
        self.assertEqual(self.request("/api/generate", self.payload(state))[0], 200)
        self.assertEqual(self.request("/api/publish", self.payload(state))[0], 409)

    def test_directory_change_returns_published_roster_to_draft(self):
        _, state = self.request("/api/state")
        _, state = self.request("/api/publish", self.payload(state))
        master = state["master"]
        a = state["roster"]["assignments"][0]
        master["absences"].append({"id": "test", "employee": a["employee"],
                                   "date": a["day"], "type": "Comp-off"})
        status, updated = self.request("/api/master", self.payload(state, master=master))
        self.assertEqual(status, 200)
        self.assertEqual(updated["roster"]["status"], "Draft")
        self.assertTrue(updated["issues"])
        self.assertEqual(self.request("/api/master", self.payload(state, master=master))[0], 409)


if __name__ == "__main__":
    unittest.main()
