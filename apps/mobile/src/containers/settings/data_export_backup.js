import React, { useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, Share, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Lucide } from '@react-native-vector-icons/lucide';
import RNFS from 'react-native-fs';
import RNShare from 'react-native-share';
import { useSelector } from 'react-redux';
import AppText from '../../components/text';
import ScreenHeader from '../../components/screen_header';
import config from '../../config';
import useTheme from '../../hooks/useTheme';
import { dataExport as dataExportApi, products as productsApi } from '../../services/api';
import { hasFeature, hasPermission } from '../../utils/permissions';
import AppAlert from '../../utils/appAlert';

function csvEscape(value) {
    const s = value == null ? '' : String(value);
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
}

function productsToCsv(rows) {
    const headers = ['Name', 'SKU', 'Unit', 'Unit price', 'Alt price', 'Cost', 'Stock', 'Reorder qty'];
    const lines = [headers.join(',')];
    for (const p of rows) {
        lines.push(
            [
                csvEscape(p.name),
                csvEscape(p.sku),
                csvEscape(p.unit),
                csvEscape(p.unit_price),
                csvEscape(p.alt_price),
                csvEscape(p.actual_cost),
                csvEscape(p.inventory),
                csvEscape(p.reorder_quantity),
            ].join(','),
        );
    }
    return lines.join('\n');
}

