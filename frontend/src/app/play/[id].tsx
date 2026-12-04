import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  Pressable,
  ActivityIndicator,
  StyleSheet,
  ScrollView,
  FlatList,
  Platform,
  DeviceEventEmitter,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSafeKeepAwake } from '../../hooks/useSafeKeepAwake';
import { MaterialIcons } from '@expo/vector-icons';
import { useAppStore } from '../../store/useAppStore';
import { useMediaData } from '../../hooks/useMediaData';
import {
  TVPlayer,
  HlsLevelOption,
  toYouTubeEmbedUrl,
  TVPlayerHandle,
  TVPlayerPlaybackState,
  TrackOption,
  isEmbedStreamUrl,
} from '../../components/player/TVPlayer';
import { TVPlayerControls, BottomControlTarget, formatVideoTime } from '../../components/player/TVPlayerControls';
import { useTVRemoteNavigation } from '../../hooks/useTVRemoteNavigation';
import { ChannelLogo } from '../../components/ChannelLogo';
import { StreamSource, MediaItem } from '../../types/media';
import { useAuth } from '../../context/AuthContext';
import { shouldAutoProxy, getProxyStreamUrl } from '../../utils/proxy';
import {
  getVirtualLivePosition,
  extractYouTubeId,
  VirtualLiveEpisode,
  VirtualLivePosition,
} from '../../utils/virtualLive';
import {
  getActiveSimulatedChannel,
  setActiveSimulatedChannel,
  ActiveSimulatedChannelData,
  SimulatedAdRule,
} from '../../utils/simulatedChannelStore';
import { AdVideoPlayer } from '../../components/player/AdVideoPlayer';
import { removeBrokenGlobalChannel } from '../../utils/globalChannelsCache';
import { BACKEND_BASE_URL } from '../../context/AuthContext';

/**
 * شاشة مشغل الفيديو بتصميم ملء الشاشة الداكن والتحكم الكامل بالريموت كنترول.
 * تدعم التبديل السلس بين مصادر البث وجودات HLS.
 */
