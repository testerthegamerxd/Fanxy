/*
# Fanny accounts, shortcuts, chat, and moderation

1. New tables
- `profiles`: one public-facing profile per Supabase Auth account, with private role and site-ban fields protected from direct browser writes.
- `shortcuts`: personal custom shortcuts owned by the signed-in user.
- `servers`: chat spaces created by an authenticated owner.
- `server_members`: membership and server-level roles for each chat space.
- `messages`: chat messages owned by their author and scoped to a server.

2. Security model
- Sign-in is required for all application data.
- Row Level Security is enabled on every table.
- Profile role and site-ban columns cannot be changed directly by the browser.
- Server roles, kicks, and site bans are changed only through SECURITY DEFINER functions that verify the caller's current role.
- Site bans are account bans enforced by both the UI and database policies; no invasive hardware fingerprinting is stored.

3. Auth integration
- A trigger creates a profile for each new Supabase Auth user using validated username metadata.
- New users start as `member`.
- Global admin promotion is only available through the protected moderation function; no password or seeded account is stored in this migration.

4. Realtime
- `messages` is added to the Supabase Realtime publication for live chat updates.
*/

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text NOT NULL,
  display_name text NOT NULL,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'admin')),
  site_banned boolean NOT NULL DEFAULT false,
  ban_reason text,
  banned_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_lower_key
  ON public.profiles (lower(username));

CREATE TABLE IF NOT EXISTS public.shortcuts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 40),
  url text NOT NULL CHECK (char_length(url) BETWEEN 1 AND 2048),
  icon text NOT NULL DEFAULT 'globe' CHECK (char_length(icon) BETWEEN 1 AND 24),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS shortcuts_user_id_created_at_idx
  ON public.shortcuts (user_id, created_at);

CREATE TABLE IF NOT EXISTS public.servers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 60),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 240),
  is_public boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS servers_owner_id_created_at_idx
  ON public.servers (owner_id, created_at);

CREATE TABLE IF NOT EXISTS public.server_members (
  server_id uuid NOT NULL REFERENCES public.servers(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'member')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (server_id, user_id)
);

CREATE INDEX IF NOT EXISTS server_members_user_id_idx
  ON public.server_members (user_id);

CREATE TABLE IF NOT EXISTS public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  server_id uuid NOT NULL REFERENCES public.servers(id) ON DELETE CASCADE,
  author_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS messages_server_id_created_at_idx
  ON public.messages (server_id, created_at);

CREATE OR REPLACE FUNCTION public.create_profile_for_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  requested_username text;
  safe_username text;
BEGIN
  requested_username := lower(coalesce(new.raw_user_meta_data ->> 'username', ''));
  safe_username := regexp_replace(requested_username, '[^a-z0-9_]', '', 'g');
  IF char_length(safe_username) < 3 OR char_length(safe_username) > 32 THEN
    safe_username := 'user_' || substr(replace(new.id::text, '-', ''), 1, 12);
  END IF;

  INSERT INTO public.profiles (id, username, display_name)
  VALUES (
    new.id,
    safe_username,
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), safe_username)
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_fanny_profile ON auth.users;
CREATE TRIGGER on_auth_user_created_fanny_profile
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.create_profile_for_user();

CREATE OR REPLACE FUNCTION public.is_site_banned()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER SET search_path = public
AS $$
  SELECT coalesce((SELECT site_banned FROM public.profiles WHERE id = auth.uid()), false);
$$;

CREATE OR REPLACE FUNCTION public.is_site_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER SET search_path = public
AS $$
  SELECT coalesce((SELECT role = 'admin' AND NOT site_banned FROM public.profiles WHERE id = auth.uid()), false);
$$;

