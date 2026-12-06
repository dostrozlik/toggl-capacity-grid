package main

import (
	_ "embed"
	"net/http"
	"strconv"
	"time"
)

//go:embed capacity.sql
var capacitySQL string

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
	Weeks  []string      `json:"weeks"`
	People []capacityRow `json:"people"`
	Next   *int          `json:"next"`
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
	rows, err := s.db.Query(r.Context(), capacitySQL, from, to, after)
	if err != nil {
		http.Error(w, "Could not load capacity.", 500)
		return
	}
	defer rows.Close()
	page := capacityPage{Weeks: []string{}, People: []capacityRow{}}
	for rows.Next() {
		var p person
		var week string
		var cell capacityCell
		var more bool
		if err := rows.Scan(&p.ID, &p.Name, &p.WeeklyHours, &week, &cell.Allocated, &cell.Capacity, &more); err != nil {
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
	writeJSON(w, 200, page)
}
