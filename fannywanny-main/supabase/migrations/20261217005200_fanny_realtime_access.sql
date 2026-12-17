CREATE OR REPLACE FUNCTION public.current_server_role(p_server_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER SET search_path = public
AS $$
  SELECT sm.role
  FROM public.server_members sm
  WHERE sm.server_id = p_server_id AND sm.user_id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.can_access_voice_room()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  channel_topic text;
  room_id uuid;
BEGIN
  IF public.is_site_banned() THEN
    RETURN false;
  END IF;
  channel_topic := realtime.topic();
  IF channel_topic !~ '^voice:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
    RETURN false;
  END IF;
  room_id := substring(channel_topic FROM 7)::uuid;
  RETURN public.current_server_role(room_id) IS NOT NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.current_server_role(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.can_access_voice_room() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_server_role(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_voice_room() TO authenticated;

CREATE OR REPLACE FUNCTION public.remove_server_member(p_server_id uuid, p_member_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  actor_role text;
BEGIN
  SELECT role INTO actor_role
  FROM public.server_members
  WHERE server_id = p_server_id AND user_id = auth.uid();
  IF NOT public.is_site_admin() AND (actor_role IS NULL OR actor_role NOT IN ('owner', 'admin')) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.server_members
    WHERE server_id = p_server_id AND user_id = p_member_id AND role = 'owner'
  ) THEN
    RAISE EXCEPTION 'Cannot remove owner';
  END IF;

  DELETE FROM public.server_members
  WHERE server_id = p_server_id AND user_id = p_member_id;
END;
$$;

DROP POLICY IF EXISTS "active users read available servers" ON public.servers;
CREATE POLICY "active users read available servers" ON public.servers FOR SELECT TO authenticated
USING (
  NOT public.is_site_banned()
  AND (is_public OR owner_id = auth.uid() OR public.current_server_role(id) IS NOT NULL)
);

DROP POLICY IF EXISTS "members read server memberships" ON public.server_members;
CREATE POLICY "members read server memberships" ON public.server_members FOR SELECT TO authenticated
USING (NOT public.is_site_banned() AND public.current_server_role(server_id) IS NOT NULL);

DROP POLICY IF EXISTS "members can leave or moderators can remove" ON public.server_members;
CREATE POLICY "members can leave or moderators can remove" ON public.server_members FOR DELETE TO authenticated
USING (
  NOT public.is_site_banned()
  AND (user_id = auth.uid() OR public.current_server_role(server_id) IN ('owner', 'admin'))
);

DROP POLICY IF EXISTS "members read messages" ON public.messages;
CREATE POLICY "members read messages" ON public.messages FOR SELECT TO authenticated
USING (
  NOT public.is_site_banned()
  AND public.current_server_role(server_id) IS NOT NULL
);

DROP POLICY IF EXISTS "members send messages" ON public.messages;
CREATE POLICY "members send messages" ON public.messages FOR INSERT TO authenticated
WITH CHECK (
  author_id = auth.uid()
  AND NOT public.is_site_banned()
  AND public.current_server_role(server_id) IS NOT NULL
);

DROP POLICY IF EXISTS "server members can receive voice signals" ON realtime.messages;
CREATE POLICY "server members can receive voice signals"
ON realtime.messages FOR SELECT TO authenticated
USING (public.can_access_voice_room());

DROP POLICY IF EXISTS "server members can send voice signals" ON realtime.messages;
CREATE POLICY "server members can send voice signals"
ON realtime.messages FOR INSERT TO authenticated
WITH CHECK (public.can_access_voice_room());
