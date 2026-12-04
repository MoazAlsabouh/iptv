export interface GlobalLanguage {
  code: string;
  name: string;
  nameEn: string;
}

export interface GlobalChannel {
  id: string;
  name: string;
  logo: string;
  url: string;
  category: string;
}

export const globalChannelsCache = new Map<string, GlobalChannel[]>();

export function clearGlobalChannelsCache(langCode?: string): void {
  if (langCode) {
    globalChannelsCache.delete(langCode.trim().toLowerCase());
  } else {
    globalChannelsCache.clear();
  }
}
