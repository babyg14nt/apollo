# RouteCheck — ELD Audit Desk

A privacy-first, browser-based FMCSA ELD log screening tool. It imports CSV, JSON, and CSV-formatted TXT exports, screens event timelines against a selected standard HOS profile, flags data-quality and review issues, reconciles optional supporting-record CSVs, and exports findings. The app does not transmit uploaded files or persist them after the browser session is cleared/reloaded.

## Run it

No package installation or build step is needed.

- Open `index.html` directly in a modern browser, **or**
- From this folder, run `python3 -m http.server 4173 --bind 0.0.0.0` and open the local page.

The Arena live preview uses the same static files. No backend, database, analytics, or external library is used.

## Quick start

1. Export the driver's ELD event history as CSV or JSON. Use a period long enough for the HOS question you want to screen; include prior cycle history, not just the seven-day report window.
2. Upload one or more ELD files. If column names are unfamiliar, use the import mapping dialog. The minimum log fields are a driver identifier, a duty-status value, and either an event timestamp or a date plus time.
3. Choose the operation type, cycle (60/7 or 70/8), and the carrier's 24-hour log-day start.
4. Optionally add supporting records in the provided CSV layout. The app will surface records that fall during an uploaded OFF / sleeper interval or outside the uploaded status coverage for a human to reconcile.
5. Review every finding against the complete ELD record, dispatch, trip information, and applicable exceptions. Export JSON/CSV or print the findings page to save as PDF.

The built-in **Try sample audit** button loads fictional data and demonstrates a potential driving-limit issue, an uncertified day, unidentified driving, and a supporting-record mismatch prompt.

## File formats and column mapping

Supported: `.csv`, `.json`, and `.txt` containing delimited CSV-style rows. The app also recognizes the sectioned FMCSA ELD output CSV format (header, user/CMV lists, ELD event list, annotations, certification actions, and malfunction/diagnostic sections). For that format, the HOS timeline uses active duty-status and special-condition events, maps standard MMDDYY/HHMMSS timestamps, and joins available annotations and certification actions. Inactive event versions are excluded from HOS totals and called out for review. The app does **not** validate FMCSA event, line, or file checksums, and it does not parse PDF or Excel workbooks; export those as CSV/JSON from the ELD or source system first.

### ELD event file

Use one row per duty-status change, or one row per status interval with a start and end. The supplied `eld-audit-template.csv` has these recommended headers:

- `driver_name`
- `timestamp` (or separate `date` and `time`)
- `duty_status` (`OFF`, `SB`, `DRIVING`, `ON`; `PC` and `YM` are recognized with the limitations below)
- `vehicle_id`, `co_driver`, `location`, `trailer_number`, `shipping_document`
- `certified`, `annotation`, `edited`

Recognized status aliases include off duty/1, sleeper berth/2, driving/3, on-duty-not-driving/4, personal conveyance/PC, and yard move/YM. ELD provider exports differ; review the mapping screen and import count.

### Supporting-record file

Use one row per ordinary-course supporting record. The supplied `supporting-records-template.csv` includes driver, date, time, location, document type, reference, and description. Useful categories include bill of lading / trip origin-destination, dispatch or trip record, applicable expense receipt, fleet-management communication, and payroll/settlement record. This reconciliation is a review prompt, not a finding of falsification.

## What the screening checks

For standard property-carrying HOS, the app screens the visible timeline for the 10-hour reset, 11-hour driving limit, 14-hour window, a 30-minute non-driving interruption after 8 cumulative driving hours, and the configured rolling cycle. Passenger-carrying uses the standard 8-hour off-duty / 10-hour driving / 15-hour window baseline. The selected 60/7 or 70/8 cycle is applied using the configured 24-hour log-day start.

Other checks include:

- Driver-day certification when a certification field is present in the uploaded file.
- Unidentified / unassigned driving rows.
- Rows that could not be mapped or parsed, overlapping intervals, and uncovered gaps in interval-style exports.
- Optional timed supporting-record mismatches against the uploaded duty-status timeline.
- Data limitations such as missing certification, vehicle or shipping fields, and insufficient cycle lookback.

