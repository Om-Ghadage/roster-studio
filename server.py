"""Single-instance roster web application. Run with python server.py."""
import json
import os
from contextlib import contextmanager
from pathlib import Path
import sqlite3
from datetime import datetime
from socketserver import ThreadingMixIn
from threading import RLock
from urllib.parse import parse_qs
from wsgiref.simple_server import WSGIServer, make_server
from roster import seed, validate_master, days, generate, inspect, preference_warnings

ROOT = Path(__file__).resolve().parent
DB = os.environ.get("ROSTER_DB", str(ROOT / "roster.sqlite3"))
LOCK = RLock()


@contextmanager
def connect():
    conn = sqlite3.connect(DB)
    conn.row_factory = sqlite3.Row
    conn.execute("CREATE TABLE IF NOT EXISTS master (id INTEGER PRIMARY KEY, revision INTEGER NOT NULL, data TEXT NOT NULL)")
    conn.execute("CREATE TABLE IF NOT EXISTS rosters (month TEXT PRIMARY KEY, revision INTEGER NOT NULL, status TEXT NOT NULL, data TEXT NOT NULL, events TEXT NOT NULL)")
    conn.execute("INSERT OR IGNORE INTO master VALUES (1, 1, ?)", (json.dumps(seed()),))
    # Bring forward legacy sample labels while preserving user data and IDs.
    row = conn.execute("SELECT revision, data FROM master WHERE id=1").fetchone()
    master = json.loads(row["data"])
    rename = {"s2": "Abandoned Cart Conversions (ACC)",
              "s4": "Non-Delivery Report (NDR)"}
    changed = False
    for process in master.get("processes", []):
        label = rename.get(process.get("id"))
        if label and process.get("name") in ("Cart Recovery", "NDR Management"):
            process["name"] = label
            changed = True
    if changed:
        conn.execute("UPDATE master SET revision=?, data=? WHERE id=1",
                     (row["revision"] + 1, json.dumps(master)))
    conn.commit()
    try:
        with conn:
            yield conn
    finally:
        conn.close()


def default_month():
    return datetime.now().strftime("%Y-%m")


def event(message):
    return {"at": datetime.now().astimezone().isoformat(timespec="seconds"), "message": message}


def read_master(conn):
    row = conn.execute("SELECT * FROM master WHERE id=1").fetchone()
    return json.loads(row["data"]), row["revision"]


def read_roster(conn, master, month):
    days(month)
    row = conn.execute("SELECT * FROM rosters WHERE month=?", (month,)).fetchone()
    if row is None:
        data = generate(master, month)
        conn.execute("INSERT INTO rosters VALUES (?,1,'Draft',?,?)",
                     (month, json.dumps(data), json.dumps([event("Initial draft generated")])))
        row = conn.execute("SELECT * FROM rosters WHERE month=?", (month,)).fetchone()
    return {"month": month, "revision": row["revision"], "status": row["status"],
            "assignments": json.loads(row["data"]), "events": json.loads(row["events"])}


def response_state(master, revision, roster):
    return {"master": master, "masterRevision": revision, "roster": roster,
            "issues": inspect(master, roster["month"], roster["assignments"]),
            "warnings": preference_warnings(master, roster["assignments"])}


