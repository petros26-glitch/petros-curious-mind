-- Remove privileges that browser-facing roles do not need.
-- RLS does not protect tables from TRUNCATE, so keep these operations server-side.
revoke maintain, references, trigger, truncate
  on all tables in schema public
  from anon, authenticated;

-- Apply the same least-privilege rule to future public tables created by postgres.
alter default privileges for role postgres in schema public
  revoke maintain, references, trigger, truncate
  on tables from anon, authenticated;
