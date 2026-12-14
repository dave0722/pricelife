-- PENDING (David t919u, Dec 3 2026: 6-month pace "B", approved for the code but NOT to be applied live yet).
-- New World district net-worth gates. Additive/idempotent: only updates world.districts.required; unlocks already earned stay.
update world.districts set required = v.required
from (values ('starter', 0::bigint), ('suburban', 1000000::bigint), ('downtown', 500000000::bigint), ('hills', 5000000000::bigint), ('island', 75000000000::bigint), ('elite', 1000000000000::bigint)) as v(id, required)
where world.districts.id = v.id and world.districts.required is distinct from v.required;
