/*
# Add protected moderation directory

1. New function
- `get_moderation_users`: returns profile moderation fields only to an authenticated site admin.

2. Security
- The function checks the caller's `profiles.role` and `site_banned` state inside SECURITY DEFINER code.
- Anonymous users and regular members cannot execute it.
- The browser never receives moderation fields through the normal public profile query.
*/

CREATE OR REPLACE FUNCTION public.get_moderation_users()
RETURNS TABLE (
  id uuid,
  username text,
  display_name text,
  role text,
  site_banned boolean,
  ban_reason text,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT public.is_site_admin() THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  RETURN QUERY
  SELECT p.id, p.username, p.display_name, p.role, p.site_banned, p.ban_reason, p.created_at
  FROM public.profiles p
  ORDER BY p.created_at DESC;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_moderation_users() TO authenticated;
REVOKE EXECUTE ON FUNCTION public.get_moderation_users() FROM PUBLIC, anon;
