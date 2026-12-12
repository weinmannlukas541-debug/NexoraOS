export type AccentColorId = 'sky' | 'emerald' | 'violet' | 'amber' | 'rose';
export type FontScaleId = 'sm' | 'md' | 'lg';
export type IconStyleId = 'glass' | 'classic';

export interface UserPreferences {
  brightness: number; // 35..100
  accentColor: AccentColorId;
  fontScale: FontScaleId;
  use24Hour: boolean;
  showSeconds: boolean;
  soundEffects: boolean;
  doNotDisturb: boolean;
  airplaneMode: boolean;
  reduceMotion: boolean;
  // NexoraOS V.2 settings
  showWidgets: boolean;
  showDynamicIsland: boolean;
  messageNotifications: boolean;
  notificationSound: boolean;
  iconStyle: IconStyleId;
  batterySaver: boolean;
}

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  brightness: 100,
  accentColor: 'sky',
  fontScale: 'md',
  use24Hour: true,
  showSeconds: true,
  soundEffects: true,
  doNotDisturb: false,
  airplaneMode: false,
  reduceMotion: false,
  showWidgets: true,
  showDynamicIsland: true,
  messageNotifications: true,
  notificationSound: true,
  iconStyle: 'glass',
  batterySaver: false,
};

export interface SystemClockState {
  mode: 'realtime' | 'custom';
  baseVirtualMs: number;
  anchorRealMs: number;
  speed: number;
  updatedAt: number;
}

export interface NexoraUser {
  id: string;
  username: string;
  phoneNumber: string;
  wallpaper: string;
  themeMode: 'light' | 'dark';
  isSetupComplete: boolean;
  createdAt: number;
  osVersion?: string;
  preferences?: Partial<UserPreferences>;
}

export interface AuthState {
  user: NexoraUser | null;
  isAdmin: boolean;
}

export interface StoreApp {
  id: string;
  name: string;
  description: string;
  iconData: string;
  createdAt: number;
  isInstalled: boolean;
}

export interface InstalledApp {
  id: string;
  name: string;
  description: string;
  iconData: string;
  installedAt: number;
}

export interface ChatPartner {
  id: string;
  username: string;
  phoneNumber: string;
  lastSenderId?: string;
  lastMessageType: 'text' | 'voice';
  lastMessagePreview: string;
  lastMessageAt: number;
  expiresAt: number;
  unreadCount?: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  receiverId: string;
  senderUsername: string;
  senderPhone: string;
  type: 'text' | 'voice';
  textContent: string | null;
  audioData: string | null;
  durationSec: number | null;
  createdAt: number;
  expiresAt: number;
}

export interface MessageNotificationItem {
  id: string;
  partnerId: string;
  senderUsername: string;
  senderPhone: string;
  preview: string;
  type: 'text' | 'voice';
  createdAt: number;
}

export interface NowPlayingState {
  trackId: string;
  title: string;
  artist: string;
  isPlaying: boolean;
  accentHex: string;
}

export interface WallpaperOption {
  id: string;
  name: string;
  src: string;
  isDarkBackdrop: boolean;
}

export const BUILTIN_WALLPAPERS: WallpaperOption[] = [
  {
    id: 'v2-prism',
    name: 'V.2 Prisma Glas',
    src: '/src/assets/images/wallpaper_v2_prism_1797068789442.jpg',
    isDarkBackdrop: true,
  },
  {
    id: 'v2-horizon',
    name: 'V.2 Horizon Titan',
    src: '/src/assets/images/wallpaper_v2_horizon_1797068788883.jpg',
    isDarkBackdrop: true,
  },
  {
    id: 'aurora-blue',
    name: 'Aurora Saphir',
    src: '/src/assets/images/wallpaper_aurora_blue_1796757571298.jpg',
    isDarkBackdrop: true,
  },
  {
    id: 'titanium-dusk',
    name: 'Titan Dämmerung',
    src: '/src/assets/images/wallpaper_titanium_dusk_1796757572285.jpg',
    isDarkBackdrop: true,
  },
  {
    id: 'emerald-glass',
    name: 'Smaragd Glas',
    src: '/src/assets/images/wallpaper_emerald_glass_1796757572791.jpg',
    isDarkBackdrop: true,
  },
  {
    id: 'solar-amber',
    name: 'Solar Bernstein',
    src: '/src/assets/images/wallpaper_solar_amber_1796757573059.jpg',
    isDarkBackdrop: true,
  },
];

export const APP_STORE_BANNER = '/src/assets/images/appstore_featured_banner_1796757574077.jpg';
