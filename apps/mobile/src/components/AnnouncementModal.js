import React, { useEffect, useState } from 'react';
import {
    Image,
    Linking,
    Platform,
    Pressable,
    StyleSheet,
    TouchableOpacity,
    View,
} from 'react-native';
import { Lucide } from '@react-native-vector-icons/lucide';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import config from '../config';
import useTheme from '../hooks/useTheme';
import AppText from './text';

/**
 * Post-login promotional / critical announcement card.
 * Absolute overlay (not RN Modal) so it does not clash with the notification soft-prompt
 * Modal or other post-login sheets on iOS.
 */
const AnnouncementModal = ({
    visible,
    title,
    body,
    imageUri,
    ctaLabel,
    ctaUrl,
    dismissible = true,
    onDismiss,
}) => {
    const { colors } = useTheme();
    const insets = useSafeAreaInsets();
    const [heroAspectRatio, setHeroAspectRatio] = useState(1200 / 1500);

    useEffect(() => {
        setHeroAspectRatio(1200 / 1500);
    }, [imageUri]);

    if (!visible) return null;

    const openCta = () => {
        const link = String(ctaUrl || '').trim();
        if (!link) {
            onDismiss?.();
            return;
        }
        Linking.canOpenURL(link)
            .then((ok) => {
                if (ok) Linking.openURL(link);
            })
            .catch(() => {})
            .finally(() => onDismiss?.());
    };

    return (
        <View style={styles.root} pointerEvents="box-none">
            <Pressable
                style={styles.backdrop}
                onPress={dismissible ? onDismiss : undefined}
                accessibilityRole="button"
                accessibilityLabel="Dismiss announcement backdrop"
            />
            <View
                style={[
                    styles.card,
                    {
                        backgroundColor: colors.surface,
                        paddingBottom: Math.max(16, insets.bottom + 8),
                    },
                ]}
            >
                {dismissible ? (
                    <TouchableOpacity
                        accessibilityLabel="Close"
                        onPress={onDismiss}
                        style={styles.closeBtn}
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    >
                        <Lucide name="x" size={20} color={colors.textSecondary} />
                    </TouchableOpacity>
                ) : null}

                <View style={styles.header}>
                    <AppText
                        label={title || 'Announcement'}
                        variant={1}
                        fontSize={22}
                        color={colors.text}
                        style={styles.title}
                        accessibilityLabel={title || 'Announcement'}
                    />
                    {body ? (
                        <AppText
                            label={body}
                            fontSize={14}
                            color={colors.textSecondary}
                            style={styles.body}
                        />
                    ) : null}
                </View>

                {imageUri ? (
                    <Image
                        source={{ uri: imageUri }}
                        style={[styles.hero, { aspectRatio: heroAspectRatio }]}
                        resizeMode="cover"
                        onLoad={(e) => {
                            const w = e?.nativeEvent?.source?.width;
                            const h = e?.nativeEvent?.source?.height;
                            if (w > 0 && h > 0) {
                                const clamped = Math.min(2, Math.max(0.75, w / h));
                                setHeroAspectRatio(clamped);
                            }
                        }}
                    />
                ) : null}

                <View style={styles.actions}>
                    {ctaUrl ? (
                        <TouchableOpacity
                            activeOpacity={0.85}
                            onPress={openCta}
                            style={[styles.primaryBtn, { backgroundColor: config.THEME_COLOR }]}
                        >
                            <AppText
                                label={ctaLabel || 'Learn more'}
                                variant={1}
                                fontSize={16}
                                color="#fff"
                            />
                        </TouchableOpacity>
                    ) : null}

                    {dismissible ? (
                        <TouchableOpacity
                            activeOpacity={0.8}
                            onPress={onDismiss}
                            style={[
                                styles.secondaryBtn,
                                {
                                    borderColor: colors.border || '#111',
                                    backgroundColor: colors.surface,
                                },
                            ]}
                        >
                            <AppText label="Dismiss" variant={1} fontSize={16} color={colors.text} />
                        </TouchableOpacity>
                    ) : null}
                </View>
            </View>
        </View>
    );
};

const styles = StyleSheet.create({
    root: {
        ...StyleSheet.absoluteFillObject,
        zIndex: 10060,
        elevation: 10060,
        justifyContent: 'center',
        paddingHorizontal: 20,
    },
    backdrop: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: 'rgba(15, 23, 42, 0.55)',
    },
    card: {
        width: '100%',
        maxWidth: 420,
        alignSelf: 'center',
        borderRadius: 16,
        overflow: 'hidden',
        ...Platform.select({
            ios: {
                shadowColor: '#0f172a',
                shadowOpacity: 0.16,
                shadowRadius: 18,
                shadowOffset: { width: 0, height: 10 },
            },
            android: { elevation: 10 },
        }),
    },
    closeBtn: {
        position: 'absolute',
        top: 12,
        right: 12,
        zIndex: 2,
        width: 32,
        height: 32,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
    },
    header: {
        paddingHorizontal: 20,
        paddingTop: 22,
        paddingBottom: 14,
        paddingRight: 44,
    },
    title: {
        marginBottom: 6,
    },
    body: {
        lineHeight: 20,
    },
    hero: {
        width: '100%',
        backgroundColor: '#e5e7eb',
    },
    actions: {
        paddingHorizontal: 20,
        paddingTop: 16,
        gap: 10,
    },
    primaryBtn: {
        height: 48,
        borderRadius: 999,
        alignItems: 'center',
        justifyContent: 'center',
    },
    secondaryBtn: {
        height: 48,
        borderRadius: 999,
        borderWidth: 1.5,
        alignItems: 'center',
        justifyContent: 'center',
    },
});

export default AnnouncementModal;
