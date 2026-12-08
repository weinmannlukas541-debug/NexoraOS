-- NexoraOS 1.0v Supabase Schema & Hardened RPC Functions
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.nexora_meta (
  key text PRIMARY KEY,
  value text NOT NULL
);

CREATE TABLE IF NOT EXISTS public.nexora_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL,
  username_lower text UNIQUE NOT NULL,
  password_hash text NOT NULL,
  phone_number text UNIQUE NOT NULL,
  wallpaper text NOT NULL,
  theme_mode text NOT NULL DEFAULT 'light',
  is_setup_complete boolean NOT NULL DEFAULT false,
  created_at bigint NOT NULL
);

CREATE TABLE IF NOT EXISTS public.nexora_sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.nexora_users(id) ON DELETE CASCADE,
  is_admin boolean NOT NULL DEFAULT false,
  expires_at bigint NOT NULL,
  created_at bigint NOT NULL
);

CREATE TABLE IF NOT EXISTS public.nexora_store_apps (
  id text PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL,
  icon_data text NOT NULL,
  html_content text NOT NULL,
  created_at bigint NOT NULL
);

CREATE TABLE IF NOT EXISTS public.nexora_installed_apps (
  user_id uuid NOT NULL REFERENCES public.nexora_users(id) ON DELETE CASCADE,
  app_id text NOT NULL REFERENCES public.nexora_store_apps(id) ON DELETE CASCADE,
  installed_at bigint NOT NULL,
  PRIMARY KEY (user_id, app_id)
);

CREATE TABLE IF NOT EXISTS public.nexora_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL REFERENCES public.nexora_users(id) ON DELETE CASCADE,
  receiver_id uuid NOT NULL REFERENCES public.nexora_users(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('text', 'voice')),
  text_content text,
  audio_data text,
  duration_sec double precision,
  deleted_by_sender boolean NOT NULL DEFAULT false,
  deleted_by_receiver boolean NOT NULL DEFAULT false,
  created_at bigint NOT NULL,
  expires_at bigint NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_nexora_messages_expires ON public.nexora_messages(expires_at);
CREATE INDEX IF NOT EXISTS idx_nexora_messages_pair ON public.nexora_messages(sender_id, receiver_id, created_at);

-- Lock down direct table access via RLS (all access flows through validated RPCs)
ALTER TABLE public.nexora_meta ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nexora_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nexora_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nexora_store_apps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nexora_installed_apps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nexora_messages ENABLE ROW LEVEL SECURITY;

