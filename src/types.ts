export interface NexoraUser {
  uid: string;
  username: string;
  phoneNumber: string;
  wallpaper: string;
  themeMode: 'light' | 'dark';
  isSetupComplete: boolean;
  clearedBeforeMs: number;
}

export interface StoreApp {
  id: string;
  name: string;
  description: string;
  iconData: string;
  htmlContent?: string;
  createdBy: string;
  isInstalled: boolean;
}

export interface InstalledApp {
  id: string;
  appId: string;
  name: string;
  description: string;
  iconData: string;
}

export interface ChatPartner {
  conversationId: string;
  uid: string;
  username: string;
  phoneNumber: string;
  lastMessageType: 'text' | 'voice';
  lastMessagePreview: string;
  lastMessageAtMs: number;
  expiresAtMs: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  receiverId: string;
  senderUsername: string;
  senderPhone: string;
  type: 'text' | 'voice';
  textContent: string;
  audioData: string;
  durationSec: number;
  createdAtMs: number;
  expiresAtMs: number;
}

export interface WallpaperOption {
  id: string;
  name: string;
  src: string;
  isDarkBackdrop: boolean;
}

export const DEFAULT_WALLPAPER = '/src/assets/images/wallpaper_aurora_blue_1796757571298.jpg';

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
