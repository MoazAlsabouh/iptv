import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  FlatList,
  ActivityIndicator,
  StyleSheet,
  useWindowDimensions,
  Platform,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { ChannelLogo } from '../../components/ChannelLogo';
import { BACKEND_BASE_URL } from '../../context/AuthContext';
import {
  globalChannelsCache,
  GlobalLanguage,
  GlobalChannel,
  getGlobalViewState,
  setGlobalViewState,
} from '../../utils/globalChannelsCache';

const DEFAULT_LANGUAGES: GlobalLanguage[] = [
  { code: 'eng', name: 'الإنجليزية', nameEn: 'English' },
  { code: 'tur', name: 'التركية', nameEn: 'Turkish' },
  { code: 'fra', name: 'الفرنسية', nameEn: 'French' },
  { code: 'spa', name: 'الإسبانية', nameEn: 'Spanish' },
  { code: 'deu', name: 'الألمانية', nameEn: 'German' },
  { code: 'ita', name: 'الإيطالية', nameEn: 'Italian' },
  { code: 'rus', name: 'الروسية', nameEn: 'Russian' },
  { code: 'kor', name: 'الكورية', nameEn: 'Korean' },
  { code: 'jpn', name: 'اليابانية', nameEn: 'Japanese' },
  { code: 'hin', name: 'الهندية', nameEn: 'Hindi' },
  { code: 'por', name: 'البرتغالية', nameEn: 'Portuguese' },
  { code: 'fas', name: 'الفارسية', nameEn: 'Persian' },
];

const CATEGORY_DEFS: Array<{
  id: string;
  label: string;
  icon: keyof typeof MaterialIcons.glyphMap;
  keywords: string[];
}> = [
  { id: 'all', label: 'الكل', icon: 'live-tv', keywords: [] },
  { id: 'news', label: 'أخبار', icon: 'newspaper', keywords: ['news'] },
  { id: 'movies', label: 'أفلام', icon: 'movie', keywords: ['movie', 'movies', 'cinema', 'film'] },
  { id: 'sports', label: 'رياضة', icon: 'sports-soccer', keywords: ['sport', 'sports'] },
  { id: 'entertainment', label: 'ترفيه', icon: 'tv', keywords: ['entertainment', 'general', 'lifestyle'] },
  { id: 'kids', label: 'أطفال', icon: 'child-care', keywords: ['kids', 'children', 'animation', 'cartoon'] },
  { id: 'documentary', label: 'وثائقيات', icon: 'explore', keywords: ['documentary', 'science', 'nature', 'history'] },
  { id: 'music', label: 'موسيقى', icon: 'music-note', keywords: ['music'] },
];

interface CategoryItemWithCount {
  id: string;
  label: string;
  icon: keyof typeof MaterialIcons.glyphMap;
  count: number;
}

interface LanguageRowProps {
  item: GlobalLanguage;
  isSelected: boolean;
  onSelect: (lang: GlobalLanguage) => void;
}

const LanguageRowItem = React.memo<LanguageRowProps>(
  ({ item, isSelected, onSelect }) => (
    <Pressable
      focusable={true}
      accessible={true}
      onPress={() => onSelect(item)}
      style={({ focused }) => [
        styles.groupItemRow,
        isSelected && styles.groupItemRowSelected,
        focused && styles.focusHighlight,
      ]}
    >
      {({ focused }) => (
        <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, gap: 10 }}>
          <MaterialIcons
            name="language"
            size={20}
            color={focused || isSelected ? '#38bdf8' : '#94a3b8'}
          />
          <Text
            style={[
              styles.groupItemName,
              isSelected && styles.groupItemNameSelected,
              focused && styles.textFocused,
            ]}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {item.name}
          </Text>
          <View
            style={[
              styles.groupItemBadge,
              isSelected && { backgroundColor: 'rgba(56, 189, 248, 0.25)' },
              focused && { backgroundColor: '#38bdf8' },
            ]}
          >
            <Text
              style={[
                styles.groupItemBadgeText,
                focused && { color: '#070b14', fontWeight: '800' },
              ]}
            >
              {item.count !== undefined ? item.count : item.code.toUpperCase()}
            </Text>
          </View>
        </View>
      )}
    </Pressable>
  ),
  (prev, next) =>
    prev.item.code === next.item.code &&
    prev.item.count === next.item.count &&
    prev.isSelected === next.isSelected
);