const DataExportBackup = ({ navigation }) => {
    const { colors } = useTheme();
    const user = useSelector(({ user }) => user);
    const subscriptionFeatures = useSelector(({ appSettings }) => appSettings?.subscriptionFeatures || []);
    const canView = hasPermission(user, ['data_export.view', 'settings_manage', 'products.export']);
    const canRunCsv =
        (hasPermission(user, ['data_export.run']) || hasPermission(user, ['products.export'])) &&
        (hasFeature(user, ['data_export.run'], subscriptionFeatures) ||
            hasFeature(user, ['products.export'], subscriptionFeatures) ||
            hasFeature(user, ['data_export.view'], subscriptionFeatures));
    const canRunBackup =
        hasPermission(user, ['data_export.run', 'products.export']) &&
        hasFeature(user, ['data_export.run'], subscriptionFeatures);

    const [busyCsv, setBusyCsv] = useState(false);
    const [busyBackup, setBusyBackup] = useState(false);
    const [lastExportCount, setLastExportCount] = useState(null);
    const [lastBackupLabel, setLastBackupLabel] = useState(null);

    const handleExportProducts = async () => {
        if (!canRunCsv) {
            AppAlert.alert('Upgrade required', 'Product export needs the Product export feature on your plan.');
            return;
        }
        setBusyCsv(true);
        try {
            const rows = await productsApi.export();
            if (!rows.length) {
                AppAlert.alert('No products', 'There are no products to export yet.');
                return;
            }
            const csv = productsToCsv(rows);
            const stamp = new Date().toISOString().slice(0, 10);
            await Share.share({
                message: csv,
                title: `Shopynn products ${stamp}.csv`,
            });
            setLastExportCount(rows.length);
        } catch (e) {
            AppAlert.alert(
                'Export failed',
                e?.response?.data?.message || e?.message || 'Could not export products. Check your connection and permissions.',
            );
        } finally {
            setBusyCsv(false);
        }
    };

    const handleFullBackup = async () => {
        if (!canRunBackup) {
            AppAlert.alert('Upgrade required', 'Full backup needs the data export feature on your plan.');
            return;
        }
        setBusyBackup(true);
        try {
            const pack = await dataExportApi.backup();
            const files = Array.isArray(pack?.files) ? pack.files : [];
            if (!files.length) {
                AppAlert.alert('Empty backup', 'The server returned no backup files.');
                return;
            }
            const urls = [];
            for (const file of files) {
                const name = String(file.filename || 'backup.json').replace(/[^\w.-]+/g, '_');
                const path = `${RNFS.CachesDirectoryPath}/${name}`;
                await RNFS.writeFile(path, String(file.content ?? ''), 'utf8');
                urls.push(Platform.OS === 'ios' ? path : `file://${path}`);
            }
            if (urls.length === 1) {
                await RNShare.open({
                    title: 'Shopynn data backup',
                    url: urls[0],
                    type: 'application/json',
                    filename: files[0].filename,
                    failOnCancel: false,
                });
            } else {
                await RNShare.open({
                    title: 'Shopynn data backup',
                    urls,
                    failOnCancel: false,
                });
            }
            const counts = pack?.manifest?.counts;
            setLastBackupLabel(
                counts
                    ? `${counts.products ?? 0} products · ${counts.customers ?? 0} customers`
                    : `${files.length} files`,
            );
        } catch (e) {
            if (String(e?.message || '').toLowerCase().includes('cancel')) return;
            AppAlert.alert(
                'Backup failed',
                e?.response?.data?.message || e?.message || 'Could not download backup. Check permissions and connection.',
            );
        } finally {
            setBusyBackup(false);
        }
    };

    if (!canView) {
        return (
            <SafeAreaView edges={['bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: colors.background }]}>
                <ScreenHeader onPress={() => navigation.goBack()} label="Export & backup" />
                <View style={styles.centered}>
                    <Lucide name="lock" color={colors.textTertiary} size={36} />
                    <AppText
                        label="You don’t have access to export or backup."
                        fontSize={15}
                        color={colors.textSecondary}
                        style={{ marginTop: 12, textAlign: 'center' }}
                    />
                </View>
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView edges={['bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: colors.background }]}>
            <ScreenHeader onPress={() => navigation.goBack()} label="Export & backup" />
            <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
                <AppText
                    label="Export your catalog or download a JSON backup pack for safekeeping. Restore into Shopynn is not available on mobile."
                    fontSize={13}
                    color={colors.textSecondary}
                    style={{ marginBottom: 16 }}
                />

                <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                    <View style={[styles.iconWrap, { backgroundColor: `${config.THEME_COLOR}18` }]}>
                        <Lucide name="archive" color={config.THEME_COLOR} size={26} />
                    </View>
                    <AppText label="Full data backup" variant={1} fontSize={16} color={colors.text} />
                    <AppText
                        label="Products, customers, suppliers, and stock snapshots as JSON files from the server."
                        fontSize={13}
                        color={colors.textSecondary}
                        style={{ marginTop: 6 }}
                    />
                    {lastBackupLabel ? (
                        <AppText label={`Last backup: ${lastBackupLabel}`} fontSize={12} color={colors.textTertiary} style={{ marginTop: 8 }} />
                    ) : null}
                    <TouchableOpacity
                        activeOpacity={0.85}
                        onPress={handleFullBackup}
                        disabled={busyBackup || !canRunBackup}
                        style={[styles.primaryBtn, { backgroundColor: config.THEME_COLOR }, (!canRunBackup || busyBackup) && styles.disabledBtn]}
                    >
                        {busyBackup ? (
                            <ActivityIndicator color="#fff" />
                        ) : (
                            <>
                                <Lucide name="download" color="#fff" size={18} />
                                <AppText label="Download backup" variant={1} color="#fff" fontSize={15} style={{ marginLeft: 8 }} />
                            </>
                        )}
                    </TouchableOpacity>
                    {!canRunBackup ? (
                        <AppText label="Requires Data export on your plan." fontSize={12} color={colors.textTertiary} style={{ marginTop: 10 }} />
                    ) : null}
                </View>

                <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                    <View style={[styles.iconWrap, { backgroundColor: `${config.THEME_COLOR}18` }]}>
                        <Lucide name="file-spreadsheet" color={config.THEME_COLOR} size={26} />
                    </View>
                    <AppText label="Product catalog CSV" variant={1} fontSize={16} color={colors.text} />
                    <AppText
                        label="Includes name, SKU, unit, prices, cost, stock on hand, and reorder levels for every product."
                        fontSize={13}
                        color={colors.textSecondary}
                        style={{ marginTop: 6 }}
                    />
                    {lastExportCount != null ? (
                        <AppText label={`Last export: ${lastExportCount} products`} fontSize={12} color={colors.textTertiary} style={{ marginTop: 8 }} />
                    ) : null}
                    <TouchableOpacity
                        activeOpacity={0.85}
                        onPress={handleExportProducts}
                        disabled={busyCsv || !canRunCsv}
                        style={[
                            styles.primaryBtn,
                            { backgroundColor: colors.text },
                            (!canRunCsv || busyCsv) && styles.disabledBtn,
                        ]}
                    >
                        {busyCsv ? (
                            <ActivityIndicator color="#fff" />
                        ) : (
                            <>
                                <Lucide name="share-2" color="#fff" size={18} />
                                <AppText label="Export CSV" variant={1} color="#fff" fontSize={15} style={{ marginLeft: 8 }} />
                            </>
                        )}
                    </TouchableOpacity>
                </View>

                <View style={[styles.noteCard, { backgroundColor: colors.surfaceSecondary || colors.surface, borderColor: colors.border }]}>
                    <Lucide name="info" color={colors.textTertiary} size={18} />
                    <AppText
                        label="Backups are for your records and migration planning. Importing a backup to restore a shop is not supported in the app yet."
                        fontSize={12}
                        color={colors.textSecondary}
                        style={{ marginLeft: 10, flex: 1 }}
                    />
                </View>
            </ScrollView>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    safe: { flex: 1 },
    scroll: { flex: 1 },
    scrollContent: { padding: 16, paddingBottom: 40 },
    centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
    card: {
        padding: 16,
        borderRadius: 12,
        marginBottom: 12,
        borderWidth: StyleSheet.hairlineWidth,
    },
    iconWrap: {
        width: 48,
        height: 48,
        borderRadius: 24,
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 12,
    },
    primaryBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        height: 46,
        borderRadius: 999,
        marginTop: 14,
    },
    disabledBtn: { opacity: 0.5 },
    noteCard: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        padding: 14,
        borderRadius: 10,
        borderWidth: StyleSheet.hairlineWidth,
        marginTop: 4,
    },
});

export default DataExportBackup;