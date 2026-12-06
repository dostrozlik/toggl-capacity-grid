package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"os"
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
	db, err := pgxpool.NewWithConfig(context.Background(), config)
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
		s.handleCapacity(w, httptest.NewRequest("GET", "/api/capacity?from="+c.from+"&to="+c.to, nil))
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
		s.handleCapacity(w, httptest.NewRequest("GET", fmt.Sprintf("/api/capacity?from=2025-12-29&to=2026-01-16&after=%d", after), nil))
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