interface CategoryRowProps {
  item: CategoryItemWithCount;
  isSelected: boolean;
  onSelect: (id: string) => void;
}

const CategoryRowItem = React.memo<CategoryRowProps>(
  ({ item, isSelected, onSelect }) => (
    <Pressable
      focusable={true}
      accessible={true}
      onPress={() => onSelect(item.id)}
      style={({ focused }) => [
        styles.groupItemRow,
        isSelected && styles.groupItemRowSelected,
        focused && styles.focusHighlight,
      ]}
    >
      {({ focused }) => (
        <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, gap: 10 }}>
          <MaterialIcons
            name={item.icon}
            size={19}
            color={focused || isSelected ? '#38bdf8' : '#94a3b8'}
          />
          <Text
            style={[
              styles.groupItemName,
              isSelected && styles.groupItemNameSelected,
              focused && styles.textFocused,
            ]}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {item.label}
          </Text>
          <View
            style={[
              styles.groupItemBadge,
              isSelected && { backgroundColor: 'rgba(56, 189, 248, 0.25)' },
              focused && { backgroundColor: '#38bdf8' },
            ]}
          >
            <Text
              style={[
                styles.groupItemBadgeText,
                focused && { color: '#070b14', fontWeight: '800' },
              ]}
            >
              {item.count}
            </Text>
          </View>
        </View>
      )}
    </Pressable>
  ),
  (prev, next) =>
    prev.item.id === next.item.id &&
    prev.item.count === next.item.count &&
    prev.isSelected === next.isSelected
);

interface GlobalChannelRowProps {
  item: GlobalChannel;
  index: number;
  onSelect: (channel: GlobalChannel) => void;
}

const GlobalChannelRowItem = React.memo<GlobalChannelRowProps>(
  ({ item, index, onSelect }) => {
    const channelNum = String(index + 1).padStart(3, '0');
    return (
      <Pressable
        focusable={true}
        accessible={true}
        onPress={() => onSelect(item)}
        style={({ focused }) => [
          styles.channelRow,
          focused && styles.focusHighlight,
        ]}
      >
        {({ focused }) => (
          <View style={styles.channelRowContent}>
            <Text style={[styles.channelNumber, focused && styles.textFocused]}>
              {channelNum}
            </Text>
            <View style={styles.logoContainer}>
              <ChannelLogo
                uri={item.logo}
                name={item.name}
                size={38}
                focused={focused}
                style={styles.channelLogo}
              />
            </View>
            <View style={{ flex: 1, paddingHorizontal: 6 }}>
              <Text
                style={[styles.channelName, focused && styles.textFocused]}
                numberOfLines={1}
              >
                {item.name}
              </Text>
              {item.category ? (
                <Text style={styles.channelCategorySmall} numberOfLines={1}>
                  {item.category}
                </Text>
              ) : null}
            </View>
            <MaterialIcons
              name="play-arrow"
              size={20}
              color={focused ? '#38bdf8' : '#64748b'}
            />
          </View>
        )}
      </Pressable>
    );
  },
  (prev, next) => prev.item.id === next.item.id && prev.index === next.index
);