export function PlayerScreen(): React.JSX.Element {
  useSafeKeepAwake();
  const insets = useSafeAreaInsets();

  const router = useRouter();
  const params = useLocalSearchParams<{
    id: string;
    url: string;
    title?: string;
    logo?: string;
    sources?: string;
    type?: string;
    category?: string;
    tmdbId?: string;
    imdbId?: string;
    season?: string;
    episode?: string;
    lang?: string;
    originalLanguage?: string;
    episodes?: string;
    createdAt?: string;
    isGlobal?: string;
    langCode?: string;
  }>();

  const channelId = useMemo(() => {
    if (!params.id) return '';
    return typeof params.id === 'string' ? params.id : params.id[0] || '';
  }, [params.id]);

  const isSimulated247 = useMemo(() => {
    return params.type === 'simulated247';
  }, [params.type]);

  const [channelData, setChannelData] = useState<ActiveSimulatedChannelData | null>(null);

  const [channelCreatedAt, setChannelCreatedAt] = useState<string | null>(() => {
    return params.createdAt ? decodeURIComponent(params.createdAt) : null;
  });

  const [simulatedEpisodes, setSimulatedEpisodes] = useState<VirtualLiveEpisode[]>([]);
  const [simulatedChannelsList, setSimulatedChannelsList] = useState<any[]>([]);

  // جلب قائمة قنوات بث 24/7 للعرض في القائمة الجانبية
  useEffect(() => {
    if (!isSimulated247) return;
    let isMounted = true;
    const fetchAllSimulated = async () => {
      try {
        const res = await fetch('https://iptv-backend.moaznsm.workers.dev/api/simulated-channels?t=' + Date.now(), {
          cache: 'no-store',
        });
        if (res.ok) {
          const data = await res.json();
          const rawChannels = data?.channels ?? data?.simulatedChannels ?? (Array.isArray(data) ? data : []);
          if (isMounted && Array.isArray(rawChannels)) {
            setSimulatedChannelsList(rawChannels);
          }
        }
      } catch (err) {
        console.warn('[PlayerScreen] Failed to fetch simulated channels list:', err);
      }
    };
    fetchAllSimulated();
    return () => {
      isMounted = false;
    };
  }, [isSimulated247]);

  // نهيئ الموضع بـ null لمنع أي اختلاف في Date.now() بين SSR والمتصفح تفادياً لخطأ Hydration mismatch (#418)
  const [virtualLivePos, setVirtualLivePos] = useState<VirtualLivePosition | null>(null);

  // جلب بيانات قناة البث 24/7 من الذاكرة أو من الخادم عند الدخول المباشر للرابط/التحديث
  useEffect(() => {
    if (!isSimulated247 || !channelId) return;

    // 1. المحاولة من الذاكرة / التخزين المؤقت أولاً
    const cached = getActiveSimulatedChannel(channelId);
    if (cached && Array.isArray(cached.episodes) && cached.episodes.length > 0) {
      setChannelData(cached);
      const cAt = cached.createdAt || (cached as any).created_at || (params.createdAt ? decodeURIComponent(params.createdAt) : null);
      if (cAt) setChannelCreatedAt(cAt);
      setSimulatedEpisodes(cached.episodes);
      setVirtualLivePos(getVirtualLivePosition(cached.episodes, cAt));
      return;
    }

    // 2. إذا لم تكن موجودة في الذاكرة (مثلاً عند الدخول المباشر للرابط أو عمل Refresh)، نجلبها من الخادم
    let isMounted = true;
    const fetchSimulatedChannel = async () => {
      try {
        const res = await fetch('https://iptv-backend.moaznsm.workers.dev/api/simulated-channels?t=' + Date.now(), {
          cache: 'no-store',
        });
        if (res.ok) {
          const data = await res.json();
          const rawChannels = data?.channels ?? data?.simulatedChannels ?? (Array.isArray(data) ? data : []);
          if (isMounted && Array.isArray(rawChannels)) {
            const found = rawChannels.find((c: any) => c.id === channelId);
            if (found && Array.isArray(found.episodes) && found.episodes.length > 0) {
              setActiveSimulatedChannel(found);
              setChannelData(found);
              const chCreatedAt = found.createdAt || found.created_at || null;
              if (chCreatedAt) setChannelCreatedAt(chCreatedAt);
              setSimulatedEpisodes(found.episodes);
              setVirtualLivePos(getVirtualLivePosition(found.episodes, chCreatedAt));
            }
          }
        }
      } catch (err) {
        console.warn('[PlayerScreen] Failed to fetch simulated channel fallback:', err);
      }
    };
    fetchSimulatedChannel();
    return () => {
      isMounted = false;
    };
  }, [isSimulated247, channelId, params.createdAt]);

  // تهيئة الموضع اللحظي عند توفر الحلقات لأول مرة فقط دون قفز دوري في منتصف الحلقة
  useEffect(() => {
    if (!isSimulated247 || simulatedEpisodes.length === 0) return;
    setVirtualLivePos((prev) => prev || getVirtualLivePosition(simulatedEpisodes, channelCreatedAt));
  }, [isSimulated247, simulatedEpisodes, channelCreatedAt]);

  type TopControlTarget = 'back' | 'sync' | 'episodes' | 'quality' | 'channels';
  const [focusedTopTarget, setFocusedTopTarget] = useState<TopControlTarget>('back');

  const rawFavoriteIds = useAppStore((state) => state.favoriteIds);
  const favoriteIds = Array.isArray(rawFavoriteIds) ? rawFavoriteIds : [];
  const toggleFavorite = useAppStore((state) => state.toggleFavorite);
  const { channels, categories, countries, networks, totalChannels } = useMediaData();
  const { token } = useAuth();

  const isFavorite = useMemo(() => {
    return Boolean(channelId && favoriteIds.includes(channelId));
  }, [channelId, favoriteIds]);

  const rawStreamUrl = useMemo(() => {
    if (!params.url) return '';
    const decoded = typeof params.url === 'string'
      ? decodeURIComponent(params.url)
      : params.url[0]
      ? decodeURIComponent(params.url[0])
      : '';
    if (decoded === 'undefined' || decoded === 'null') return '';
    return decoded;
  }, [params.url]);

  const channelTitle = useMemo(() => {
    if (!params.title) return '';
    return typeof params.title === 'string'
      ? decodeURIComponent(params.title)
      : params.title[0]
      ? decodeURIComponent(params.title[0])
      : '';
  }, [params.title]);

  const channelLogo = useMemo(() => {
    if (!params.logo) return '';
    return typeof params.logo === 'string'
      ? decodeURIComponent(params.logo)
      : params.logo[0]
      ? decodeURIComponent(params.logo[0])
      : '';
  }, [params.logo]);

  // دعم مواسم وحلقات المسلسلات
  const isTvSeries = useMemo(() => {
    const sId = String(channelId || '');
    return (
      params.type === 'tv' ||
      sId.includes('-tv-') ||
      sId.startsWith('tvm-')
    );
  }, [params.type, channelId]);

  // التحقق مما إذا كان المحتوى VOD (فيلم أو مسلسل)
  const isVod = useMemo(() => {
    if (params.type === 'simulated247') return false;
    return (
      params.type === 'movie' ||
      params.type === 'tv' ||
      Boolean(params.tmdbId || params.imdbId) ||
      channelId.startsWith('tmdb-') ||
      channelId.startsWith('tvm-')
    );
  }, [params.type, params.tmdbId, params.imdbId, channelId]);

  const initialSeason = params.season ? parseInt(params.season, 10) || 1 : 1;
  const initialEpisode = params.episode ? parseInt(params.episode, 10) || 1 : 1;

  const [seasons, setSeasons] = useState<{ season: number; episodes: any[] }[]>([]);
  const [selectedSeason, setSelectedSeason] = useState<number>(initialSeason);
  const [selectedEpisode, setSelectedEpisode] = useState<number>(initialEpisode);
  const [showEpisodesModal, setShowEpisodesModal] = useState<boolean>(false);
  const [customSources, setCustomSources] = useState<StreamSource[] | null>(null);
  const [vodSources, setVodSources] = useState<StreamSource[] | null>(null);
  const [isLoadingSources, setIsLoadingSources] = useState<boolean>(false);

  useEffect(() => {
    if (!isTvSeries) return;

    let isMounted = true;
    const fetchEpisodes = async () => {
      try {
        const tmdbParam = params.tmdbId ? `&tmdbId=${encodeURIComponent(params.tmdbId)}` : '';
        const q = channelTitle ? encodeURIComponent(channelTitle) : '';
        const imdb = params.imdbId ? encodeURIComponent(params.imdbId) : '';
        const res = await fetch(
          `https://iptv-backend.moaznsm.workers.dev/api/vod/episodes?q=${q}&imdb=${imdb}${tmdbParam}`
        );
        if (res.ok) {
          const data = await res.json();
          if (isMounted && data.seasons && Array.isArray(data.seasons) && data.seasons.length > 0) {
            setSeasons(data.seasons);
          }
        }
      } catch {
        // تجاهل
      }
    };

    fetchEpisodes();

    return () => {
      isMounted = false;
    };
  }, [isTvSeries, channelTitle, params.imdbId]);

  // جلب السيرفرات الهجينة من خادم /api/vod/sources للأفلام والمسلسلات تلقائياً
  useEffect(() => {
    if (!isVod) return;

    let isMounted = true;
    setIsLoadingSources(true);

    const fetchHybridSources = async () => {
      try {
        const queryParams = new URLSearchParams();
        if (params.tmdbId) queryParams.set('tmdbId', params.tmdbId);
        if (params.imdbId) queryParams.set('imdbId', params.imdbId);

        // تنظيف العنوان لإزالة أي زوائد مواسم وحلقات قد تكون ملحقة بالعنوان
        let cleanTitle = channelTitle || '';
        cleanTitle = cleanTitle
          .replace(/\s*-\s*الموسم\s*\d+\s*الحلقة\s*\d+/g, '')
          .replace(/\s*-\s*الحلقة\s*\d+/g, '')
          .trim();
        if (cleanTitle) queryParams.set('title', cleanTitle);

        queryParams.set('type', isTvSeries ? 'tv' : 'movie');
        const effectiveLang = (params.lang || params.originalLanguage || 'en').toLowerCase();
        queryParams.set('lang', effectiveLang);
        queryParams.set('season', String(selectedSeason));
        queryParams.set('episode', String(selectedEpisode));

        const headers: Record<string, string> = {};
        if (token) {
          headers['Authorization'] = `Bearer ${token}`;
          queryParams.set('token', token);
        }

        const res = await fetch(
          `https://iptv-backend.moaznsm.workers.dev/api/vod/sources?${queryParams.toString()}`,
          { headers }
        );

        if (res.status === 401 || res.status === 403) {
          if (isMounted) {
            setIsLoadingSources(false);
            setPlaybackError('يرجى تفعيل كود اشتراك صالح للمشاهدة');
          }
          return;
        }

        if (res.ok) {
          const data = await res.json();
          if (isMounted) {
            if (data.sources && Array.isArray(data.sources) && data.sources.length > 0) {
              setVodSources(data.sources);
              setActiveSourceIndex(0);
              setIsBuffering(true);
              setPlaybackError(null);
              setRetryKey((prev) => prev + 1);
              setIsLoadingSources(false);
              return;
            } else {
              setVodSources([]);
              if (!rawStreamUrl) {
                setPlaybackError('عذراً، هذا العمل غير متوفر للمشاهدة حالياً');
              }
            }
          }
        }
      } catch (err) {
        console.warn('[Player] Failed to load hybrid VOD sources:', err);
      }
      if (isMounted) {
        setIsLoadingSources(false);
      }
    };

    fetchHybridSources();

    return () => {
      isMounted = false;
    };
  }, [
    isVod,
    params.tmdbId,
    params.imdbId,
    channelTitle,
    isTvSeries,
    params.lang,
    params.originalLanguage,
    token,
    selectedSeason,
    selectedEpisode,
    params.type,
    channelId,
  ]);

  // 1. القناة الحية النشطة (تدعم التبديل اللحظي بالريموت Zapping والقائمة الجانبية)
  const [liveChannel, setLiveChannel] = useState<MediaItem | null>(() => {
    if (channels && channels.length > 0 && channelId) {
      const found = channels.find((c) => c.id === channelId);
      if (found) return found;
    }
    return null;
  });

  useEffect(() => {
    if (!liveChannel && channels && channels.length > 0 && channelId) {
      const found = channels.find((c) => c.id === channelId);
      if (found) setLiveChannel(found);
    }
  }, [channels, channelId, liveChannel]);

  const effectiveChannelId = liveChannel ? liveChannel.id : channelId;
  const effectiveTitle = useMemo(() => {
    if (isSimulated247 && virtualLivePos?.currentEpisode) {
      const chName = channelData?.name || (channelData as any)?.title || channelTitle || 'بث 24/7';
      return `${chName} • ${virtualLivePos.currentEpisode.title}`;
    }
    return liveChannel ? liveChannel.name : (channelData?.name || (channelData as any)?.title || channelTitle);
  }, [isSimulated247, virtualLivePos, liveChannel, channelTitle, channelData]);
  const effectiveLogo = liveChannel ? (liveChannel.logo || '') : (channelData?.logo || channelLogo);

  // 2. سياق القسم النشط للتنقل السريع (Zapping)
  const normalizeCat = useCallback((val?: string) => (val || '').trim().toLowerCase(), []);

  const [activeCategoryName, setActiveCategoryName] = useState<string>(() => {
    if (params.category) {
      const decoded = decodeURIComponent(params.category).trim();
      if (decoded && decoded !== 'جميع القنوات') return decoded;
    }
    return 'جميع القنوات';
  });
  const [activeCategoryType, setActiveCategoryType] = useState<
    'favorites' | 'all' | 'network' | 'country' | 'category'
  >(() => {
    if (params.category) {
      const decoded = decodeURIComponent(params.category).trim();
      if (decoded && decoded !== 'جميع القنوات') return 'category';
    }
    return 'all';
  });

  // 3. بناء قائمة المجموعات بشكل ديناميكي مرن (Dynamic Categories/Groups)
  const navGroups = useMemo(() => {
    const list: Array<{
      id: string;
      type: 'favorites' | 'all' | 'network' | 'country' | 'category';
      name: string;
      icon: keyof typeof MaterialIcons.glyphMap;
      count: number;
      channels?: MediaItem[];
    }> = [];

    list.push({
      id: 'favorites',
      type: 'favorites',
      name: 'المفضلة',
      icon: 'star',
      count: favoriteIds.length,
    });

    list.push({
      id: 'all',
      type: 'all',
      name: 'جميع القنوات',
      icon: 'live-tv',
      count: totalChannels || channels.length,
    });

    if (networks && networks.length > 0) {
      networks.forEach((net) => {
        list.push({
          id: `net-${net.name}`,
          type: 'network',
          name: net.name,
          icon: 'hub',
          count: net.count,
          channels: net.channels,
        });
      });
    }

    if (countries && countries.length > 0) {
      countries.forEach((country) => {
        if (country.name && country.name !== 'أفلام عالمية' && country.name !== 'أفلام رائجة') {
          list.push({
            id: `country-${country.name}`,
            type: 'country',
            name: country.name,
            icon: 'flag',
            count: country.count,
          });
        }
      });
    }

    if (categories && categories.length > 0) {
      categories.forEach((cat) => {
        if (cat.name && cat.name !== 'أفلام عالمية' && cat.name !== 'أفلام رائجة') {
          list.push({
            id: `cat-${cat.name}`,
            type: 'category',
            name: cat.name,
            icon: 'folder',
            count: cat.count,
          });
        }
      });
    }

    return list;
  }, [favoriteIds.length, totalChannels, channels.length, networks, countries, categories]);

  // مزامنة نوع القسم الفعلي بمجرد توفر navGroups (لمطابقة الشبكات/الدول/التصنيفات بدقة)
  useEffect(() => {
    if (isSimulated247) return;
    if (!navGroups || navGroups.length === 0) return;
    const targetNorm = normalizeCat(activeCategoryName);
    if (!targetNorm || targetNorm === normalizeCat('جميع القنوات')) {
      if (activeCategoryType !== 'all') setActiveCategoryType('all');
      if (activeCategoryName !== 'جميع القنوات') setActiveCategoryName('جميع القنوات');
      return;
    }
    const matched = navGroups.find((g) => normalizeCat(g.name) === targetNorm);
    if (matched) {
      if (activeCategoryType !== matched.type) setActiveCategoryType(matched.type);
      if (activeCategoryName !== matched.name) setActiveCategoryName(matched.name);
    } else if (channels.length > 0) {
      // إذا لم يتطابق مع أي تصنيف، نعرض جميع القنوات بعنوان واضح
      setActiveCategoryName('جميع القنوات');
      setActiveCategoryType('all');
    }
  }, [navGroups, channels.length, activeCategoryName, activeCategoryType, normalizeCat]);

  // 4. قنوات القسم النشط للـ Zapping
  const activeChannelList = useMemo<MediaItem[]>(() => {
    if (!channels || channels.length === 0) return [];
    const targetNorm = normalizeCat(activeCategoryName);

    if (activeCategoryType === 'favorites') {
      return channels.filter((ch) => ch?.id && favoriteIds.includes(ch.id));
    }
    if (activeCategoryType === 'all' || !targetNorm || targetNorm === normalizeCat('جميع القنوات')) {
      return channels;
    }
    if (activeCategoryType === 'network') {
      const net = networks.find((n) => normalizeCat(n.name) === targetNorm);
      return net ? net.channels : [];
    }
    if (activeCategoryType === 'country') {
      return channels.filter(
        (ch) => normalizeCat(ch.country || 'قنوات عامة') === targetNorm
      );
    }
    if (activeCategoryType === 'category') {
      return channels.filter(
        (ch) => normalizeCat(ch.groupTitle || 'قنوات عامة ومنوعة') === targetNorm
      );
    }
    return channels;
  }, [channels, networks, activeCategoryType, activeCategoryName, favoriteIds, normalizeCat]);

  // 5. شريط معلومات التبديل السريع (Zapping Banner)
  const [zapBanner, setZapBanner] = useState<{
    visible: boolean;
    channel: MediaItem;
    numberStr: string;
  } | null>(null);
  const zapTimeoutRef = useRef<any>(null);

  const showZapBanner = useCallback((ch: MediaItem, numStr: string) => {
    if (zapTimeoutRef.current) {
      clearTimeout(zapTimeoutRef.current);
    }
    setZapBanner({ visible: true, channel: ch, numberStr: numStr });
    zapTimeoutRef.current = setTimeout(() => {
      setZapBanner(null);
    }, 3000);
  }, []);

  // 6. دالة التبديل اللحظي للقناة دون انقطاع البث
  const switchLiveChannel = useCallback(
    (ch: MediaItem) => {
      setLiveChannel(ch);
      setActiveSourceIndex(0);
      setPlaybackError(null);
      setIsBuffering(true);
      setRetryKey((k) => k + 1);

      const idx = activeChannelList.findIndex((c) => c.id === ch.id);
      const numStr = String(idx >= 0 ? idx + 1 : 1).padStart(3, '0');
      showZapBanner(ch, numStr);
    },
    [activeChannelList, showZapBanner]
  );

  // 7. دوال الـ Zapping للقناة التالية والسابقة
  const handleZapNext = useCallback(() => {
    if (isVod || activeChannelList.length <= 1) return;
    const currentIdx = activeChannelList.findIndex((c) => c.id === effectiveChannelId);
    const nextIdx = (currentIdx + 1) % activeChannelList.length;
    const nextCh = activeChannelList[nextIdx];
    switchLiveChannel(nextCh);
  }, [isVod, activeChannelList, effectiveChannelId, switchLiveChannel]);

  const handleZapPrev = useCallback(() => {
    if (isVod || activeChannelList.length <= 1) return;
    const currentIdx = activeChannelList.findIndex((c) => c.id === effectiveChannelId);
    const prevIdx = (currentIdx - 1 + activeChannelList.length) % activeChannelList.length;
    const prevCh = activeChannelList[prevIdx];
    switchLiveChannel(prevCh);
  }, [isVod, activeChannelList, effectiveChannelId, switchLiveChannel]);

  // 8. القائمة المتداخلة الشفافة فوق البث (Hierarchical Overlay Menu)
  const [showSideMenu, setShowSideMenu] = useState<boolean>(false);
  const [sideMenuLevel, setSideMenuLevel] = useState<'channels' | 'categories'>('channels');
  const [focusedDrawerChannelIndex, setFocusedDrawerChannelIndex] = useState<number>(0);
  const [focusedDrawerCategoryIndex, setFocusedDrawerCategoryIndex] = useState<number>(0);

  const drawerChannelsScrollRef = useRef<any>(null);
  const drawerCategoriesScrollRef = useRef<any>(null);

  // مراجع حية لتفادي Stale Closures في مشغل البث
  const showSideMenuRef = useRef(showSideMenu);
  showSideMenuRef.current = showSideMenu;
  const sideMenuLevelRef = useRef(sideMenuLevel);
  sideMenuLevelRef.current = sideMenuLevel;
  const focusedDrawerChannelIndexRef = useRef(focusedDrawerChannelIndex);
  focusedDrawerChannelIndexRef.current = focusedDrawerChannelIndex;
  const focusedDrawerCategoryIndexRef = useRef(focusedDrawerCategoryIndex);
  focusedDrawerCategoryIndexRef.current = focusedDrawerCategoryIndex;
  const activeChannelListRef = useRef(activeChannelList);
  activeChannelListRef.current = activeChannelList;
  const navGroupsRef = useRef(navGroups);
  navGroupsRef.current = navGroups;

  // مصادر البث المتعددة للقناة أو العمل
  const channelSources: StreamSource[] = useMemo(() => {
    if (vodSources && vodSources.length > 0) {
      return vodSources;
    }
    if (customSources && customSources.length > 0) {
      return customSources;
    }
    if (liveChannel && liveChannel.sources && liveChannel.sources.length > 0) {
      return liveChannel.sources;
    }
    if (params.sources) {
      try {
        const raw = typeof params.sources === 'string' ? params.sources : params.sources[0];
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      } catch {
        // تجاهل
      }
    }
    const found = channels.find((c) => c.id === effectiveChannelId);
    return found?.sources || [];
  }, [vodSources, customSources, liveChannel, params.sources, channels, effectiveChannelId]);

  const [activeSourceIndex, setActiveSourceIndex] = useState<number>(0);
  const [hlsLevels, setHlsLevels] = useState<HlsLevelOption[]>([]);
  const [selectedHlsLevel, setSelectedHlsLevel] = useState<number>(-1);
  const [showQualityModal, setShowQualityModal] = useState<boolean>(false);
  const [showAudioModal, setShowAudioModal] = useState<boolean>(false);
  const [showSubtitleModal, setShowSubtitleModal] = useState<boolean>(false);
  const [contentFit, setContentFit] = useState<'contain' | 'cover' | 'fill'>('contain');
  const [playbackState, setPlaybackState] = useState<TVPlayerPlaybackState | null>(null);
  const [focusedControlSection, setFocusedControlSection] = useState<'top' | 'bottom'>('top');
  const [focusedBottomTarget, setFocusedBottomTarget] = useState<BottomControlTarget>('playPause');
  const [osdToast, setOsdToast] = useState<{ message: string; icon?: string } | null>(null);
  const osdToastTimerRef = useRef<any>(null);

  const playerRef = useRef<TVPlayerHandle | null>(null);

  // حالة التحميل والأخطاء وعرض الواجهة (يتم تعريفها مبكراً لمنع أخطاء TDZ)
  const [isBuffering, setIsBuffering] = useState<boolean>(true);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [showBufferingOverlay, setShowBufferingOverlay] = useState<boolean>(false);
  const bufferingDebounceTimerRef = useRef<any>(null);
  const [retryKey, setRetryKey] = useState<number>(0);
  const [showOverlay, setShowOverlay] = useState<boolean>(true);
  const streamTimeoutRef = useRef<any>(null);

  const showOsd = useCallback((message: string, icon?: string) => {
    if (osdToastTimerRef.current) {
      clearTimeout(osdToastTimerRef.current);
    }
    setOsdToast({ message, icon });
    osdToastTimerRef.current = setTimeout(() => {
      setOsdToast(null);
    }, 2200);
  }, []);

  // اختيار حلقة معينة للمسلسلات
  const handleSelectEpisode = (seasonNum: number, episodeNum: number) => {
    setSelectedSeason(seasonNum);
    setSelectedEpisode(episodeNum);
    setShowEpisodesModal(false);
    setIsBuffering(true);
    setPlaybackError(null);
  };

  // إعادة تعيين مؤشر المصدر عند تغيير القناة
  useEffect(() => {
    setActiveSourceIndex(0);
    setPlaybackError(null);
    setIsBuffering(true);
  }, [effectiveChannelId]);

  // مزامنة لحظية فورية مع البث المباشر 24/7 عند رغبة المستخدم
  const handleSyncToLive = useCallback(() => {
    if (!isSimulated247 || simulatedEpisodes.length === 0) return;
    const livePos = getVirtualLivePosition(simulatedEpisodes, channelCreatedAt);
    setVirtualLivePos(livePos);
    // انتقال سلس في الخلفية دون وميض شاشة التحميل أو تصفير المشغل
    showOsd(
      `مزامنة البث المباشر: ${livePos.currentEpisode?.title || ''}`,
      'sync'
    );
  }, [isSimulated247, simulatedEpisodes, channelCreatedAt, showOsd]);

  // --- محرك الإعلانات الذكي لقنوات بث 24/7 (Smart MP4 Ads Engine) ---
  const [activeAd, setActiveAd] = useState<{ rule: SimulatedAdRule } | null>(null);
  const [adCountdown, setAdCountdown] = useState<number>(0);
  const isAdPlaying = Boolean(activeAd);

  const completedEpisodesCountRef = useRef<number>(0);
  const watchedMinutesRef = useRef<number>(0);
  const pendingResumeActionRef = useRef<(() => void) | null>(null);
  const adCountdownIntervalRef = useRef<any>(null);
  const adWatchdogTimerRef = useRef<any>(null);

  // استدعاء إنهاء الإعلان واستئناف البث المباشر
  const finishAd = useCallback(() => {
    if (adCountdownIntervalRef.current) {
      clearInterval(adCountdownIntervalRef.current);
      adCountdownIntervalRef.current = null;
    }
    if (adWatchdogTimerRef.current) {
      clearTimeout(adWatchdogTimerRef.current);
      adWatchdogTimerRef.current = null;
    }
    setActiveAd(null);
    const resume = pendingResumeActionRef.current;
    pendingResumeActionRef.current = null;
    if (resume) {
      resume();
    }
  }, []);

  // تشغيل إعلان ذكي مع مؤقت تنازلي ومراقب أمان وطلب تسجيل المشاهدة
  const triggerAd = useCallback((rule: SimulatedAdRule, onResume: () => void) => {
    if (!isSimulated247 || !rule || !rule.videoUrl) {
      onResume();
      return;
    }

    if (adCountdownIntervalRef.current) clearInterval(adCountdownIntervalRef.current);
    if (adWatchdogTimerRef.current) clearTimeout(adWatchdogTimerRef.current);

    pendingResumeActionRef.current = onResume;
    setActiveAd({ rule });
    setAdCountdown(rule.duration || 15);

    // تسجيل ظهور الإعلان في الخلفية (Fire-and-forget impression ping)
    try {
      fetch(`https://iptv-backend.moaznsm.workers.dev/api/ads/${encodeURIComponent(rule.adId)}/impression`, {
        method: 'POST',
      }).catch(() => {});
    } catch {}

    // بدء العد التنازلي للشارة
    adCountdownIntervalRef.current = setInterval(() => {
      setAdCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);

    // مراقب الأمان (Watchdog): إذا تجاوز تشغيل الإعلان duration + 5 ثوانٍ، يتم إنهائه فوراً
    const maxDurationMs = ((rule.duration || 15) + 5) * 1000;
    adWatchdogTimerRef.current = setTimeout(() => {
      console.warn('[AdEngine Watchdog] Ad playback exceeded duration limit, resuming stream');
      finishAd();
    }, maxDurationMs);
  }, [finishAd]);

  // دالة مساعدة للبحث عن قاعدة إعلانات مفعّلة لنوع معين
  const findAdRule = useCallback((type: 'EPISODE_COUNT' | 'TIME_INTERVAL'): SimulatedAdRule | null => {
    if (!isSimulated247 || !channelData?.adRules || !Array.isArray(channelData.adRules) || channelData.adRules.length === 0) {
      return null;
    }
    return channelData.adRules.find((r) => r.triggerType === type && r.triggerValue > 0) || null;
  }, [isSimulated247, channelData?.adRules]);

  // مراقبة وقت المشاهدة لقواعد TIME_INTERVAL
  useEffect(() => {
    if (!isSimulated247) return;
    const timeRule = findAdRule('TIME_INTERVAL');
    if (!timeRule) return;

    const interval = setInterval(() => {
      // احتساب الدقائق فقط أثناء التشغيل الفعلي وليس أثناء التوقف أو التحميل أو تشغيل إعلان آخر
      if (!isAdPlaying && !isBuffering && !playbackError && playbackState?.isPlaying) {
        watchedMinutesRef.current += 1;
        if (watchedMinutesRef.current >= timeRule.triggerValue) {
          watchedMinutesRef.current = 0;
          const currentSec = (playerRef.current?.getCurrentTime ? playerRef.current.getCurrentTime() : 0) || 0;
          // إيقاف المشغل دون عمل unmount
          try {
            playerRef.current?.pause();
          } catch {}

          triggerAd(timeRule, () => {
            // استئناف البث مع الرجوع 5 ثوانٍ للخلف لتعويض أي انقطاع
            const resumeSec = Math.max(0, currentSec - 5);
            try {
              playerRef.current?.seekTo(resumeSec);
              playerRef.current?.play();
            } catch {}
          });
        }
      }
    }, 60000); // كل 60 ثانية

    return () => clearInterval(interval);
  }, [isSimulated247, findAdRule, isAdPlaying, isBuffering, playbackError, playbackState?.isPlaying, triggerAd]);

  // تنظيف مؤقتات الإعلانات عند تفكيك المكون
  useEffect(() => {
    return () => {
      if (adCountdownIntervalRef.current) clearInterval(adCountdownIntervalRef.current);
      if (adWatchdogTimerRef.current) clearTimeout(adWatchdogTimerRef.current);
    };
  }, []);

  // المزامنة الذكية التلقائية عند انتهاء الحلقة (onEnded) دون إعادة بناء المشغل
  const handleEpisodeEnded = useCallback(() => {
    if (!isSimulated247 || simulatedEpisodes.length === 0) return;

    const currentIdx = virtualLivePos?.episodeIndex ?? 0;
    const currentEp = virtualLivePos?.currentEpisode;

    // استدعاء دالة المزامنة الحية لإعادة حساب الموضع في الدورة العالمية
    const livePos = getVirtualLivePosition(simulatedEpisodes, channelCreatedAt);

    // التحقق مما إذا كانت الدالة أعادت نفس الحلقة التي انتهت للتو
    const isSameEpisode =
      livePos.episodeIndex === currentIdx ||
      (currentEp && livePos.currentEpisode?.youtubeId === currentEp.youtubeId);

    const nextIndex = (currentIdx + 1) % simulatedEpisodes.length;
    const nextEp = simulatedEpisodes[nextIndex];

    const proceedToNextEpisode = () => {
      if (isSameEpisode) {
        // حماية من التكرار: إذا انتهت الحلقة قبل مدتها المسجلة وأعادت الدالة نفس الحلقة،
        // ننتقل إجبارياً إلى الحلقة التالية من الثانية 0 حتى لا تُعاد نفس الحلقة
        setVirtualLivePos({
          currentEpisode: nextEp,
          episodeIndex: nextIndex,
          startAt: 0,
          totalDuration: livePos.totalDuration,
        });
        showOsd(`الحلقة التالية: ${nextEp?.title || ''}`, 'skip-next');
      } else {
        // الحلقة التالية في البث الحي: تشغيلها من موضعها اللحظي
        setVirtualLivePos(livePos);
        showOsd(`مزامنة البث: ${livePos.currentEpisode?.title || ''}`, 'sync');
      }
    };

    // التحقق من قاعدة عدد الحلقات (EPISODE_COUNT)
    completedEpisodesCountRef.current += 1;
    const epRule = findAdRule('EPISODE_COUNT');
    if (epRule && completedEpisodesCountRef.current % epRule.triggerValue === 0) {
      triggerAd(epRule, () => {
        // بعد انتهاء الإعلان، تبدأ الحلقة التالية من الثانية 0
        setVirtualLivePos({
          currentEpisode: nextEp,
          episodeIndex: nextIndex,
          startAt: 0,
          totalDuration: livePos.totalDuration,
        });
        showOsd(`الحلقة التالية: ${nextEp?.title || ''}`, 'skip-next');
      });
      return;
    }

    proceedToNextEpisode();
  }, [isSimulated247, simulatedEpisodes, channelCreatedAt, virtualLivePos, showOsd, findAdRule, triggerAd]);

  // رابط البث الفعلي بناءً على المصدر المختار
  const currentStreamUrl = useMemo(() => {
    if (isSimulated247 && virtualLivePos?.currentEpisode) {
      const ep = virtualLivePos.currentEpisode;
      const ytId = extractYouTubeId(ep.youtubeId);
      if (Platform.OS !== 'web') {
        return `https://iptv-backend.moaznsm.workers.dev/embed/yt?v=${encodeURIComponent(ytId)}&start=${virtualLivePos.startAt}`;
      }
      return `https://www.youtube-nocookie.com/embed/${ytId}?start=${virtualLivePos.startAt}&autoplay=1&controls=0&rel=0&playsinline=1&enablejsapi=1&cc_load_policy=0&iv_load_policy=3`;
    }
    let url = liveChannel ? (liveChannel.url || (liveChannel as any).streamUrl || rawStreamUrl) : rawStreamUrl;
    if (channelSources.length > 0 && channelSources[activeSourceIndex]) {
      url = channelSources[activeSourceIndex].url;
    }
    // تحويل روابط يوتيوب تلقائياً إلى صيغة التضمين الآمنة لمنع خطأ X-Frame-Options
    const sUrl = String(url || '');
    if (sUrl && (sUrl.includes('youtube.com') || sUrl.includes('youtube-nocookie.com') || sUrl.includes('youtu.be'))) {
      url = toYouTubeEmbedUrl(url);
    }
    // إذا كان الرابط ينتمي لنطاقات تفرض حظر 403 على المتصفحات، نوجهه مباشرة للبروكسي
    if (Platform.OS === 'web' && shouldAutoProxy(url)) {
      return getProxyStreamUrl(url);
    }
    return url;
  }, [isSimulated247, virtualLivePos, liveChannel, channelSources, activeSourceIndex, rawStreamUrl]);

  // فترة سماح (Grace Period) مدتها 1800ms قبل إظهار شاشة المزامنة / التحميل لمنع الوميض عند التبديل السريع
  useEffect(() => {
    if (bufferingDebounceTimerRef.current) {
      clearTimeout(bufferingDebounceTimerRef.current);
      bufferingDebounceTimerRef.current = null;
    }

    if (isBuffering && !playbackError && currentStreamUrl) {
      bufferingDebounceTimerRef.current = setTimeout(() => {
        setShowBufferingOverlay(true);
      }, 1800);
    } else {
      setShowBufferingOverlay(false);
    }

    return () => {
      if (bufferingDebounceTimerRef.current) {
        clearTimeout(bufferingDebounceTimerRef.current);
        bufferingDebounceTimerRef.current = null;
      }
    };
  }, [isBuffering, playbackError, currentStreamUrl]);

  // مؤقت مهلة الانتظار (15 ثانية) لبدء البث المباشر على الشاشة
  useEffect(() => {
    if (streamTimeoutRef.current) {
      clearTimeout(streamTimeoutRef.current);
      streamTimeoutRef.current = null;
    }

    if (currentStreamUrl && isBuffering && !playbackError) {
      streamTimeoutRef.current = setTimeout(() => {
        if (isBuffering && !playbackError) {
          console.warn('[PlayerScreen] Playback timeout after 15s');
          setIsBuffering(false);
          setPlaybackError('تعذر تحميل البث على الشاشة');
        }
      }, 15000);
    }

    return () => {
      if (streamTimeoutRef.current) {
        clearTimeout(streamTimeoutRef.current);
        streamTimeoutRef.current = null;
      }
    };
  }, [currentStreamUrl, isBuffering, playbackError, retryKey, effectiveChannelId, activeSourceIndex]);

  // مهلة أمان لمؤشر التحميل عند تشغيل الأفلام والمسلسلات أو مشغلات التضمين لمنع بقائه عالقاً
  useEffect(() => {
    const sUrl = String(currentStreamUrl || '');
    const isEmbedOrVod =
      isVod ||
      sUrl.includes('/embed/') ||
      sUrl.includes('vidsrc') ||
      sUrl.includes('vidlink') ||
      sUrl.includes('youtube.com') ||
      sUrl.includes('youtu.be') ||
      sUrl.includes('archive.org');

    if (isEmbedOrVod && isBuffering) {
      const timer = setTimeout(() => {
        setIsBuffering(false);
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [currentStreamUrl, activeSourceIndex, isVod, isBuffering]);

  // مؤقت الإخفاء التلقائي لأزرار التحكم والشريط العلوي والسفلي (5 ثوانٍ)
  const controlsAutoHideTimerRef = useRef<any>(null);

  const resetControlsTimer = useCallback(() => {
    setShowOverlay(true);
    if (controlsAutoHideTimerRef.current) {
      clearTimeout(controlsAutoHideTimerRef.current);
      controlsAutoHideTimerRef.current = null;
    }
    controlsAutoHideTimerRef.current = setTimeout(() => {
      setShowOverlay(false);
    }, 5000);
  }, []);

  const resetOverlayTimer = resetControlsTimer;

  useEffect(() => {
    if (showSideMenu || showQualityModal || showEpisodesModal || showAudioModal || showSubtitleModal) {
      if (controlsAutoHideTimerRef.current) {
        clearTimeout(controlsAutoHideTimerRef.current);
        controlsAutoHideTimerRef.current = null;
      }
      return;
    }
    resetControlsTimer();
    return () => {
      if (controlsAutoHideTimerRef.current) {
        clearTimeout(controlsAutoHideTimerRef.current);
        controlsAutoHideTimerRef.current = null;
      }
    };
  }, [showSideMenu, showQualityModal, showEpisodesModal, showAudioModal, showSubtitleModal, resetControlsTimer]);

  // مؤقت الإخفاء التلقائي للقائمة الجانبية المنبثقة (6 ثوانٍ عند عدم النشاط)
  const sideMenuAutoHideTimerRef = useRef<any>(null);

  const resetSideMenuTimer = useCallback(() => {
    if (sideMenuAutoHideTimerRef.current) {
      clearTimeout(sideMenuAutoHideTimerRef.current);
      sideMenuAutoHideTimerRef.current = null;
    }
    if (showSideMenu) {
      sideMenuAutoHideTimerRef.current = setTimeout(() => {
        setShowSideMenu(false);
      }, 6000);
    }
  }, [showSideMenu]);

  useEffect(() => {
    resetSideMenuTimer();
    return () => {
      if (sideMenuAutoHideTimerRef.current) {
        clearTimeout(sideMenuAutoHideTimerRef.current);
        sideMenuAutoHideTimerRef.current = null;
      }
    };
  }, [showSideMenu, resetSideMenuTimer]);

  const handleGoBack = () => {
    if (Platform.OS === 'web' && typeof document !== 'undefined' && document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/home');
    }
  };

  // إبلاغ صامت في الخلفية عند فشل تشغيل قناة عالمية أو قناة عربية أساسية (fire-and-forget)
  const reportedBrokenUrlRef = useRef<string | null>(null);
  useEffect(() => {
    if (!playbackError || !currentStreamUrl) return;
    if (reportedBrokenUrlRef.current === currentStreamUrl) return;

    if (params.isGlobal === '1') {
      reportedBrokenUrlRef.current = currentStreamUrl;
      removeBrokenGlobalChannel(params.langCode, currentStreamUrl);
      fetch(`${BACKEND_BASE_URL}/api/global-channels/report-broken`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: currentStreamUrl }),
      }).catch(() => {});
      return;
    }

    if (params.type === 'channel' && !isSimulated247) {
      reportedBrokenUrlRef.current = currentStreamUrl;
      fetch(`${BACKEND_BASE_URL}/api/channels/report-broken`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: currentStreamUrl,
          channelId,
          channelName: channelTitle,
        }),
      }).catch(() => {});
    }
  }, [params.isGlobal, params.langCode, params.type, isSimulated247, playbackError, currentStreamUrl, channelId, channelTitle]);

  // التأكد من الخروج من ملء الشاشة عند تفكيك المشغل ومغادرته
  useEffect(() => {
    return () => {
      if (Platform.OS === 'web' && typeof document !== 'undefined' && document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
    };
  }, []);

  // مزامنة فهرس العنصر المحدد في القائمة المنبثقة عند فتحها أو تغيير القناة
  useEffect(() => {
    if (showSideMenu && !isVod) {
      if (sideMenuLevel === 'channels') {
        const curIdx = activeChannelList.findIndex((c) => c.id === effectiveChannelId);
        if (curIdx >= 0) {
          setFocusedDrawerChannelIndex(curIdx);
        }
      } else {
        const curCatIdx = navGroups.findIndex((g) => g.name === activeCategoryName);
        if (curCatIdx >= 0) {
          setFocusedDrawerCategoryIndex(curCatIdx);
        }
      }
    }
  }, [showSideMenu, sideMenuLevel, effectiveChannelId, activeCategoryName, activeChannelList, navGroups, isVod]);

  // تمرير تلقائي للقائمة المنبثقة ليبقى العنصر المحدد دائماً في منتصف المساحة المرئية
  useEffect(() => {
    if (showSideMenu && !isVod) {
      if (sideMenuLevel === 'channels' && focusedDrawerChannelIndex >= 0 && focusedDrawerChannelIndex < activeChannelList.length) {
        try {
          drawerChannelsScrollRef.current?.scrollToIndex({
            index: focusedDrawerChannelIndex,
            animated: false,
            viewPosition: 0.5,
          });
        } catch {}
      } else if (sideMenuLevel === 'categories' && focusedDrawerCategoryIndex >= 0) {
        const ITEM_HEIGHT = 56;
        const CONTAINER_HEIGHT = 520;
        const targetY = Math.max(0, focusedDrawerCategoryIndex * ITEM_HEIGHT - CONTAINER_HEIGHT / 2);
        drawerCategoriesScrollRef.current?.scrollTo({
          y: targetY,
          animated: false,
        });
      }
    }
  }, [showSideMenu, sideMenuLevel, focusedDrawerChannelIndex, focusedDrawerCategoryIndex, activeChannelList.length, isVod]);

  // دوال التحكم بالريموت داخل القائمة المنبثقة
  const handleDrawerArrowUp = useCallback(() => {
    if (!showSideMenu || isVod) return false;
    resetSideMenuTimer();
    if (sideMenuLevel === 'channels') {
      setFocusedDrawerChannelIndex((prev) => Math.max(0, prev - 1));
    } else {
      setFocusedDrawerCategoryIndex((prev) => Math.max(0, prev - 1));
    }
    return true;
  }, [showSideMenu, isVod, sideMenuLevel, resetSideMenuTimer]);

  const handleDrawerArrowDown = useCallback(() => {
    if (!showSideMenu || isVod) return false;
    resetSideMenuTimer();
    if (sideMenuLevel === 'channels') {
      setFocusedDrawerChannelIndex((prev) => Math.min(activeChannelList.length - 1, prev + 1));
    } else {
      setFocusedDrawerCategoryIndex((prev) => Math.min(navGroups.length - 1, prev + 1));
    }
    return true;
  }, [showSideMenu, isVod, sideMenuLevel, activeChannelList.length, navGroups.length, resetSideMenuTimer]);

  const handleDrawerArrowRight = useCallback(() => {
    if (!showSideMenu || isVod) return false;
    resetSideMenuTimer();
    if (sideMenuLevel === 'channels') {
      setSideMenuLevel('categories');
      const curCatIdx = navGroups.findIndex((g) => g.name === activeCategoryName);
      setFocusedDrawerCategoryIndex(curCatIdx >= 0 ? curCatIdx : 0);
      return true;
    }
    return false;
  }, [showSideMenu, isVod, sideMenuLevel, navGroups, activeCategoryName, resetSideMenuTimer]);

  const handleDrawerArrowLeft = useCallback(() => {
    if (!showSideMenu || isVod) return false;
    resetSideMenuTimer();
    if (sideMenuLevel === 'categories') {
      const targetGrp = navGroups[focusedDrawerCategoryIndex];
      if (targetGrp) {
        setActiveCategoryName(targetGrp.name);
        setActiveCategoryType(targetGrp.type);
        setSideMenuLevel('channels');
        setFocusedDrawerChannelIndex(0);
      }
      return true;
    }
    return false;
  }, [showSideMenu, isVod, sideMenuLevel, navGroups, focusedDrawerCategoryIndex, resetSideMenuTimer]);

  const handleDrawerEnter = useCallback(() => {
    if (!showSideMenuRef.current || isVod) return false;
    if (sideMenuLevelRef.current === 'channels') {
      const targetCh = activeChannelListRef.current[focusedDrawerChannelIndexRef.current];
      if (targetCh) {
        switchLiveChannel(targetCh);
        setShowSideMenu(false); // إغلاق القائمة فوراً ليعود البث بملء الشاشة مباشرة
      }
    } else {
      const targetGrp = navGroupsRef.current[focusedDrawerCategoryIndexRef.current];
      if (targetGrp) {
        setActiveCategoryName(targetGrp.name);
        setActiveCategoryType(targetGrp.type);
        setSideMenuLevel('channels');
        setFocusedDrawerChannelIndex(0);
        resetSideMenuTimer();
      }
    }
    return true;
  }, [isVod, switchLiveChannel, resetSideMenuTimer]);

  const isEmbed = useMemo(() => {
    return isEmbedStreamUrl(currentStreamUrl);
  }, [currentStreamUrl]);

  // قائمة أزرار التحكم السفلية لتسهيل التنقل الأفقي
  const bottomControlOrder: BottomControlTarget[] = useMemo(() => {
    const isLive = playbackState?.isLive || (playbackState?.duration ?? 0) <= 0;
    if (isLive) {
      return ['playPause', 'audio', 'subtitles', 'aspectRatio'];
    }
    return ['seekbar', 'playPause', 'rewind', 'forward', 'audio', 'subtitles', 'aspectRatio'];
  }, [playbackState?.isLive, playbackState?.duration]);

  // تبديل نسبة العرض
  const handleToggleAspectRatio = useCallback(() => {
    setContentFit((prev) => {
      if (prev === 'contain') return 'cover';
      if (prev === 'cover') return 'fill';
      return 'contain';
    });
    showOsd(
      contentFit === 'contain'
        ? 'نسبة العرض: تعبئة وقص (Cover)'
        : contentFit === 'cover'
        ? 'نسبة العرض: تمدد الشاشة (Fill)'
        : 'نسبة العرض: ملء نسبي (Contain)',
      'aspect-ratio'
    );
  }, [contentFit, showOsd]);

  // إدارة التنقل الموحد بالريموت كنترول ولوحة المفاتيح عبر useTVRemoteNavigation
  useTVRemoteNavigation({
    onBack: () => {
      // 0. الخروج الفوري عند تشغيل إعلان في قنوات بث 24/7
      if (isSimulated247 && isAdPlaying) {
        finishAd();
        handleGoBack();
        return true;
      }
      // 1. إغلاق القوائم المنبثقة أولاً
      if (showAudioModal) {
        setShowAudioModal(false);
        resetOverlayTimer();
        return true;
      }
      if (showSubtitleModal) {
        setShowSubtitleModal(false);
        resetOverlayTimer();
        return true;
      }
      if (showSideMenu) {
        if (sideMenuLevel === 'channels') {
          setSideMenuLevel('categories');
        } else {
          setShowSideMenu(false);
        }
        return true;
      }
      if (showEpisodesModal) {
        setShowEpisodesModal(false);
        resetOverlayTimer();
        return true;
      }
      if (showQualityModal) {
        setShowQualityModal(false);
        resetOverlayTimer();
        return true;
      }
      // 2. إذا كانت واجهة التحكم ظاهرة، إخفاؤها
      if (showOverlay) {
        setShowOverlay(false);
        return true;
      }
      // 3. الخروج من المشغل
      handleGoBack();
      return true;
    },
    onChannelUp: () => {
      if (!isVod && !showSideMenu && !showQualityModal && !showEpisodesModal && !showAudioModal && !showSubtitleModal) {
        handleZapNext();
      }
    },
    onChannelDown: () => {
      if (!isVod && !showSideMenu && !showQualityModal && !showEpisodesModal && !showAudioModal && !showSubtitleModal) {
        handleZapPrev();
      }
    },
    onArrowUp: () => {
      if (showSideMenu && !isVod) {
        handleDrawerArrowUp();
        return;
      }
      if (showAudioModal || showSubtitleModal || showQualityModal || showEpisodesModal) {
        return;
      }
      if (showOverlay) {
        resetOverlayTimer();
        if (focusedControlSection === 'bottom') {
          setFocusedControlSection('top');
          return;
        }
      }
      if (!isVod && !showSideMenu) {
        handleZapNext();
      }
    },
    onArrowDown: () => {
      if (showSideMenu && !isVod) {
        handleDrawerArrowDown();
        return;
      }
      if (showAudioModal || showSubtitleModal || showQualityModal || showEpisodesModal) {
        return;
      }
      if (showOverlay && !isEmbed) {
        resetOverlayTimer();
        if (focusedControlSection === 'top') {
          setFocusedControlSection('bottom');
          return;
        }
      }
      if (!isVod && !showSideMenu) {
        handleZapPrev();
      }
    },
    onArrowRight: () => {
      if (showSideMenu && !isVod) {
        handleDrawerArrowRight();
        return;
      }
      if (showAudioModal || showSubtitleModal || showQualityModal || showEpisodesModal) {
        return;
      }
      // عند اختفاء الواجهة: تقديم 10 ثوانٍ مع OSD
      if (!showOverlay) {
        if (!isEmbed) {
          const isLive = playbackState?.isLive || (playbackState?.duration ?? 0) <= 0;
          if (!isLive) {
            playerRef.current?.seekBy(10);
            showOsd('+10 ثوانٍ', 'forward-10');
            return;
          }
        }
        return;
      }
      resetOverlayTimer();
      // عند ظهور الواجهة والشريط العلوي محدد لقنوات 24/7
      if (focusedControlSection === 'top' && isSimulated247) {
        if (focusedTopTarget === 'back') {
          setFocusedTopTarget('sync');
        } else if (focusedTopTarget === 'sync' && hasMultiQuality) {
          setFocusedTopTarget('quality');
        }
        return;
      }
      // عند ظهور الواجهة والشريط السفلي محدد
      if (focusedControlSection === 'bottom' && !isEmbed) {
        const curIdx = bottomControlOrder.indexOf(focusedBottomTarget);
        if (curIdx >= 0 && curIdx < bottomControlOrder.length - 1) {
          setFocusedBottomTarget(bottomControlOrder[curIdx + 1]);
        }
        return;
      }
      if (!isVod && !isSimulated247) {
        const curIdx = activeChannelListRef.current.findIndex((c) => c.id === effectiveChannelId);
        setFocusedDrawerChannelIndex(curIdx >= 0 ? curIdx : 0);
        setSideMenuLevel('channels');
        setShowSideMenu(true);
      }
    },
    onArrowLeft: () => {
      if (showSideMenu && !isVod) {
        handleDrawerArrowLeft();
        return;
      }
      if (showAudioModal || showSubtitleModal || showQualityModal || showEpisodesModal) {
        return;
      }
      // عند اختفاء الواجهة: تأخير 10 ثوانٍ مع OSD
      if (!showOverlay) {
        if (!isEmbed) {
          const isLive = playbackState?.isLive || (playbackState?.duration ?? 0) <= 0;
          if (!isLive) {
            playerRef.current?.seekBy(-10);
            showOsd('-10 ثوانٍ', 'replay-10');
            return;
          }
        }
        return;
      }
      resetOverlayTimer();
      // عند ظهور الواجهة والشريط العلوي محدد لقنوات 24/7
      if (focusedControlSection === 'top' && isSimulated247) {
        if (focusedTopTarget === 'quality') {
          setFocusedTopTarget('sync');
        } else if (focusedTopTarget === 'sync') {
          setFocusedTopTarget('back');
        }
        return;
      }
      // عند ظهور الواجهة والشريط السفلي محدد
      if (focusedControlSection === 'bottom' && !isEmbed) {
        const curIdx = bottomControlOrder.indexOf(focusedBottomTarget);
        if (curIdx > 0) {
          setFocusedBottomTarget(bottomControlOrder[curIdx - 1]);
        }
        return;
      }
    },
    onEnter: () => {
      if (showSideMenu && !isVod) {
        handleDrawerEnter();
        return;
      }
      if (showAudioModal || showSubtitleModal || showQualityModal || showEpisodesModal) {
        return;
      }
      // إذا كانت الواجهة مخفية: إظهارها أو تبديل التشغيل
      if (!showOverlay) {
        setShowOverlay(true);
        resetOverlayTimer();
        return;
      }
      resetOverlayTimer();
      // إذا كان التركيز في القسم العلوي لقنوات 24/7
      if (focusedControlSection === 'top' && isSimulated247) {
        if (focusedTopTarget === 'sync') {
          handleSyncToLive();
          return;
        }
        if (focusedTopTarget === 'back') {
          handleGoBack();
          return;
        }
        if (focusedTopTarget === 'quality') {
          setShowQualityModal(true);
          return;
        }
      }
      // إذا كان التركيز في القسم السفلي
      if (focusedControlSection === 'bottom' && !isEmbed) {
        switch (focusedBottomTarget) {
          case 'seekbar':
            // ضغط زر OK على شريط التقدم يقدم 10 ثوانٍ
            playerRef.current?.seekBy(10);
            showOsd('+10 ثوانٍ', 'forward-10');
            break;
          case 'playPause':
            playerRef.current?.togglePlayPause();
            showOsd(playbackState?.isPlaying ? 'إيقاف مؤقت' : 'تشغيل', playbackState?.isPlaying ? 'pause' : 'play-arrow');
            break;
          case 'rewind':
            playerRef.current?.seekBy(-10);
            showOsd('-10 ثوانٍ', 'replay-10');
            break;
          case 'forward':
            playerRef.current?.seekBy(10);
            showOsd('+10 ثوانٍ', 'forward-10');
            break;
          case 'audio':
            setShowAudioModal(true);
            break;
          case 'subtitles':
            setShowSubtitleModal(true);
            break;
          case 'aspectRatio':
            handleToggleAspectRatio();
            break;
        }
        return;
      }
      if (!isVod && !isSimulated247 && !showSideMenu) {
        const curIdx = activeChannelListRef.current.findIndex((c) => c.id === effectiveChannelId);
        setFocusedDrawerChannelIndex(curIdx >= 0 ? curIdx : 0);
        setSideMenuLevel('channels');
        setShowSideMenu(true);
      }
    },
    onAnyKey: resetOverlayTimer,
  });

  const [switchToast, setSwitchToast] = useState<string | null>(null);

  // التبديل التلقائي للمصدر البديل عند حدوث خطأ
  const handlePlayerError = useCallback(
    (errorMsg: string) => {
      if (channelSources.length > 1 && activeSourceIndex + 1 < channelSources.length) {
        // يوجد مصدر تالٍ: ننتقل إليه تلقائياً مع إشعار صغير ومؤشر تحميل
        setSwitchToast('المصدر غير متاح، جاري الانتقال للمصدر التالي...');
        setTimeout(() => {
          setSwitchToast(null);
        }, 3500);

        setIsBuffering(true);
        setPlaybackError(null);
        setActiveSourceIndex((prev) => prev + 1);
      } else {
        // تم استنفاد جميع المصادر المتاحة أو لا توجد مصادر بديلة
        setIsBuffering(false);
        setSwitchToast(null);
        setPlaybackError(errorMsg || (isVod ? 'عذراً، هذا العمل غير متوفر للمشاهدة حالياً' : 'تعذر تشغيل هذا البث حالياً'));
      }
    },
    [channelSources, activeSourceIndex]
  );

  const handleRetry = () => {
    setActiveSourceIndex(0);
    setPlaybackError(null);
    setIsBuffering(true);
    setRetryKey((prev) => prev + 1);
    resetOverlayTimer();
  };

  const hasMultiQuality = channelSources.length > 1 || hlsLevels.length > 1;

  return (
    <View style={styles.rootContainer}>
      {/* 1. مشغل الفيديو HLS */}
      {currentStreamUrl && !playbackError ? (
        <View
          style={[
            StyleSheet.absoluteFill,
            isSimulated247 && isAdPlaying && { opacity: 0, pointerEvents: 'none' },
          ]}
        >
          <TVPlayer
            ref={playerRef}
            key={`tv-player-${retryKey}-${activeSourceIndex}-${isSimulated247 ? 'simulated' : effectiveChannelId}`}
            streamUrl={currentStreamUrl}
            contentFit={contentFit}
            selectedLevel={selectedHlsLevel}
            onLevelsLoaded={(levels) => setHlsLevels(levels)}
            onPlaybackStateChange={(state) => setPlaybackState(state)}
            style={StyleSheet.absoluteFill}
            onBuffering={(buffering) => setIsBuffering(buffering)}
            onError={handlePlayerError}
            onEnded={handleEpisodeEnded}
          />
        </View>
      ) : !currentStreamUrl ? (
        <View style={styles.noUrlBox}>
          <MaterialIcons name="link-off" size={64} color="#ef4444" />
          <Text style={styles.noUrlText}>رابط تشغيل القناة غير متوفر</Text>
        </View>
      ) : null}

      {/* مشغل الإعلانات الذكي لقنوات بث 24/7 حصراً بطبقة علوية دون unmount لمشغل يوتيوب */}
      {isSimulated247 && isAdPlaying && activeAd && (
        <View style={styles.adOverlayContainer} pointerEvents="box-none">
          <AdVideoPlayer
            videoUrl={activeAd.rule.videoUrl}
            contentFit={contentFit}
            onEnded={finishAd}
            onError={finishAd}
          />
          <View style={styles.adBadgeContainer} pointerEvents="none">
            <MaterialIcons name="campaign" size={18} color="#38bdf8" />
            <Text style={styles.adBadgeText}>
              {`فاصل إعلاني • ${adCountdown} ثانية`}
            </Text>
          </View>
        </View>
      )}

      {/* مؤشر جلب السيرفرات الهجينة الذكية */}
      {isLoadingSources && (
        <View style={styles.loadingSourcesOverlay}>
          <ActivityIndicator size="small" color="#38bdf8" />
          <Text style={styles.loadingSourcesText}>
            جاري جلب أفضل سيرفرات المشاهدة...
          </Text>
        </View>
      )}

      {/* 2. طبقة حساسة للنقر لاستعادة الواجهة عند اختفائها وفتح قائمة القنوات بالريموت */}
      {!showSideMenu && !playbackError && !showQualityModal && !(isSimulated247 && isAdPlaying) && (
        <Pressable
          hasTVPreferredFocus={!showSideMenu && !playbackError}
          focusable={true}
          accessible={true}
          onPress={() => {
            resetOverlayTimer();
            if (!isVod && !showSideMenu) {
              const curIdx = activeChannelList.findIndex((c) => c.id === effectiveChannelId);
              setFocusedDrawerChannelIndex(curIdx >= 0 ? curIdx : 0);
              setSideMenuLevel('channels');
              setShowSideMenu(true);
            }
          }}
          style={[StyleSheet.absoluteFill, { backgroundColor: 'transparent' }]}
        >
          <View style={[StyleSheet.absoluteFill, { backgroundColor: 'transparent' }]} />
        </Pressable>
      )}

      {/* 3. عناصر التحكم العائمة العلوية مع دعم المنطقة الآمنة للهاتف والتلفاز */}
      {!showSideMenu && showOverlay && !playbackError && (
        <View
          style={[
            styles.overlayBar,
            {
              paddingTop: Math.max(insets.top, 16) + (Platform.OS === 'android' ? 8 : 0),
              paddingHorizontal: Math.max(insets.left, insets.right, 24),
            },
          ]}
        >
          <View style={styles.controlsRow}>
            {/* زر الخروج */}
            <Pressable
              hasTVPreferredFocus={!showQualityModal}
              onPress={handleGoBack}
              style={({ focused }) => [
                styles.overlayBtn,
                (focused || (focusedControlSection === 'top' && focusedTopTarget === 'back')) && styles.overlayBtnFocused,
              ]}
            >
              {({ focused }) => {
                const isBtnFocused = focused || (focusedControlSection === 'top' && focusedTopTarget === 'back');
                return (
                  <View style={styles.btnRow}>
                    <MaterialIcons
                      name="arrow-back"
                      size={22}
                      color={isBtnFocused ? '#000000' : '#ffffff'}
                    />
                    <Text style={[styles.overlayBtnText, isBtnFocused && styles.overlayBtnTextFocused]}>
                      خروج
                    </Text>
                  </View>
                );
              }}
            </Pressable>

            {/* عنوان وشعار القناة أو العمل */}
            {effectiveTitle ? (
              <View style={styles.titleBadge}>
                {isSimulated247 && (
                  <View style={{ backgroundColor: '#ef4444', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, marginRight: 6 }}>
                    <Text style={{ color: '#ffffff', fontSize: 11, fontWeight: 'bold' }}>مباشر LIVE</Text>
                  </View>
                )}
                <ChannelLogo
                  uri={effectiveLogo}
                  name={effectiveTitle}
                  size={26}
                  style={styles.playerChannelLogo}
                />
                <Text numberOfLines={1} style={styles.titleBadgeText}>
                  {effectiveTitle}
                  {isTvSeries && seasons.length > 0
                    ? ` (الموسم ${selectedSeason} • حلقة ${selectedEpisode})`
                    : ''}
                </Text>
              </View>
            ) : null}

            {/* زر مزامنة البث المباشر (لقنوات المسلسلات 24/7 فقط) */}
            {isSimulated247 && (
              <Pressable
                onPress={() => {
                  handleSyncToLive();
                  resetOverlayTimer();
                }}
                style={({ focused }: any) => [
                  styles.syncLiveBtn,
                  (focused || (focusedControlSection === 'top' && focusedTopTarget === 'sync')) && styles.syncLiveBtnFocused,
                ]}
              >
                {({ focused }: any) => {
                  const isBtnFocused = Boolean(focused) || (focusedControlSection === 'top' && focusedTopTarget === 'sync');
                  return (
                    <View style={styles.btnRow}>
                      <MaterialIcons
                        name="sync"
                        size={18}
                        color={isBtnFocused ? '#000000' : '#10b981'}
                      />
                      <Text style={[styles.syncLiveBtnText, isBtnFocused && styles.syncLiveBtnTextFocused]}>
                        مزامنة البث
                      </Text>
                    </View>
                  );
                }}
              </Pressable>
            )}

            {/* زر اختيار المواسم والحلقات للمسلسلات */}
            {isTvSeries && seasons.length > 0 ? (
              <Pressable
                onPress={() => {
                  setShowEpisodesModal(true);
                  resetOverlayTimer();
                }}
                style={({ focused }) => [
                  styles.episodesBtn,
                  focused && styles.overlayBtnFocused,
                ]}
              >
                {({ focused }) => (
                  <View style={styles.btnRow}>
                    <MaterialIcons
                      name="video-library"
                      size={20}
                      color={focused ? '#000000' : '#c084fc'}
                    />
                    <Text
                      style={[
                        styles.episodesBtnText,
                        focused && styles.overlayBtnTextFocused,
                      ]}
                    >
                      الحلقات (S{selectedSeason}E{selectedEpisode})
                    </Text>
                  </View>
                )}
              </Pressable>
            ) : null}

            {/* زر الجودة والمصادر / السيرفرات */}
            {hasMultiQuality ? (
              <Pressable
                onPress={() => {
                  setShowQualityModal(true);
                  resetOverlayTimer();
                }}
                style={({ focused }) => [
                  styles.qualityBtn,
                  (focused || (focusedControlSection === 'top' && focusedTopTarget === 'quality')) && styles.overlayBtnFocused,
                ]}
              >
                {({ focused }) => {
                  const isBtnFocused = focused || (focusedControlSection === 'top' && focusedTopTarget === 'quality');
                  return (
                    <View style={styles.btnRow}>
                      <MaterialIcons
                        name="tune"
                        size={20}
                        color={isBtnFocused ? '#000000' : '#38bdf8'}
                      />
                      <Text style={[styles.qualityBtnText, isBtnFocused && styles.overlayBtnTextFocused]}>
                        السيرفرات / الجودة
                      </Text>
                    </View>
                  );
                }}
              </Pressable>
            ) : null}

            {/* زر دليل القنوات والتنقل السريع للقنوات التلفزيونية */}
            {!isVod && !isSimulated247 && (
              <Pressable
                onPress={() => {
                  setSideMenuLevel('channels');
                  setShowSideMenu(true);
                  resetOverlayTimer();
                }}
                style={({ focused }) => [
                  styles.channelsListBtn,
                  focused && styles.overlayBtnFocused,
                ]}
              >
                {({ focused }) => (
                  <View style={styles.btnRow}>
                    <MaterialIcons
                      name="menu"
                      size={20}
                      color={focused ? '#000000' : '#38bdf8'}
                    />
                    <Text
                      style={[
                        styles.channelsListBtnText,
                        focused && styles.overlayBtnTextFocused,
                      ]}
                    >
                      دليل القنوات ☰
                    </Text>
                  </View>
                )}
              </Pressable>
            )}

            {/* زر المفضلة */}
            {effectiveChannelId ? (
              <Pressable
                onPress={() => {
                  toggleFavorite({
                    id: effectiveChannelId,
                    title: effectiveTitle,
                    name: effectiveTitle,
                    logo: effectiveLogo,
                    poster: effectiveLogo,
                    url: currentStreamUrl,
                    type: isVod ? (isTvSeries ? 'tv' : 'movie') : 'channel',
                    tmdbId: params.tmdbId ? Number(params.tmdbId) : undefined,
                    imdbId: params.imdbId,
                    season: selectedSeason,
                    episode: selectedEpisode,
                  });
                  resetOverlayTimer();
                }}
                style={({ focused }) => [
                  styles.favoriteBtn,
                  isFavorite && styles.favoriteBtnActive,
                  focused && styles.overlayBtnFocused,
                ]}
              >
                {({ focused }) => (
                  <View style={styles.btnRow}>
                    <MaterialIcons
                      name={isFavorite ? 'star' : 'star-border'}
                      size={22}
                      color={
                        focused
                          ? '#000000'
                          : isFavorite
                          ? '#eab308'
                          : '#ffffff'
                      }
                    />
                    <Text
                      style={[
                        styles.favoriteText,
                        isFavorite && styles.favoriteTextActive,
                        focused && styles.overlayBtnTextFocused,
                      ]}
                    >
                      {isFavorite ? 'مفضلة' : 'إضافة للمفضلة'}
                    </Text>
                  </View>
                )}
              </Pressable>
            ) : null}
          </View>

          <View style={styles.helpHint}>
            <Text style={styles.helpHintText}>الأسهم أو CH+/- للتبديل • OK لدليل القنوات</Text>
          </View>
        </View>
      )}

      {/* 4. قائمة التبديل بين الجودات والمصادر (Modal / Overlay) */}
      {showQualityModal && (
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={styles.modalTitleRow}>
                <MaterialIcons name="settings-input-antenna" size={24} color="#38bdf8" />
                <Text style={styles.modalTitle}>إعدادات البث والجودة</Text>
              </View>
              <Text style={styles.modalSub}>{channelTitle}</Text>
            </View>

            <ScrollView style={styles.modalScroll} showsVerticalScrollIndicator={false}>
              {/* قسم 1: مصادر وروابط البث المختلفة للقناة */}
              {channelSources.length > 1 && (
                <View style={styles.modalSection}>
                  <Text style={styles.sectionHeader}>مصادر البث المتاحة:</Text>
                  <View style={styles.optionsWrap}>
                    {channelSources.map((src, idx) => {
                      const isCurrentSource = idx === activeSourceIndex;
                      const sLabel = String(src?.label || '');
                      const sUrl = String(src?.url || '');
                      const isYouTube =
                        sLabel.includes('يوتيوب') || sUrl.includes('youtube');
                      const isDailymotion =
                        sLabel.includes('ديلي موشن') || sUrl.includes('dailymotion');
                      const isArchive =
                        sLabel.includes('أرشيف') || sUrl.includes('archive.org');
                      const isDirect = sLabel.includes('مباشر');

                      return (
                        <Pressable
                          key={`source-${idx}`}
                          hasTVPreferredFocus={isCurrentSource}
                          onPress={() => {
                            setActiveSourceIndex(idx);
                            setIsBuffering(true);
                            setPlaybackError(null);
                          }}
                          style={({ focused }) => [
                            styles.optionChip,
                            isCurrentSource && styles.optionChipActive,
                            focused && styles.optionChipFocused,
                          ]}
                        >
                          {({ focused }) => (
                            <View style={styles.optionContent}>
                              {isCurrentSource ? (
                                <MaterialIcons
                                  name="check"
                                  size={18}
                                  color={focused ? '#000000' : '#38bdf8'}
                                />
                              ) : isYouTube ? (
                                <MaterialIcons
                                  name="ondemand-video"
                                  size={18}
                                  color={focused ? '#000000' : '#ef4444'}
                                />
                              ) : isDailymotion ? (
                                <MaterialIcons
                                  name="video-collection"
                                  size={18}
                                  color={focused ? '#000000' : '#0066dc'}
                                />
                              ) : isArchive ? (
                                <MaterialIcons
                                  name="cloud-download"
                                  size={18}
                                  color={focused ? '#000000' : '#38bdf8'}
                                />
                              ) : isDirect ? (
                                <MaterialIcons
                                  name="videocam"
                                  size={18}
                                  color={focused ? '#000000' : '#10b981'}
                                />
                              ) : (
                                <MaterialIcons
                                  name="dns"
                                  size={18}
                                  color={focused ? '#000000' : '#c084fc'}
                                />
                              )}
                              <Text
                                style={[
                                  styles.optionText,
                                  isCurrentSource && styles.optionTextActive,
                                  focused && styles.optionTextFocused,
                                ]}
                              >
                                {src.label}
                              </Text>
                            </View>
                          )}
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              )}

              {/* قسم 2: مستويات جودة البث المتوفرة */}
              {hlsLevels.length > 1 && (
                <View style={styles.modalSection}>
                  <Text style={styles.sectionHeader}>خيارات جودة البث:</Text>
                  <View style={styles.optionsWrap}>
                    {hlsLevels.map((lvl) => {
                      const isCurrentLevel = lvl.id === selectedHlsLevel;
                      return (
                        <Pressable
                          key={`hls-lvl-${lvl.id}`}
                          onPress={() => setSelectedHlsLevel(lvl.id)}
                          style={({ focused }) => [
                            styles.optionChip,
                            isCurrentLevel && styles.optionChipActive,
                            focused && styles.optionChipFocused,
                          ]}
                        >
                          {({ focused }) => (
                            <View style={styles.optionContent}>
                              {isCurrentLevel && (
                                <MaterialIcons
                                  name="check"
                                  size={18}
                                  color={focused ? '#000000' : '#38bdf8'}
                                />
                              )}
                              <Text
                                style={[
                                  styles.optionText,
                                  isCurrentLevel && styles.optionTextActive,
                                  focused && styles.optionTextFocused,
                                ]}
                              >
                                {lvl.label}
                              </Text>
                            </View>
                          )}
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              )}
            </ScrollView>

            {/* زر إغلاق القائمة */}
            <Pressable
              onPress={() => setShowQualityModal(false)}
              style={({ focused }) => [
                styles.modalCloseBtn,
                focused && styles.modalCloseBtnFocused,
              ]}
            >
              {({ focused }) => (
                <View style={styles.btnRow}>
                  <MaterialIcons
                    name="check-circle"
                    size={20}
                    color={focused ? '#000000' : '#ffffff'}
                  />
                  <Text
                    style={[
                      styles.modalCloseBtnText,
                      focused && styles.modalCloseBtnTextFocused,
                    ]}
                  >
                    حفظ ومتابعة المشاهدة
                  </Text>
                </View>
              )}
            </Pressable>
          </View>
        </View>
      )}

      {/* 4.ب. قائمة المواسم والحلقات للمسلسلات */}
      {showEpisodesModal && (
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxHeight: '85%' }]}>
            <View style={styles.modalHeader}>
              <View style={styles.modalTitleRow}>
                <MaterialIcons name="video-library" size={24} color="#c084fc" />
                <Text style={styles.modalTitle}>المواسم والحلقات</Text>
              </View>
              <Text style={styles.modalSub}>{channelTitle}</Text>
            </View>

            {/* أزرار اختيار الموسم */}
            {seasons.length > 1 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ maxHeight: 52, marginBottom: 14 }}
                contentContainerStyle={{ gap: 8, paddingHorizontal: 4 }}
              >
                {seasons.map((s) => {
                  const isCurrent = s.season === selectedSeason;
                  return (
                    <Pressable
                      key={`season-tab-${s.season}`}
                      onPress={() => setSelectedSeason(s.season)}
                      style={[
                        styles.optionChip,
                        isCurrent && { backgroundColor: '#7c3aed', borderColor: '#c084fc' },
                      ]}
                    >
                      <Text
                        style={[
                          styles.optionText,
                          isCurrent && { color: '#ffffff', fontWeight: '800' },
                        ]}
                      >
                        الموسم {s.season}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}

            {/* قائمة حلقات الموسم المختار */}
            <ScrollView style={styles.modalScroll} showsVerticalScrollIndicator={false}>
              <View style={styles.optionsWrap}>
                {seasons
                  .find((s) => s.season === selectedSeason)
                  ?.episodes.map((ep) => {
                    const isCurrentEp =
                      selectedSeason === ep.season && selectedEpisode === ep.number;
                    return (
                      <Pressable
                        key={`ep-${ep.season}-${ep.number}`}
                        hasTVPreferredFocus={isCurrentEp}
                        onPress={() => handleSelectEpisode(ep.season, ep.number)}
                        style={({ focused }) => [
                          styles.optionChip,
                          isCurrentEp && { backgroundColor: '#7c3aed', borderColor: '#c084fc' },
                          focused && styles.optionChipFocused,
                        ]}
                      >
                        {({ focused }) => (
                          <View style={styles.optionContent}>
                            {isCurrentEp && (
                              <MaterialIcons
                                name="play-circle-filled"
                                size={18}
                                color={focused ? '#000000' : '#c084fc'}
                              />
                            )}
                            <Text
                              style={[
                                styles.optionText,
                                isCurrentEp && styles.optionTextActive,
                                focused && styles.optionTextFocused,
                              ]}
                            >
                              الحلقة {ep.number}: {ep.name}
                            </Text>
                          </View>
                        )}
                      </Pressable>
                    );
                  })}
              </View>
            </ScrollView>

            {/* زر إغلاق */}
            <Pressable
              onPress={() => setShowEpisodesModal(false)}
              style={({ focused }) => [
                styles.modalCloseBtn,
                focused && styles.modalCloseBtnFocused,
              ]}
            >
              <Text style={styles.modalCloseBtnText}>إغلاق</Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* 4.ج. نافذة اختيار مسار الصوت وكتم الصوت (Audio Tracks Modal) */}
      {showAudioModal && (
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={styles.modalTitleRow}>
                <MaterialIcons name="volume-up" size={24} color="#38bdf8" />
                <Text style={styles.modalTitle}>إعدادات الصوت ومسارات البث</Text>
              </View>
              <Text style={styles.modalSub}>{channelTitle}</Text>
            </View>

            <ScrollView style={styles.modalScroll} showsVerticalScrollIndicator={false}>
              {/* خيار كتم / رفع الصوت */}
              <View style={styles.modalSection}>
                <Text style={styles.sectionHeader}>حالة الصوت:</Text>
                <Pressable
                  hasTVPreferredFocus={true}
                  onPress={() => {
                    playerRef.current?.toggleMute();
                    resetOverlayTimer();
                  }}
                  style={({ focused }) => [
                    styles.optionChip,
                    playbackState?.isMuted && styles.optionChipActive,
                    focused && styles.optionChipFocused,
                  ]}
                >
                  {({ focused }) => (
                    <View style={styles.optionContent}>
                      <MaterialIcons
                        name={playbackState?.isMuted ? 'volume-off' : 'volume-up'}
                        size={20}
                        color={focused ? '#000000' : playbackState?.isMuted ? '#ef4444' : '#10b981'}
                      />
                      <Text
                        style={[
                          styles.optionText,
                          playbackState?.isMuted && styles.optionTextActive,
                          focused && styles.optionTextFocused,
                        ]}
                      >
                        {playbackState?.isMuted ? 'الصوت مكتوم (اضغط لإلغاء الكتم)' : 'الصوت مفعل (اضغط للكتم)'}
                      </Text>
                    </View>
                  )}
                </Pressable>
              </View>

              {/* قائمة المسارات الصوتية */}
              <View style={styles.modalSection}>
                <Text style={styles.sectionHeader}>المسارات الصوتية المتوفرة:</Text>
                {playbackState?.audioTracks && playbackState.audioTracks.length > 0 ? (
                  <View style={styles.optionsWrap}>
                    {playbackState.audioTracks.map((trk) => {
                      const isCurrentTrack = trk.id === playbackState.selectedAudioTrackId;
                      return (
                        <Pressable
                          key={`audio-trk-${trk.id}`}
                          onPress={() => {
                            playerRef.current?.selectAudioTrack(trk.id);
                            setShowAudioModal(false);
                            resetOverlayTimer();
                            showOsd(`تم اختيار: ${trk.label}`, 'volume-up');
                          }}
                          style={({ focused }) => [
                            styles.optionChip,
                            isCurrentTrack && styles.optionChipActive,
                            focused && styles.optionChipFocused,
                          ]}
                        >
                          {({ focused }) => (
                            <View style={styles.optionContent}>
                              {isCurrentTrack && (
                                <MaterialIcons
                                  name="check"
                                  size={18}
                                  color={focused ? '#000000' : '#38bdf8'}
                                />
                              )}
                              <Text
                                style={[
                                  styles.optionText,
                                  isCurrentTrack && styles.optionTextActive,
                                  focused && styles.optionTextFocused,
                                ]}
                              >
                                {trk.label} {trk.language ? `(${trk.language.toUpperCase()})` : ''}
                              </Text>
                            </View>
                          )}
                        </Pressable>
                      );
                    })}
                  </View>
                ) : (
                  <Text style={{ color: '#94a3b8', fontSize: 13, marginTop: 4 }}>
                    المسار الافتراضي فقط متاح لهذا البث
                  </Text>
                )}
              </View>
            </ScrollView>

            <Pressable
              onPress={() => setShowAudioModal(false)}
              style={({ focused }) => [
                styles.modalCloseBtn,
                focused && styles.modalCloseBtnFocused,
              ]}
            >
              <Text style={styles.modalCloseBtnText}>إغلاق</Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* 4.د. نافذة اختيار مسار الترجمة (Subtitles Modal) */}
      {showSubtitleModal && (
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={styles.modalTitleRow}>
                <MaterialIcons name="subtitles" size={24} color="#38bdf8" />
                <Text style={styles.modalTitle}>إعدادات الترجمة (Subtitles)</Text>
              </View>
              <Text style={styles.modalSub}>{channelTitle}</Text>
            </View>

            <ScrollView style={styles.modalScroll} showsVerticalScrollIndicator={false}>
              <View style={styles.modalSection}>
                <Text style={styles.sectionHeader}>خيارات الترجمة:</Text>
                <View style={styles.optionsWrap}>
                  {/* خيار إيقاف الترجمة */}
                  <Pressable
                    hasTVPreferredFocus={playbackState?.selectedSubtitleTrackId === null}
                    onPress={() => {
                      playerRef.current?.selectSubtitleTrack(null);
                      setShowSubtitleModal(false);
                      resetOverlayTimer();
                      showOsd('تم إيقاف الترجمة', 'subtitles-off');
                    }}
                    style={({ focused }) => [
                      styles.optionChip,
                      playbackState?.selectedSubtitleTrackId === null && styles.optionChipActive,
                      focused && styles.optionChipFocused,
                    ]}
                  >
                    {({ focused }) => (
                      <View style={styles.optionContent}>
                        {playbackState?.selectedSubtitleTrackId === null && (
                          <MaterialIcons
                            name="check"
                            size={18}
                            color={focused ? '#000000' : '#38bdf8'}
                          />
                        )}
                        <Text
                          style={[
                            styles.optionText,
                            playbackState?.selectedSubtitleTrackId === null && styles.optionTextActive,
                            focused && styles.optionTextFocused,
                          ]}
                        >
                          إيقاف الترجمة (Off)
                        </Text>
                      </View>
                    )}
                  </Pressable>

                  {/* قائمة مسارات الترجمة المتوفرة */}
                  {playbackState?.subtitleTracks && playbackState.subtitleTracks.length > 0 ? (
                    playbackState.subtitleTracks.map((trk) => {
                      const isCurrentTrack = trk.id === playbackState.selectedSubtitleTrackId;
                      return (
                        <Pressable
                          key={`sub-trk-${trk.id}`}
                          onPress={() => {
                            playerRef.current?.selectSubtitleTrack(trk.id);
                            setShowSubtitleModal(false);
                            resetOverlayTimer();
                            showOsd(`تم تفعيل: ${trk.label}`, 'subtitles');
                          }}
                          style={({ focused }) => [
                            styles.optionChip,
                            isCurrentTrack && styles.optionChipActive,
                            focused && styles.optionChipFocused,
                          ]}
                        >
                          {({ focused }) => (
                            <View style={styles.optionContent}>
                              {isCurrentTrack && (
                                <MaterialIcons
                                  name="check"
                                  size={18}
                                  color={focused ? '#000000' : '#38bdf8'}
                                />
                              )}
                              <Text
                                style={[
                                  styles.optionText,
                                  isCurrentTrack && styles.optionTextActive,
                                  focused && styles.optionTextFocused,
                                ]}
                              >
                                {trk.label} {trk.language ? `(${trk.language.toUpperCase()})` : ''}
                              </Text>
                            </View>
                          )}
                        </Pressable>
                      );
                    })
                  ) : null}
                </View>

                {(!playbackState?.subtitleTracks || playbackState.subtitleTracks.length === 0) && (
                  <Text style={{ color: '#94a3b8', fontSize: 13, marginTop: 12 }}>
                    لا توجد مسارات ترجمة مدمجة مع هذا الفيديو
                  </Text>
                )}
              </View>
            </ScrollView>

            <Pressable
              onPress={() => setShowSubtitleModal(false)}
              style={({ focused }) => [
                styles.modalCloseBtn,
                focused && styles.modalCloseBtnFocused,
              ]}
            >
              <Text style={styles.modalCloseBtnText}>إغلاق</Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* إشعار الانتقال التلقائي للمصدر التالي */}
      {switchToast && (
        <View style={styles.switchToastBadge} pointerEvents="none">
          <ActivityIndicator size="small" color="#38bdf8" />
          <Text style={styles.switchToastText}>{switchToast}</Text>
        </View>
      )}

      {/* 5. مؤشر التحميل المؤقت بفترة سماح تمنع الوميض عند الانتقال السريع */}
      {showBufferingOverlay && !playbackError && currentStreamUrl ? (
        <View style={styles.bufferingContainer} pointerEvents="none">
          <ActivityIndicator size="large" color="#38bdf8" />
          <Text style={styles.bufferingText}>
            {activeSourceIndex > 0
              ? 'جاري الاتصال بمصدر بث بديل...'
              : isVod
              ? 'جاري تحميل الفيديو...'
              : isSimulated247
              ? 'جاري مزامنة البث...'
              : 'جاري تهيئة البث المباشر...'}
          </Text>
        </View>
      ) : null}

      {/* 6. واجهة الخطأ مع أزرار التحكم المتوافقة مع ريموت التلفاز */}
      {playbackError ? (
        <View style={styles.errorOverlay}>
          <MaterialIcons name="videocam-off" size={68} color="#ef4444" />
          <Text style={styles.errorTitle}>
            {isVod
              ? 'عذراً، هذا العمل غير متوفر للمشاهدة حالياً'
              : 'تعذر تشغيل البث المباشر'}
          </Text>
          <Text style={styles.errorDesc}>
            {isVod
              ? 'لم يتم العثور على مصادر بث صالحة أو تعذر تشغيل كافة المصادر المتوفرة لهذا العمل.'
              : (playbackError && (String(playbackError).includes('HLS') || String(playbackError).includes('hls')))
              ? 'تعذر تشغيل هذا البث حالياً، يرجى اختيار مصدر آخر أو إعادة المحاولة'
              : playbackError}
          </Text>

          <View style={styles.errorActions}>
            <Pressable
              hasTVPreferredFocus={Boolean(playbackError)}
              onPress={handleRetry}
              style={({ focused }) => [
                styles.retryBtn,
                { backgroundColor: '#0284c7' },
                focused && styles.overlayBtnFocused,
              ]}
            >
              {({ focused }) => (
                <View style={styles.btnRow}>
                  <MaterialIcons
                    name="refresh"
                    size={20}
                    color={focused ? '#000000' : '#ffffff'}
                  />
                  <Text style={[styles.retryBtnText, focused && styles.overlayBtnTextFocused]}>
                    إعادة المحاولة
                  </Text>
                </View>
              )}
            </Pressable>

            <Pressable
              onPress={handleGoBack}
              style={({ focused }) => [
                styles.backToListBtn,
                { backgroundColor: '#334155' },
                focused && styles.overlayBtnFocused,
              ]}
            >
              {({ focused }) => (
                <View style={styles.btnRow}>
                  <MaterialIcons
                    name="arrow-back"
                    size={20}
                    color={focused ? '#000000' : '#ffffff'}
                  />
                  <Text style={[styles.backToListText, focused && styles.overlayBtnTextFocused]}>
                    العودة للقنوات
                  </Text>
                </View>
              )}
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* 5. قائمة التنقل السريع المتداخلة الشفافة فوق البث (Live Overlay Drawer) */}
      {showSideMenu && !isVod && (
        <View style={styles.sideMenuOverlay}>
          {/* خلفية شفافة قابلة للنقر لإغلاق القائمة */}
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setShowSideMenu(false)}
          />

          {/* الدرج الجانبي على اليمين RTL */}
          <View
            style={styles.sideMenuDrawer}
            onTouchStart={resetSideMenuTimer}
            onPointerMove={resetSideMenuTimer}
          >
            {/* رأس القائمة */}
            <View style={styles.sideMenuHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                {isSimulated247 ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                    <MaterialIcons name="ondemand-video" size={20} color="#f59e0b" />
                    <Text style={styles.sideMenuTitle} numberOfLines={1}>
                      قنوات بث 24/7 ({simulatedChannelsList.length})
                    </Text>
                  </View>
                ) : sideMenuLevel === 'channels' ? (
                  <Pressable
                    style={styles.backToCategoriesBtn}
                    onPress={() => {
                      resetSideMenuTimer();
                      setSideMenuLevel('categories');
                    }}
                  >
                    <MaterialIcons name="chevron-right" size={24} color="#38bdf8" />
                    <Text style={styles.backToCategoriesText}>الأقسام</Text>
                  </Pressable>
                ) : (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <MaterialIcons name="dashboard" size={20} color="#38bdf8" />
                    <Text style={styles.sideMenuTitle}>الأقسام والباقات</Text>
                  </View>
                )}

                {!isSimulated247 && sideMenuLevel === 'channels' && (
                  <Text style={styles.sideMenuSubTitle} numberOfLines={1}>
                    {activeCategoryName} ({activeChannelList.length})
                  </Text>
                )}
              </View>

              <Pressable
                style={styles.closeSideMenuBtn}
                onPress={() => setShowSideMenu(false)}
              >
                <MaterialIcons name="close" size={20} color="#94a3b8" />
              </Pressable>
            </View>

            {/* المستوى 1: قائمة قنوات بث 24/7 أو قائمة القنوات المباشرة */}
            {isSimulated247 ? (
              simulatedChannelsList.length === 0 ? (
                <View style={{ padding: 24, alignItems: 'center', flex: 1 }}>
                  <Text style={{ color: '#64748b', fontSize: 13 }}>لا توجد قنوات بث 24/7 متاحة</Text>
                </View>
              ) : (
                <FlatList
                  ref={drawerChannelsScrollRef}
                  style={{ flex: 1 }}
                  data={simulatedChannelsList}
                  keyExtractor={(item, idx) => item.id || String(idx)}
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={{ paddingBottom: 60 }}
                  onScrollBeginDrag={resetSideMenuTimer}
                  windowSize={7}
                  initialNumToRender={15}
                  initialScrollIndex={(() => {
                    const activeIdx = simulatedChannelsList.findIndex((c) => c.id === channelId);
                    return activeIdx >= 0 ? activeIdx : undefined;
                  })()}
                  getItemLayout={(_, index) => ({
                    length: 60,
                    offset: 60 * index,
                    index,
                  })}
                  onScrollToIndexFailed={(info) => {
                    drawerChannelsScrollRef.current?.scrollToOffset({
                      offset: Math.max(0, info.index * 60),
                      animated: false,
                    });
                  }}
                  renderItem={({ item: ch, index: idx }) => {
                    const isCurrent = ch.id === channelId;
                    const numStr = String(idx + 1).padStart(3, '0');

                    return (
                      <Pressable
                        hasTVPreferredFocus={showSideMenu && isCurrent}
                        focusable={true}
                        accessible={true}
                        style={({ focused }) => [
                          styles.sideMenuChannelRow,
                          isCurrent && styles.sideMenuChannelRowCurrent,
                          focused && styles.sideMenuRowFocused,
                        ]}
                        onPress={() => {
                          setActiveSimulatedChannel({
                            id: ch.id,
                            name: ch.name,
                            logo: ch.logo || '',
                            category: ch.category || 'مسلسلات 24/7',
                            episodes: ch.episodes || [],
                            createdAt: ch.createdAt ? String(ch.createdAt) : (ch.created_at ? String(ch.created_at) : ''),
                            adRules: ch.adRules || [],
                          });
                          setShowSideMenu(false);
                          router.replace({
                            pathname: '/play/[id]',
                            params: {
                              id: ch.id,
                              type: 'simulated247',
                            },
                          });
                        }}
                      >
                        {({ focused }) => (
                          <View style={{ flexDirection: 'row', alignItems: 'center', width: '100%' }}>
                            <Text style={[styles.sideMenuChannelNum, focused && styles.textFocused]}>
                              {numStr}
                            </Text>
                            <View style={styles.sideMenuLogoBox}>
                              <ChannelLogo
                                uri={ch.logo || ''}
                                name={ch.name}
                                size={32}
                                focused={focused}
                              />
                            </View>
                            <Text
                              style={[
                                styles.sideMenuChannelName,
                                isCurrent && { color: '#10b981', fontWeight: '800' },
                                focused && styles.textFocused,
                              ]}
                              numberOfLines={1}
                            >
                              {ch.name}
                            </Text>
                            {isCurrent && <View style={styles.sideMenuPlayingDot} />}
                          </View>
                        )}
                      </Pressable>
                    );
                  }}
                />
              )
            ) : sideMenuLevel === 'channels' ? (
              activeChannelList.length === 0 ? (
                <View style={{ padding: 24, alignItems: 'center', flex: 1 }}>
                  <Text style={{ color: '#64748b', fontSize: 13 }}>لا توجد قنوات في هذا القسم</Text>
                </View>
              ) : (
                <FlatList<MediaItem>
                  ref={drawerChannelsScrollRef}
                  style={{ flex: 1 }}
                  data={activeChannelList}
                  keyExtractor={(item) => item.id}
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={{ paddingBottom: 60 }}
                  onScrollBeginDrag={resetSideMenuTimer}
                  windowSize={7}
                  initialNumToRender={15}
                  initialScrollIndex={
                    focusedDrawerChannelIndex >= 0 && focusedDrawerChannelIndex < activeChannelList.length
                      ? focusedDrawerChannelIndex
                      : undefined
                  }
                  getItemLayout={(_, index) => ({
                    length: 60,
                    offset: 60 * index,
                    index,
                  })}
                  onScrollToIndexFailed={(info) => {
                    drawerChannelsScrollRef.current?.scrollToOffset({
                      offset: Math.max(0, info.index * 60),
                      animated: false,
                    });
                  }}
                  renderItem={({ item: ch, index: idx }) => {
                    const isCurrent = ch.id === effectiveChannelId;
                    const isDrawerFocused = focusedDrawerChannelIndex === idx;
                    const numStr = String(idx + 1).padStart(3, '0');

                    return (
                      <Pressable
                        hasTVPreferredFocus={
                          showSideMenu &&
                          sideMenuLevel === 'channels' &&
                          (focusedDrawerChannelIndex >= 0 ? isDrawerFocused : isCurrent || idx === 0)
                        }
                        focusable={true}
                        accessible={true}
                        style={({ focused }) => [
                          styles.sideMenuChannelRow,
                          isCurrent && styles.sideMenuChannelRowCurrent,
                          (isDrawerFocused || focused) && styles.sideMenuRowFocused,
                        ]}
                        onPress={() => {
                          setFocusedDrawerChannelIndex(idx);
                          switchLiveChannel(ch);
                          setShowSideMenu(false); // إغلاق القائمة فوراً عند الاختيار ليعود البث بملء الشاشة
                        }}
                      >
                        {({ focused }) => {
                          const rowFocused = isDrawerFocused || focused;
                          return (
                            <View style={{ flexDirection: 'row', alignItems: 'center', width: '100%' }}>
                              <Text style={[styles.sideMenuChannelNum, rowFocused && styles.textFocused]}>
                                {numStr}
                              </Text>

                              <View style={styles.sideMenuLogoBox}>
                                <ChannelLogo
                                  uri={ch.logo}
                                  name={ch.name}
                                  size={32}
                                  focused={rowFocused}
                                />
                              </View>

                              <Text
                                style={[
                                  styles.sideMenuChannelName,
                                  isCurrent && { color: '#10b981', fontWeight: '800' },
                                  rowFocused && styles.textFocused,
                                ]}
                                numberOfLines={1}
                              >
                                {ch.name}
                              </Text>

                              {isCurrent && (
                                <View style={styles.sideMenuPlayingDot} />
                              )}
                            </View>
                          );
                        }}
                      </Pressable>
                    );
                  }}
                />
              )
            ) : (
              /* المستوى 2: قائمة الأقسام والبلدان والسلاسل */
              <ScrollView
                ref={drawerCategoriesScrollRef}
                style={{ flex: 1 }}
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingBottom: 60 }}
                onScrollBeginDrag={resetSideMenuTimer}
              >
                {navGroups.map((group, idx) => {
                  const isSelected = activeCategoryName === group.name;
                  const isDrawerFocused = focusedDrawerCategoryIndex === idx;

                  return (
                    <Pressable
                      key={group.id}
                      hasTVPreferredFocus={
                        showSideMenu &&
                        sideMenuLevel === 'categories' &&
                        (focusedDrawerCategoryIndex >= 0 ? isDrawerFocused : isSelected || idx === 0)
                      }
                      focusable={true}
                      accessible={true}
                      style={({ focused }) => [
                        styles.sideMenuGroupRow,
                        isSelected && styles.sideMenuGroupRowSelected,
                        (isDrawerFocused || focused) && styles.sideMenuRowFocused,
                      ]}
                      onPress={() => {
                        setFocusedDrawerCategoryIndex(idx);
                        setActiveCategoryName(group.name);
                        setActiveCategoryType(group.type);
                        setSideMenuLevel('channels');
                        setFocusedDrawerChannelIndex(0);
                      }}
                    >
                      {({ focused }) => {
                        const rowFocused = isDrawerFocused || focused;
                        return (
                          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                              <MaterialIcons
                                name={group.icon}
                                size={20}
                                color={rowFocused ? '#38bdf8' : isSelected ? '#38bdf8' : '#94a3b8'}
                              />
                              <Text
                                style={[
                                  styles.sideMenuGroupName,
                                  isSelected && { color: '#38bdf8', fontWeight: '800' },
                                  rowFocused && styles.textFocused,
                                ]}
                                numberOfLines={1}
                              >
                                {group.name}
                              </Text>
                            </View>

                            <View style={styles.sideMenuGroupBadge}>
                              <Text style={[styles.sideMenuGroupBadgeText, rowFocused && { color: '#38bdf8' }]}>
                                {group.count}
                              </Text>
                            </View>
                          </View>
                        );
                      }}
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
          </View>
        </View>
      )}

      {/* 6. شريط معلومات التبديل السريع (Zapping Quick Banner) */}
      {zapBanner && zapBanner.visible && (
        <View style={styles.zapBannerContainer}>
          <Text style={styles.zapBannerNumber}>{zapBanner.numberStr}</Text>
          <ChannelLogo
            uri={zapBanner.channel.logo}
            name={zapBanner.channel.name}
            size={42}
            style={{ borderRadius: 6, backgroundColor: '#0f172a' }}
          />
          <View style={{ flex: 1, paddingHorizontal: 10 }}>
            <Text style={styles.zapBannerTitle} numberOfLines={1}>
              {zapBanner.channel.name}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
              <View style={styles.greenPulseDot} />
              <Text style={styles.zapBannerCategory}>
                {zapBanner.channel.country || zapBanner.channel.groupTitle || activeCategoryName}
              </Text>
            </View>
          </View>
        </View>
      )}

      {/* 7. شريط التحكم السفلي المخصص لريموت التلفاز واللمس */}
      <TVPlayerControls
        visible={showOverlay && !playbackError && !showSideMenu && !(isSimulated247 && isAdPlaying)}
        isEmbed={isEmbed}
        playbackState={playbackState}
        focusedTarget={focusedControlSection === 'bottom' ? focusedBottomTarget : null}
        contentFit={contentFit}
        onPlayPause={() => {
          playerRef.current?.togglePlayPause();
          showOsd(playbackState?.isPlaying ? 'إيقاف مؤقت' : 'تشغيل', playbackState?.isPlaying ? 'pause' : 'play-arrow');
        }}
        onSeekTo={(secs) => {
          playerRef.current?.seekTo(secs);
          showOsd(`الانتقال إلى: ${formatVideoTime(secs)}`, 'fast-forward');
        }}
        onSeekBy={(secs) => {
          playerRef.current?.seekBy(secs);
          showOsd(secs > 0 ? `+${secs} ثوانٍ` : `${secs} ثوانٍ`, secs > 0 ? 'forward-10' : 'replay-10');
        }}
        onOpenAudioModal={() => {
          setShowAudioModal(true);
        }}
        onOpenSubtitleModal={() => {
          setShowSubtitleModal(true);
        }}
        onToggleAspectRatio={handleToggleAspectRatio}
        onInteraction={resetOverlayTimer}
      />

      {/* 8. إشعار OSD السريع عند التقديم والتأخير وتغيير الصوت والحجم */}
      {osdToast && (
        <View style={styles.osdContainer} pointerEvents="none">
          {osdToast.icon && (
            <MaterialIcons
              name={osdToast.icon as any}
              size={28}
              color="#38bdf8"
              style={{ marginBottom: 4 }}
            />
          )}
          <Text style={styles.osdText}>{osdToast.message}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  rootContainer: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#000000',
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  adOverlayContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 90,
  },
  adBadgeContainer: {
    position: 'absolute',
    top: 36,
    right: 36,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.4)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    zIndex: 99,
  },
  adBadgeText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: 'bold',
  },
  overlayBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingTop: 36,
    paddingBottom: 24,
    paddingHorizontal: 36,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    zIndex: 10,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flexWrap: 'wrap',
  },
  overlayBtn: {
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 30,
  },
  overlayBtnFocused: {
    backgroundColor: '#ffffff',
    borderColor: '#ffffff',
    transform: [{ scale: 1.08 }],
    shadowColor: '#38bdf8',
    shadowOpacity: 0.9,
    shadowRadius: 14,
    elevation: 10,
  },
  overlayBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
    marginLeft: 6,
  },
  overlayBtnTextFocused: {
    color: '#000000',
    fontWeight: '800',
  },
  titleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 30,
    maxWidth: 360,
    gap: 10,
  },
  playerChannelLogo: {
    borderRadius: 8,
  },
  titleBadgeText: {
    color: '#f8fafc',
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 1,
  },
  episodesBtn: {
    backgroundColor: 'rgba(124, 58, 237, 0.25)',
    borderWidth: 1.5,
    borderColor: '#7c3aed',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 30,
  },
  episodesBtnText: {
    color: '#c084fc',
    fontSize: 14,
    fontWeight: '700',
    marginLeft: 6,
  },
  qualityBtn: {
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderWidth: 1.5,
    borderColor: '#0284c7',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 30,
  },
  qualityBtnText: {
    color: '#38bdf8',
    fontSize: 14,
    fontWeight: '700',
    marginLeft: 6,
  },
  syncLiveBtn: {
    backgroundColor: 'rgba(16, 185, 129, 0.2)',
    borderWidth: 1.5,
    borderColor: '#10b981',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 30,
  },
  syncLiveBtnFocused: {
    backgroundColor: '#10b981',
    borderColor: '#ffffff',
    transform: [{ scale: 1.05 }],
    shadowColor: '#10b981',
    shadowOpacity: 0.8,
    shadowRadius: 10,
    elevation: 8,
  },
  syncLiveBtnText: {
    color: '#10b981',
    fontSize: 14,
    fontWeight: '700',
    marginLeft: 6,
  },
  syncLiveBtnTextFocused: {
    color: '#000000',
    fontWeight: '800',
  },
  favoriteBtn: {
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 30,
  },
  favoriteBtnActive: {
    backgroundColor: 'rgba(234, 179, 8, 0.2)',
    borderColor: '#eab308',
  },
  favoriteText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
    marginLeft: 6,
  },
  favoriteTextActive: {
    color: '#facc15',
  },
  helpHint: {
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
  },
  helpHintText: {
    color: '#94a3b8',
    fontSize: 12,
    fontWeight: '600',
  },
  modalOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.82)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 99,
    padding: 24,
  },
  modalCard: {
    backgroundColor: '#1e293b',
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: '#38bdf8',
    width: '100%',
    maxWidth: 560,
    maxHeight: '80%',
    padding: 28,
  },
  modalHeader: {
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
    paddingBottom: 16,
    marginBottom: 20,
  },
  modalTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#ffffff',
  },
  modalSub: {
    fontSize: 14,
    color: '#94a3b8',
    marginTop: 4,
  },
  modalScroll: {
    marginBottom: 20,
  },
  modalSection: {
    marginBottom: 20,
  },
  sectionHeader: {
    fontSize: 15,
    fontWeight: '700',
    color: '#38bdf8',
    marginBottom: 12,
  },
  optionsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  optionChip: {
    backgroundColor: '#0f172a',
    borderWidth: 1.5,
    borderColor: '#334155',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 18,
  },
  optionChipActive: {
    backgroundColor: '#0284c7',
    borderColor: '#38bdf8',
  },
  optionChipFocused: {
    backgroundColor: '#ffffff',
    borderColor: '#ffffff',
    transform: [{ scale: 1.06 }],
    shadowColor: '#38bdf8',
    shadowOpacity: 0.9,
    shadowRadius: 10,
  },
  optionContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  optionText: {
    color: '#94a3b8',
    fontSize: 14,
    fontWeight: '700',
  },
  optionTextActive: {
    color: '#ffffff',
    fontWeight: '800',
  },
  optionTextFocused: {
    color: '#000000',
    fontWeight: '900',
  },
  modalCloseBtn: {
    backgroundColor: '#0284c7',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCloseBtnFocused: {
    backgroundColor: '#ffffff',
    transform: [{ scale: 1.04 }],
    shadowColor: '#ffffff',
    shadowOpacity: 0.9,
    shadowRadius: 12,
  },
  modalCloseBtnText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: 'bold',
    marginLeft: 8,
  },
  modalCloseBtnTextFocused: {
    color: '#000000',
  },
  bufferingContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
  },
  bufferingText: {
    color: '#38bdf8',
    fontSize: 16,
    fontWeight: '600',
    marginTop: 16,
  },
  loadingSourcesOverlay: {
    position: 'absolute',
    top: 70,
    alignSelf: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.9)',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    zIndex: 80,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.3)',
    shadowColor: '#000',
    shadowOpacity: 0.6,
    shadowRadius: 10,
  },
  loadingSourcesText: {
    color: '#38bdf8',
    fontSize: 13,
    fontWeight: '700',
  },
  switchToastBadge: {
    position: 'absolute',
    top: 70,
    alignSelf: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.95)',
    paddingVertical: 10,
    paddingHorizontal: 22,
    borderRadius: 30,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    zIndex: 90,
    borderWidth: 1.5,
    borderColor: '#38bdf8',
    shadowColor: '#38bdf8',
    shadowOpacity: 0.5,
    shadowRadius: 12,
  },
  switchToastText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  noUrlBox: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  noUrlText: {
    color: '#ef4444',
    fontSize: 18,
    fontWeight: 'bold',
    marginTop: 16,
  },
  errorOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.95)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
    zIndex: 20,
  },
  errorTitle: {
    color: '#ef4444',
    fontSize: 24,
    fontWeight: 'bold',
    marginTop: 16,
  },
  errorDesc: {
    color: '#94a3b8',
    fontSize: 15,
    textAlign: 'center',
    maxWidth: 480,
    marginVertical: 12,
  },
  errorActions: {
    flexDirection: 'row',
    marginTop: 20,
    gap: 16,
  },
  retryBtn: {
    backgroundColor: '#0284c7',
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 12,
  },
  retryBtnText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: 'bold',
    marginLeft: 6,
  },
  backToListBtn: {
    backgroundColor: '#334155',
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 12,
  },
  backToListText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: 'bold',
    marginLeft: 6,
  },
  btnRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  channelsListBtn: {
    backgroundColor: 'rgba(56, 189, 248, 0.15)',
    borderWidth: 1.5,
    borderColor: '#38bdf8',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 30,
  },
  channelsListBtnText: {
    color: '#38bdf8',
    fontSize: 14,
    fontWeight: '700',
    marginLeft: 6,
  },
  sideMenuOverlay: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'flex-start',
    zIndex: 100,
  },
  sideMenuDrawer: {
    width: 380,
    maxWidth: '85%',
    height: '100%',
    backgroundColor: 'rgba(7, 11, 20, 0.95)',
    borderLeftWidth: 1.5,
    borderLeftColor: '#1e293b',
    paddingTop: 24,
    paddingBottom: 16,
    paddingHorizontal: 16,
    shadowColor: '#000',
    shadowOffset: { width: -4, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 16,
    elevation: 20,
  },
  sideMenuHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 14,
    marginBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#1e293b',
  },
  sideMenuTitle: {
    color: '#f8fafc',
    fontSize: 16,
    fontWeight: '800',
  },
  sideMenuSubTitle: {
    color: '#38bdf8',
    fontSize: 14,
    fontWeight: '700',
    flex: 1,
  },
  backToCategoriesBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#38bdf8',
  },
  backToCategoriesText: {
    color: '#38bdf8',
    fontSize: 12,
    fontWeight: '700',
  },
  closeSideMenuBtn: {
    padding: 6,
    borderRadius: 20,
    backgroundColor: '#1e293b',
  },
  sideMenuChannelRow: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    borderRadius: 8,
    marginVertical: 2,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(30, 41, 59, 0.3)',
  },
  sideMenuChannelRowCurrent: {
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    borderColor: '#10b981',
    borderWidth: 1,
  },
  sideMenuRowFocused: {
    backgroundColor: '#1e293b',
    borderWidth: 2,
    borderColor: '#38bdf8',
    transform: [{ scale: 1.02 }],
    shadowColor: '#38bdf8',
    shadowOpacity: 0.6,
    shadowRadius: 8,
    elevation: 6,
  },
  sideMenuChannelNum: {
    width: 32,
    color: '#64748b',
    fontSize: 12,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  sideMenuLogoBox: {
    width: 36,
    height: 36,
    borderRadius: 6,
    backgroundColor: '#0f172a',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    marginRight: 8,
  },
  sideMenuChannelName: {
    flex: 1,
    color: '#e2e8f0',
    fontSize: 13,
    fontWeight: '600',
    paddingHorizontal: 6,
  },
  sideMenuPlayingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10b981',
    marginLeft: 6,
  },
  sideMenuGroupRow: {
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 8,
    marginVertical: 2,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(30, 41, 59, 0.3)',
  },
  sideMenuGroupRowSelected: {
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    borderColor: '#38bdf8',
    borderWidth: 1,
  },
  sideMenuGroupName: {
    color: '#cbd5e1',
    fontSize: 13,
    fontWeight: '600',
  },
  sideMenuGroupBadge: {
    backgroundColor: '#1e293b',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  sideMenuGroupBadgeText: {
    color: '#94a3b8',
    fontSize: 11,
    fontWeight: '600',
  },
  zapBannerContainer: {
    position: 'absolute',
    bottom: 36,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(11, 17, 32, 0.92)',
    borderWidth: 1.5,
    borderColor: '#38bdf8',
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 16,
    minWidth: 320,
    maxWidth: '90%',
    shadowColor: '#38bdf8',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 12,
    elevation: 15,
    zIndex: 90,
  },
  zapBannerNumber: {
    fontSize: 22,
    fontWeight: '900',
    color: '#38bdf8',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    marginRight: 12,
  },
  zapBannerTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#f8fafc',
  },
  zapBannerCategory: {
    fontSize: 11,
    color: '#94a3b8',
    fontWeight: '500',
  },
  greenPulseDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10b981',
  },
  osdContainer: {
    position: 'absolute',
    top: '40%',
    alignSelf: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.95)',
    borderWidth: 1.5,
    borderColor: '#38bdf8',
    borderRadius: 20,
    paddingVertical: 14,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 100,
    shadowColor: '#38bdf8',
    shadowOpacity: 0.8,
    shadowRadius: 16,
    elevation: 20,
  },
  osdText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '800',
    textAlign: 'center',
  },
  textFocused: {
    color: '#38bdf8',
    fontWeight: '800',
  },
});

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

