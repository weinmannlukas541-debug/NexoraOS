-- NexoraOS 1.0v Migration v2: Globale Admin-Uhr, Erweiterte Einstellungen & TikTok Mini-App
-- Führe diesen Code einmalig im Supabase SQL-Editor über "Run" aus.

-- 1. Benutzer-Einstellungen (Helligkeit, Akzentfarbe, 24h-Format, Flugmodus, Nicht stören, Töne usw.)
ALTER TABLE public.nexora_users
ADD COLUMN IF NOT EXISTS preferences jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 2. Globale System-Uhr für ALLE Geräte (Datum, Uhrzeit & Zeit-Geschwindigkeit durch Admin steuerbar)
CREATE TABLE IF NOT EXISTS public.nexora_system_clock (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  mode text NOT NULL DEFAULT 'realtime' CHECK (mode IN ('realtime', 'custom')),
  base_virtual_ms bigint NOT NULL,
  anchor_real_ms bigint NOT NULL,
  speed double precision NOT NULL DEFAULT 1.0,
  updated_at bigint NOT NULL
);

ALTER TABLE public.nexora_system_clock ENABLE ROW LEVEL SECURITY;

INSERT INTO public.nexora_system_clock (id, mode, base_virtual_ms, anchor_real_ms, speed, updated_at)
VALUES (
  1,
  'realtime',
  (extract(epoch from now()) * 1000)::bigint,
  (extract(epoch from now()) * 1000)::bigint,
  1.0,
  (extract(epoch from now()) * 1000)::bigint
)
ON CONFLICT (id) DO NOTHING;

-- 3. Benutzer-Mapping inklusive preferences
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
    'preferences', COALESCE(u.preferences, '{}'::jsonb)
  );
$$;

-- 4. Reset setzt auch die erweiterten Benutzereinstellungen zurück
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
      is_setup_complete = false,
      preferences = '{}'::jsonb
  WHERE id = v_uid
  RETURNING * INTO v_user;

  RETURN jsonb_build_object('user', public._nexora_map_user(v_user));
END;
$$;

