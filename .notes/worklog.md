# Worklog

Running notes on how this got built — decisions, assumptions, dead ends, and anything
left unfinished. Append as you go; a line or two per entry is right.

---

- The dump splits same-day work across fractional assignment rows. Sum every row with PostgreSQL numeric arithmetic. The first five people give hand-checkable cross-year, overlapping and zero-capacity examples.
- Use Monday–Friday, inclusive dates and prorated capacity for partial weeks. Page 50 people by ID before reading their assignments. Historical weeks use the current weekly baseline because people have a single capacity field.
