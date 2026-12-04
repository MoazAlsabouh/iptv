import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  FlatList,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
  useWindowDimensions,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { ChannelLogo } from '../../components/ChannelLogo';
import { BACKEND_BASE_URL } from '../../context/AuthContext';
import {
  globalChannelsCache,
  GlobalLanguage,
  GlobalChannel,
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

const CATEGORY_CHIPS: Array<{ id: string; label: string; keywords: string[] }> = [
  { id: 'all', label: 'الكل', keywords: [] },
  { id: 'news', label: 'أخبار', keywords: ['news'] },
  { id: 'movies', label: 'أفلام', keywords: ['movie', 'movies', 'cinema', 'film'] },
  { id: 'sports', label: 'رياضة', keywords: ['sport', 'sports'] },
  { id: 'entertainment', label: 'ترفيه', keywords: ['entertainment', 'general', 'lifestyle'] },
  { id: 'kids', label: 'أطفال', keywords: ['kids', 'children', 'animation', 'cartoon'] },
  { id: 'documentary', label: 'وثائقيات', keywords: ['documentary', 'science', 'nature', 'history'] },
  { id: 'music', label: 'موسيقى', keywords: ['music'] },
];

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
        styles.langRow,
        isSelected && styles.langRowSelected,
        focused && styles.focusHighlight,
      ]}
    >
      {({ focused }) => (
        <View style={styles.langRowInner}>
          <MaterialIcons
            name="language"
            size={20}
            color={focused || isSelected ? '#38bdf8' : '#94a3b8'}
          />
          <View style={{ flex: 1 }}>
            <Text
              style={[
                styles.langName,
                isSelected && styles.langNameSelected,
                focused && styles.textFocused,
              ]}
              numberOfLines={1}
            >
              {item.name}
            </Text>
            <Text style={styles.langNameEn} numberOfLines={1}>
              {item.nameEn}
            </Text>
          </View>
        </View>
      )}
    </Pressable>
  ),
  (prev, next) => prev.item.code === next.item.code && prev.isSelected === next.isSelected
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
            <View style={{ flex: 1, paddingHorizontal: 8 }}>
              <Text
                style={[styles.channelName, focused && styles.textFocused]}
                numberOfLines={1}
              >
                {item.name}
              </Text>
              {item.category ? (
                <Text style={styles.channelCategory} numberOfLines={1}>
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

  const [languages, setLanguages] = useState<GlobalLanguage[]>(DEFAULT_LANGUAGES);
  const [langSearchQuery, setLangSearchQuery] = useState<string>('');
  const [selectedLang, setSelectedLang] = useState<GlobalLanguage>(DEFAULT_LANGUAGES[0]);
  const [selectedCategoryChip, setSelectedCategoryChip] = useState<string>('all');
  const [channels, setChannels] = useState<GlobalChannel[]>(
    () => globalChannelsCache.get(DEFAULT_LANGUAGES[0].code) || []
  );
  const [isLoading, setIsLoading] = useState<boolean>(
    !globalChannelsCache.has(DEFAULT_LANGUAGES[0].code)
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [mobileTab, setMobileTab] = useState<'languages' | 'channels'>('channels');

  const channelsListRef = useRef<FlatList<GlobalChannel>>(null);

  // جلب قائمة اللغات المتاحة ديناميكياً من الخادم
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
    const code = selectedLang.code;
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
  }, [selectedLang.code]);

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

  const filteredChannels = useMemo(() => {
    let list = channels;
    if (selectedCategoryChip !== 'all') {
      const chip = CATEGORY_CHIPS.find((c) => c.id === selectedCategoryChip);
      if (chip && chip.keywords.length > 0) {
        list = list.filter((ch) => {
          const catLower = (ch.category || '').toLowerCase();
          return chip.keywords.some((kw) => catLower.includes(kw));
        });
      }
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((ch) => (ch.name || '').toLowerCase().includes(q));
  }, [channels, selectedCategoryChip, searchQuery]);

  const handleSelectLanguage = useCallback(
    (lang: GlobalLanguage) => {
      setSelectedLang(lang);
      setSelectedCategoryChip('all');
      setSearchQuery('');
      if (!isWide) setMobileTab('channels');
    },
    [isWide]
  );

  const handleOpenChannel = useCallback(
    (channel: GlobalChannel) => {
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
    [router, selectedLang.name, selectedLang.code]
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
              {selectedLang.name} ({filteredChannels.length})
            </Text>
          </Pressable>
        </View>
      )}

      <View style={styles.columnsWrapper}>
        {/* عمود اللغات */}
        {(isWide || mobileTab === 'languages') && (
          <View style={[styles.languagesColumn, !isWide && styles.mobileColumnFull]}>
            <View style={styles.columnHeader}>
              <Text style={styles.columnHeaderTitle}>القنوات العالمية</Text>
              <Text style={styles.columnHeaderSub}>اختر لغة البث ({filteredLanguages.length})</Text>
              <View style={styles.langSearchBox}>
                <MaterialIcons name="search" size={16} color="#94a3b8" />
                <TextInput
                  style={styles.langSearchInput}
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

        {/* عمود القنوات */}
        {(isWide || mobileTab === 'channels') && (
          <View style={[styles.channelsColumn, !isWide && styles.mobileColumnFull]}>
            <View style={styles.channelsHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.columnHeaderTitle}>
                  قنوات اللغة {selectedLang.name} ({filteredChannels.length})
                </Text>
                <Text style={styles.columnHeaderSub}>اضغط على أي قناة لبدء المشاهدة</Text>
              </View>
              <View style={styles.searchBox}>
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

            {/* شريط التصنيفات السريع */}
            <View style={styles.categoryChipsWrapper}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.categoryChipsContent}
              >
                {CATEGORY_CHIPS.map((chip) => {
                  const isActive = selectedCategoryChip === chip.id;
                  return (
                    <Pressable
                      key={chip.id}
                      focusable={true}
                      onPress={() => setSelectedCategoryChip(chip.id)}
                      style={({ focused }) => [
                        styles.categoryChip,
                        isActive && styles.categoryChipActive,
                        focused && styles.focusHighlight,
                      ]}
                    >
                      <Text
                        style={[
                          styles.categoryChipText,
                          isActive && styles.categoryChipTextActive,
                        ]}
                      >
                        {chip.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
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
    width: '26%',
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
  langSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1e293b',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
    marginTop: 10,
    gap: 6,
    borderWidth: 1,
    borderColor: '#334155',
  },
  langSearchInput: {
    flex: 1,
    color: '#f8fafc',
    fontSize: 12,
    paddingVertical: 2,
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
  categoryChipsWrapper: {
    borderBottomWidth: 1,
    borderBottomColor: '#1e293b',
    backgroundColor: '#0b1120',
    paddingVertical: 8,
  },
  categoryChipsContent: {
    paddingHorizontal: 12,
    gap: 8,
    alignItems: 'center',
  },
  categoryChip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: '#1e293b',
    borderWidth: 1,
    borderColor: '#334155',
  },
  categoryChipActive: {
    backgroundColor: 'rgba(56, 189, 248, 0.18)',
    borderColor: '#38bdf8',
  },
  categoryChipText: {
    color: '#94a3b8',
    fontSize: 12,
    fontWeight: '600',
  },
  categoryChipTextActive: {
    color: '#38bdf8',
    fontWeight: '800',
  },
  langRow: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(30, 41, 59, 0.4)',
    borderRadius: 6,
    marginHorizontal: 6,
    marginVertical: 2,
  },
  langRowSelected: {
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    borderColor: 'rgba(56, 189, 248, 0.35)',
    borderWidth: 1,
  },
  langRowInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  langName: {
    color: '#cbd5e1',
    fontSize: 14,
    fontWeight: '600',
  },
  langNameSelected: {
    color: '#38bdf8',
    fontWeight: '800',
  },
  langNameEn: {
    color: '#64748b',
    fontSize: 11,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1e293b',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    minWidth: 220,
    gap: 6,
    borderWidth: 1,
    borderColor: '#334155',
  },
  searchInput: {
    flex: 1,
    color: '#f8fafc',
    fontSize: 13,
    paddingVertical: 2,
  },
  channelRow: {
    height: 56,
    marginVertical: 2,
    marginHorizontal: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(30, 41, 59, 0.4)',
  },
  channelRowContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  channelNumber: {
    color: '#64748b',
    fontSize: 12,
    fontWeight: '700',
    width: 34,
  },
  logoContainer: {
    width: 42,
    height: 42,
    borderRadius: 8,
    backgroundColor: '#1e293b',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  channelLogo: {
    width: 38,
    height: 38,
  },
  channelName: {
    color: '#f1f5f9',
    fontSize: 14,
    fontWeight: '700',
  },
  channelCategory: {
    color: '#64748b',
    fontSize: 11,
    marginTop: 2,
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
