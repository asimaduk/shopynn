import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Switch, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Lucide } from '@react-native-vector-icons/lucide';
import { useSelector } from 'react-redux';
import AppText from '../../components/text';
import ScreenHeader from '../../components/screen_header';
import config from '../../config';
import useTheme from '../../hooks/useTheme';
import { taxSettings as taxSettingsApi } from '../../services/api';
import { hasPermission } from '../../utils/permissions';
import AppAlert from '../../utils/appAlert';

const TaxSettings = ({ navigation }) => {
    const { colors } = useTheme();
    const user = useSelector(({ user }) => user);
    const canView = hasPermission(user, ['receipt_settings.view', 'settings.view', 'settings_manage']);
    const canEdit = hasPermission(user, ['receipt_settings.update', 'settings_manage']);

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [enabled, setEnabled] = useState(false);
    const [pricesIncludeTax, setPricesIncludeTax] = useState(true);
    const [vatRate, setVatRate] = useState('15');
    const [nhilRate, setNhilRate] = useState('2.5');
    const [getfundRate, setGetfundRate] = useState('2.5');

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const data = await taxSettingsApi.get();
            if (data) {
                setEnabled(data.enabled === true);
                setPricesIncludeTax(data.prices_include_tax !== false);
                setVatRate(String(data.vat_rate ?? 15));
                setNhilRate(String(data.nhil_rate ?? 2.5));
                setGetfundRate(String(data.getfund_rate ?? 2.5));
            }
        } catch (e) {
            AppAlert.alert('Could not load', e?.response?.data?.message || e?.message || 'Try again.');
        } finally {
            setLoading(false);
        }
    }, []);

    useFocusEffect(
        useCallback(() => {
            if (canView) load();
        }, [canView, load]),
    );

    const handleSave = async () => {
        if (!canEdit) {
            AppAlert.alert('No permission', 'You need receipt settings permission to change tax.');
            return;
        }
        setSaving(true);
        try {
            await taxSettingsApi.update({
                enabled,
                prices_include_tax: pricesIncludeTax,
                vat_rate: Number(vatRate),
                nhil_rate: Number(nhilRate),
                getfund_rate: Number(getfundRate),
            });
            AppAlert.alert('Saved', 'Tax settings updated.');
        } catch (e) {
            AppAlert.alert('Save failed', e?.response?.data?.message || e?.message || 'Try again.');
        } finally {
            setSaving(false);
        }
    };

    const inputStyle = [
        styles.input,
        {
            borderColor: colors.border,
            color: colors.text,
            backgroundColor: colors.inputBackground || colors.background,
        },
    ];

    if (!canView) {
        return (
            <SafeAreaView edges={['bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: colors.background }]}>
                <ScreenHeader onPress={() => navigation.goBack()} label="Tax settings" />
                <View style={styles.centered}>
                    <Lucide name="lock" color={colors.textTertiary} size={36} />
                    <AppText label="You don’t have access to tax settings." fontSize={15} color={colors.textSecondary} style={{ marginTop: 12, textAlign: 'center' }} />
                </View>
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView edges={['bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: colors.background }]}>
            <ScreenHeader onPress={() => navigation.goBack()} label="Tax settings" />
            {loading ? (
                <View style={styles.centered}>
                    <ActivityIndicator size="large" color={config.THEME_COLOR} />
                </View>
            ) : (
                <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
                    <AppText
                        label="Ghana-style VAT, NHIL, and GETFund for POS sales. Tax is calculated on the server when you complete a sale."
                        fontSize={13}
                        color={colors.textSecondary}
                        style={{ marginBottom: 16 }}
                    />

                    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                        <View style={styles.rowBetween}>
                            <View style={{ flex: 1, paddingRight: 12 }}>
                                <AppText label="Enable tax on sales" variant={1} fontSize={15} color={colors.text} />
                                <AppText label="When off, sales have no tax breakdown." fontSize={12} color={colors.textSecondary} style={{ marginTop: 4 }} />
                            </View>
                            <Switch
                                value={enabled}
                                onValueChange={setEnabled}
                                disabled={!canEdit}
                                trackColor={{ false: colors.border, true: `${config.THEME_COLOR}99` }}
                                thumbColor={enabled ? config.THEME_COLOR : colors.textTertiary}
                            />
                        </View>

                        <View style={[styles.divider, { borderColor: colors.border }]} />

                        <View style={styles.rowBetween}>
                            <View style={{ flex: 1, paddingRight: 12 }}>
                                <AppText label="Prices include tax" variant={1} fontSize={15} color={colors.text} />
                                <AppText label="Typical for shelf prices that already include levies." fontSize={12} color={colors.textSecondary} style={{ marginTop: 4 }} />
                            </View>
                            <Switch
                                value={pricesIncludeTax}
                                onValueChange={setPricesIncludeTax}
                                disabled={!canEdit || !enabled}
                                trackColor={{ false: colors.border, true: `${config.THEME_COLOR}99` }}
                                thumbColor={pricesIncludeTax ? config.THEME_COLOR : colors.textTertiary}
                            />
                        </View>
                    </View>

                    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                        <AppText label="Rates (%)" variant={1} fontSize={15} color={colors.text} style={{ marginBottom: 12 }} />
                        <AppText label="VAT" fontSize={12} color={colors.textSecondary} style={styles.fieldLabel} />
                        <TextInput value={vatRate} onChangeText={(t) => setVatRate(t.replace(/[^0-9.]/g, ''))} keyboardType="decimal-pad" editable={canEdit && enabled} style={inputStyle} />
                        <AppText label="NHIL" fontSize={12} color={colors.textSecondary} style={[styles.fieldLabel, { marginTop: 10 }]} />
                        <TextInput value={nhilRate} onChangeText={(t) => setNhilRate(t.replace(/[^0-9.]/g, ''))} keyboardType="decimal-pad" editable={canEdit && enabled} style={inputStyle} />
                        <AppText label="GETFund" fontSize={12} color={colors.textSecondary} style={[styles.fieldLabel, { marginTop: 10 }]} />
                        <TextInput value={getfundRate} onChangeText={(t) => setGetfundRate(t.replace(/[^0-9.]/g, ''))} keyboardType="decimal-pad" editable={canEdit && enabled} style={inputStyle} />
                    </View>

                    <TouchableOpacity
                        activeOpacity={0.85}
                        onPress={handleSave}
                        disabled={saving || !canEdit}
                        style={[styles.primaryBtn, { backgroundColor: config.THEME_COLOR }, (!canEdit || saving) && styles.disabledBtn]}
                    >
                        {saving ? <ActivityIndicator color="#fff" /> : <AppText label="Save tax settings" variant={1} color="#fff" fontSize={15} />}
                    </TouchableOpacity>
                </ScrollView>
            )}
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
    rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    divider: { borderTopWidth: StyleSheet.hairlineWidth, marginVertical: 14 },
    fieldLabel: { marginBottom: 6 },
    input: {
        borderWidth: 1,
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: Platform.OS === 'ios' ? 12 : 10,
        fontSize: 15,
    },
    primaryBtn: {
        alignItems: 'center',
        justifyContent: 'center',
        height: 48,
        borderRadius: 999,
        marginTop: 8,
    },
    disabledBtn: { opacity: 0.5 },
});

export default TaxSettings;