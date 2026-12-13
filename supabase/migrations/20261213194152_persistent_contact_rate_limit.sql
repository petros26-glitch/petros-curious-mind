
CREATE SCHEMA IF NOT EXISTS private;

CREATE TABLE IF NOT EXISTS private.contact_rate_limits (
  key_hash text PRIMARY KEY,
  window_started_at timestamptz NOT NULL,
  request_count integer NOT NULL CHECK (request_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS contact_rate_limits_updated_at_idx
  ON private.contact_rate_limits (updated_at);

ALTER TABLE private.contact_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.contact_rate_limits FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.consume_contact_rate_limit(
  p_key_hash text,
  p_window_seconds integer DEFAULT 600,
  p_max_requests integer DEFAULT 3
)
RETURNS TABLE (allowed boolean, retry_after_seconds integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, private
AS $function$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_window_start timestamptz;
  v_count integer;
BEGIN
  IF p_key_hash IS NULL OR p_key_hash !~ '^[0-9a-f]{64}$'
     OR p_window_seconds < 60 OR p_window_seconds > 3600
     OR p_max_requests < 1 OR p_max_requests > 20 THEN
    RAISE EXCEPTION 'Invalid contact rate-limit parameters';
  END IF;

  INSERT INTO private.contact_rate_limits AS limits
    (key_hash, window_started_at, request_count, updated_at)
  VALUES (p_key_hash, v_now, 1, v_now)
  ON CONFLICT (key_hash) DO UPDATE
    SET window_started_at = CASE
          WHEN limits.window_started_at <= v_now - make_interval(secs => p_window_seconds)
            THEN v_now
          ELSE limits.window_started_at
        END,
        request_count = CASE
          WHEN limits.window_started_at <= v_now - make_interval(secs => p_window_seconds)
            THEN 1
          ELSE LEAST(limits.request_count + 1, p_max_requests + 1)
        END,
        updated_at = v_now
  RETURNING window_started_at, request_count
    INTO v_window_start, v_count;

  IF random() < 0.01 THEN
    DELETE FROM private.contact_rate_limits
    WHERE updated_at < v_now - interval '1 day';
  END IF;

  RETURN QUERY
    SELECT
      (v_count <= p_max_requests),
      CASE
        WHEN v_count <= p_max_requests THEN 0
        ELSE GREATEST(
          1,
          CEIL(EXTRACT(EPOCH FROM (
            v_window_start + make_interval(secs => p_window_seconds) - v_now
          )))::integer
        )
      END;
END;
$function$;

REVOKE ALL ON FUNCTION public.consume_contact_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_contact_rate_limit(text, integer, integer) TO service_role;
