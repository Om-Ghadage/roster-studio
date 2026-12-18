# Roster Studio

An operations workspace for planning, validating and publishing monthly rosters across brands, processes and pods. The sample workspace contains 36 employees, 20 brands, four pods and four processes, including Customer Support, Abandoned Cart Conversions (ACC), Retention and Non-Delivery Report (NDR). Sixteen brands have one primary employee and four have three primary employees. A shared relief pool provides backup eligibility.

## Run locally

Use Python 3.10 or newer. The local application uses only the Python standard library.

~~~powershell
python server.py
~~~

Open [http://localhost:8000](http://localhost:8000). The first visit creates a SQLite database and generates a draft for the next month selected in the browser. The database persists between restarts.

Optional environment variables are shown in `.env.example`. Set them in your shell before starting the application. The local server does not automatically load that file.

~~~powershell
$env:PORT = "8080"
$env:ROSTER_DB = "roster.sqlite3"
python server.py
~~~

## Explore the workspace

1. Open **Roster planner** and select a month. Switch between Company, Pod, Brand, Process and Employee views. Scroll the grid horizontally to see the full month.
2. Select a day cell to inspect required staffing and assignments. Edit an employee's brand or lock the day as off. The validation queue updates immediately.
3. To demonstrate a change after generation, open an employee's assigned day and select **Record leave for this day**. Review the resulting unavailable assignment and coverage gap. Select **Repair roster** to find eligible relief while retaining manual locks.
4. Use **Directory** to manage employees, brands, pods, processes and allocations. Use **Calendar & rules** to edit coverage requirements, public holidays and dated absences.
5. Publish after mandatory issues are resolved. Export the selected month as CSV or review the monthly activity log.

The sample leave and holiday dates are illustrative. Add the actual holidays for each planning year before using the data for operational decisions.

## How the model works

| Record | Meaning |
| --- | --- |
| Employee | A person in one pod, with mandatory weekly offs and preferred days off. |
| Pod | An operational group with an optional lead from that pod. Create a pod without a lead, move or add its employees, then assign the lead. |
| Brand | An owning pod, operating weekdays and a public-holiday closure flag. |
| Process | A reusable operational service such as Customer Support, Abandoned Cart Conversions, Retention or Non-Delivery Report management. |
| Allocation | An employee's primary or relief eligibility for a brand and a set of processes. |
| Coverage rule | A brand/process pair, required weekdays, holiday closure and minimum daily staff. |
| Absence | A dated leave, comp-off or unavailability record. |
| Roster | Monthly daily assignments, manual locks, status and recent activity. |

Brand and process calendars intersect. A holiday closes a required process if either calendar marks it closed. An employee's weekly offs and dated absences prevent assignment even when a brand operates. The planner assumes one brand per employee per day. Within that brand, an allocation covers its eligible processes concurrently. Minimum staffing counts distinct eligible employees per process. This models a shared daily desk and does not model separate shifts, hours or exclusive tasks within a day.

## Planning and validation

The planner builds each day's demand and searches eligible employee/brand combinations. It prioritizes constrained requirements, then ranks candidates by coverage contribution, prior assignment, primary versus relief allocation, preferred offs and accumulated workload. Search is bounded to 6,000 visits per day. If the search cannot satisfy all demand, the best coverage found is retained and the remaining gaps are shown for review. A bounded search can miss a feasible combination.

Manual edits are locked, including explicit off days. Repair retains those locks and favors existing assignments when ranking candidates. A lock that conflicts with new availability remains visible for the manager to resolve. Release the lock from the employee's day editor if it should be replanned.

Mandatory validation checks availability, eligibility, overlapping daily assignments, closed processes and minimum coverage. Preferred-off exceptions appear separately and do not block publication. Changes to directory data return existing published rosters to draft for review. Concurrent edits use revision checks to avoid silently overwriting a newer change.

## Tell Us How You Think

### 1. How did you model employees, brands, processes, pods, and their relationships?

Employees belong to pods. Brands have an owning pod and can use employees from any pod through explicit allocations. Allocations connect employees, brands and eligible processes. Coverage rules independently define the demand for each brand/process pair. A pod lead belongs to the pod they oversee.

### 2. How does your system generate a roster and determine whether it satisfies the required constraints?

The planner computes each day's required coverage from the calendars, removes unavailable candidates and searches for a set of daily assignments. The same validation logic evaluates generated and manually edited schedules. Publication requires zero mandatory issues.

### 3. How did you handle the difference between single-resource brands and brands with multiple employees?

The same allocation model covers both. A single-primary brand typically assigns its dedicated employee to all its processes, with shared relief eligible for days off. Multi-primary brands split process eligibility across employees and can require multiple people on a process.

### 4. What happens when an employee manages all processes for a brand but is unavailable on a required working day?

Recording an absence immediately revalidates the existing roster. The employee's assignment is flagged and does not count toward coverage. Repair looks for eligible relief. If no suitable relief is available, the remaining gap stays in the validation queue for the manager.

### 5. How does your system handle conflicting requirements or insufficient staffing?

The planner retains its best result within the search limit and reports unmet minimums by date, brand and process. A manager can adjust allocations, availability or requirements, then repair. Manual locks can also cause gaps. Publishing remains blocked until mandatory issues are resolved.

### 6. Which parts of the process did you automate, and which did you leave under human control? Why?

Daily assignment search, coverage calculation and validation are automated. Managers control the master data, leave records, manual locks and publication. Preferences remain advisory so a manager can understand trade-offs while protecting required coverage.

### 7. If the company doubled its team and brand count, what would you change about your solution?

I would benchmark representative months, index eligibility and demand by day, and move planning to background jobs. I would introduce a relational schema and shared database for multiple application instances, then evaluate a constraint solver for shifts, capacity and cross-day fairness. The current application uses a single process and SQLite for a manageable assessment workspace.

### 8. If you had one additional week to work on this, what would you improve first?

I would add explicit shift lengths and rest constraints, stronger optimization across the full month, a comparison of repair proposals and browser end-to-end tests. I would also add a review workflow for changes to published rosters and operational reporting on workload balance.

## Verification

~~~powershell
python -m unittest discover -s tests -v
node --check web/app.js
node tests/ui_smoke.cjs
~~~

The Python tests cover calendars, holidays, leave, coverage gaps, locks, repair, publication and revision conflicts. The Node smoke checks exercise rendering functions for all five views and the directory forms. They do not replace a visual browser test.

## Deployment

### Render

The included `render.yaml` defines a single-instance Python web service with a persistent disk. Push this project to a Git repository, connect it to Render, and create a Blueprint from the file. Review the plan and disk costs before creating the service. Render provides the public URL after a successful deployment. A live public URL cannot be created from this workspace without access to a hosting account.

The disk is necessary for SQLite changes to survive redeployment. Render documents [persistent disks](https://render.com/docs/disks) and [Blueprint configuration](https://render.com/docs/blueprint-spec). The configuration uses one worker because the application serializes writes within a single process.

### Docker

~~~powershell
docker build -t roster-studio .
docker run --rm -p 8000:8000 -v roster-data:/data roster-studio
~~~

The container stores its database in the named volume. The deployed workspace is a shared editable demonstration. Do not enter real employee information into a public demo.

## Project layout

~~~text
roster.py           Domain model, sample data, planner and validation
server.py           Web application, persistence and monthly workflows
web/                Browser interface
tests/              Planner, API and rendering checks
render.yaml         Render deployment blueprint
Dockerfile          Container build
APPROACH.md         Short approach note
SUBMISSION.md       Submission checklist and email draft
~~~
