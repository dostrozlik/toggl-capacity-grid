# Capacity grid

The server supplies allocated and available hours for each visible week. Render its cells in order. Compare hours directly so a person with zero capacity can still be overbooked. An edit changes the weekly baseline across every column. Keep the draft after a failed PATCH and refetch after a confirmed save.

`CapacityGrid` coordinates requests and confirmed saves. `DateRangeToolbar` and `PeoplePagination` own their draft inputs. `CapacityTable` renders sortable headers and one `PersonCapacityRow` per worker. Weekly cells reuse their rendering while a manager edits a row.

Run `docker compose exec web npm test` and `docker compose exec web npm run build` from the repository root.