export default function GlobalChannelsScreen(): React.JSX.Element {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const [hasMounted, setHasMounted] = useState(false);
  useEffect(() => {
    setHasMounted(true);
  }, []);
  const isWide = hasMounted ? width >= 900 : false;

  const initialView = useMemo(() => getGlobalViewState(), []);

  const [languages, setLanguages] = useState<GlobalLanguage[]>(DEFAULT_LANGUAGES);
  const [langSearchQuery, setLangSearchQuery] = useState<string>('');
  const [selectedLangCode, setSelectedLangCode] = useState<string>(initialView.lastSelectedLang);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(initialView.lastSelectedCategory);
  const [channels, setChannels] = useState<GlobalChannel[]>(
    () => globalChannelsCache.get(initialView.lastSelectedLang) || []
  );
  const [isLoading, setIsLoading] = useState<boolean>(
    !globalChannelsCache.has(initialView.lastSelectedLang)
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [mobileTab, setMobileTab] = useState<'languages' | 'categories' | 'channels'>('channels');

  const channelsListRef = useRef<FlatList<GlobalChannel>>(null);

  const selectedLang = useMemo(
    () =>
      languages.find((l) => l.code === selectedLangCode) ||
      DEFAULT_LANGUAGES.find((l) => l.code === selectedLangCode) ||
      languages[0] ||
      DEFAULT_LANGUAGES[0],
    [languages, selectedLangCode]
  );

  // تحديث القائمة فوراً من الكاش عند العودة من شاشة المشغّل (لإزالة القنوات المعطّلة فوراً)
  useFocusEffect(
    useCallback(() => {
      const cached = globalChannelsCache.get(selectedLangCode);
      if (cached) {
        setChannels([...cached]);
      }
    }, [selectedLangCode])
  );

  // جلب قائمة اللغات المتاحة ديناميكياً من الخادم (التي تحتوي على قنوات فعلياً فقط)
  useEffect(() => {
    let active = true;
    fetch(`${BACKEND_BASE_URL}/api/global-channels/languages`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && Array.isArray(data?.languages) && data.languages.length > 0) {
          setLanguages(data.languages);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // جلب قنوات اللغة المختارة مع استخدام كاش الذاكرة
  useEffect(() => {
    const code = selectedLangCode;
    if (globalChannelsCache.has(code)) {
      setChannels(globalChannelsCache.get(code) || []);
      setIsLoading(false);
      setErrorMsg(null);
      return;
    }

    let active = true;
    setIsLoading(true);
    setErrorMsg(null);

    fetch(`${BACKEND_BASE_URL}/api/global-channels?lang=${encodeURIComponent(code)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        const list: GlobalChannel[] = Array.isArray(data?.channels) ? data.channels : [];
        globalChannelsCache.set(code, list);
        setChannels(list);
        setIsLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(err?.message || 'تعذر تحميل القنوات');
        setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedLangCode]);

  const filteredLanguages = useMemo(() => {
    const q = langSearchQuery.trim().toLowerCase();
    if (!q) return languages;
    return languages.filter(
      (l) =>
        (l.name || '').toLowerCase().includes(q) ||
        (l.nameEn || '').toLowerCase().includes(q) ||
        (l.code || '').toLowerCase().includes(q)
    );
  }, [languages, langSearchQuery]);

  // حساب التصنيفات المتاحة داخل اللغة المختارة وإخفاء الفارغة
  const availableCategories = useMemo<CategoryItemWithCount[]>(() => {
    const result: CategoryItemWithCount[] = [];
    for (const def of CATEGORY_DEFS) {
      if (def.id === 'all') {
        result.push({ id: def.id, label: def.label, icon: def.icon, count: channels.length });
      } else {
        const count = channels.filter((ch) => {
          const catLower = (ch.category || '').toLowerCase();
          return def.keywords.some((kw) => catLower.includes(kw));
        }).length;
        if (count > 0) {
          result.push({ id: def.id, label: def.label, icon: def.icon, count });
        }
      }
    }
    return result;
  }, [channels]);

  const selectedCategoryObj = useMemo(
    () =>
      availableCategories.find((c) => c.id === selectedCategoryId) ||
      availableCategories[0] || { id: 'all', label: 'الكل', icon: 'live-tv', count: channels.length },
    [availableCategories, selectedCategoryId, channels.length]
  );

  const filteredChannels = useMemo(() => {
    let list = channels;
    if (selectedCategoryId !== 'all') {
      const def = CATEGORY_DEFS.find((c) => c.id === selectedCategoryId);
      if (def && def.keywords.length > 0) {
        list = list.filter((ch) => {
          const catLower = (ch.category || '').toLowerCase();
          return def.keywords.some((kw) => catLower.includes(kw));
        });
      }
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((ch) => (ch.name || '').toLowerCase().includes(q));
  }, [channels, selectedCategoryId, searchQuery]);

  const handleSelectLanguage = useCallback(
    (lang: GlobalLanguage) => {
      setSelectedLangCode(lang.code);
      setSelectedCategoryId('all');
      setGlobalViewState({ lastSelectedLang: lang.code, lastSelectedCategory: 'all' });
      setSearchQuery('');
      if (!isWide) setMobileTab('categories');
    },
    [isWide]
  );

  const handleSelectCategory = useCallback(
    (catId: string) => {
      setSelectedCategoryId(catId);
      setGlobalViewState({ lastSelectedCategory: catId });
      if (!isWide) setMobileTab('channels');
    },
    [isWide]
  );

  const handleOpenChannel = useCallback(
    (channel: GlobalChannel) => {
      setGlobalViewState({
        lastSelectedLang: selectedLang.code,
        lastSelectedCategory: selectedCategoryId,
      });
      router.push({
        pathname: '/play/[id]',
        params: {
          id: channel.id,
          url: encodeURIComponent(channel.url),
          title: encodeURIComponent(channel.name),
          logo: encodeURIComponent(channel.logo || ''),
          type: 'channel',
          category: encodeURIComponent(selectedLang.name),
          isGlobal: '1',
          langCode: selectedLang.code,
        },
      });
    },
    [router, selectedLang.name, selectedLang.code, selectedCategoryId]
  );

  const renderLanguageItem = useCallback(
    ({ item }: { item: GlobalLanguage }) => (
      <LanguageRowItem
        item={item}
        isSelected={selectedLang.code === item.code}
        onSelect={handleSelectLanguage}
      />
    ),
    [selectedLang.code, handleSelectLanguage]
  );

  const renderCategoryItem = useCallback(
    ({ item }: { item: CategoryItemWithCount }) => (
      <CategoryRowItem
        item={item}
        isSelected={selectedCategoryId === item.id}
        onSelect={handleSelectCategory}
      />
    ),
    [selectedCategoryId, handleSelectCategory]
  );

  const renderChannelItem = useCallback(
    ({ item, index }: { item: GlobalChannel; index: number }) => (
      <GlobalChannelRowItem item={item} index={index} onSelect={handleOpenChannel} />
    ),
    [handleOpenChannel]
  );

  return (
    <View style={styles.mainContainer}>
      {!isWide && (
        <View style={styles.mobileTabBar}>
          <Pressable
            style={[styles.mobileTabBtn, mobileTab === 'languages' && styles.mobileTabBtnActive]}
            onPress={() => setMobileTab('languages')}
          >
            <MaterialIcons
              name="public"
              size={18}
              color={mobileTab === 'languages' ? '#38bdf8' : '#94a3b8'}
            />
            <Text
              style={[
                styles.mobileTabBtnText,
                mobileTab === 'languages' && styles.mobileTabBtnTextActive,
              ]}
            >
              اللغات ({filteredLanguages.length})
            </Text>
          </Pressable>
          <Pressable
            style={[styles.mobileTabBtn, mobileTab === 'categories' && styles.mobileTabBtnActive]}
            onPress={() => setMobileTab('categories')}
          >
            <MaterialIcons
              name="category"
              size={18}
              color={mobileTab === 'categories' ? '#38bdf8' : '#94a3b8'}
            />
            <Text
              style={[
                styles.mobileTabBtnText,
                mobileTab === 'categories' && styles.mobileTabBtnTextActive,
              ]}
            >
              التصنيفات ({availableCategories.length})
            </Text>
          </Pressable>
          <Pressable
            style={[styles.mobileTabBtn, mobileTab === 'channels' && styles.mobileTabBtnActive]}
            onPress={() => setMobileTab('channels')}
          >
            <MaterialIcons
              name="live-tv"
              size={18}
              color={mobileTab === 'channels' ? '#38bdf8' : '#94a3b8'}
            />
            <Text
              style={[
                styles.mobileTabBtnText,
                mobileTab === 'channels' && styles.mobileTabBtnTextActive,
              ]}
            >
              القنوات ({filteredChannels.length})
            </Text>
          </Pressable>
        </View>
      )}

      <View style={styles.columnsWrapper}>
        {/* العمود الأول (يمين): اللغات (~22%) */}
        {(isWide || mobileTab === 'languages') && (
          <View style={[styles.languagesColumn, !isWide && styles.mobileColumnFull]}>
            <View style={styles.columnHeader}>
              <Text style={styles.columnHeaderTitle}>القنوات العالمية</Text>
              <Text style={styles.columnHeaderSub}>اللغات المتاحة ({filteredLanguages.length})</Text>
              <View style={styles.searchBar}>
                <MaterialIcons name="search" size={16} color="#94a3b8" />
                <TextInput
                  style={styles.searchInput}
                  placeholder="ابحث عن لغة..."
                  placeholderTextColor="#64748b"
                  value={langSearchQuery}
                  onChangeText={setLangSearchQuery}
                />
                {langSearchQuery.length > 0 && (
                  <Pressable onPress={() => setLangSearchQuery('')}>
                    <MaterialIcons name="close" size={16} color="#94a3b8" />
                  </Pressable>
                )}
              </View>
            </View>
            <FlatList<GlobalLanguage>
              data={filteredLanguages}
              keyExtractor={(item) => item.code}
              renderItem={renderLanguageItem}
              showsVerticalScrollIndicator={false}
              initialNumToRender={12}
              maxToRenderPerBatch={8}
              windowSize={3}
              removeClippedSubviews={Platform.OS === 'android'}
            />
          </View>
        )}

        {/* العمود الثاني (وسط): التصنيفات (~20%) */}
        {(isWide || mobileTab === 'categories') && (
          <View style={[styles.categoriesColumn, !isWide && styles.mobileColumnFull]}>
            <View style={styles.columnHeader}>
              <Text style={styles.columnHeaderTitle}>التصنيفات</Text>
              <Text style={styles.columnHeaderSub} numberOfLines={1}>
                {selectedLang.name} ({availableCategories.length})
              </Text>
            </View>
            <FlatList<CategoryItemWithCount>
              data={availableCategories}
              keyExtractor={(item) => item.id}
              renderItem={renderCategoryItem}
              showsVerticalScrollIndicator={false}
              initialNumToRender={10}
              maxToRenderPerBatch={6}
              windowSize={3}
              removeClippedSubviews={Platform.OS === 'android'}
            />
          </View>
        )}

        {/* العمود الثالث (يسار): القنوات (flex: 1) */}
        {(isWide || mobileTab === 'channels') && (
          <View style={[styles.channelsColumn, !isWide && styles.mobileColumnFull]}>
            <View style={styles.channelsHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.columnHeaderTitle} numberOfLines={1}>
                  {selectedLang.name} — {selectedCategoryObj.label} ({filteredChannels.length})
                </Text>
                <Text style={styles.columnHeaderSub}>اضغط على أي قناة لبدء المشاهدة</Text>
              </View>
              <View style={[styles.searchBar, { minWidth: 200, marginTop: 0 }]}>
                <MaterialIcons name="search" size={18} color="#94a3b8" />
                <TextInput
                  style={styles.searchInput}
                  placeholder="ابحث باسم القناة..."
                  placeholderTextColor="#64748b"
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                />
                {searchQuery.length > 0 && (
                  <Pressable onPress={() => setSearchQuery('')}>
                    <MaterialIcons name="close" size={18} color="#94a3b8" />
                  </Pressable>
                )}
              </View>
            </View>

            {isLoading ? (
              <View style={styles.centerContainer}>
                <ActivityIndicator size="large" color="#38bdf8" />
                <Text style={styles.loadingText}>جاري تحميل قنوات اللغة {selectedLang.name}...</Text>
              </View>
            ) : errorMsg ? (
              <View style={styles.centerContainer}>
                <MaterialIcons name="error-outline" size={48} color="#ef4444" />
                <Text style={styles.errorText}>{errorMsg}</Text>
              </View>
            ) : filteredChannels.length === 0 ? (
              <View style={styles.centerContainer}>
                <MaterialIcons name="tv-off" size={48} color="#334155" />
                <Text style={styles.emptyText}>لا توجد قنوات مطابقة للبحث</Text>
              </View>
            ) : (
              <FlatList<GlobalChannel>
                ref={channelsListRef}
                data={filteredChannels}
                keyExtractor={(item) => item.id}
                renderItem={renderChannelItem}
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingVertical: 4 }}
                initialNumToRender={8}
                maxToRenderPerBatch={6}
                windowSize={3}
                removeClippedSubviews={Platform.OS === 'android'}
                getItemLayout={(_, index) => ({
                  length: 60,
                  offset: 60 * index,
                  index,
                })}
              />
            )}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  mainContainer: {
    flex: 1,
    backgroundColor: '#070b14',
    ...(Platform.OS === 'web' ? ({ direction: 'rtl' } as any) : {}),
  },
  mobileTabBar: {
    flexDirection: 'row',
    backgroundColor: '#0f172a',
    borderBottomWidth: 1,
    borderBottomColor: '#1e293b',
  },
  mobileTabBtn: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 12,
  },
  mobileTabBtnActive: {
    borderBottomWidth: 2,
    borderBottomColor: '#38bdf8',
    backgroundColor: 'rgba(56, 189, 248, 0.08)',
  },
  mobileTabBtnText: {
    color: '#94a3b8',
    fontSize: 12,
    fontWeight: '600',
  },
  mobileTabBtnTextActive: {
    color: '#38bdf8',
    fontWeight: '700',
  },
  columnsWrapper: {
    flex: 1,
    flexDirection: 'row',
    ...(Platform.OS === 'web' ? ({ direction: 'rtl' } as any) : {}),
  },
  mobileColumnFull: {
    width: '100%',
    flex: 1,
  },
  languagesColumn: {
    width: '22%',
    backgroundColor: '#0b1120',
    borderLeftWidth: 1,
    borderLeftColor: '#1e293b',
  },
  categoriesColumn: {
    width: '20%',
    backgroundColor: '#0b1120',
    borderLeftWidth: 1,
    borderLeftColor: '#1e293b',
  },
  channelsColumn: {
    flex: 1,
    backgroundColor: '#070b14',
  },
  columnHeader: {
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#1e293b',
    backgroundColor: '#0f172a',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0b1120',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#1e293b',
    paddingHorizontal: 10,
    height: 36,
    marginTop: 8,
    gap: 6,
  },
  searchInput: {
    flex: 1,
    color: '#f8fafc',
    fontSize: 12,
    paddingVertical: 0,
    textAlign: 'right',
  },
  channelsHeader: {
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#1e293b',
    backgroundColor: '#0f172a',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    flexWrap: 'wrap',
  },
  columnHeaderTitle: {
    color: '#f8fafc',
    fontSize: 15,
    fontWeight: '800',
  },
  columnHeaderSub: {
    color: '#64748b',
    fontSize: 11,
    marginTop: 2,
  },
  groupItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(30, 41, 59, 0.4)',
    borderRadius: 6,
    marginHorizontal: 4,
    marginVertical: 1,
  },
  groupItemRowSelected: {
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
    borderColor: 'rgba(56, 189, 248, 0.35)',
    borderWidth: 1,
  },
  groupItemName: {
    flex: 1,
    color: '#cbd5e1',
    fontSize: 13,
    fontWeight: '600',
  },
  groupItemNameSelected: {
    color: '#38bdf8',
    fontWeight: '800',
  },
  groupItemBadge: {
    backgroundColor: '#1e293b',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
  },
  groupItemBadgeText: {
    color: '#94a3b8',
    fontSize: 10,
    fontWeight: '700',
  },
  channelRow: {
    height: 56,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#111827',
    borderRadius: 8,
    marginHorizontal: 6,
    marginVertical: 2,
  },
  channelRowContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  channelNumber: {
    width: 32,
    color: '#64748b',
    fontSize: 12,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  logoContainer: {
    width: 42,
    height: 42,
    borderRadius: 8,
    backgroundColor: '#0f172a',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  channelLogo: {
    width: 38,
    height: 38,
  },
  channelName: {
    color: '#e2e8f0',
    fontSize: 13,
    fontWeight: '700',
  },
  channelCategorySmall: {
    color: '#64748b',
    fontSize: 10,
    marginTop: 1,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  loadingText: {
    color: '#94a3b8',
    fontSize: 13,
    marginTop: 12,
  },
  errorText: {
    color: '#ef4444',
    fontSize: 14,
    marginTop: 10,
  },
  emptyText: {
    color: '#64748b',
    fontSize: 13,
    marginTop: 8,
  },
  focusHighlight: {
    borderWidth: 2,
    borderColor: '#38bdf8',
    backgroundColor: '#1e293b',
    ...(Platform.isTV
      ? {}
      : {
          shadowColor: '#38bdf8',
          shadowOpacity: 0.4,
          shadowRadius: 6,
          elevation: 4,
        }),
  },
  textFocused: {
    color: '#38bdf8',
    fontWeight: '800',
  },
});
