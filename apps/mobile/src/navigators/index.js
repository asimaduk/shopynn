import React, { useCallback, useEffect, useState } from 'react';
// import Toast from 'react-native-toast-message';
import { AppState, View, StatusBar, Linking, Platform } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import SplashScreen from 'react-native-splash-screen';
import axios from 'axios';
// import messaging from '@react-native-firebase/messaging';
import { SafeAreaView } from 'react-native-safe-area-context';
import NetInfo from "@react-native-community/netinfo";
import AsyncStorage from '@react-native-async-storage/async-storage';
import config from '../config';
import useTheme from '../hooks/useTheme';
import AuthNavigator from './auth';
import MainNavigator from './main';
import SubscriptionNavigator from './subscription';
import { SET_USER, SET_LOGGED_IN } from '../store/actions/user';
import {
    products as productsApi,
    subscriptions as subscriptionsApi,
    users as usersApi,
    platformAnnouncements as platformAnnouncementsApi,
} from '../services/api';
import { isTenantSubscriptionActive, subscriptionStateFromResponse } from '../utils/subscriptionAccess';
import { setSubscriptionPlan, setSubscriptionFeatures } from '../store/actions/appSettings';
import { syncPendingSales } from '../utils/syncPendingSales';
import useInactivityTimer from '../hooks/useInactivityTimer';
import ConfirmDialog from '../components/ConfirmDialog';
import AppUpdateModal from '../components/AppUpdateModal';
import AnnouncementModal from '../components/AnnouncementModal';
import AppAlert from '../utils/appAlert';
import DeviceBlockedScreen from '../components/DeviceBlockedScreen';
import AppLockGate from '../components/AppLockGate';
import { getDeviceBlockReason } from '../utils/deviceSecurity';
import { clearTokens } from '../utils/secureStorage';
import { clearSensitiveOfflineData } from '../utils/secureOfflineStorage';
import {
    isNotificationSoftPromptOpen,
    subscribeNotificationSoftPromptOpen,
} from '../utils/pushNotifications';
import { TourProvider } from '../features/tour';

const announcementModalSeenKey = (id) => `shopynn.announcement.modal.seen.${id}`;