def handle(path, method, query, payload):
    with LOCK, connect() as conn:
        master, rev = read_master(conn)
        month = query.get("month", [default_month()])[0] if method == "GET" else payload.get("month", default_month())
        roster = read_roster(conn, master, month)
        if method == "GET" and path == "/api/state":
            return response_state(master, rev, roster)
        if method != "POST":
            raise ValueError("Unknown operation.")
        if path == "/api/master":
            if payload.get("masterRevision") != rev:
                raise Conflict("Directory changed in another session. Reload before saving.")
            master = validate_master(payload.get("master"))
            rev += 1
            conn.execute("UPDATE master SET revision=?, data=? WHERE id=1", (rev, json.dumps(master)))
            for row in conn.execute("SELECT month, events FROM rosters").fetchall():
                events = json.loads(row["events"]) + [event("Directory updated; review coverage")]
                conn.execute("UPDATE rosters SET status='Draft', revision=revision+1, events=? WHERE month=?",
                             (json.dumps(events[-100:]), row["month"]))
            roster = read_roster(conn, master, month)
        elif path in ("/api/generate", "/api/edit", "/api/publish"):
            if payload.get("revision") != roster["revision"] or payload.get("masterRevision") != rev:
                raise Conflict("Roster or directory changed in another session. Reload before continuing.")
            if path == "/api/generate":
                roster["assignments"] = generate(master, month, roster["assignments"])
                message = "Roster repaired with current rules; manual locks retained"
                roster["status"] = "Draft"
            elif path == "/api/edit":
                day, employee, brand = payload.get("day"), payload.get("employee"), payload.get("brand")
                if day not in days(month) or employee not in {e["id"] for e in master["employees"]}:
                    raise ValueError("Unknown date or employee.")
                if brand is not None and brand not in {b["id"] for b in master["brands"]}:
                    raise ValueError("Unknown brand.")
                rows = [a for a in roster["assignments"] if not (a["day"] == day and a["employee"] == employee)]
                if payload.get("unlock"):
                    previous = next((a for a in roster["assignments"] if a["day"] == day and a["employee"] == employee), None)
                    if previous and previous["brand"]:
                        rows.append(dict(previous, locked=False))
                else:
                    if brand and not any(a["employee"] == employee and a["brand"] == brand for a in master["allocations"]):
                        raise ValueError("Employee has no allocation to this brand.")
                    rows.append({"day": day, "employee": employee, "brand": brand, "locked": True})
                roster["assignments"] = rows
                roster["status"] = "Draft"
                message = f"Manual schedule updated for {employee} on {day}"
            else:
                if inspect(master, month, roster["assignments"]):
                    raise ValueError("Resolve all mandatory issues before publishing.")
                roster["status"] = "Published"
                message = "Roster published"
            roster["revision"] += 1
            roster["events"] = (roster["events"] + [event(message)])[-100:]
            conn.execute("UPDATE rosters SET revision=?,status=?,data=?,events=? WHERE month=?",
                         (roster["revision"], roster["status"], json.dumps(roster["assignments"]),
                          json.dumps(roster["events"]), month))
        else:
            raise ValueError("Unknown operation.")
        return response_state(master, rev, roster)


class Conflict(ValueError):
    pass


def app(environ, start_response):
    path, method = environ["PATH_INFO"], environ["REQUEST_METHOD"]
    if path == "/health" and method in ("GET", "HEAD"):
        start_response("200 OK", [("Content-Type", "text/plain; charset=utf-8"),
                                   ("Cache-Control", "no-store")])
        return [b"ok"] if method == "GET" else [b""]
    if path in ("/", "/app.js", "/style.css") and method == "GET":
        name, mime = {"/": ("index.html", "text/html"), "/app.js": ("app.js", "text/javascript"),
                      "/style.css": ("style.css", "text/css")}[path]
        body = (ROOT / "web" / name).read_bytes()
        start_response("200 OK", [("Content-Type", mime + "; charset=utf-8")])
        return [body]
    try:
        if not path.startswith("/api/") or method not in ("GET", "POST", "HEAD"):
            start_response("404 Not Found", [("Content-Type", "text/plain")])
            return [b"Not found"]
        length = int(environ.get("CONTENT_LENGTH") or 0)
        if length > 4_000_000:
            raise ValueError("Request too large.")
        payload = json.loads(environ["wsgi.input"].read(length)) if method == "POST" else {}
        if not isinstance(payload, dict):
            raise ValueError("Invalid request.")
        result = handle(path, method, parse_qs(environ.get("QUERY_STRING", "")), payload)
        status = "200 OK"
    except Conflict as exc:
        status, result = "409 Conflict", {"error": str(exc)}
    except (ValueError, KeyError, TypeError) as exc:
        status, result = "400 Bad Request", {"error": str(exc)}
    body = json.dumps(result).encode()
    start_response(status, [("Content-Type", "application/json; charset=utf-8"), ("Cache-Control", "no-store")])
    return [body]


class ThreadedServer(ThreadingMixIn, WSGIServer):
    daemon_threads = True


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8000"))
    with make_server("0.0.0.0", port, app, server_class=ThreadedServer) as server:
        print(f"Roster workspace listening on port {port}", flush=True)
        server.serve_forever()
