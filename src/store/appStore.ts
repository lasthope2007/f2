import { create } from 'zustand';
import { defaultSettings } from '../lib/db';
import type { Settings } from '../lib/models';
import { repo } from '../data';

export interface Toast {
  id: number;
  message: string;
  type: 'success' | 'error' | 'info';
}

interface AppState {
  settings: Settings;
  settingsLoaded: boolean;
  version: number;
  toasts: Toast[];
  sidebarOpen: boolean;
  loadSettings: () => Promise<void>;
  applySettings: (patch: Partial<Settings>) => Promise<void>;
  bump: () => void;
  toast: (message: string, type?: Toast['type']) => void;
  dismissToast: (id: number) => void;
  setSidebarOpen: (open: boolean) => void;
  applyTheme: (theme?: 'light' | 'dark') => void;
}

let toastSeq = 1;

export const useAppStore = create<AppState>((set, get) => ({
  settings: defaultSettings(),
  settingsLoaded: false,
  version: 0,
  toasts: [],
  sidebarOpen: false,

  loadSettings: async () => {
    const settings = await repo.getSettings();
    set({ settings, settingsLoaded: true });
    get().applyTheme(settings.theme);
  },

  applySettings: async (patch) => {
    const next = await repo.saveSettings(patch);
    set({ settings: next, version: get().version + 1 });
    if (patch.theme) get().applyTheme(next.theme);
  },

  bump: () => set({ version: get().version + 1 }),

  toast: (message, type = 'success') => {
    const id = toastSeq++;
    set({ toasts: [...get().toasts, { id, message, type }] });
    window.setTimeout(() => get().dismissToast(id), type === 'error' ? 6000 : 3500);
  },

  dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),

  setSidebarOpen: (open) => set({ sidebarOpen: open }),

  applyTheme: (theme) => {
    const t = theme ?? get().settings.theme;
    const root = document.documentElement;
    if (t === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    root.style.colorScheme = t;
  }
}));
