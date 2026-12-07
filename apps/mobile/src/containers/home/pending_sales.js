import React, { useState, useCallback } from 'react';
import { View, TouchableOpacity, ActivityIndicator, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Lucide } from '@react-native-vector-icons/lucide';
import { useFocusEffect } from '@react-navigation/native';
import ScreenHeader from '../../components/screen_header';
import { FlashList } from '@shopify/flash-list';
import styles from './styles';
import PendingSaleItem from './pending_sale_item';
import AppText from '../../components/text';
import config from '../../config';
import useTheme from '../../hooks/useTheme';
import {
    SECURE_PENDING_SALES_KEY as PENDING_SALES_KEY,
    readSecureList,
} from '../../utils/secureOfflineStorage';
import { syncPendingSales } from '../../utils/syncPendingSales';
import AppAlert from '../../utils/appAlert';

const PendingSales = ({ navigation }) => {
    const { colors } = useTheme();
    const [pendingSales, setPendingSales] = useState([]);
    const [loading, setLoading] = useState(false);

    const backPress = () => {
        navigation.goBack();
    };

    const loadPendingSales = useCallback(async () => {
        try {
            const list = await readSecureList(PENDING_SALES_KEY);
            setPendingSales(Array.isArray(list) ? list : []);
        } catch (e) {
            setPendingSales([]);
        }
    }, []);

    const retryPendingSales = useCallback(async () => {
        setLoading(true);
        try {
            const result = await syncPendingSales();
            await loadPendingSales();
            if (result.remaining === 0 && result.uploaded > 0) {
                AppAlert.alert('Pending sales', 'All pending sales have been uploaded successfully.');
            }
        } catch (e) {
            await loadPendingSales();
        } finally {
            setLoading(false);
        }
    }, [loadPendingSales]);

    useFocusEffect(
        useCallback(() => {
            loadPendingSales().then(() => {
                retryPendingSales();
            });
        }, [loadPendingSales, retryPendingSales]),
    );

    const formatter = new Intl.NumberFormat('en-GH', {
        style: 'currency',
        currency: 'GHS',
    });

    return (
        <SafeAreaView edges={['bottom', 'left', 'right']} style={[styles.container, { backgroundColor: colors.background }]}>
            <ScreenHeader onPress={backPress} label={'Pending Sales Upload'}>
                <View style={styles.headerActions}>
                    {pendingSales.length > 0 && (
                        <TouchableOpacity
                            activeOpacity={0.6}
                            disabled={loading}
                            onPress={retryPendingSales}
                            style={[styles.actionButton, { backgroundColor: colors.surface, opacity: loading ? 0.6 : 1 }]}>
                            <Lucide name="square-arrow-out-up-right" color={colors.textSecondary} size={20} />
                        </TouchableOpacity>
                    )}
                </View>
            </ScreenHeader>
            {loading && pendingSales.length === 0 ? (
                <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
                    <ActivityIndicator size="large" color={config.THEME_COLOR} />
                    <AppText label="Uploading pending sales..." color={colors.textSecondary} style={{ marginTop: 12 }} />
                </View>
            ) : (
                <FlashList
                    contentContainerStyle={styles.listContent}
                    data={pendingSales}
                    estimatedItemSize={80}
                    showsVerticalScrollIndicator={false}
                    keyExtractor={(item, index) => item.id || index.toString()}
                    renderItem={({ item, index }) => (
                        <PendingSaleItem
                            item={item}
                            index={index}
                            formatter={formatter}
                            onPress={() => navigation.navigate('SaleDetails', { mode: 'pending-upload', item })}
                        />
                    )}
                    ListEmptyComponent={() => (
                        <View style={emptyStyles.wrap}>
                            <View style={[emptyStyles.iconRing, { borderColor: `${config.THEME_COLOR}22` }]}>
                                <View
                                    style={[
                                        emptyStyles.iconWell,
                                        { backgroundColor: colors.primaryShade || `${config.THEME_COLOR}14` },
                                    ]}>
                                    <Lucide name="cloud-check" size={32} color={config.THEME_COLOR} />
                                </View>
                            </View>
                            <AppText
                                label="You're all caught up"
                                variant={1}
                                fontSize={22}
                                color={colors.text}
                                style={emptyStyles.title}
                            />
                            <AppText
                                label="No offline sales are waiting to upload. New sales made without signal will show up here until they sync."
                                fontSize={14}
                                color={colors.textSecondary}
                                style={emptyStyles.subtitle}
                            />
                            <View style={emptyStyles.actions}>
                                <TouchableOpacity
                                    activeOpacity={0.85}
                                    onPress={() => navigation.navigate('NewSale')}
                                    style={[emptyStyles.primaryBtn, { backgroundColor: config.THEME_COLOR }]}>
                                    <Lucide name="plus" size={18} color="#fff" />
                                    <AppText label="Record a sale" variant={1} fontSize={15} color="#fff" />
                                </TouchableOpacity>
                                <TouchableOpacity
                                    activeOpacity={0.85}
                                    onPress={backPress}
                                    style={[emptyStyles.secondaryBtn, { borderColor: colors.border }]}>
                                    <AppText label="Back" variant={1} fontSize={15} color={colors.text} />
                                </TouchableOpacity>
                            </View>
                        </View>
                    )}
                />
            )}
        </SafeAreaView>
    );
};

const emptyStyles = StyleSheet.create({
    wrap: {
        alignItems: 'center',
        paddingHorizontal: 28,
        paddingTop: 72,
        paddingBottom: 24,
    },
    iconRing: {
        width: 96,
        height: 96,
        borderRadius: 48,
        borderWidth: 1.5,
        alignItems: 'center',
        justifyContent: 'center',
    },
    iconWell: {
        width: 72,
        height: 72,
        borderRadius: 36,
        alignItems: 'center',
        justifyContent: 'center',
    },
    title: {
        marginTop: 22,
        textAlign: 'center',
    },
    subtitle: {
        marginTop: 10,
        textAlign: 'center',
        lineHeight: 21,
        maxWidth: 300,
    },
    actions: {
        width: '100%',
        marginTop: 28,
        gap: 10,
    },
    primaryBtn: {
        height: 50,
        borderRadius: 12,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
    },
    secondaryBtn: {
        height: 50,
        borderRadius: 12,
        borderWidth: 1.5,
        alignItems: 'center',
        justifyContent: 'center',
    },
});

export default PendingSales;