const ApplicationNavigator = () => {
    const [deviceBlockReason] = useState(getDeviceBlockReason);
    const [forceUpdate, setForceUpdate] = useState(false);
    const [softUpdateVisible, setSoftUpdateVisible] = useState(false);
    const [updateReleaseNotes, setUpdateReleaseNotes] = useState('');
    const [latestVersion, setLatestVersion] = useState('');
    const [storeUrlOverride, setStoreUrlOverride] = useState('');
    const [announcement, setAnnouncement] = useState(null);
    const [announcementVisible, setAnnouncementVisible] = useState(false);
    const user = useSelector(({ user }) => user);
    const subscriptionActive = useSelector(({ appSettings }) => appSettings?.subscriptionActive !== false);
    const dispatch = useDispatch();
    const { colors, isDark } = useTheme();
    
    const handleUpgrade = useCallback((storeUrl) => {
        const fallbackAndroid = 'https://play.google.com/store/apps/details?id=com.shopynn';
        const fallbackIos = 'https://apps.apple.com/us/app/shopynn/id6453170031';
        const link =
            (typeof storeUrl === 'string' && storeUrl.trim()) ||
            storeUrlOverride.trim() ||
            (Platform.OS === 'android' ? fallbackAndroid : fallbackIos);

        Linking.canOpenURL(link).then(
            (supported) => {
                if (supported) {
                    Linking.openURL(link);
                    return;
                }
                AppAlert.alert(
                    Platform.OS === 'android' ? 'Visit Play Store' : 'Visit App Store',
                    'Could not open the store automatically. Please open it manually to update this app.',
                );
            },
            () => {
                AppAlert.alert(
                    Platform.OS === 'android' ? 'Visit Play Store' : 'Visit App Store',
                    'Could not open the store automatically. Please open it manually to update this app.',
                );
            },
        );
    }, [storeUrlOverride]);

    const checkVersionUpgrade = useCallback(() => {
        axios.get('/app-versions/check', {
            params: {
                platform: Platform.OS,
                current_version: String(config.VERSION_NUMBER),
            },
        })
            .then((r) => {
                const payload = r?.data?.data || r?.data || {};
                const updateStatus = payload?.update_status;
                const notes = String(payload?.release_notes || '').trim();
                const storeUrl = String(payload?.store_url || '').trim();
                const latest = String(payload?.latest_version || '').trim();
                if (storeUrl) setStoreUrlOverride(storeUrl);
                if (latest) setLatestVersion(latest);
                setUpdateReleaseNotes(notes);

                // Only block when the server says update is required (below min, or force+behind latest).
                if (updateStatus === 'update_required') {
                    setForceUpdate(true);
                    return;
                }

                if (updateStatus === 'update_available') {
                    setSoftUpdateVisible(true);
                }
            })
            .catch(() => {});
    }, []);

    useEffect(()=> {
        NetInfo.fetch()
            .then(netState=> {
                if(netState.isConnected){
                    checkVersionUpgrade();
                }
            })

        // Delay hide so it runs after SplashScreen.show()'s async Dialog post
        // (calling hide too early leaves the splash stuck forever).
        const hideSplash = () => {
            try {
                SplashScreen?.hide?.();
            } catch (_) {}
        };
        const t1 = setTimeout(hideSplash, 400);
        const t2 = setTimeout(hideSplash, 1200);

       return ()=> {
            clearTimeout(t1);
            clearTimeout(t2);
       } 
    },[]);

    // Plan changes (paid in-app or on the web) must unlock features without signing in again.
    const isLoggedIn = Boolean(user?.isLoggedIn);

    useEffect(() => {
        if (!isLoggedIn) return undefined;

        let lastConnected = null;
        let debounceTimer = null;

        const flushPending = () => {
            syncPendingSales().catch(() => {});
            productsApi.list().catch(() => {});
        };

        const unsubscribe = NetInfo.addEventListener((state) => {
            const connected = !!(state?.isConnected && state?.isInternetReachable !== false);
            if (lastConnected === null) {
                lastConnected = connected;
                return;
            }
            // Transition: offline -> online
            if (!lastConnected && connected) {
                if (debounceTimer) clearTimeout(debounceTimer);
                debounceTimer = setTimeout(flushPending, 800);
            }
            lastConnected = connected;
        });

        // NetInfo can miss a reconnect, so also retry on foreground and on a timer;
        // a failed upload just stays queued. Only while signed in — a 401 here used
        // to open "Session expired" on the login screen.
        const onAppState = (next) => {
            if (next === 'active') flushPending();
        };
        const appSub = AppState.addEventListener('change', onAppState);
        const retryTimer = setInterval(() => {
            if (AppState.currentState === 'active') syncPendingSales().catch(() => {});
        }, 60000);

        return () => {
            if (debounceTimer) clearTimeout(debounceTimer);
            clearInterval(retryTimer);
            unsubscribe && unsubscribe();
            appSub?.remove?.();
        };
    }, [isLoggedIn]);

    useEffect(() => {
        if (!isLoggedIn || !subscriptionActive || forceUpdate) {
            setAnnouncementVisible(false);
            setAnnouncement(null);
            return undefined;
        }
        let cancelled = false;
        let pendingCritical = null;

        const showWhenUnblocked = (row) => {
            if (cancelled || !row?.id) return;
            if (isNotificationSoftPromptOpen()) {
                pendingCritical = row;
                setAnnouncementVisible(false);
                return;
            }
            pendingCritical = null;
            setAnnouncement(row);
            setAnnouncementVisible(true);
        };

        const loadCriticalAnnouncement = async (attempt = 0) => {
            try {
                // Brief delay so login + push soft-prompt can register first.
                if (attempt === 0) {
                    await new Promise((r) => setTimeout(r, 900));
                }
                if (cancelled) return;
                const payload = await platformAnnouncementsApi.active();
                if (cancelled) return;
                const list = Array.isArray(payload?.announcements) ? payload.announcements : [];
                const critical = list.find((row) => String(row?.severity).toLowerCase() === 'critical');
                if (!critical?.id) return;
                const seen = await AsyncStorage.getItem(announcementModalSeenKey(critical.id));
                if (cancelled || seen === '1') return;
                showWhenUnblocked(critical);
            } catch (err) {
                if (__DEV__) {
                    console.warn(
                        '[announcements] active fetch failed',
                        err?.response?.status,
                        err?.response?.data?.code || err?.message
                    );
                }
                if (!cancelled && attempt < 2) {
                    await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
                    return loadCriticalAnnouncement(attempt + 1);
                }
            }
        };

        loadCriticalAnnouncement();
        const unsubscribe = subscribeNotificationSoftPromptOpen((open) => {
            if (cancelled || open) return;
            if (pendingCritical) showWhenUnblocked(pendingCritical);
        });

        return () => {
            cancelled = true;
            unsubscribe();
        };
    }, [isLoggedIn, subscriptionActive, forceUpdate]);

    const dismissAnnouncement = useCallback(async () => {
        const id = announcement?.id;
        if (id) {
            try {
                await AsyncStorage.setItem(announcementModalSeenKey(id), '1');
            } catch (_) {}
        }
        setAnnouncementVisible(false);
    }, [announcement?.id]);

    useEffect(() => {
        if (!isLoggedIn) return undefined;
        const refreshSubscription = () => {
            subscriptionsApi
                .current(undefined, { skipErrorAlert: true })
                .then((res) => {
                    const { sub, plan, features } = subscriptionStateFromResponse(res);
                    if (!isTenantSubscriptionActive(sub)) return;
                    dispatch(setSubscriptionPlan(plan));
                    if (features.length > 0) dispatch(setSubscriptionFeatures(features));
                })
                .catch(() => {});
        };
        refreshSubscription();
        const appSub = AppState.addEventListener('change', (next) => {
            if (next === 'active') refreshSubscription();
        });
        return () => appSub?.remove?.();
    }, [isLoggedIn, dispatch]);

    const checkFCMToken = async () => {
        // if(Platform.OS == 'android'){
        //     if(Platform.Version >= 33){
        //         const status = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
        //         if(status == 'granted'){
        //             await messaging().registerDeviceForRemoteMessages();
        //             const tkn = await messaging().getToken();
        //             // console.log('andr tokn',tkn)
        //             if(tkn.length > 0){
        //                 AsyncStorage.setItem('BRS_FCM_TOKEN',tkn)
        //             }
        //         }
        //     }
        //     else {
        //         await messaging().registerDeviceForRemoteMessages();
        //         const tkn = await messaging().getToken();
        //         // console.log('andr tokn',tkn)
        //         if(tkn.length > 0){
        //             AsyncStorage.setItem('BRS_FCM_TOKEN',tkn)
        //         }
        //     }
        // }
    }

    const {
        onNavigationStateChange,
        warningVisible,
        expiredVisible,
        stayLoggedIn,
        dismissWarning,
        dismissExpired,
    } = useInactivityTimer(!!isLoggedIn);

    const signOutFromLock = useCallback(async () => {
        await usersApi.signOutCurrentSession();
        await clearTokens();
        await clearSensitiveOfflineData();
        dispatch({ type: SET_USER, payload: {} });
        dispatch({ type: SET_LOGGED_IN, payload: false });
    }, [dispatch]);

    if (deviceBlockReason) {
        return <DeviceBlockedScreen reason={deviceBlockReason} />;
    }

    const statusBarBackgroundColor =
        Platform.OS === 'android' && !isLoggedIn ? config.THEME_COLOR : colors.background;
    const statusBarStyle = !isLoggedIn ? 'light-content' : (isDark ? 'light-content' : 'dark-content');

    return (
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['left', 'right']}>
            <StatusBar
                barStyle={statusBarStyle}
                backgroundColor={statusBarBackgroundColor}
                translucent={Platform.OS === 'android'}
            />
            <View
                style={{
                    width: '100%',
                    height: 100,
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    backgroundColor: !isLoggedIn ? config.THEME_COLOR : colors.surface,
                }}
            />
            {user?.isLoggedIn
                ? !subscriptionActive
                        ? (
                            <SubscriptionNavigator
                                independent={true}
                                subscriptionInitialParams={{
                                    requiredPayment: true,
                                    onGoBack: () => {
                                        dispatch({ type: SET_USER, payload: {} });
                                        dispatch({ type: SET_LOGGED_IN, payload: false });
                                    },
                                }}
                            />
                        )
                        :
                        <TourProvider>
                            <MainNavigator user={user} onNavigationStateChange={onNavigationStateChange} />
                        </TourProvider>
                :
                <AuthNavigator />
            }

            <AppLockGate isLoggedIn={isLoggedIn} onSignOut={signOutFromLock} />

            <AppUpdateModal
                visible={forceUpdate}
                force
                message={updateReleaseNotes}
                latestVersion={latestVersion}
                currentVersion={String(config.VERSION_NUMBER || '')}
                onUpgrade={() => handleUpgrade()}
            />

            <AppUpdateModal
                visible={softUpdateVisible && !forceUpdate}
                force={false}
                message={updateReleaseNotes}
                latestVersion={latestVersion}
                currentVersion={String(config.VERSION_NUMBER || '')}
                onUpgrade={() => {
                    handleUpgrade();
                    setSoftUpdateVisible(false);
                }}
                onSkip={() => setSoftUpdateVisible(false)}
            />

            <AnnouncementModal
                visible={announcementVisible && !forceUpdate && !!isLoggedIn && !!subscriptionActive}
                title={announcement?.title}
                body={announcement?.body}
                imageUri={
                    announcement?.mobile_image_key || announcement?.web_image_key
                        ? `${config.BASE_API}/images?id=${encodeURIComponent(
                              announcement.mobile_image_key || announcement.web_image_key
                          )}`
                        : null
                }
                ctaLabel={announcement?.cta_label}
                ctaUrl={announcement?.cta_url}
                dismissible={announcement?.dismissible !== false}
                onDismiss={dismissAnnouncement}
            />

            <ConfirmDialog
                visible={warningVisible && !!isLoggedIn}
                icon="clock"
                title="Session Timeout Warning"
                message="You have been inactive for a while. You will be logged out soon if no activity is detected."
                cancelLabel="OK"
                confirmLabel="Stay Logged In"
                onCancel={dismissWarning}
                onConfirm={stayLoggedIn}
            />

            <ConfirmDialog
                visible={expiredVisible}
                icon="log-out"
                title="Session Expired"
                message="You have been inactive too long and were logged out for security reasons."
                confirmLabel="OK"
                hideCancel
                onCancel={dismissExpired}
                onConfirm={dismissExpired}
            />
        </SafeAreaView>
    )
}

export default ApplicationNavigator;