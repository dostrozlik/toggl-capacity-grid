WITH candidates AS (
    SELECT id, name, weekly_hours FROM people
    WHERE id > $3 ORDER BY id LIMIT 51
), roster AS (
    SELECT * FROM candidates ORDER BY id LIMIT 50
), weeks AS (
    SELECT monday::date AS week,
           greatest(monday::date, $1::date) AS first_day,
           least(monday::date + 4, $2::date) AS last_day
    FROM generate_series(date_trunc('week', $1::date::timestamp),
                         date_trunc('week', $2::date::timestamp),
                         interval '1 week') AS monday
), bookings AS (
    SELECT person_id, start_date, end_date, sum(hours_per_day) AS daily
    FROM assignments JOIN roster ON roster.id = assignments.person_id
    WHERE start_date <= $2::date AND end_date >= $1::date
    GROUP BY person_id, start_date, end_date
)
SELECT r.id, r.name, r.weekly_hours, to_char(w.week,'YYYY-MM-DD'),
       coalesce(sum(b.daily * (least(b.end_date, w.last_day) -
                               greatest(b.start_date, w.first_day) + 1)), 0),
       r.weekly_hours * greatest(0, w.last_day - w.first_day + 1) / 5,
       (SELECT count(*) > 50 FROM candidates)
FROM roster r CROSS JOIN weeks w
LEFT JOIN bookings b ON b.person_id = r.id AND w.first_day <= w.last_day
                    AND b.start_date <= w.last_day AND b.end_date >= w.first_day
GROUP BY r.id, r.name, r.weekly_hours, w.week, w.first_day, w.last_day
ORDER BY r.id, w.week
