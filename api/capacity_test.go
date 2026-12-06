package main

import (
	"cmp"
	"context"
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"os"
	"slices"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

func testServer(t *testing.T) *server {
	t.Helper()
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("run ./scripts/test-api to create a seeded test database")
	}
	config, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(config.ConnConfig.Database, "capacity_test_") {
		t.Fatal("TEST_DATABASE_URL must point to a disposable capacity_test_ database")
	}
	db, err := openPool(context.Background(), config)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(db.Close)
	return &server{db: db}
}

func TestSeededCapacity(t *testing.T) {
	s := testServer(t)
	cases := []struct {
		from, to            string
		id                  int
		allocated, capacity float64
	}{
		{"2025-12-29", "2026-01-04", 1, 40, 40},
		{"2026-01-05", "2026-01-11", 2, 32, 40},
		{"2026-01-05", "2026-01-11", 3, 4, 20},
		{"2026-01-05", "2026-01-11", 4, 45, 40},
		{"2026-01-05", "2026-01-11", 5, 20, 0},
		{"2026-01-07", "2026-01-09", 4, 33, 24},
		{"2026-01-10", "2026-01-11", 4, 0, 0},
	}
	for _, c := range cases {
		w := httptest.NewRecorder()
		s.handleCapacity(w, httptest.NewRequest("GET", "/api/capacity?sort=id&from="+c.from+"&to="+c.to, nil))
		if w.Code != 200 {
			t.Fatalf("GET: %d %s", w.Code, w.Body.String())
		}
		var page struct {
			Weeks  []string
			People []struct {
				ID    int
				Cells []struct{ Allocated, Capacity float64 }
			}
		}
		if err := json.Unmarshal(w.Body.Bytes(), &page); err != nil {
			t.Fatal(err)
		}
		if len(page.Weeks) != 1 || len(page.People) != 50 {
			t.Fatalf("wrong page size: %d weeks, %d people", len(page.Weeks), len(page.People))
		}
		p := page.People[c.id-1]
		if p.ID != c.id || len(p.Cells) != 1 || p.Cells[0].Allocated != c.allocated || p.Cells[0].Capacity != c.capacity {
			t.Errorf("%+v: got %+v", c, p)
		}
	}
}

func TestBadCapacityRequests(t *testing.T) {
	for _, query := range []string{"", "from=2026-02-30&to=2026-03-01", "from=2026-01-02&to=2026-01-01", "from=2020-01-01&to=2026-01-01", "from=2026-01-01&to=2026-01-01&after=-1"} {
		w := httptest.NewRecorder()
		new(server).handleCapacity(w, httptest.NewRequest("GET", "/api/capacity?"+query, nil))
		if w.Code != 400 {
			t.Errorf("%s: got %d", query, w.Code)
		}
	}
}

func TestCapacityPagination(t *testing.T) {
	s := testServer(t)
	seen := map[int]bool{}
	after := 0
	for pages := 0; pages < 11; pages++ {
		w := httptest.NewRecorder()
		s.handleCapacity(w, httptest.NewRequest("GET", fmt.Sprintf("/api/capacity?from=2025-12-29&to=2026-01-16&sort=id&after=%d", after), nil))
		var page capacityPage
		if w.Code != 200 {
			t.Fatal(w.Body.String())
		}
		if err := json.Unmarshal(w.Body.Bytes(), &page); err != nil {
			t.Fatal(err)
		}
		for _, person := range page.People {
			if seen[person.ID] || person.ID <= after || len(person.Cells) != 3 {
				t.Fatalf("invalid row on page %d: %+v", pages, person)
			}
			seen[person.ID] = true
		}
		if page.Next == nil {
			if len(seen) != 500 {
				t.Errorf("want 500 seeded people, got %d", len(seen))
			}
			return
		}
		after = *page.Next
	}
	t.Fatal("pagination did not terminate")
}

func TestIntegrationDatabaseIsIsolated(t *testing.T) {
	s := testServer(t)
	var database string
	if err := s.db.QueryRow(context.Background(), "SELECT current_database()").Scan(&database); err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(database, "capacity_test_") {
		t.Fatalf("integration tests connected to %q, want a disposable capacity_test_ database", database)
	}
}

