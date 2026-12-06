# Weekly capacity

The GET handler serves one page of people ordered by ID. The cursor is the last returned ID. Each cell corresponds to the week at the same index in the response. The query clips inclusive assignment dates to Monday–Friday and sums concurrent work in decimal hours. A partial week's capacity is the person's weekly hours times the selected fraction of five weekdays.

Capacity accepts 0–40 hours per week, including fractions. Allocations can exceed that limit. PATCH edits the person's baseline for all weeks. The schema has no effective dates. Include people with zero hours and people with no assignments. With Compose running, execute `./scripts/test-api` from the repository root. It creates a separate PostgreSQL database for the run, loads the supplied fixtures, tests the current checkout and drops the test database on exit.
