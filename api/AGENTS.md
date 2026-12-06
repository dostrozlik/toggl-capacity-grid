# Weekly capacity

The GET handler serves one page of people ordered by ID. The cursor is the last returned ID. Each cell corresponds to the week at the same index in the response. The query clips inclusive assignment dates to Monday–Friday and sums concurrent work in decimal hours. A partial week's capacity is the person's weekly hours times the selected fraction of five weekdays.

Capacity accepts 0–40 hours per week, including fractions. Allocations can exceed that limit. PATCH edits the person's baseline for all weeks. The schema has no effective dates. Include people with zero hours and people with no assignments. Run `go test ./...` with DATABASE_URL pointing to the seeded development database.