func TestSortedCapacityPages(t *testing.T) {
	s := testServer(t)
	for _, tc := range []struct{ sort, order string }{
		{"", "name COLLATE \"und-x-icu\", id"},
		{"name", "name COLLATE \"und-x-icu\", id"}, {"-name", "name COLLATE \"und-x-icu\" DESC, id"},
		{"weekly_hours", "weekly_hours, id"}, {"-weekly_hours", "weekly_hours DESC, id"},
	} {
		t.Run(tc.sort, func(t *testing.T) {
			var want []int
			if err := s.db.QueryRow(context.Background(), "SELECT array_agg(id ORDER BY "+tc.order+") FROM people").Scan(&want); err != nil {
				t.Fatal(err)
			}
			after := 0
			for i := 0; i < len(want); i += 50 {
				w := httptest.NewRecorder()
				path := fmt.Sprintf("/api/capacity?from=2026-01-05&to=2026-01-11&sort=%s&after=%d", tc.sort, after)
				s.handleCapacity(w, httptest.NewRequest("GET", path, nil))
				var page capacityPage
				if w.Code != 200 {
					t.Fatalf("GET: %d %s", w.Code, w.Body.String())
				}
				if err := json.Unmarshal(w.Body.Bytes(), &page); err != nil {
					t.Fatal(err)
				}
				size := min(50, len(want)-i)
				if len(page.People) != size {
					t.Fatalf("got %d rows, want %d", len(page.People), size)
				}
				for j, row := range page.People {
					if row.ID != want[i+j] {
						t.Fatalf("row %d: got ID %d, want %d", i+j, row.ID, want[i+j])
					}
				}
				if i+size == len(want) {
					if page.Next != nil {
						t.Fatal("last page has a cursor")
					}
				} else {
					if page.Next == nil {
						t.Fatal("missing next page")
					}
					after = *page.Next
				}
			}
		})
	}
}

