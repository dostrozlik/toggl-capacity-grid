package main

import (
	_ "embed"
	"net/http"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
)

//go:embed capacity.sql
var capacitySQL string

const peoplePerPage = 50

type capacityCell struct {
	Allocated float64 `json:"allocated"`
	Capacity  float64 `json:"capacity"`
}
type person struct {
	ID          int     `json:"id"`
	Name        string  `json:"name"`
	WeeklyHours float64 `json:"weekly_hours"`
}
type capacityRow struct {
	person
	Cells []capacityCell `json:"cells"`
}
type capacityPage struct {
	Weeks      []string      `json:"weeks"`
	People     []capacityRow `json:"people"`
	Page       int           `json:"page"`
	TotalPages int           `json:"total_pages"`
	Next       *int          `json:"next"`
}

func (s *server) handleCapacity(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	from, e1 := time.Parse(time.DateOnly, q.Get("from"))
	to, e2 := time.Parse(time.DateOnly, q.Get("to"))
	if e1 != nil || e2 != nil || from.Year() < 1 || to.Before(from) || !to.Before(from.AddDate(2, 0, 0)) {
		http.Error(w, "Choose an inclusive date range of up to two years.", 400)
		return
	}
	var after int64
	if q.Has("after") {
		var err error
		after, err = strconv.ParseInt(q.Get("after"), 10, 32)
		if err != nil || after < 0 {
			http.Error(w, "Invalid page cursor.", 400)
			return
		}
	}
	var number *int64
	if q.Has("page") {
		n, err := strconv.ParseInt(q.Get("page"), 10, 32)
		if err != nil || n < 1 || q.Has("after") {
			http.Error(w, "Provide a positive page number or a cursor.", 400)
			return
		}
		number = &n
	}
	sort := q.Get("sort")
	if sort == "" {
		sort = "name"
	}
	var week *time.Time
	switch sort {
	case "status", "-status":
		monday, err := time.Parse(time.DateOnly, q.Get("week"))
		if err != nil || monday.Weekday() != time.Monday || monday.After(to) || monday.AddDate(0, 0, 6).Before(from) {
			http.Error(w, "Select a week in the visible range to sort by status.", 400)
			return
		}
		week = &monday
	case "id", "name", "-name", "weekly_hours", "-weekly_hours":
	default:
		http.Error(w, "Unknown sort order.", 400)
		return
	}
	rows, err := s.db.Query(r.Context(), capacitySQL, pgx.QueryExecModeCacheDescribe, from, to, after, sort, number, week, peoplePerPage)
	if err != nil {
		http.Error(w, "Could not load capacity.", 500)
		return
	}
	defer rows.Close()
	page := capacityPage{Page: 1, Weeks: []string{}, People: []capacityRow{}}
	for rows.Next() {
		var p person
		var week string
		var cell capacityCell
		var more bool
		if err := rows.Scan(&p.ID, &p.Name, &p.WeeklyHours, &week, &cell.Allocated, &cell.Capacity, &more, &page.Page, &page.TotalPages); err != nil {
			http.Error(w, "Could not read capacity.", 500)
			return
		}
		last := len(page.People) - 1
		if last < 0 || page.People[last].ID != p.ID {
			page.People = append(page.People, capacityRow{person: p})
			last++
			if more {
				page.Next = &p.ID
			}
		}
		if last == 0 {
			page.Weeks = append(page.Weeks, week)
		}
		page.People[last].Cells = append(page.People[last].Cells, cell)
	}
	if rows.Err() != nil {
		http.Error(w, "Could not finish loading capacity.", 500)
		return
	}
	if after > 0 && len(page.People) == 0 {
		var total int
		if err := s.db.QueryRow(r.Context(), "SELECT count(*) FROM people").Scan(&total); err != nil {
			http.Error(w, "Could not read the roster size.", 500)
			return
		}
		page.TotalPages = (total + peoplePerPage - 1) / peoplePerPage
		page.Page = max(1, page.TotalPages)
	}
	writeJSON(w, 200, page)
}
