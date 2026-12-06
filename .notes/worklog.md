# Worklog

Running notes on how this got built — decisions, assumptions, dead ends, and anything
left unfinished. Append as you go; a line or two per entry is right.

---

- The dump splits same-day work across fractional assignment rows. Sum every row with PostgreSQL numeric arithmetic. The first five people give hand-checkable cross-year, overlapping and zero-capacity examples.
- Use Monday–Friday, inclusive dates and prorated capacity for partial weeks. Page 50 people by ID before reading their assignments. Historical weeks use the current weekly baseline because people have a single capacity field.
- A successful PATCH triggers a fresh GET of the visible page, so the grid uses the database's updated capacity in every week. A failed save keeps the input for retry. A failed refresh after a successful write has a separate message.
- Checked the running grid in Chrome. For Jan 5–11, Bo shows 32/40 h, Dee 45/40 h, and Eli 20/0 h. A simulated HTTP 503 kept Dee's draft. Retrying against the API changed the grid to 45/50 h. Restored her original 40 h and checked the second roster page.
- Verified all 500 seeded people appear once across ten pages. Go tests against PostgreSQL, go vet, Vitest, and the TypeScript/Vite build passed. The local demo has one roster and no manager identity. Team authorization, concurrent-edit detection, and historical baseline changes need additional production data or policy.
- Confirmed the maximum capacity is 40 h/week (8 h/day across five weekdays). Keep allocations above capacity visible. The editor explains before saving that a baseline change also affects past weeks.
- Confirmed that each distinct assignment ID counts, even when person, project, and dates match. Ana’s fourteen half-hour rows plus one one-hour row total 8 h/day. Zero capacity is valid: show Eli’s 20 allocated hours in the week of January 5 as 20 h over.
- Integration tests now use a freshly seeded database for each run. This lets a reviewer edit a capacity in the demo and rerun the tests against known values.
- Keep the current table mounted during same-page refresh and return keyboard focus to the edited person. Replacing the whole table previously moved a manager editing row 50 back to row 1.
- Sort the whole roster before paging. A week heading ranks by that column’s displayed hours over or under capacity, with unbooked people last in descending order. Checked both directions and a direct jump to page 10 in Chrome. For Jan 5–11, Eli and Neha lead at 20 h over.
- Both date pickers explicitly start on Monday. Clip each column heading to the applied range so its dates match the totals. A partial column still uses its Monday when sorting the roster by status.
- Large-roster check on local PostgreSQL 17 with the supplied index definitions: 50,050 people × 730 daily assignment rows = 36,536,500 rows, inserted in date order. The original two-year name-sorted page 8 took 2.25 s in EXPLAIN ANALYZE. Status sorting exceeded an 8 s cutoff. Aggregate the selected week across the roster for status, then read the displayed people’s bookings once and expand only their overlapping weeks. Plan each capacity request with its actual dates and skip JIT compilation.
- Warm loopback HTTP medians over five requests: 130 ms for the three-week default, 211 ms for two years, 215 ms for two years on name-sorted page 8 and 455 ms for two years sorted by Jan 5 status. Sixteen mixed two-year requests with four concurrent clients took 231–743 ms each. These are local read measurements on synthetic assignments, not a production concurrency target.
- The roster opens A–Z with ID breaking ties. The date toolbar and people pager own their draft state. In headless Chrome the built UI painted the two-year grid (50 × 105 weekly cells) 449 ms after applying the range on the full-size fixture.
- Save feedback identifies the person and submitted weekly hours. A refresh failure after a confirmed write uses an amber warning with a read-only retry. Unconfirmed edits keep a red error beside the draft. Verified all three states in Chrome with simulated failures.