-- Seed 2 initial starter HTML apps once
INSERT INTO public.nexora_store_apps (id, name, description, icon_data, html_content, created_at)
VALUES
(
  'starter-calculator',
  'Taschenrechner',
  'Präziser Rechner im klaren System-Design für schnelle Berechnungen im Alltag.',
  'data:image/svg+xml;base64,' || encode(convert_to('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#27272a"/><stop offset="100%" stop-color="#09090b"/></linearGradient></defs><rect width="120" height="120" rx="28" fill="url(#g)"/><rect x="28" y="24" width="64" height="20" rx="6" fill="#52525b"/><circle cx="38" cy="60" r="8" fill="#a1a1aa"/><circle cx="60" cy="60" r="8" fill="#a1a1aa"/><circle cx="82" cy="60" r="8" fill="#f59e0b"/><circle cx="38" cy="84" r="8" fill="#a1a1aa"/><circle cx="60" cy="84" r="8" fill="#a1a1aa"/><circle cx="82" cy="84" r="8" fill="#f59e0b"/></svg>', 'UTF8'), 'base64'),
  '<!doctype html><html lang="de"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><style>*{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,sans-serif;user-select:none}body{margin:0;min-height:100vh;background:#0b0c10;color:#fff;display:flex;align-items:center;justify-content:center;padding:20px}.calc{width:100%;max-width:340px;background:#16181f;border-radius:32px;padding:20px}.disp{text-align:right;font-size:48px;font-weight:300;padding:18px 10px 14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}button{height:64px;border-radius:999px;border:0;font-size:22px;font-weight:500;cursor:pointer;background:#2c2f3a;color:#fff}.fn{background:#a5a8b3;color:#111}.op{background:#ff9f0a;color:#fff}.zero{grid-column:span 2;text-align:left;padding-left:26px}</style></head><body><div class="calc"><div id="d" class="disp">0</div><div class="grid"><button class="fn" onclick="ac()">AC</button><button class="fn" onclick="neg()">+/-</button><button class="fn" onclick="pct()">%</button><button class="op" onclick="op(''/'')">÷</button><button onclick="num(''7'')">7</button><button onclick="num(''8'')">8</button><button onclick="num(''9'')">9</button><button class="op" onclick="op(''*'')">×</button><button onclick="num(''4'')">4</button><button onclick="num(''5'')">5</button><button onclick="num(''6'')">6</button><button class="op" onclick="op(''-'')">−</button><button onclick="num(''1'')">1</button><button onclick="num(''2'')">2</button><button onclick="num(''3'')">3</button><button class="op" onclick="op(''+'')">+</button><button class="zero" onclick="num(''0'')">0</button><button onclick="dot()">,</button><button class="op" onclick="eq()">=</button></div></div><script>let cur=''0'',prev=null,opr=null,reset=false;const d=document.getElementById(''d'');const show=()=>d.textContent=cur.replace(''.'','','');function num(n){if(reset){cur=n;reset=false}else{cur=cur===''0''?n:cur+n}show()}function dot(){if(reset){cur=''0.'';reset=false}else if(!cur.includes(''.''))cur+=''.'';show()}function ac(){cur=''0'';prev=null;opr=null;reset=false;show()}function neg(){cur=String(parseFloat(cur)*-1);show()}function pct(){cur=String(parseFloat(cur)/100);show()}function op(o){if(opr&&!reset)eq();prev=parseFloat(cur);opr=o;reset=true}function eq(){if(opr===null||prev===null)return;const c=parseFloat(cur);let r=c;if(opr===''+'')r=prev+c;if(opr===''-'')r=prev-c;if(opr===''*'')r=prev*c;if(opr===''/'')r=c===0?0:prev/c;cur=String(Number(r.toFixed(8)));opr=null;prev=null;reset=true;show()}</script></body></html>',
  (extract(epoch from now()) * 1000)::bigint - 1000
),
(
  'starter-notes',
  'Notizblock',
  'Minimalistischer Schreibblock für Ideen, Checklisten und spontane Gedanken.',
  'data:image/svg+xml;base64,' || encode(convert_to('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fbbf24"/><stop offset="100%" stop-color="#f59e0b"/></linearGradient></defs><rect width="120" height="120" rx="28" fill="url(#g)"/><rect x="24" y="28" width="72" height="68" rx="14" fill="#ffffff"/><rect x="24" y="28" width="72" height="18" rx="8" fill="#fef3c7"/><line x1="36" y1="60" x2="84" y2="60" stroke="#d4d4d8" stroke-width="5" stroke-linecap="round"/><line x1="36" y1="76" x2="72" y2="76" stroke="#d4d4d8" stroke-width="5" stroke-linecap="round"/></svg>', 'UTF8'), 'base64'),
  '<!doctype html><html lang="de"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><style>*{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,sans-serif}body{margin:0;min-height:100vh;background:#fbfbfd;color:#1d1d1f;display:flex;flex-direction:column}header{padding:18px 22px;border-bottom:1px solid #e5e5ea;display:flex;align-items:center;justify-content:space-between;background:#fff}h1{margin:0;font-size:20px;font-weight:700}main{flex:1;padding:20px;max-width:720px;width:100%;margin:0 auto;display:flex;flex-direction:column;gap:12px}input{font-size:20px;font-weight:700;border:0;outline:0;background:transparent;color:#1d1d1f;padding:6px 0}textarea{flex:1;min-height:320px;border:0;outline:0;resize:none;background:transparent;font-size:16px;line-height:1.6;color:#333}</style></head><body><header><h1>Notizen</h1><span style="font-size:12px;color:#86868b">Sandbox</span></header><main><input placeholder="Titel..." value="Willkommen bei NexoraOS"/><textarea placeholder="Schreibe los...">Tippe direkt los, um schnelle Notizen zu verfassen.</textarea></main></body></html>',
  (extract(epoch from now()) * 1000)::bigint
)
ON CONFLICT (id) DO NOTHING;

