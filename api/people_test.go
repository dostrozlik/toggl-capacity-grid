package main

import (
	"context"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
)

func patchHours(s *server, id, body string) int {
	r := httptest.NewRequest("PATCH", "/api/people/"+id, strings.NewReader(body))
	r.SetPathValue("id", id)
	w := httptest.NewRecorder()
	s.handleUpdatePerson(w, r)
	return w.Code
}

func TestRejectInvalidEdits(t *testing.T) {
	for _, body := range []string{"{}", `{"weekly_hours":null}`, `{"weekly_hours":-1}`, `{"weekly_hours":169}`, `{"weekly_hours":1,"other":2}`, `{"weekly_hours":2} {}`} {
		if got := patchHours(new(server), "1", body); got != 400 {
			t.Errorf("%s: %d", body, got)
		}
	}
}

func TestPersistWeeklyHours(t *testing.T) {
	s := testServer(t)
	ctx := context.Background()
	var id int
	err := s.db.QueryRow(ctx, "INSERT INTO people(name,weekly_hours) VALUES ('capacity test',40) RETURNING id").Scan(&id)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if _, err := s.db.Exec(ctx, "DELETE FROM people WHERE id=$1", id); err != nil {
			t.Error(err)
		}
	})
	for _, value := range []float64{0, 31.5, 40} {
		body := `{"weekly_hours":` + strconv.FormatFloat(value, 'f', -1, 64) + "}"
		if got := patchHours(s, strconv.Itoa(id), body); got != 200 {
			t.Fatalf("PATCH %s: %d", body, got)
		}
		var stored float64
		if err := s.db.QueryRow(ctx, "SELECT weekly_hours FROM people WHERE id=$1", id).Scan(&stored); err != nil || stored != value {
			t.Fatalf("stored %f: %v", stored, err)
		}
	}
	if got := patchHours(s, strconv.Itoa(id), `{"weekly_hours":40.01}`); got != 400 {
		t.Errorf("above the weekly limit: want 400, got %d", got)
	}
	var unchanged float64
	if err := s.db.QueryRow(ctx, "SELECT weekly_hours FROM people WHERE id=$1", id).Scan(&unchanged); err != nil || unchanged != 40 {
		t.Fatalf("rejected edit changed capacity: %f, error: %v", unchanged, err)
	}
}
