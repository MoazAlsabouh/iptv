export interface GlobalLanguage {
  code: string;
  name: string;
  nameEn: string;
  count?: number;
}

export interface GlobalChannel {
  id: string;
  name: string;
  logo: string;
  url: string;
  category: string;
}

export const globalChannelsCache = new Map<string, GlobalChannel[]>();

interface GlobalViewState {
  lastSelectedLang: string;
  lastSelectedCategory: string;
}

const globalViewState: GlobalViewState = {
  lastSelectedLang: 'eng',
  lastSelectedCategory: 'all',
};

export function getGlobalViewState(): GlobalViewState {
  return { ...globalViewState };
}

export function setGlobalViewState(partial: Partial<GlobalViewState>): void {
  if (partial.lastSelectedLang !== undefined) {
    globalViewState.lastSelectedLang = partial.lastSelectedLang;
  }
  if (partial.lastSelectedCategory !== undefined) {
    globalViewState.lastSelectedCategory = partial.lastSelectedCategory;
  }
}

export function removeBrokenGlobalChannel(langCode: string | undefined, brokenUrl: string): void {
  if (!langCode || !brokenUrl) return;
  const key = langCode.trim().toLowerCase();
  const list = globalChannelsCache.get(key);
  if (!list) return;
  globalChannelsCache.set(
    key,
    list.filter((ch) => ch.url !== brokenUrl)
  );
}

export function clearGlobalChannelsCache(langCode?: string): void {
  if (langCode) {
    globalChannelsCache.delete(langCode.trim().toLowerCase());
  } else {
    globalChannelsCache.clear();
  }
}
