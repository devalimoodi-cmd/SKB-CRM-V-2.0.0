-- Bulk unique-index query. Pass -D placement_min/-D placement_max/-D week_max.
\set placement_id random(:placement_min, :placement_max)
\set week_number random(1, :week_max)

SELECT id, week_number, weekly_weight, weekly_mortality
FROM weekly_management
WHERE chick_placement_id = :placement_id
  AND week_number = :week_number;