-- Helper: Health check
CREATE OR REPLACE FUNCTION public.nexora_health()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
  SELECT true;
$$;

-- Helper: Format user JSON
CREATE OR REPLACE FUNCTION public._nexora_map_user(u public.nexora_users)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT jsonb_build_object(
    'id', u.id::text,
    'username', u.username,
    'phoneNumber', u.phone_number,
    'wallpaper', u.wallpaper,
    'themeMode', u.theme_mode,
    'isSetupComplete', u.is_setup_complete,
    'createdAt', u.created_at
  );
$$;

-- Helper: Resolve active session
CREATE OR REPLACE FUNCTION public._nexora_get_active_session(p_token_hash text, p_now bigint)
RETURNS TABLE(user_id uuid, is_admin boolean)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
  SELECT s.user_id, s.is_admin
  FROM public.nexora_sessions s
  WHERE s.token_hash = p_token_hash AND s.expires_at > p_now
  LIMIT 1;
$$;

-- Cleanup expired messages & sessions
CREATE OR REPLACE FUNCTION public.nexora_cleanup(p_now bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  DELETE FROM public.nexora_messages
  WHERE expires_at <= p_now OR (deleted_by_sender = true AND deleted_by_receiver = true);
  DELETE FROM public.nexora_sessions WHERE expires_at <= p_now;
END;
$$;

-- Register with username + password (no email, no password reset)
CREATE OR REPLACE FUNCTION public.nexora_register(
  p_username text,
  p_password text,
  p_token_hash text,
  p_default_wallpaper text,
  p_now bigint,
  p_session_ttl bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_clean text := trim(p_username);
  v_lower text := lower(trim(p_username));
  v_phone text;
  v_user public.nexora_users;
  i int;
BEGIN
  IF char_length(v_clean) < 2 OR char_length(v_clean) > 24 THEN
    RAISE EXCEPTION 'Benutzername muss zwischen 2 und 24 Zeichen lang sein.';
  END IF;
  IF char_length(p_password) < 4 OR char_length(p_password) > 128 THEN
    RAISE EXCEPTION 'Passwort muss mindestens 4 Zeichen lang sein.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.nexora_users WHERE username_lower = v_lower) THEN
    RAISE EXCEPTION 'Dieser Benutzername ist bereits vergeben.';
  END IF;

  FOR i IN 1..50 LOOP
    v_phone := '0' || (100000 + floor(random() * 900000)::int)::text;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.nexora_users WHERE phone_number = v_phone);
    v_phone := NULL;
  END LOOP;

  IF v_phone IS NULL THEN
    RAISE EXCEPTION 'Konnte keine eindeutige Nummer reservieren.';
  END IF;

  INSERT INTO public.nexora_users (
    username, username_lower, password_hash, phone_number, wallpaper, theme_mode, is_setup_complete, created_at
  ) VALUES (
    v_clean, v_lower, extensions.crypt(p_password, extensions.gen_salt('bf')), v_phone, p_default_wallpaper, 'light', false, p_now
  )
  RETURNING * INTO v_user;

  INSERT INTO public.nexora_sessions (token_hash, user_id, is_admin, expires_at, created_at)
  VALUES (p_token_hash, v_user.id, false, p_now + p_session_ttl, p_now);

  RETURN jsonb_build_object('user', public._nexora_map_user(v_user), 'isAdmin', false);
END;
$$;

-- Login with username + password
CREATE OR REPLACE FUNCTION public.nexora_login(
  p_username text,
  p_password text,
  p_token_hash text,
  p_now bigint,
  p_session_ttl bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_user public.nexora_users;
BEGIN
  SELECT * INTO v_user
  FROM public.nexora_users
  WHERE username_lower = lower(trim(p_username))
  LIMIT 1;

  IF v_user.id IS NULL OR v_user.password_hash <> extensions.crypt(p_password, v_user.password_hash) THEN
    RAISE EXCEPTION 'Benutzername oder Passwort ist falsch.';
  END IF;

  INSERT INTO public.nexora_sessions (token_hash, user_id, is_admin, expires_at, created_at)
  VALUES (p_token_hash, v_user.id, false, p_now + p_session_ttl, p_now);

  RETURN jsonb_build_object('user', public._nexora_map_user(v_user), 'isAdmin', false);
END;
$$;

-- Get session
CREATE OR REPLACE FUNCTION public.nexora_get_session(p_token_hash text, p_now bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_sess record;
  v_user public.nexora_users;
BEGIN
  SELECT s.user_id, s.is_admin INTO v_sess
  FROM public.nexora_sessions s
  WHERE s.token_hash = p_token_hash AND s.expires_at > p_now
  LIMIT 1;

  IF v_sess.user_id IS NULL THEN
    RETURN jsonb_build_object('user', NULL, 'isAdmin', false);
  END IF;

  SELECT * INTO v_user FROM public.nexora_users WHERE id = v_sess.user_id;
  IF v_user.id IS NULL THEN
    RETURN jsonb_build_object('user', NULL, 'isAdmin', false);
  END IF;

  RETURN jsonb_build_object('user', public._nexora_map_user(v_user), 'isAdmin', v_sess.is_admin);
END;
$$;

-- Logout
CREATE OR REPLACE FUNCTION public.nexora_logout(p_token_hash text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
  DELETE FROM public.nexora_sessions WHERE token_hash = p_token_hash;
$$;

-- Complete setup
CREATE OR REPLACE FUNCTION public.nexora_complete_setup(
  p_token_hash text,
  p_wallpaper text,
  p_theme_mode text,
  p_now bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid;
  v_user public.nexora_users;
BEGIN
  SELECT user_id INTO v_uid FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;

  UPDATE public.nexora_users
  SET wallpaper = p_wallpaper,
      theme_mode = CASE WHEN p_theme_mode = 'dark' THEN 'dark' ELSE 'light' END,
      is_setup_complete = true
  WHERE id = v_uid
  RETURNING * INTO v_user;

  RETURN jsonb_build_object('user', public._nexora_map_user(v_user));
END;
$$;

-- Update preferences
CREATE OR REPLACE FUNCTION public.nexora_update_preferences(
  p_token_hash text,
  p_wallpaper text,
  p_theme_mode text,
  p_now bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid;
  v_user public.nexora_users;
BEGIN
  SELECT user_id INTO v_uid FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;

  UPDATE public.nexora_users
  SET wallpaper = COALESCE(NULLIF(p_wallpaper, ''), wallpaper),
      theme_mode = CASE WHEN p_theme_mode IN ('light', 'dark') THEN p_theme_mode ELSE theme_mode END
  WHERE id = v_uid
  RETURNING * INTO v_user;

  RETURN jsonb_build_object('user', public._nexora_map_user(v_user));
END;
$$;

-- Reset account (deletes installed apps, chats, wallpaper; preserves account & 0-number; triggers setup)
CREATE OR REPLACE FUNCTION public.nexora_reset_account(
  p_token_hash text,
  p_default_wallpaper text,
  p_now bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid;
  v_user public.nexora_users;
BEGIN
  SELECT user_id INTO v_uid FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;

  DELETE FROM public.nexora_installed_apps WHERE user_id = v_uid;
  UPDATE public.nexora_messages SET deleted_by_sender = true WHERE sender_id = v_uid;
  UPDATE public.nexora_messages SET deleted_by_receiver = true WHERE receiver_id = v_uid;
  DELETE FROM public.nexora_messages WHERE deleted_by_sender = true AND deleted_by_receiver = true;

  UPDATE public.nexora_users
  SET wallpaper = p_default_wallpaper,
      theme_mode = 'light',
      is_setup_complete = false
  WHERE id = v_uid
  RETURNING * INTO v_user;

  RETURN jsonb_build_object('user', public._nexora_map_user(v_user));
END;
$$;

-- Admin login & logout
CREATE OR REPLACE FUNCTION public.nexora_admin_login(
  p_token_hash text,
  p_passcode text,
  p_now bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid;
  v_digest text;
BEGIN
  SELECT user_id INTO v_uid FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;

  v_digest := encode(extensions.digest('nexora_admin_salt_v1:' || trim(p_passcode), 'sha256'), 'hex');
  IF v_digest <> '31a79b5b05e4081313fd801afaba41db4cb32b6e3365ca2d2b6592c066cee89e' THEN
    RAISE EXCEPTION 'Falsches Admin-Passwort.';
  END IF;

  UPDATE public.nexora_sessions SET is_admin = true WHERE token_hash = p_token_hash;
  RETURN jsonb_build_object('isAdmin', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.nexora_admin_logout(p_token_hash text, p_now bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid;
BEGIN
  SELECT user_id INTO v_uid FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;

  UPDATE public.nexora_sessions SET is_admin = false WHERE token_hash = p_token_hash;
  RETURN jsonb_build_object('isAdmin', false);
END;
$$;

-- Admin create & delete store apps
CREATE OR REPLACE FUNCTION public.nexora_admin_create_app(
  p_token_hash text,
  p_id text,
  p_name text,
  p_description text,
  p_icon_data text,
  p_html_content text,
  p_now bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_sess record;
BEGIN
  SELECT user_id, is_admin INTO v_sess FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_sess.user_id IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;
  IF NOT v_sess.is_admin THEN RAISE EXCEPTION 'Admin-Berechtigung erforderlich.'; END IF;

  INSERT INTO public.nexora_store_apps (id, name, description, icon_data, html_content, created_at)
  VALUES (p_id, p_name, p_description, p_icon_data, p_html_content, p_now);

  RETURN jsonb_build_object(
    'app',
    jsonb_build_object(
      'id', p_id,
      'name', p_name,
      'description', p_description,
      'iconData', p_icon_data,
      'createdAt', p_now,
      'isInstalled', false
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.nexora_admin_delete_app(
  p_token_hash text,
  p_app_id text,
  p_now bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_sess record;
BEGIN
  SELECT user_id, is_admin INTO v_sess FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_sess.user_id IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;
  IF NOT v_sess.is_admin THEN RAISE EXCEPTION 'Admin-Berechtigung erforderlich.'; END IF;

  DELETE FROM public.nexora_store_apps WHERE id = p_app_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- Store & Installed Apps queries
CREATE OR REPLACE FUNCTION public.nexora_get_store_apps(p_token_hash text, p_now bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid;
  v_apps jsonb;
BEGIN
  SELECT user_id INTO v_uid FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'name', a.name,
        'description', a.description,
        'iconData', a.icon_data,
        'createdAt', a.created_at,
        'isInstalled', (i.user_id IS NOT NULL)
      ) ORDER BY a.created_at DESC
    ),
    '[]'::jsonb
  ) INTO v_apps
  FROM public.nexora_store_apps a
  LEFT JOIN public.nexora_installed_apps i ON i.app_id = a.id AND i.user_id = v_uid;

  RETURN jsonb_build_object('apps', v_apps);
END;
$$;

CREATE OR REPLACE FUNCTION public.nexora_get_installed_apps(p_token_hash text, p_now bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid;
  v_apps jsonb;
BEGIN
  SELECT user_id INTO v_uid FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'name', a.name,
        'description', a.description,
        'iconData', a.icon_data,
        'installedAt', i.installed_at
      ) ORDER BY i.installed_at ASC
    ),
    '[]'::jsonb
  ) INTO v_apps
  FROM public.nexora_installed_apps i
  JOIN public.nexora_store_apps a ON a.id = i.app_id
  WHERE i.user_id = v_uid;

  RETURN jsonb_build_object('apps', v_apps);
END;
$$;

CREATE OR REPLACE FUNCTION public.nexora_install_app(p_token_hash text, p_app_id text, p_now bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid;
BEGIN
  SELECT user_id INTO v_uid FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.nexora_store_apps WHERE id = p_app_id) THEN
    RAISE EXCEPTION 'App existiert nicht im Store.';
  END IF;

  INSERT INTO public.nexora_installed_apps (user_id, app_id, installed_at)
  VALUES (v_uid, p_app_id, p_now)
  ON CONFLICT (user_id, app_id) DO NOTHING;

  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.nexora_uninstall_app(p_token_hash text, p_app_id text, p_now bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid;
BEGIN
  SELECT user_id INTO v_uid FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;

  DELETE FROM public.nexora_installed_apps WHERE user_id = v_uid AND app_id = p_app_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.nexora_launch_app(p_token_hash text, p_app_id text, p_now bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_sess record;
  v_app public.nexora_store_apps;
BEGIN
  SELECT user_id, is_admin INTO v_sess FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_sess.user_id IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;

  IF NOT v_sess.is_admin AND NOT EXISTS (
    SELECT 1 FROM public.nexora_installed_apps WHERE user_id = v_sess.user_id AND app_id = p_app_id
  ) THEN
    RAISE EXCEPTION 'Diese App ist nicht installiert.';
  END IF;

  SELECT * INTO v_app FROM public.nexora_store_apps WHERE id = p_app_id;
  IF v_app.id IS NULL THEN RAISE EXCEPTION 'App nicht gefunden.'; END IF;

  RETURN jsonb_build_object('id', v_app.id, 'name', v_app.name, 'htmlContent', v_app.html_content);
END;
$$;

-- Phone Lookup & 24h Ephemeral Chat / Voice Messages
CREATE OR REPLACE FUNCTION public.nexora_lookup_phone(p_token_hash text, p_phone text, p_now bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid;
  v_clean text := regexp_replace(COALESCE(p_phone, ''), '[\s-]', '', 'g');
  v_partner public.nexora_users;
BEGIN
  SELECT user_id INTO v_uid FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;

  IF v_clean !~ '^0[0-9]{6}$' THEN
    RAISE EXCEPTION 'Bitte eine gültige 6-stellige Nummer mit Vorwahl 0 eingeben (z.B. 0482917).';
  END IF;

  SELECT * INTO v_partner FROM public.nexora_users WHERE phone_number = v_clean LIMIT 1;
  IF v_partner.id IS NULL THEN
    RAISE EXCEPTION 'Keine NexoraOS Nummer im System gefunden.';
  END IF;
  IF v_partner.id = v_uid THEN
    RAISE EXCEPTION 'Du kannst keinen Chat mit deiner eigenen Nummer starten.';
  END IF;

  RETURN jsonb_build_object(
    'partner',
    jsonb_build_object(
      'id', v_partner.id::text,
      'username', v_partner.username,
      'phoneNumber', v_partner.phone_number
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.nexora_get_threads(p_token_hash text, p_now bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid;
  v_threads jsonb;
BEGIN
  SELECT user_id INTO v_uid FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;

  PERFORM public.nexora_cleanup(p_now);

  WITH ranked AS (
    SELECT DISTINCT ON (CASE WHEN m.sender_id = v_uid THEN m.receiver_id ELSE m.sender_id END)
      u.id::text AS id,
      u.username,
      u.phone_number AS "phoneNumber",
      m.type AS "lastMessageType",
      CASE WHEN m.type = 'voice' THEN 'Sprachnachricht' ELSE left(COALESCE(m.text_content, ''), 80) END AS "lastMessagePreview",
      m.created_at AS "lastMessageAt",
      m.expires_at AS "expiresAt"
    FROM public.nexora_messages m
    JOIN public.nexora_users u ON u.id = CASE WHEN m.sender_id = v_uid THEN m.receiver_id ELSE m.sender_id END
    WHERE m.expires_at > p_now
      AND ((m.sender_id = v_uid AND m.deleted_by_sender = false)
        OR (m.receiver_id = v_uid AND m.deleted_by_receiver = false))
    ORDER BY (CASE WHEN m.sender_id = v_uid THEN m.receiver_id ELSE m.sender_id END), m.created_at DESC
  )
  SELECT COALESCE(jsonb_agg(to_jsonb(r) ORDER BY r."lastMessageAt" DESC), '[]'::jsonb)
  INTO v_threads
  FROM ranked r;

  RETURN jsonb_build_object('threads', v_threads);
END;
$$;

CREATE OR REPLACE FUNCTION public.nexora_get_thread(p_token_hash text, p_partner_id text, p_now bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid;
  v_pid uuid := p_partner_id::uuid;
  v_partner public.nexora_users;
  v_messages jsonb;
BEGIN
  SELECT user_id INTO v_uid FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;

  PERFORM public.nexora_cleanup(p_now);

  SELECT * INTO v_partner FROM public.nexora_users WHERE id = v_pid LIMIT 1;
  IF v_partner.id IS NULL THEN RAISE EXCEPTION 'Kontakt nicht gefunden.'; END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', m.id::text,
        'senderId', m.sender_id::text,
        'receiverId', m.receiver_id::text,
        'senderUsername', u.username,
        'senderPhone', u.phone_number,
        'type', m.type,
        'textContent', m.text_content,
        'audioData', m.audio_data,
        'durationSec', m.duration_sec,
        'createdAt', m.created_at,
        'expiresAt', m.expires_at
      ) ORDER BY m.created_at ASC
    ),
    '[]'::jsonb
  ) INTO v_messages
  FROM (
    SELECT * FROM public.nexora_messages m2
    WHERE m2.expires_at > p_now
      AND ((m2.sender_id = v_uid AND m2.receiver_id = v_pid AND m2.deleted_by_sender = false)
        OR (m2.sender_id = v_pid AND m2.receiver_id = v_uid AND m2.deleted_by_receiver = false))
    ORDER BY m2.created_at ASC
    LIMIT 200
  ) m
  JOIN public.nexora_users u ON u.id = m.sender_id;

  RETURN jsonb_build_object(
    'partner', jsonb_build_object(
      'id', v_partner.id::text,
      'username', v_partner.username,
      'phoneNumber', v_partner.phone_number
    ),
    'messages', v_messages
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.nexora_send_message(
  p_token_hash text,
  p_receiver_phone text,
  p_type text,
  p_text_content text,
  p_audio_data text,
  p_duration_sec double precision,
  p_now bigint,
  p_ttl bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid;
  v_sender public.nexora_users;
  v_receiver public.nexora_users;
  v_clean_phone text := regexp_replace(COALESCE(p_receiver_phone, ''), '[\s-]', '', 'g');
  v_msg public.nexora_messages;
BEGIN
  SELECT user_id INTO v_uid FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;

  SELECT * INTO v_sender FROM public.nexora_users WHERE id = v_uid;
  SELECT * INTO v_receiver FROM public.nexora_users WHERE phone_number = v_clean_phone LIMIT 1;

  IF v_receiver.id IS NULL THEN RAISE EXCEPTION 'Empfänger-Nummer existiert nicht im System.'; END IF;
  IF v_receiver.id = v_sender.id THEN RAISE EXCEPTION 'Nachrichten an die eigene Nummer sind nicht möglich.'; END IF;

  INSERT INTO public.nexora_messages (
    sender_id, receiver_id, type, text_content, audio_data, duration_sec, created_at, expires_at
  ) VALUES (
    v_sender.id,
    v_receiver.id,
    CASE WHEN p_type = 'voice' THEN 'voice' ELSE 'text' END,
    CASE WHEN p_type = 'text' THEN p_text_content ELSE NULL END,
    CASE WHEN p_type = 'voice' THEN p_audio_data ELSE NULL END,
    CASE WHEN p_type = 'voice' THEN p_duration_sec ELSE NULL END,
    p_now,
    p_now + p_ttl
  )
  RETURNING * INTO v_msg;

  RETURN jsonb_build_object(
    'message',
    jsonb_build_object(
      'id', v_msg.id::text,
      'senderId', v_msg.sender_id::text,
      'receiverId', v_msg.receiver_id::text,
      'senderUsername', v_sender.username,
      'senderPhone', v_sender.phone_number,
      'type', v_msg.type,
      'textContent', v_msg.text_content,
      'audioData', v_msg.audio_data,
      'durationSec', v_msg.duration_sec,
      'createdAt', v_msg.created_at,
      'expiresAt', v_msg.expires_at
    )
  );
END;
$$;