func TestDirectCapacityPage(t *testing.T) {
	s := testServer(t)
	for _, tc := range []struct {
		query       string
		page, first int
	}{
		{"page=8&sort=id", 8, 351}, {"page=1&sort=id", 1, 1}, {"page=999&sort=id", 10, 451},
	} {
		w := httptest.NewRecorder()
		s.handleCapacity(w, httptest.NewRequest("GET", "/api/capacity?from=2026-01-05&to=2026-01-11&"+tc.query, nil))
		var result struct {
			People     []capacityRow
			Page       int
			TotalPages int `json:"total_pages"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil {
			t.Fatal(err)
		}
		if result.Page != tc.page || result.TotalPages != 10 || len(result.People) != 50 || result.People[0].ID != tc.first {
			t.Fatalf("%s: wrong page, got %d of %d", tc.query, result.Page, result.TotalPages)
		}
	}
}

func TestWeekStatusOrder(t *testing.T) {
	s := testServer(t)
	for _, order := range []string{"-status", "status"} {
		var previous *capacityRow
		for number := 1; number <= 10; number++ {
			w := httptest.NewRecorder()
			path := fmt.Sprintf("/api/capacity?from=2025-12-29&to=2026-01-08&sort=%s&week=2026-01-05&page=%d", order, number)
			s.handleCapacity(w, httptest.NewRequest("GET", path, nil))
			var result capacityPage
			if w.Code != 200 {
				t.Fatalf("GET: %s", w.Body.String())
			}
			if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil {
				t.Fatal(err)
			}
			if len(result.People) != 50 {
				t.Fatalf("expected 50 rows on page %d", number)
			}
			for _, row := range result.People {
				if previous != nil {
					a, b := previous.Cells[1], row.Cells[1]
					var score int
					switch {
					case a.Allocated == 0 && b.Allocated == 0:
					case a.Allocated == 0:
						score = -1
					case b.Allocated == 0:
						score = 1
					default:
						score = cmp.Compare(a.Allocated-a.Capacity, b.Allocated-b.Capacity)
					}
					if (order == "-status" && score < 0) || (order == "status" && score > 0) || (score == 0 && previous.ID >= row.ID) {
						t.Fatalf("%s page %d: %s %+v then %s %+v", order, number, previous.Name, a, row.Name, b)
					}
				}
				previous = &row
			}
		}
	}
}

func TestInvalidOrderingAndPaging(t *testing.T) {
	for _, query := range []string{
		"sort=other", "sort=status", "sort=-status&week=2026-01-06", "sort=status&week=2025-12-29",
		"page=", "page=0", "page=1.5", "page=1&after=0", "page=2147483648",
	} {
		w := httptest.NewRecorder()
		new(server).handleCapacity(w, httptest.NewRequest("GET", "/api/capacity?from=2026-01-05&to=2026-01-11&"+query, nil))
		if w.Code != 400 {
			t.Errorf("%s: got %d", query, w.Code)
		}
	}
}

func TestStatusOrderAfterCapacityEdit(t *testing.T) {
	s := testServer(t)
	first := func() capacityRow {
		t.Helper()
		w := httptest.NewRecorder()
		s.handleCapacity(w, httptest.NewRequest("GET", "/api/capacity?from=2026-01-05&to=2026-01-11&sort=-status&week=2026-01-05", nil))
		var page capacityPage
		if err := json.Unmarshal(w.Body.Bytes(), &page); err != nil || len(page.People) == 0 {
			t.Fatalf("could not load sorted roster: %s", w.Body.String())
		}
		return page.People[0]
	}
	if got := first(); got.ID != 5 {
		t.Fatalf("first person before edit: %s", got.Name)
	}
	t.Cleanup(func() {
		if code := patchHours(s, "4", `{"weekly_hours":40}`); code != 200 {
			t.Errorf("restore Dee: %d", code)
		}
	})
	if code := patchHours(s, "4", `{"weekly_hours":20}`); code != 200 {
		t.Fatalf("edit Dee: %d", code)
	}
	if got := first(); got.ID != 4 || got.Cells[0] != (capacityCell{Allocated: 45, Capacity: 20}) {
		t.Fatalf("want Dee first at 25 hours over, got %+v", got)
	}
}

func TestExhaustedCursorReportsRosterSize(t *testing.T) {
	s := testServer(t)
	w := httptest.NewRecorder()
	s.handleCapacity(w, httptest.NewRequest("GET", "/api/capacity?from=2026-01-05&to=2026-01-11&sort=id&after=500", nil))
	var page capacityPage
	if err := json.Unmarshal(w.Body.Bytes(), &page); err != nil {
		t.Fatal(err)
	}
	if page.TotalPages != 10 || page.Page != 10 || len(page.People) != 0 || page.Next != nil {
		t.Fatalf("expected an empty response at the end of ten pages, got %+v", page)
	}
}

func TestBookingsAcrossPartialAndFullWeeks(t *testing.T) {
	s := testServer(t)
	ctx := context.Background()
	for _, booking := range []struct{ from, to, hours string }{
		{"2024-12-30", "2025-01-14", "1.5"}, {"2025-01-03", "2025-01-13", "2"},
	} {
		var id int
		err := s.db.QueryRow(ctx, "INSERT INTO assignments(person_id, project_id, start_date, end_date, hours_per_day) VALUES (1, 1, $1, $2, $3) RETURNING id", booking.from, booking.to, booking.hours).Scan(&id)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() {
			if _, err := s.db.Exec(ctx, "DELETE FROM assignments WHERE id=$1", id); err != nil {
				t.Error(err)
			}
		})
	}
	w := httptest.NewRecorder()
	s.handleCapacity(w, httptest.NewRequest("GET", "/api/capacity?sort=id&from=2025-01-02&to=2025-01-14", nil))
	var page capacityPage
	if err := json.Unmarshal(w.Body.Bytes(), &page); err != nil {
		t.Fatal(err)
	}
	if len(page.People) == 0 || page.People[0].ID != 1 || !slices.Equal(page.People[0].Cells, []capacityCell{{5, 16}, {17.5, 40}, {5, 16}}) {
		t.Fatalf("unexpected clipped weekly cells: %s", w.Body.String())
	}
}
