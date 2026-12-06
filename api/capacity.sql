WITH weeks AS (
    SELECT monday::date AS week,
           greatest(monday::date, $1::date) AS first_day,
           least(monday::date + 4, $2::date) AS last_day
    FROM generate_series(date_trunc('week', $1::date::timestamp),
                         date_trunc('week', $2::date::timestamp),
                         interval '1 week') AS monday
), cells AS NOT MATERIALIZED (
    SELECT p.id, w.week, coalesce(b.hours, 0) AS allocated,
           p.weekly_hours * greatest(0, w.last_day - w.first_day + 1) / 5 AS capacity
    FROM people p CROSS JOIN weeks w
    CROSS JOIN LATERAL (
        SELECT sum(a.hours_per_day * (least(a.end_date, w.last_day) -
                                      greatest(a.start_date, w.first_day) + 1)) AS hours
        FROM assignments a
        WHERE a.person_id = p.id AND w.first_day <= w.last_day
          AND a.start_date <= w.last_day AND a.end_date >= w.first_day
    ) b
), status AS (
    SELECT id, CASE WHEN allocated > 0 THEN allocated - capacity END AS delta
    FROM cells WHERE week = $6::date
), ranked AS (
    SELECT p.*, row_number() OVER (ORDER BY
        CASE WHEN $4::text = 'name' THEN p.name END COLLATE "und-x-icu",
        CASE WHEN $4 = '-name' THEN p.name END COLLATE "und-x-icu" DESC,
        CASE WHEN $4 = 'weekly_hours' THEN p.weekly_hours END,
        CASE WHEN $4 = '-weekly_hours' THEN p.weekly_hours END DESC,
        CASE WHEN $4 = '-status' THEN s.delta END DESC NULLS LAST,
        CASE WHEN $4 = 'status' THEN s.delta END ASC NULLS FIRST,
        p.id) AS position
    FROM people p LEFT JOIN status s ON s.id = p.id
), bounds AS (
    SELECT count(*) AS total,
           CASE WHEN $5::integer IS NOT NULL THEN
                    least($5::bigint - 1, greatest(count(*) - 1, 0) / $7::integer) * $7
                WHEN $3::integer = 0 THEN 0
                WHEN $4 = '' THEN count(*) FILTER (WHERE id <= $3)
                ELSE coalesce(max(position) FILTER (WHERE id = $3), count(*))
           END AS skipped
    FROM ranked
), roster AS (
    SELECT r.*, b.total, b.skipped FROM ranked r CROSS JOIN bounds b
    WHERE r.position > b.skipped AND r.position <= b.skipped + $7
)
SELECT r.id, r.name, r.weekly_hours, to_char(c.week, 'YYYY-MM-DD'),
       c.allocated, c.capacity, r.skipped + $7 < r.total,
       r.skipped / $7::integer + 1, (r.total + $7 - 1) / $7::integer
FROM roster r JOIN cells c ON c.id = r.id
ORDER BY r.position, c.week
