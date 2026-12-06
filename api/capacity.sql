WITH weeks AS (
    SELECT monday AS week, greatest(monday, $1::date) AS first_day,
           least(monday + 4, $2::date) AS last_day
    FROM (SELECT date_trunc('week', $1::date::timestamp)::date AS first_week) anchor
    CROSS JOIN LATERAL generate_series(0, ($2::date - first_week) / 7) AS n
    CROSS JOIN LATERAL (SELECT first_week + n * 7 AS monday) dates
), status_hours AS (
    SELECT a.person_id, w.last_day - w.first_day + 1 AS weekdays,
           sum(a.hours_per_day * (least(a.end_date, w.last_day) -
                                  greatest(a.start_date, w.first_day) + 1)) AS allocated
    FROM weeks w JOIN assignments a ON a.start_date <= w.last_day AND a.end_date >= w.first_day
    WHERE w.week = $6::date AND w.first_day <= w.last_day
    GROUP BY a.person_id, w.first_day, w.last_day
), ranked AS (
    SELECT p.*, row_number() OVER (ORDER BY
        CASE WHEN $4::text = 'name' THEN p.name END COLLATE "und-x-icu",
        CASE WHEN $4 = '-name' THEN p.name END COLLATE "und-x-icu" DESC,
        CASE WHEN $4 = 'weekly_hours' THEN p.weekly_hours END,
        CASE WHEN $4 = '-weekly_hours' THEN p.weekly_hours END DESC,
        CASE WHEN $4 = '-status' THEN status.delta END DESC NULLS LAST,
        CASE WHEN $4 = 'status' THEN status.delta END ASC NULLS FIRST,
        p.id) AS position
    FROM people p LEFT JOIN status_hours s ON s.person_id = p.id
    CROSS JOIN LATERAL (SELECT CASE WHEN s.allocated > 0 THEN s.allocated -
        p.weekly_hours * s.weekdays / 5 END AS delta) status
), bounds AS (
    SELECT count(*) AS total,
           CASE WHEN $5::integer IS NOT NULL THEN
                    least($5::bigint - 1, greatest(count(*) - 1, 0) / $7::integer) * $7
                WHEN $3::integer = 0 THEN 0
                WHEN $4 = 'id' THEN count(*) FILTER (WHERE id <= $3)
                ELSE coalesce(max(position) FILTER (WHERE id = $3), count(*))
           END AS skipped
    FROM ranked
), roster AS MATERIALIZED (
    SELECT r.*, b.total, b.skipped FROM ranked r CROSS JOIN bounds b
    WHERE r.position > b.skipped AND r.position <= b.skipped + $7
    LIMIT $7
), bookings AS (
    SELECT a.person_id, greatest(a.start_date, $1::date) AS first_day,
           least(a.end_date, $2::date) AS last_day, sum(a.hours_per_day) AS daily
    FROM roster r JOIN assignments a ON a.person_id = r.id
    WHERE a.start_date <= $2::date AND a.end_date >= $1::date
    GROUP BY 1, 2, 3
), allocated AS (
    SELECT b.person_id, monday AS week,
           sum(b.daily * greatest(0, least(b.last_day, monday + 4) - greatest(b.first_day, monday) + 1)) AS hours
    FROM bookings b
    CROSS JOIN LATERAL (SELECT date_trunc('week', b.first_day::timestamp)::date AS first_week) anchor
    CROSS JOIN LATERAL generate_series(0, (b.last_day - first_week) / 7) AS n
    CROSS JOIN LATERAL (SELECT first_week + n * 7 AS monday) dates
    GROUP BY 1, 2
)
SELECT r.id, r.name, r.weekly_hours, to_char(w.week, 'YYYY-MM-DD'),
       coalesce(a.hours, 0), r.weekly_hours * greatest(0, w.last_day - w.first_day + 1) / 5,
       r.skipped + $7 < r.total, r.skipped / $7 + 1, (r.total + $7 - 1) / $7
FROM roster r CROSS JOIN weeks w
LEFT JOIN allocated a ON a.person_id = r.id AND a.week = w.week
ORDER BY r.position, w.week