-- 5. Erweiterte Benutzereinstellungen speichern
CREATE OR REPLACE FUNCTION public.nexora_update_user_settings(
  p_token_hash text,
  p_preferences jsonb,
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
  SET preferences = COALESCE(preferences, '{}'::jsonb) || COALESCE(p_preferences, '{}'::jsonb)
  WHERE id = v_uid
  RETURNING * INTO v_user;

  RETURN jsonb_build_object('user', public._nexora_map_user(v_user));
END;
$$;

-- 6. Globale System-Uhr für alle Geräte abrufen
CREATE OR REPLACE FUNCTION public.nexora_get_system_clock()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_clk public.nexora_system_clock;
  v_now bigint := (extract(epoch from now()) * 1000)::bigint;
BEGIN
  SELECT * INTO v_clk FROM public.nexora_system_clock WHERE id = 1 LIMIT 1;
  IF v_clk.id IS NULL THEN
    RETURN jsonb_build_object(
      'mode', 'realtime',
      'baseVirtualMs', v_now,
      'anchorRealMs', v_now,
      'speed', 1.0,
      'updatedAt', v_now
    );
  END IF;

  RETURN jsonb_build_object(
    'mode', v_clk.mode,
    'baseVirtualMs', v_clk.base_virtual_ms,
    'anchorRealMs', v_clk.anchor_real_ms,
    'speed', v_clk.speed,
    'updatedAt', v_clk.updated_at
  );
END;
$$;

-- 7. Globale System-Uhr durch Admin für ALLE Geräte setzen
CREATE OR REPLACE FUNCTION public.nexora_admin_set_system_clock(
  p_token_hash text,
  p_mode text,
  p_virtual_ms bigint,
  p_speed double precision,
  p_now bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_sess record;
  v_mode text := CASE WHEN p_mode = 'custom' THEN 'custom' ELSE 'realtime' END;
  v_speed double precision := GREATEST(0.0, LEAST(86400.0, COALESCE(p_speed, 1.0)));
  v_virtual bigint := CASE WHEN v_mode = 'realtime' THEN p_now ELSE COALESCE(p_virtual_ms, p_now) END;
  v_clk public.nexora_system_clock;
BEGIN
  SELECT user_id, is_admin INTO v_sess FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_sess.user_id IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;
  IF NOT v_sess.is_admin THEN RAISE EXCEPTION 'Admin-Berechtigung erforderlich.'; END IF;

  IF v_mode = 'realtime' THEN
    v_speed := 1.0;
  END IF;

  INSERT INTO public.nexora_system_clock (id, mode, base_virtual_ms, anchor_real_ms, speed, updated_at)
  VALUES (1, v_mode, v_virtual, p_now, v_speed, p_now)
  ON CONFLICT (id) DO UPDATE
  SET mode = EXCLUDED.mode,
      base_virtual_ms = EXCLUDED.base_virtual_ms,
      anchor_real_ms = EXCLUDED.anchor_real_ms,
      speed = EXCLUDED.speed,
      updated_at = EXCLUDED.updated_at
  RETURNING * INTO v_clk;

  RETURN jsonb_build_object(
    'mode', v_clk.mode,
    'baseVirtualMs', v_clk.base_virtual_ms,
    'anchorRealMs', v_clk.anchor_real_ms,
    'speed', v_clk.speed,
    'updatedAt', v_clk.updated_at
  );
END;
$$;

-- 8. TikTok Mini-App & Zeichen-Studio im App Store hinzufügen (ohne Weiterleitung!)
INSERT INTO public.nexora_store_apps (id, name, description, icon_data, html_content, created_at)
VALUES
(
  'starter-tiktok',
  'TikTok',
  'Kurze Clips, Musik-Beats, Likes & Kommentare direkt in der Mini-App ansehen – ohne Weiterleitung.',
  'data:image/svg+xml;base64,' || encode(convert_to('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" rx="28" fill="#09090b"/><path d="M68 26v47a16 16 0 1 1-14-15.9v11a5.5 5.5 0 1 0 3.5 5.1V26h10.5c2 10 9.5 17 19.5 18.2v10.6c-7.5-.4-14.2-3.2-19.5-7.8Z" fill="#25f4ee" transform="translate(-3,-2)"/><path d="M68 26v47a16 16 0 1 1-14-15.9v11a5.5 5.5 0 1 0 3.5 5.1V26h10.5c2 10 9.5 17 19.5 18.2v10.6c-7.5-.4-14.2-3.2-19.5-7.8Z" fill="#fe2c55" transform="translate(3,2)"/><path d="M68 26v47a16 16 0 1 1-14-15.9v11a5.5 5.5 0 1 0 3.5 5.1V26h10.5c2 10 9.5 17 19.5 18.2v10.6c-7.5-.4-14.2-3.2-19.5-7.8Z" fill="#ffffff"/></svg>', 'UTF8'), 'base64'),
  $tiktok$<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/>
<title>TikTok Mini</title>
<style>
*{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
html,body{height:100%;width:100%;background:#000;color:#fff;overflow:hidden;user-select:none}
.app{position:relative;height:100%;width:100%;display:flex;flex-direction:column;background:#000}
.topbar{position:absolute;top:0;left:0;right:0;z-index:20;display:flex;align-items:center;justify-content:center;gap:18px;padding:12px 14px;background:linear-gradient(180deg,rgba(0,0,0,.68),transparent)}
.tab{background:none;border:0;color:rgba(255,255,255,.65);font-size:14px;font-weight:600;cursor:pointer;padding:4px 2px;position:relative}
.tab.active{color:#fff}
.tab.active::after{content:"";position:absolute;left:20%;right:20%;bottom:-3px;height:2.5px;border-radius:2px;background:#fff}
.mute-btn{position:absolute;right:12px;top:10px;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.2);color:#fff;border-radius:999px;padding:5px 10px;font-size:11px;font-weight:600;cursor:pointer;backdrop-filter:blur(8px)}
.feed{flex:1;height:100%;overflow-y:scroll;scroll-snap-type:y mandatory;scrollbar-width:none}
.feed::-webkit-scrollbar{display:none}
.slide{position:relative;height:100%;width:100%;scroll-snap-align:start;scroll-snap-stop:always;overflow:hidden;background:#09090b}
canvas.bg{position:absolute;inset:0;width:100%;height:100%;display:block}
.vignette{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.22) 0%,transparent 28%,transparent 58%,rgba(0,0,0,.8) 100%);pointer-events:none}
.pause-badge{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%) scale(.9);width:64px;height:64px;border-radius:50%;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;opacity:0;pointer-events:none;transition:opacity .15s,transform .15s;font-size:24px}
.slide.paused .pause-badge{opacity:1;transform:translate(-50%,-50%) scale(1)}
.heart-pop{position:absolute;font-size:66px;pointer-events:none;animation:pop .7s ease-out forwards;filter:drop-shadow(0 6px 18px rgba(254,44,85,.5))}
@keyframes pop{0%{transform:translate(-50%,-50%) scale(.3) rotate(-12deg);opacity:1}60%{transform:translate(-50%,-75%) scale(1.15) rotate(6deg);opacity:1}100%{transform:translate(-50%,-115%) scale(1.3);opacity:0}}
.actions{position:absolute;right:10px;bottom:76px;z-index:15;display:flex;flex-direction:column;align-items:center;gap:14px}
.avatar-wrap{position:relative;margin-bottom:4px}
.avatar{width:44px;height:44px;border-radius:50%;border:2px solid #fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:15px}
.follow-badge{position:absolute;left:50%;bottom:-7px;transform:translateX(-50%);width:18px;height:18px;border-radius:50%;background:#fe2c55;color:#fff;border:0;font-size:13px;font-weight:700;display:flex;align-items:center;justify-content:center;cursor:pointer}
.follow-badge.done{background:#22c55e}
.act-btn{background:none;border:0;color:#fff;display:flex;flex-direction:column;align-items:center;gap:3px;cursor:pointer;font-size:11px;font-weight:600;text-shadow:0 1px 3px rgba(0,0,0,.7)}
.act-ico{width:38px;height:38px;border-radius:50%;background:rgba(255,255,255,.12);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;font-size:19px;transition:transform .15s}
.act-btn:active .act-ico{transform:scale(.88)}
.act-btn.liked .act-ico{color:#fe2c55}
.act-btn.saved .act-ico{color:#facc15}
.disc{width:38px;height:38px;border-radius:50%;background:radial-gradient(circle,#3f3f46 28%,#18181b 30%,#27272a 70%,#09090b 100%);border:2px solid rgba(255,255,255,.28);display:flex;align-items:center;justify-content:center;font-size:12px;animation:spin 4s linear infinite}
.slide.paused .disc{animation-play-state:paused}
@keyframes spin{to{transform:rotate(360deg)}}
.meta{position:absolute;left:12px;right:72px;bottom:70px;z-index:15;display:flex;flex-direction:column;gap:6px}
.author{font-size:14px;font-weight:700;display:flex;align-items:center;gap:6px}
.verified{background:#25f4ee;color:#000;border-radius:50%;width:14px;height:14px;font-size:9px;display:inline-flex;align-items:center;justify-content:center;font-weight:900}
.caption{font-size:13px;line-height:1.35;color:rgba(255,255,255,.94)}
.sound{font-size:11px;color:rgba(255,255,255,.8);display:flex;align-items:center;gap:6px}
.progress{position:absolute;left:0;right:0;bottom:54px;height:2.5px;background:rgba(255,255,255,.22);z-index:16}
.progress-fill{height:100%;width:0%;background:#fff}
.bottomnav{position:absolute;left:0;right:0;bottom:0;height:54px;z-index:20;background:rgba(9,9,11,.94);border-top:1px solid rgba(255,255,255,.1);display:flex;align-items:center;justify-content:space-around;padding:0 6px}
.nav-item{background:none;border:0;color:rgba(255,255,255,.65);font-size:10px;font-weight:600;display:flex;flex-direction:column;align-items:center;gap:2px;cursor:pointer;padding:4px 8px}
.nav-item.active{color:#fff}
.create-pill{width:42px;height:28px;border-radius:9px;background:#fff;color:#000;font-size:20px;font-weight:800;border:0;cursor:pointer;box-shadow:-3px 0 0 #25f4ee,3px 0 0 #fe2c55;display:flex;align-items:center;justify-content:center}
.drawer{position:absolute;left:0;right:0;bottom:0;max-height:72%;background:#18181b;border-top-left-radius:20px;border-top-right-radius:20px;z-index:40;display:none;flex-direction:column;box-shadow:0 -10px 30px rgba(0,0,0,.7)}
.drawer.open{display:flex}
.drawer-head{padding:12px 16px;border-bottom:1px solid rgba(255,255,255,.1);display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:700}
.drawer-body{flex:1;overflow-y:auto;padding:12px 16px;display:flex;flex-direction:column;gap:10px}
.comment{font-size:12px;line-height:1.4;background:rgba(255,255,255,.06);padding:8px 10px;border-radius:12px}
.comment b{color:#a1a1aa;display:block;font-size:11px;margin-bottom:2px}
.drawer-form{display:flex;gap:8px;padding:10px 12px;border-top:1px solid rgba(255,255,255,.1);background:#09090b}
.drawer-form input{flex:1;height:36px;border-radius:999px;border:1px solid rgba(255,255,255,.18);background:#18181b;color:#fff;padding:0 14px;font-size:12px;outline:none}
.drawer-form button{height:36px;padding:0 14px;border-radius:999px;border:0;background:#fe2c55;color:#fff;font-size:12px;font-weight:700;cursor:pointer}
.toast{position:absolute;top:56px;left:50%;transform:translateX(-50%);z-index:50;background:rgba(24,24,27,.95);border:1px solid rgba(255,255,255,.18);padding:7px 14px;border-radius:999px;font-size:11px;font-weight:600;opacity:0;pointer-events:none;transition:opacity .2s}
.toast.show{opacity:1}
.modal{position:absolute;inset:0;z-index:45;background:rgba(0,0,0,.82);backdrop-filter:blur(10px);display:none;align-items:center;justify-content:center;padding:18px}
.modal.open{display:flex}
.modal-card{width:100%;max-width:320px;background:#18181b;border:1px solid rgba(255,255,255,.15);border-radius:20px;padding:18px;display:flex;flex-direction:column;gap:12px}
.modal-card h3{font-size:16px;font-weight:700}
.modal-card input,.modal-card select{height:38px;border-radius:10px;border:1px solid rgba(255,255,255,.16);background:#09090b;color:#fff;padding:0 12px;font-size:13px}
.modal-actions{display:flex;gap:8px;justify-content:flex-end}
.btn-sec{height:36px;padding:0 12px;border-radius:10px;border:0;background:#27272a;color:#fff;font-size:12px;font-weight:600;cursor:pointer}
.btn-pri{height:36px;padding:0 14px;border-radius:10px;border:0;background:#fe2c55;color:#fff;font-size:12px;font-weight:700;cursor:pointer}
</style>
</head>
<body>
<div class="app">
  <div class="topbar">
    <button class="tab" id="tabFollowing">Folge ich</button>
    <button class="tab active" id="tabForYou">Für dich</button>
    <button class="mute-btn" id="muteBtn">Ton: Aus</button>
  </div>
  <div class="toast" id="toast"></div>
  <div class="feed" id="feed"></div>
  <div class="bottomnav">
    <button class="nav-item active" id="navHome"><span>Start</span></button>
    <button class="nav-item" id="navTrend"><span>Trends</span></button>
    <button class="create-pill" id="navCreate" title="Clip erstellen">+</button>
    <button class="nav-item" id="navSaved"><span>Gespeichert</span></button>
    <button class="nav-item" id="navProfile"><span>Profil</span></button>
  </div>

  <div class="drawer" id="drawer">
    <div class="drawer-head">
      <span id="drawerTitle">Kommentare</span>
      <button class="btn-sec" id="closeDrawer">Schließen</button>
    </div>
    <div class="drawer-body" id="drawerBody"></div>
    <form class="drawer-form" id="commentForm">
      <input id="commentInput" maxlength="140" placeholder="Kommentar hinzufügen..." required/>
      <button type="submit">Senden</button>
    </form>
  </div>

  <div class="modal" id="createModal">
    <form class="modal-card" id="createForm">
      <h3>Neuen Mini-Clip posten</h3>
      <input id="newCaption" maxlength="90" placeholder="Beschreibung / Hashtags..." required/>
      <select id="newTheme">
        <option value="neon">Neon Beat Visualizer</option>
        <option value="galaxy">Galaxy Warp</option>
        <option value="waves">Ocean Sunset Waves</option>
        <option value="matrix">Cyber Matrix Rain</option>
      </select>
      <div class="modal-actions">
        <button type="button" class="btn-sec" id="cancelCreate">Abbrechen</button>
        <button type="submit" class="btn-pri">Veröffentlichen</button>
      </div>
    </form>
  </div>
</div>

<script>
const clips = [
  {id:"c1",author:"@nexora.beats",verified:true,avatarBg:"linear-gradient(135deg,#ec4899,#8b5cf6)",caption:"Mitternachts-Synth auf NexoraOS 1.0v #music #neon #fyp",sound:"Originalton - Nexora Beats",likes:18420,comments:[{u:"@lara.m",t:"Klingt mega sauber!"},{u:"@tim_07",t:"Der Beat ballert"}],theme:"neon",bpm:118,followed:false,liked:false,saved:false},
  {id:"c2",author:"@astro.pixel",verified:true,avatarBg:"linear-gradient(135deg,#0ea5e9,#1d4ed8)",caption:"Warp-Sprung durch 10.000 Sterne in Echtzeit #galaxy #space",sound:"Deep Orbit Lo-Fi",likes:9310,comments:[{u:"@max",t:"So entspannend zum Zusehen"}],theme:"galaxy",bpm:92,followed:true,liked:false,saved:false},
  {id:"c3",author:"@summer.vibes",verified:false,avatarBg:"linear-gradient(135deg,#f59e0b,#ef4444)",caption:"Sonnenuntergang & Lo-Fi Wellen direkt im OS #chill #waves",sound:"Sunset Tape 84",likes:6412,comments:[{u:"@nina",t:"Perfekt für den Abend"}],theme:"waves",bpm:86,followed:false,liked:false,saved:false},
  {id:"c4",author:"@cyber.luca",verified:true,avatarBg:"linear-gradient(135deg,#10b981,#047857)",caption:"Digitaler Regen im Terminal Style #coding #cyber",sound:"Matrix Pulse 128",likes:14290,comments:[{u:"@dev_alex",t:"Clean gemacht!"}],theme:"matrix",bpm:126,followed:true,liked:false,saved:false},
  {id:"c5",author:"@retro.arcade",verified:false,avatarBg:"linear-gradient(135deg,#6366f1,#ec4899)",caption:"80s Laser Grid Fahrt ins Wochenende #synthwave #retro",sound:"Turbo Outrun Mix",likes:11050,comments:[{u:"@jonas",t:"Pure Nostalgie"}],theme:"grid",bpm:112,followed:false,liked:false,saved:false}
];

let filterMode="foryou";
let activeIndex=0;
let muted=true;
let audioCtx=null;
let beatTimer=null;
let openCommentsId=null;
const feed=document.getElementById("feed");
const toastEl=document.getElementById("toast");

function showToast(txt){
  toastEl.textContent=txt;
  toastEl.classList.add("show");
  clearTimeout(toastEl._t);
  toastEl._t=setTimeout(()=>toastEl.classList.remove("show"),1800);
}

function fmtCount(n){
  if(n>=1000)return (n/1000).toFixed(1).replace(".0","")+"K";
  return String(n);
}

function playBeep(freq,dur){
  if(muted)return;
  try{
    if(!audioCtx)audioCtx=new (window.AudioContext||window.webkitAudioContext)();
    const o=audioCtx.createOscillator();
    const g=audioCtx.createGain();
    o.type="triangle";
    o.frequency.value=freq;
    g.gain.setValueAtTime(0.06,audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001,audioCtx.currentTime+dur);
    o.connect(g);g.connect(audioCtx.destination);
    o.start();o.stop(audioCtx.currentTime+dur);
  }catch{}
}

function visibleClips(){
  if(filterMode==="following")return clips.filter(c=>c.followed);
  if(filterMode==="saved")return clips.filter(c=>c.saved);
  if(filterMode==="trends")return [...clips].sort((a,b)=>b.likes-a.likes);
  return clips;
}

function renderFeed(){
  const list=visibleClips();
  feed.innerHTML="";
  if(list.length===0){
    feed.innerHTML='<div style="height:100%;display:flex;align-items:center;justify-content:center;padding:30px;text-align:center;color:#a1a1aa;font-size:13px">Noch keine Clips in dieser Ansicht.</div>';
    return;
  }
  list.forEach((c,idx)=>{
    const slide=document.createElement("div");
    slide.className="slide";
    slide.dataset.idx=idx;
    slide.dataset.id=c.id;
    slide.innerHTML=`
      <canvas class="bg"></canvas>
      <div class="vignette"></div>
      <div class="pause-badge">▶</div>
      <div class="actions">
        <div class="avatar-wrap">
          <div class="avatar" style="background:${c.avatarBg}">${c.author.slice(1,3).toUpperCase()}</div>
          <button class="follow-badge ${c.followed?"done":""}">${c.followed?"✓":"+"}</button>
        </div>
        <button class="act-btn ${c.liked?"liked":""}" data-act="like">
          <div class="act-ico">♥</div><span>${fmtCount(c.likes)}</span>
        </button>
        <button class="act-btn" data-act="comment">
          <div class="act-ico">💬</div><span>${c.comments.length}</span>
        </button>
        <button class="act-btn ${c.saved?"saved":""}" data-act="save">
          <div class="act-ico">★</div><span>Merken</span>
        </button>
        <button class="act-btn" data-act="share">
          <div class="act-ico">↗</div><span>Teilen</span>
        </button>
        <div class="disc">♫</div>
      </div>
      <div class="meta">
        <div class="author">${c.author} ${c.verified?'<span class="verified">✓</span>':''}</div>
        <div class="caption">${c.caption}</div>
        <div class="sound">♫ ${c.sound}</div>
      </div>
      <div class="progress"><div class="progress-fill"></div></div>
    `;
    let lastTap=0;
    slide.addEventListener("click",(ev)=>{
      if(ev.target.closest("button"))return;
      const now=Date.now();
      if(now-lastTap<270){
        if(!c.liked){c.liked=true;c.likes++;renderFeedKeepScroll();}
        const h=document.createElement("div");
        h.className="heart-pop";h.textContent="♥";
        h.style.left=ev.clientX+"px";h.style.top=ev.clientY+"px";
        slide.appendChild(h);setTimeout(()=>h.remove(),720);
      }else{
        slide.classList.toggle("paused");
      }
      lastTap=now;
    });
    slide.querySelector(".follow-badge").onclick=()=>{
      c.followed=!c.followed;
      showToast(c.followed?`${c.author} gefolgt`:`Entfolgt`);
      renderFeedKeepScroll();
    };
    slide.querySelector('[data-act="like"]').onclick=()=>{
      c.liked=!c.liked;c.likes+=c.liked?1:-1;renderFeedKeepScroll();
    };
    slide.querySelector('[data-act="comment"]').onclick=()=>openDrawer(c.id);
    slide.querySelector('[data-act="save"]').onclick=()=>{
      c.saved=!c.saved;showToast(c.saved?"Gespeichert":"Entfernt");renderFeedKeepScroll();
    };
    slide.querySelector('[data-act="share"]').onclick=()=>showToast("Interner NexoraOS-Link kopiert");
    feed.appendChild(slide);
  });
}

function renderFeedKeepScroll(){
  const y=feed.scrollTop;
  renderFeed();
  feed.scrollTop=y;
}

function openDrawer(clipId){
  openCommentsId=clipId;
  const c=clips.find(x=>x.id===clipId);
  if(!c)return;
  document.getElementById("drawerTitle").textContent=`${c.comments.length} Kommentare`;
  const body=document.getElementById("drawerBody");
  body.innerHTML=c.comments.map(m=>`<div class="comment"><b>${m.u}</b>${m.t}</div>`).join("");
  document.getElementById("drawer").classList.add("open");
}

document.getElementById("closeDrawer").onclick=()=>document.getElementById("drawer").classList.remove("open");
document.getElementById("commentForm").onsubmit=(e)=>{
  e.preventDefault();
  const inp=document.getElementById("commentInput");
  const txt=inp.value.trim();
  if(!txt||!openCommentsId)return;
  const c=clips.find(x=>x.id===openCommentsId);
  if(c){c.comments.push({u:"@du",t:txt});inp.value="";openDrawer(c.id);renderFeedKeepScroll();}
};

document.getElementById("muteBtn").onclick=(e)=>{
  muted=!muted;
  e.target.textContent=muted?"Ton: Aus":"Ton: An";
  if(!muted)playBeep(440,0.12);
};

document.getElementById("tabFollowing").onclick=(e)=>{filterMode="following";setTab(e.target);renderFeed();};
document.getElementById("tabForYou").onclick=(e)=>{filterMode="foryou";setTab(e.target);renderFeed();};
function setTab(el){document.querySelectorAll(".tab").forEach(b=>b.classList.remove("active"));el.classList.add("active");}

document.getElementById("navHome").onclick=()=>{filterMode="foryou";setTab(document.getElementById("tabForYou"));renderFeed();};
document.getElementById("navTrend").onclick=()=>{filterMode="trends";renderFeed();};
document.getElementById("navSaved").onclick=()=>{filterMode="saved";renderFeed();};
document.getElementById("navProfile").onclick=()=>showToast("Lokal angemeldet in NexoraOS");
document.getElementById("navCreate").onclick=()=>document.getElementById("createModal").classList.add("open");
document.getElementById("cancelCreate").onclick=()=>document.getElementById("createModal").classList.remove("open");

document.getElementById("createForm").onsubmit=(e)=>{
  e.preventDefault();
  const cap=document.getElementById("newCaption").value.trim();
  const th=document.getElementById("newTheme").value;
  if(!cap)return;
  clips.unshift({id:"c"+Date.now(),author:"@du.creator",verified:true,avatarBg:"linear-gradient(135deg,#38bdf8,#6366f1)",caption:cap,sound:"Dein eigener Nexora Beat",likes:1,comments:[],theme:th,bpm:110,followed:true,liked:false,saved:false});
  document.getElementById("newCaption").value="";
  document.getElementById("createModal").classList.remove("open");
  filterMode="foryou";
  renderFeed();
  feed.scrollTop=0;
  showToast("Clip im Feed veröffentlicht!");
};

let t=0;
function loop(){
  t+=0.028;
  const slides=document.querySelectorAll(".slide");
  const list=visibleClips();
  slides.forEach((s,i)=>{
    const c=list[i];
    if(!c)return;
    const rect=s.getBoundingClientRect();
    if(Math.abs(rect.top)<window.innerHeight*0.5)activeIndex=i;
    if(s.classList.contains("paused"))return;
    const canvas=s.querySelector("canvas.bg");
    if(!canvas)return;
    if(canvas.width!==s.clientWidth||canvas.height!==s.clientHeight){
      canvas.width=s.clientWidth||320;canvas.height=s.clientHeight||560;
    }
    const ctx=canvas.getContext("2d");
    const w=canvas.width,h=canvas.height;
    const fill=s.querySelector(".progress-fill");
    if(fill)fill.style.width=(((t*12)%100))+"%";

    if(c.theme==="neon"){
      const g=ctx.createLinearGradient(0,0,w,h);
      g.addColorStop(0,"#1e1b4b");g.addColorStop(1,"#701a75");
      ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
      for(let k=0;k<18;k++){
        const bh=40+Math.abs(Math.sin(t*2.4+k*0.45))*160;
        ctx.fillStyle=k%2===0?"rgba(37,244,238,.75)":"rgba(254,44,85,.78)";
        ctx.fillRect((w/18)*k+3,h*0.52-bh/2,(w/18)-6,bh);
      }
    }else if(c.theme==="galaxy"){
      ctx.fillStyle="rgba(5,8,22,0.35)";ctx.fillRect(0,0,w,h);
      for(let k=0;k<48;k++){
        const ang=k*2.4+t*0.5;
        const r=((k*17+t*80)%220);
        const x=w/2+Math.cos(ang)*r;
        const y=h/2+Math.sin(ang)*r;
        ctx.fillStyle=k%3===0?"#38bdf8":"#f0abfc";
        ctx.beginPath();ctx.arc(x,y,1.5+(r/90),0,Math.PI*2);ctx.fill();
      }
    }else if(c.theme==="waves"){
      const g=ctx.createLinearGradient(0,0,0,h);
      g.addColorStop(0,"#fb923c");g.addColorStop(0.5,"#be185d");g.addColorStop(1,"#1e1b4b");
      ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
      ctx.fillStyle="rgba(255,255,255,.15)";
      ctx.beginPath();ctx.arc(w/2,h*0.36,54,0,Math.PI*2);ctx.fill();
      for(let layer=0;layer<3;layer++){
        ctx.beginPath();ctx.moveTo(0,h);
        for(let x=0;x<=w;x+=12){
          ctx.lineTo(x,h*0.56+layer*38+Math.sin(x*0.025+t*(1.4+layer*0.4))*18);
        }
        ctx.lineTo(w,h);ctx.fillStyle=`rgba(15,23,42,${0.25+layer*0.2})`;ctx.fill();
      }
    }else if(c.theme==="matrix"){
      ctx.fillStyle="rgba(2,12,8,0.28)";ctx.fillRect(0,0,w,h);
      ctx.fillStyle="#34d399";ctx.font="bold 15px monospace";
      for(let col=0;col<w/18;col++){
        const y=((col*53+t*140)%h);
        ctx.fillText(String.fromCharCode(48+((col+Math.floor(t*10))%42)),col*18,y);
      }
    }else{
      const g=ctx.createLinearGradient(0,0,0,h);
      g.addColorStop(0,"#09090b");g.addColorStop(0.5,"#3b0764");g.addColorStop(1,"#09090b");
      ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
      ctx.strokeStyle="rgba(236,72,153,.6)";ctx.lineWidth=1.5;
      for(let row=0;row<10;row++){
        const y=h*0.5+((row*26+t*60)%260);
        ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke();
      }
    }
  });
  requestAnimationFrame(loop);
}

setInterval(()=>{
  const list=visibleClips();
  const c=list[activeIndex];
  const slides=document.querySelectorAll(".slide");
  const cur=slides[activeIndex];
  if(c&&cur&&!cur.classList.contains("paused"))playBeep(220+((Math.floor(t*4)%4)*55),0.09);
},480);

renderFeed();
requestAnimationFrame(loop);
</script>
</body>
</html>$tiktok$,
  (extract(epoch from now()) * 1000)::bigint + 1000
),
(
  'starter-draw',
  'Zeichnen Studio',
  'Schnelle Skizzen & bunte Notizen mit Touch & Maus direkt auf der Leinwand zeichnen.',
  'data:image/svg+xml;base64,' || encode(convert_to('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#ec4899"/><stop offset="100%" stop-color="#8b5cf6"/></linearGradient></defs><rect width="120" height="120" rx="28" fill="url(#g)"/><path d="M32 82 L42 54 L76 22 L94 40 L60 74 Z" fill="#ffffff"/><path d="M28 90 L44 84 L34 74 Z" fill="#fde047"/></svg>', 'UTF8'), 'base64'),
  $draw$<!doctype html><html lang="de"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><style>*{box-sizing:border-box;font-family:-apple-system,sans-serif}body{margin:0;height:100vh;display:flex;flex-direction:column;background:#0f172a;color:#fff}header{padding:10px 14px;display:flex;align-items:center;gap:8px;background:#1e293b;border-bottom:1px solid #334155;flex-wrap:wrap}button{border:0;border-radius:10px;padding:7px 12px;font-size:12px;font-weight:600;cursor:pointer;background:#334155;color:#fff}.dot{width:24px;height:24px;border-radius:50%;border:2px solid #fff;padding:0}canvas{flex:1;width:100%;background:#fff;touch-action:none;cursor:crosshair}</style></head><body><header><button class="dot" style="background:#0f172a" onclick="col='#0f172a'"></button><button class="dot" style="background:#ef4444" onclick="col='#ef4444'"></button><button class="dot" style="background:#0ea5e9" onclick="col='#0ea5e9'"></button><button class="dot" style="background:#22c55e" onclick="col='#22c55e'"></button><button class="dot" style="background:#f59e0b" onclick="col='#f59e0b'"></button><button onclick="sz=sz===4?10:4">Stift</button><button onclick="ctx.clearRect(0,0,c.width,c.height)">Leeren</button></header><canvas id="c"></canvas><script>const c=document.getElementById('c'),ctx=c.getContext('2d');let col='#0f172a',sz=4,down=false;function fit(){c.width=c.clientWidth;c.height=c.clientHeight}fit();window.onresize=fit;function pos(e){const r=c.getBoundingClientRect(),p=e.touches?e.touches[0]:e;return{x:p.clientX-r.left,y:p.clientY-r.top}}function start(e){down=true;const p=pos(e);ctx.beginPath();ctx.moveTo(p.x,p.y)}function move(e){if(!down)return;e.preventDefault();const p=pos(e);ctx.lineWidth=sz;ctx.lineCap='round';ctx.strokeStyle=col;ctx.lineTo(p.x,p.y);ctx.stroke()}function end(){down=false}c.onmousedown=start;c.onmousemove=move;window.onmouseup=end;c.ontouchstart=start;c.ontouchmove=move;c.ontouchend=end;</script></body></html>$draw$,
  (extract(epoch from now()) * 1000)::bigint + 2000
)
ON CONFLICT (id) DO UPDATE
SET name = EXCLUDED.name,
    description = EXCLUDED.description,
    icon_data = EXCLUDED.icon_data,
    html_content = EXCLUDED.html_content;