/**
 * مكون ErrorBoundary لحماية صفحة المشغل من الانهيار المفاجئ أو الشاشة البيضاء
 */
class PlayerErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('[PlayerErrorBoundary] Uncaught player error:', error, errorInfo);
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      return (
        <PlayerCrashFallback
          error={this.state.error}
          onRetry={this.handleRetry}
        />
      );
    }
    return this.props.children;
  }
}

/**
 * واجهة خطأ بديلة متوافقة مع التلفاز وأجهزة التحكم عند حدوث استثناء غير معالج
 */
function PlayerCrashFallback({
  error,
  onRetry,
}: {
  error: Error | null;
  onRetry: () => void;
}) {
  const router = useRouter();

  return (
    <View style={fallbackStyles.container}>
      <MaterialIcons name="error-outline" size={72} color="#ef4444" />
      <Text style={fallbackStyles.title}>حدث خطأ غير متوقع في المشغل</Text>
      <Text style={fallbackStyles.message}>
        {error?.message || 'تعذر تشغيل المشغل حالياً. يمكنك إعادة المحاولة أو العودة لقائمة القنوات.'}
      </Text>

      <View style={fallbackStyles.actions}>
        <Pressable
          hasTVPreferredFocus
          onPress={() => router.replace('/home')}
          style={({ focused }) => [
            fallbackStyles.btn,
            fallbackStyles.primaryBtn,
            focused && fallbackStyles.btnFocused,
          ]}
        >
          {({ focused }) => (
            <View style={fallbackStyles.btnContent}>
              <MaterialIcons
                name="arrow-back"
                size={20}
                color={focused ? '#000000' : '#ffffff'}
              />
              <Text style={[fallbackStyles.btnText, focused && fallbackStyles.btnTextFocused]}>
                العودة للقنوات
              </Text>
            </View>
          )}
        </Pressable>

        <Pressable
          onPress={onRetry}
          style={({ focused }) => [
            fallbackStyles.btn,
            fallbackStyles.secondaryBtn,
            focused && fallbackStyles.btnFocused,
          ]}
        >
          {({ focused }) => (
            <View style={fallbackStyles.btnContent}>
              <MaterialIcons
                name="refresh"
                size={20}
                color={focused ? '#000000' : '#ffffff'}
              />
              <Text style={[fallbackStyles.btnText, focused && fallbackStyles.btnTextFocused]}>
                إعادة المحاولة
              </Text>
            </View>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const fallbackStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0b0f19',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  title: {
    color: '#ef4444',
    fontSize: 22,
    fontWeight: 'bold',
    marginTop: 16,
    textAlign: 'center',
  },
  message: {
    color: '#94a3b8',
    fontSize: 15,
    marginTop: 10,
    marginBottom: 24,
    textAlign: 'center',
    maxWidth: 480,
    lineHeight: 22,
  },
  actions: {
    flexDirection: 'row',
    gap: 16,
  },
  btn: {
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 12,
  },
  primaryBtn: {
    backgroundColor: '#0284c7',
  },
  secondaryBtn: {
    backgroundColor: '#334155',
  },
  btnFocused: {
    backgroundColor: '#38bdf8',
    transform: [{ scale: 1.05 }],
  },
  btnContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  btnText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: 'bold',
  },
  btnTextFocused: {
    color: '#000000',
  },
});

export default function SafePlayerScreen() {
  return (
    <PlayerErrorBoundary>
      <PlayerScreen />
    </PlayerErrorBoundary>
  );
}

