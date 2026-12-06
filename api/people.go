package main

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"

	"github.com/jackc/pgx/v5"
)

func (s *server) handleUpdatePerson(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 32)
	if err != nil || id < 1 {
		http.Error(w, "Invalid person ID.", 400)
		return
	}
	var input struct {
		WeeklyHours *float64 `json:"weekly_hours"`
	}
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024))
	decoder.DisallowUnknownFields()
	if decoder.Decode(&input) != nil || decoder.Decode(new(any)) != io.EOF || input.WeeklyHours == nil || *input.WeeklyHours < 0 || *input.WeeklyHours > 168 {
		http.Error(w, "Enter weekly hours between 0 and 168.", 400)
		return
	}
	var p person
	err = s.db.QueryRow(r.Context(), `UPDATE people SET weekly_hours=$1 WHERE id=$2 RETURNING id,name,weekly_hours`, *input.WeeklyHours, id).Scan(&p.ID, &p.Name, &p.WeeklyHours)
	if errors.Is(err, pgx.ErrNoRows) {
		http.Error(w, "Person not found.", 404)
		return
	}
	if err != nil {
		http.Error(w, "Could not save capacity.", 500)
		return
	}
	writeJSON(w, 200, p)
}
