-- Number bills from a sequence. Counting rows repeats a number after a bill is
-- deleted, and two simultaneous requests can count the same total.
-- The SQL seed scripts already draw from this sequence.
CREATE SEQUENCE IF NOT EXISTS "public"."bill_number_seq";

-- Let the seed scripts' TRUNCATE ... RESTART IDENTITY restart the numbering.
ALTER SEQUENCE "public"."bill_number_seq" OWNED BY "public"."Bill"."billNumber";

-- Continue after the highest number already issued.
SELECT setval('"public"."bill_number_seq"', issued.highest)
FROM (
  SELECT MAX(SUBSTRING("billNumber" FROM '^BILL-([0-9]{1,18})$')::bigint) AS highest
  FROM "public"."Bill"
) AS issued
WHERE issued.highest >= (SELECT last_value FROM "public"."bill_number_seq");