## Fixability labels

- **Potentially correctable:** a data/detail or certification workflow may be correctable if the underlying source record supports it. Follow the ELD edit and driver review/recertification process.
- **Verify before correcting:** investigate the driver, source document, event time, and applicable exception first.
- **Not fixed by editing:** a true historical HOS overage is an operating issue, not something to erase. Preserve the actual record and correct dispatch/rest practices.
- **Needs better data:** re-export or map the source fields; the system will not infer missing status or rest.

The tool never edits logs, certifies records, assigns a driver automatically, or deletes source data.

## Important limits

This is an explainable pre-screen, not an FMCSA-approved product, legal opinion, or compliance certification. It cannot determine whether an event actually occurred, prove a violation, or fully adjudicate short-haul eligibility, split sleeper berth, adverse driving conditions, personal conveyance, yard moves, agricultural / oilfield / other exceptions, team-driving cases, other-carrier hours, or state-specific intrastate rules. It assumes the supplied records are complete and consistently use the selected home-terminal time basis. Timestamps are screened as their wall-clock values; verify time-zone offsets and daylight-saving transitions against the ELD.

A clean screen means only that no potential issue was detected in the uploaded fields. It does **not** mean the logs are compliant. Missing prior-cycle records, support records, or certification fields are called out as limitations. This browser app is not a records-retention archive; maintain the required RODS/supporting-document retention and separate ELD backup in the carrier’s designated record system.

## Regulatory references

- 49 CFR §395.3 — property-carrying driving limits: <https://www.ecfr.gov/current/title-49/subtitle-B/chapter-III/subchapter-B/part-395/subpart-A/section-395.3>
- 49 CFR §395.8 — records of duty status and retention: <https://www.ecfr.gov/current/title-49/subtitle-B/chapter-III/subchapter-B/part-395/subpart-A/section-395.8>
- 49 CFR §395.11 — supporting documents: <https://www.ecfr.gov/current/title-49/subtitle-B/chapter-III/subchapter-B/part-395/subpart-A/section-395.11>
- 49 CFR §395.22 — motor-carrier ELD responsibilities / backup: <https://www.ecfr.gov/current/title-49/subtitle-B/chapter-III/subchapter-B/part-395/subpart-B/section-395.22>
- 49 CFR §395.30 — certification, annotations, proposed edits, and original data: <https://www.ecfr.gov/current/title-49/subtitle-B/chapter-III/subchapter-B/part-395/subpart-B/section-395.30>
- 49 CFR §395.32 — unidentified driver records: <https://www.ecfr.gov/current/title-49/subtitle-B/chapter-III/subchapter-B/part-395/subpart-B/section-395.32>

## Privacy and retention

Files are read by JavaScript in the current browser tab. This static version has no upload API and no database. Clear the session or close/reload the tab to clear imported data from the app's in-memory state. Downloaded reports are written to the user's normal download folder. Use a managed device and follow your carrier's privacy/record-retention policy when handling driver records.


## Deploy with GitHub and Vercel

This is a static HTML/CSS/JavaScript app. It needs no package installation, environment variables, or build command. Keep `index.html`, `styles.css`, `app.js`, and the two CSV templates together at the repository root.

1. Create a GitHub repository and upload the files in this folder to its root. The included sample CSVs are fictional and optional. Never commit real driver logs, secrets, or other sensitive data.
2. In Vercel, choose **Add New → Project**, import the GitHub repository, and grant Vercel access to it if asked.
3. Set **Framework Preset: Other**, **Root Directory: `./`**, leave **Build Command** and **Install Command** blank, and serve the repository root (use `.` as Output Directory only if the dashboard requires a value).
4. Deploy, then test the live URL with the built-in sample audit and a redacted test export.

A linked GitHub repository can trigger deployments on pushes; use branch/PR deployments as previews. A private GitHub repository does **not** automatically make the deployed website private. This app has no sign-in, database, shared audit history, or records archive. Configure access protection before sharing the URL, and do not treat this screening tool as a compliant records-retention system or final legal determination.
