-- NexoraOS V.2 Migration v3: Update-Status pro Account, Ungelesene Nachrichten & Live-Benachrichtigungen
-- Führe diesen Code einmalig im Supabase SQL-Editor über "Run" aus.

-- 1. OS-Version pro Account (Bestandsaccounts starten auf '1.0', neue Accounts direkt auf '2.0')
ALTER TABLE public.nexora_users
ADD COLUMN IF NOT EXISTS os_version text NOT NULL DEFAULT '1.0';

-- 2. Gelesen-Status für Nachrichten & Benachrichtigungs-Zähler
ALTER TABLE public.nexora_messages
ADD COLUMN IF NOT EXISTS is_read boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_nexora_messages_unread
ON public.nexora_messages(receiver_id, is_read)
WHERE is_read = false;

-- 3. Benutzer-Mapping inkl. osVersion & preferences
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
    'createdAt', u.created_at,
    'osVersion', COALESCE(u.os_version, '1.0'),
    'preferences', COALESCE(u.preferences, '{}'::jsonb)
  );
$$;

-- 4. Neu erstellte Accounts erhalten automatisch NexoraOS V.2 (müssen kein Update laden)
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
    username, username_lower, password_hash, phone_number, wallpaper, theme_mode, is_setup_complete, os_version, created_at
  ) VALUES (
    v_clean, v_lower, extensions.crypt(p_password, extensions.gen_salt('bf')), v_phone, p_default_wallpaper, 'light', false, '2.0', p_now
  )
  RETURNING * INTO v_user;

  INSERT INTO public.nexora_sessions (token_hash, user_id, is_admin, expires_at, created_at)
  VALUES (p_token_hash, v_user.id, false, p_now + p_session_ttl, p_now);

  RETURN jsonb_build_object('user', public._nexora_map_user(v_user), 'isAdmin', false);
END;
$$;

-- 5. Einmaliges V.2-Update für bestehende Accounts dauerhaft abschließen
CREATE OR REPLACE FUNCTION public.nexora_complete_v2_update(
  p_token_hash text,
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
  SET os_version = '2.0'
  WHERE id = v_uid
  RETURNING * INTO v_user;

  RETURN jsonb_build_object('user', public._nexora_map_user(v_user));
END;
$$;

-- 6. Chat-Liste inkl. Absender-ID & ungelesenen Nachrichten (Badge-Zahl)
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

  WITH visible_msgs AS (
    SELECT
      m.*,
      CASE WHEN m.sender_id = v_uid THEN m.receiver_id ELSE m.sender_id END AS partner_id
    FROM public.nexora_messages m
    WHERE m.expires_at > p_now
      AND ((m.sender_id = v_uid AND m.deleted_by_sender = false)
        OR (m.receiver_id = v_uid AND m.deleted_by_receiver = false))
  ),
  unread_counts AS (
    SELECT
      sender_id AS partner_id,
      COUNT(*)::int AS unread_count
    FROM visible_msgs
    WHERE receiver_id = v_uid AND is_read = false
    GROUP BY sender_id
  ),
  ranked AS (
    SELECT DISTINCT ON (vm.partner_id)
      u.id::text AS id,
      u.username,
      u.phone_number AS "phoneNumber",
      vm.sender_id::text AS "lastSenderId",
      vm.type AS "lastMessageType",
      CASE WHEN vm.type = 'voice' THEN 'Sprachnachricht' ELSE left(COALESCE(vm.text_content, ''), 80) END AS "lastMessagePreview",
      vm.created_at AS "lastMessageAt",
      vm.expires_at AS "expiresAt",
      COALESCE(uc.unread_count, 0) AS "unreadCount"
    FROM visible_msgs vm
    JOIN public.nexora_users u ON u.id = vm.partner_id
    LEFT JOIN unread_counts uc ON uc.partner_id = vm.partner_id
    ORDER BY vm.partner_id, vm.created_at DESC
  )
  SELECT COALESCE(jsonb_agg(to_jsonb(r) ORDER BY r."lastMessageAt" DESC), '[]'::jsonb)
  INTO v_threads
  FROM ranked r;

  RETURN jsonb_build_object('threads', v_threads);
END;
$$;

-- 7. Chat-Verlauf öffnen markiert eingehende Nachrichten als gelesen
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

  UPDATE public.nexora_messages
  SET is_read = true
  WHERE sender_id = v_pid
    AND receiver_id = v_uid
    AND is_read = false
    AND expires_at > p_now;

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

-- 8. Explizite RPC zum Markieren eines Chats als gelesen
CREATE OR REPLACE FUNCTION public.nexora_mark_thread_read(
  p_token_hash text,
  p_partner_id text,
  p_now bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid;
  v_pid uuid := p_partner_id::uuid;
BEGIN
  SELECT user_id INTO v_uid FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;

  UPDATE public.nexora_messages
  SET is_read = true
  WHERE sender_id = v_pid
    AND receiver_id = v_uid
    AND is_read = false;

  RETURN jsonb_build_object('ok', true);
END;
$$;