CREATE OR REPLACE FUNCTION public.get_my_account_status()
RETURNS TABLE (
  id uuid,
  username text,
  display_name text,
  role text,
  site_banned boolean,
  ban_reason text
)
LANGUAGE sql
STABLE
SECURITY DEFINER SET search_path = public
AS $$
  SELECT p.id, p.username, p.display_name, p.role, p.site_banned, p.ban_reason
  FROM public.profiles p
  WHERE p.id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.create_server(p_name text, p_description text DEFAULT '')
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  new_server_id uuid;
BEGIN
  IF auth.uid() IS NULL OR public.is_site_banned() THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  IF char_length(trim(p_name)) < 2 OR char_length(trim(p_name)) > 60 THEN
    RAISE EXCEPTION 'Invalid server name';
  END IF;
  IF char_length(coalesce(p_description, '')) > 240 THEN
    RAISE EXCEPTION 'Invalid server description';
  END IF;

  INSERT INTO public.servers (owner_id, name, description)
  VALUES (auth.uid(), trim(p_name), coalesce(trim(p_description), ''))
  RETURNING id INTO new_server_id;

  INSERT INTO public.server_members (server_id, user_id, role)
  VALUES (new_server_id, auth.uid(), 'owner');
  RETURN new_server_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.join_server(p_server_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.is_site_banned() THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.servers WHERE id = p_server_id AND is_public) THEN
    RAISE EXCEPTION 'Server not available';
  END IF;
  INSERT INTO public.server_members (server_id, user_id, role)
  VALUES (p_server_id, auth.uid(), 'member')
  ON CONFLICT (server_id, user_id) DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_server_member_role(p_server_id uuid, p_member_id uuid, p_role text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT public.is_site_admin() AND NOT EXISTS (
    SELECT 1 FROM public.server_members
    WHERE server_id = p_server_id AND user_id = auth.uid() AND role = 'owner'
  ) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF p_role NOT IN ('admin', 'member') THEN
    RAISE EXCEPTION 'Invalid member role';
  END IF;
  IF p_member_id = auth.uid() OR EXISTS (
    SELECT 1 FROM public.server_members
    WHERE server_id = p_server_id AND user_id = p_member_id AND role = 'owner'
  ) THEN
    RAISE EXCEPTION 'Cannot change owner role';
  END IF;

  UPDATE public.server_members
  SET role = p_role
  WHERE server_id = p_server_id AND user_id = p_member_id;
END;
$$;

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
  IF NOT public.is_site_admin() AND actor_role NOT IN ('owner', 'admin') THEN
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

CREATE OR REPLACE FUNCTION public.set_site_ban(p_user_id uuid, p_banned boolean, p_reason text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT public.is_site_admin() OR p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  UPDATE public.profiles
  SET site_banned = p_banned,
      ban_reason = CASE WHEN p_banned THEN nullif(trim(coalesce(p_reason, '')), '') ELSE NULL END,
      banned_at = CASE WHEN p_banned THEN now() ELSE NULL END
  WHERE id = p_user_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_site_role(p_user_id uuid, p_role text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT public.is_site_admin() OR p_role NOT IN ('member', 'admin') OR p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  UPDATE public.profiles SET role = p_role WHERE id = p_user_id;
END;
$$;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shortcuts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.servers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.server_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

GRANT SELECT (id, username, display_name, created_at) ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shortcuts TO authenticated;
GRANT SELECT, UPDATE, DELETE ON public.servers TO authenticated;
GRANT SELECT, DELETE ON public.server_members TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.messages TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_site_banned() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_site_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_account_status() TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_server(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.join_server(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_server_member_role(uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_server_member(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_site_ban(uuid, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_site_role(uuid, text) TO authenticated;

REVOKE INSERT (user_id) ON public.shortcuts FROM authenticated;
GRANT INSERT (title, url, icon) ON public.shortcuts TO authenticated;
REVOKE UPDATE (user_id) ON public.shortcuts FROM authenticated;
GRANT UPDATE (title, url, icon) ON public.shortcuts TO authenticated;
REVOKE INSERT ON public.messages FROM authenticated;
GRANT INSERT (server_id, body) ON public.messages TO authenticated;
REVOKE UPDATE ON public.messages FROM authenticated;
GRANT UPDATE (body) ON public.messages TO authenticated;
REVOKE UPDATE (role, site_banned, ban_reason, banned_at) ON public.profiles FROM authenticated;
REVOKE INSERT, UPDATE ON public.server_members FROM authenticated;
REVOKE INSERT ON public.servers FROM authenticated;

DROP POLICY IF EXISTS "active members can read profiles" ON public.profiles;
CREATE POLICY "active members can read profiles" ON public.profiles FOR SELECT TO authenticated
USING (NOT public.is_site_banned());
DROP POLICY IF EXISTS "users cannot insert profiles directly" ON public.profiles;
CREATE POLICY "users cannot insert profiles directly" ON public.profiles FOR INSERT TO authenticated
WITH CHECK (false);
DROP POLICY IF EXISTS "users can update own public profile" ON public.profiles;
CREATE POLICY "users can update own public profile" ON public.profiles FOR UPDATE TO authenticated
USING (id = auth.uid() AND NOT public.is_site_banned())
WITH CHECK (id = auth.uid() AND NOT public.is_site_banned());
DROP POLICY IF EXISTS "users cannot delete profiles" ON public.profiles;
CREATE POLICY "users cannot delete profiles" ON public.profiles FOR DELETE TO authenticated
USING (false);

DROP POLICY IF EXISTS "users read own shortcuts" ON public.shortcuts;
CREATE POLICY "users read own shortcuts" ON public.shortcuts FOR SELECT TO authenticated
USING (user_id = auth.uid() AND NOT public.is_site_banned());
DROP POLICY IF EXISTS "users insert own shortcuts" ON public.shortcuts;
CREATE POLICY "users insert own shortcuts" ON public.shortcuts FOR INSERT TO authenticated
WITH CHECK (user_id = auth.uid() AND NOT public.is_site_banned());
DROP POLICY IF EXISTS "users update own shortcuts" ON public.shortcuts;
CREATE POLICY "users update own shortcuts" ON public.shortcuts FOR UPDATE TO authenticated
USING (user_id = auth.uid() AND NOT public.is_site_banned())
WITH CHECK (user_id = auth.uid() AND NOT public.is_site_banned());
DROP POLICY IF EXISTS "users delete own shortcuts" ON public.shortcuts;
CREATE POLICY "users delete own shortcuts" ON public.shortcuts FOR DELETE TO authenticated
USING (user_id = auth.uid() AND NOT public.is_site_banned());

DROP POLICY IF EXISTS "active users read available servers" ON public.servers;
CREATE POLICY "active users read available servers" ON public.servers FOR SELECT TO authenticated
USING (NOT public.is_site_banned() AND (is_public OR owner_id = auth.uid() OR EXISTS (SELECT 1 FROM public.server_members sm WHERE sm.server_id = id AND sm.user_id = auth.uid())));
DROP POLICY IF EXISTS "servers cannot be inserted directly" ON public.servers;
CREATE POLICY "servers cannot be inserted directly" ON public.servers FOR INSERT TO authenticated
WITH CHECK (false);
DROP POLICY IF EXISTS "owners update servers" ON public.servers;
CREATE POLICY "owners update servers" ON public.servers FOR UPDATE TO authenticated
USING (owner_id = auth.uid() AND NOT public.is_site_banned())
WITH CHECK (owner_id = auth.uid() AND NOT public.is_site_banned());
DROP POLICY IF EXISTS "owners delete servers" ON public.servers;
CREATE POLICY "owners delete servers" ON public.servers FOR DELETE TO authenticated
USING (owner_id = auth.uid() AND NOT public.is_site_banned());

DROP POLICY IF EXISTS "members read server memberships" ON public.server_members;
CREATE POLICY "members read server memberships" ON public.server_members FOR SELECT TO authenticated
USING (NOT public.is_site_banned() AND EXISTS (SELECT 1 FROM public.server_members own WHERE own.server_id = server_id AND own.user_id = auth.uid()));
DROP POLICY IF EXISTS "memberships cannot be inserted directly" ON public.server_members;
CREATE POLICY "memberships cannot be inserted directly" ON public.server_members FOR INSERT TO authenticated
WITH CHECK (false);
DROP POLICY IF EXISTS "memberships cannot be updated directly" ON public.server_members;
CREATE POLICY "memberships cannot be updated directly" ON public.server_members FOR UPDATE TO authenticated
USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS "members can leave or moderators can remove" ON public.server_members;
CREATE POLICY "members can leave or moderators can remove" ON public.server_members FOR DELETE TO authenticated
USING (NOT public.is_site_banned() AND (user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.server_members actor WHERE actor.server_id = server_id AND actor.user_id = auth.uid() AND actor.role IN ('owner', 'admin'))));

DROP POLICY IF EXISTS "members read messages" ON public.messages;
CREATE POLICY "members read messages" ON public.messages FOR SELECT TO authenticated
USING (NOT public.is_site_banned() AND EXISTS (SELECT 1 FROM public.server_members sm WHERE sm.server_id = server_id AND sm.user_id = auth.uid()));
DROP POLICY IF EXISTS "members send messages" ON public.messages;
CREATE POLICY "members send messages" ON public.messages FOR INSERT TO authenticated
WITH CHECK (author_id = auth.uid() AND NOT public.is_site_banned() AND EXISTS (SELECT 1 FROM public.server_members sm WHERE sm.server_id = server_id AND sm.user_id = auth.uid()));
DROP POLICY IF EXISTS "authors update messages" ON public.messages;
CREATE POLICY "authors update messages" ON public.messages FOR UPDATE TO authenticated
USING (author_id = auth.uid() AND NOT public.is_site_banned())
WITH CHECK (author_id = auth.uid() AND NOT public.is_site_banned());
DROP POLICY IF EXISTS "authors or moderators delete messages" ON public.messages;
CREATE POLICY "authors or moderators delete messages" ON public.messages FOR DELETE TO authenticated
USING (NOT public.is_site_banned() AND (author_id = auth.uid() OR EXISTS (SELECT 1 FROM public.server_members sm WHERE sm.server_id = server_id AND sm.user_id = auth.uid() AND sm.role IN ('owner', 'admin'))));

REVOKE EXECUTE ON FUNCTION public.create_profile_for_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.is_site_banned() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_site_admin() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_my_account_status() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.create_server(text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.join_server(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.set_server_member_role(uuid, uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.remove_server_member(uuid, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.set_site_ban(uuid, boolean, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.set_site_role(uuid, text) FROM PUBLIC, anon;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END;
$$;
