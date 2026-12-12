export type AccentColorId = 'sky' | 'emerald' | 'violet' | 'amber' | 'rose';
export type FontScaleId = 'sm' | 'md' | 'lg';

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
  lastMessageType: 'text' | 'voice';
  lastMessagePreview: string;
  lastMessageAt: number;
  expiresAt: number;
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

export interface WallpaperOption {
  id: string;
  name: string;
  src: string;
  isDarkBackdrop: boolean;
}

export const BUILTIN_WALLPAPERS: WallpaperOption[] = [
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
