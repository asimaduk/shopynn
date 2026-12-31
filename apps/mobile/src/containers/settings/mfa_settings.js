import React, { useCallback, useState } from 'react';
import {
    ActivityIndicator,
    Image,
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    StyleSheet,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Lucide } from '@react-native-vector-icons/lucide';
import Clipboard from '@react-native-clipboard/clipboard';
import AppText from '../../components/text';
import ScreenHeader from '../../components/screen_header';
import config from '../../config';
import useTheme from '../../hooks/useTheme';
import { users as usersApi } from '../../services/api';
import AppAlert from '../../utils/appAlert';

const groupedSecret = (secret) => String(secret || '').replace(/(.{4})/g, '$1 ').trim();

const StatusPill = ({ on, colors }) => (
    <View style={[styles.pill, { backgroundColor: on ? colors.successLight : colors.surfaceSecondary }]}>
        <AppText
            label={on ? 'On' : 'Off'}
            fontSize={12}
            variant={1}
            color={on ? colors.success : colors.textSecondary}
        />
    </View>
);

const StepRow = ({ index, title, detail, colors }) => (
    <View style={styles.stepRow}>
        <View style={[styles.stepBadge, { backgroundColor: colors.primaryShade }]}>
            <AppText label={String(index)} fontSize={13} variant={1} color={config.THEME_COLOR} />
        </View>
        <View style={{ flex: 1 }}>
            <AppText label={title} fontSize={14} variant={1} color={colors.text} />
            <AppText label={detail} fontSize={13} color={colors.textSecondary} style={{ marginTop: 2, lineHeight: 18 }} />
        </View>
    </View>
);

const MfaSettings = ({ navigation }) => {
    const { colors } = useTheme();
    const [status, setStatus] = useState(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [setup, setSetup] = useState(null);
    const [code, setCode] = useState('');
    const [password, setPassword] = useState('');
    const [recoveryCodes, setRecoveryCodes] = useState(null);
    const [showManualKey, setShowManualKey] = useState(false);

    const load = useCallback(() => {
        setLoading(true);
        usersApi
            .getMfa()
            .then((data) => setStatus(data || null))
            .catch((err) => {
                AppAlert.alert('Two-factor sign-in', err?.response?.data?.message || 'Could not load status.');
            })
            .finally(() => setLoading(false));
    }, []);

    useFocusEffect(
        useCallback(() => {
            load();
        }, [load])
    );

    const start = async () => {
        setBusy(true);
        try {
            const data = await usersApi.startMfaSetup();
            setSetup(data);
            setShowManualKey(false);
            setCode('');
        } catch (err) {
            AppAlert.alert('Two-factor sign-in', err?.response?.data?.message || 'Could not start setup.');
        } finally {
            setBusy(false);
        }
    };

    const confirm = async () => {
        setBusy(true);
        try {
            const data = await usersApi.enableMfa(String(code).trim());
            setSetup(null);
            setCode('');
            setRecoveryCodes(data?.recovery_codes || []);
            load();
        } catch (err) {
            AppAlert.alert('Two-factor sign-in', err?.response?.data?.message || 'That code is not valid.');
        } finally {
            setBusy(false);
        }
    };

    const turnOff = async () => {
        setBusy(true);
        try {
            await usersApi.disableMfa(password, String(code).trim());
            setPassword('');
            setCode('');
            load();
        } catch (err) {
            AppAlert.alert('Two-factor sign-in', err?.response?.data?.message || 'Could not turn it off.');
        } finally {
            setBusy(false);
        }
    };

    const copyText = (value, label) => {
        Clipboard.setString(String(value || ''));
        AppAlert.alert('Copied', `${label} copied.`);
    };

    const enabled = Boolean(status?.enabled);
    const canManage = Boolean(status?.available);

    return (
        <SafeAreaView edges={['bottom', 'left', 'right']} style={[styles.container, { backgroundColor: colors.background }]}>
            <ScreenHeader onPress={() => navigation.goBack()} label="Two-factor sign-in" />
            {loading ? (
                <ActivityIndicator style={{ marginTop: 40 }} color={config.THEME_COLOR} />
            ) : (
                <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                    <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
                        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                            <View style={styles.statusRow}>
                                <View style={[styles.iconWrap, { backgroundColor: enabled ? colors.successLight : colors.primaryShade }]}>
                                    <Lucide
                                        name={enabled ? 'shield-check' : 'shield'}
                                        size={22}
                                        color={enabled ? colors.success : config.THEME_COLOR}
                                    />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <AppText label="Authenticator app" fontSize={16} variant={1} color={colors.text} />
                                    <AppText
                                        label={
                                            enabled
                                                ? `${status.recovery_codes_remaining ?? 0} recovery codes left`
                                                : 'Optional extra step after your password'
                                        }
                                        fontSize={13}
                                        color={colors.textSecondary}
                                        style={{ marginTop: 2 }}
                                    />
                                </View>
                                {status ? <StatusPill on={enabled} colors={colors} /> : null}
                            </View>
                            <AppText
                                label="When this is on, sign-in asks for a 6-digit code from Google Authenticator, Microsoft Authenticator, or a similar app."
                                fontSize={13}
                                color={colors.textSecondary}
                                style={{ marginTop: 14, lineHeight: 19 }}
                            />
                        </View>

                        {recoveryCodes ? (
                            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                                <View style={[styles.notice, { backgroundColor: colors.warningLight }]}>
                                    <Lucide name="triangle-alert" size={18} color={colors.warning} />
                                    <AppText
                                        label="Save these recovery codes now. Each one works once if you lose the authenticator. They will not be shown again."
                                        fontSize={13}
                                        color={colors.text}
                                        style={{ flex: 1, lineHeight: 18 }}
                                    />
                                </View>
                                <View style={styles.codeGrid}>
                                    {recoveryCodes.map((item) => (
                                        <View key={item} style={styles.codeChip}>
                                            <View style={[styles.codeChipInner, { backgroundColor: colors.surfaceSecondary }]}>
                                                <AppText label={item} fontSize={14} variant={1} color={colors.text} />
                                            </View>
                                        </View>
                                    ))}
                                </View>
                                <TouchableOpacity
                                    style={[styles.secondaryBtn, { borderColor: colors.border }]}
                                    onPress={() => copyText(recoveryCodes.join('\n'), 'Recovery codes')}
                                >
                                    <Lucide name="copy" size={16} color={config.THEME_COLOR} />
                                    <AppText label="Copy recovery codes" fontSize={14} variant={1} color={config.THEME_COLOR} />
                                </TouchableOpacity>
                                <TouchableOpacity style={styles.btn} onPress={() => setRecoveryCodes(null)}>
                                    <AppText label="I saved these codes" fontSize={15} color="#fff" variant={1} />
                                </TouchableOpacity>
                            </View>
                        ) : null}

                        {!recoveryCodes && status && !canManage && !enabled ? (
                            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                                <AppText
                                    label="Two-factor sign-in is for shop team accounts that sign in with email and password."
                                    fontSize={14}
                                    color={colors.textSecondary}
                                />
                            </View>
                        ) : null}

                        {!recoveryCodes && canManage && !enabled && !setup ? (
                            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                                <AppText label="How it works" fontSize={15} variant={1} color={colors.text} />
                                <StepRow
                                    index={1}
                                    title="Scan a QR code"
                                    detail="Add Shopynn in your authenticator app."
                                    colors={colors}
                                />
                                <StepRow
                                    index={2}
                                    title="Enter the 6-digit code"
                                    detail="This confirms the app was added before it turns on."
                                    colors={colors}
                                />
                                <StepRow
                                    index={3}
                                    title="Save the recovery codes"
                                    detail="Use one if you lose the phone with the authenticator."
                                    colors={colors}
                                />
                                <TouchableOpacity style={[styles.btn, busy && styles.btnDisabled]} onPress={start} disabled={busy}>
                                    {busy ? (
                                        <ActivityIndicator color="#fff" />
                                    ) : (
                                        <AppText label="Turn on two-factor sign-in" fontSize={15} color="#fff" variant={1} />
                                    )}
                                </TouchableOpacity>
                            </View>
                        ) : null}

                        {!recoveryCodes && setup ? (
                            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                                <AppText label="1. Scan this QR code" fontSize={15} variant={1} color={colors.text} />
                                <AppText
                                    label="Open your authenticator app and scan the code. Shopynn will appear as the account name."
                                    fontSize={13}
                                    color={colors.textSecondary}
                                    style={{ marginTop: 6, lineHeight: 18 }}
                                />
                                {setup.qr_data_url ? (
                                    <View style={[styles.qrFrame, { borderColor: colors.border, backgroundColor: colors.surfaceSecondary }]}>
                                        <Image
                                            source={{ uri: setup.qr_data_url }}
                                            style={styles.qr}
                                            accessibilityLabel="Authenticator setup QR code"
                                        />
                                    </View>
                                ) : null}
                                <TouchableOpacity onPress={() => setShowManualKey((open) => !open)} style={styles.linkBtn}>
                                    <AppText
                                        label={showManualKey ? 'Hide setup key' : "Can't scan? Enter the setup key"}
                                        fontSize={14}
                                        color={config.THEME_COLOR}
                                    />
                                </TouchableOpacity>
                                {showManualKey ? (
                                    <View style={[styles.keyBox, { backgroundColor: colors.surfaceSecondary }]}>
                                        <AppText
                                            label={groupedSecret(setup.secret)}
                                            fontSize={16}
                                            variant={1}
                                            color={colors.text}
                                            style={styles.setupKey}
                                        />
                                        <AppText
                                            label="In the authenticator app, choose Enter a setup key. Account name: Shopynn."
                                            fontSize={12}
                                            color={colors.textSecondary}
                                            style={{ marginTop: 8, lineHeight: 17 }}
                                        />
                                        <TouchableOpacity
                                            style={styles.copyKey}
                                            onPress={() => copyText(setup.secret, 'Setup key')}
                                        >
                                            <Lucide name="copy" size={15} color={config.THEME_COLOR} />
                                            <AppText label="Copy setup key" fontSize={13} variant={1} color={config.THEME_COLOR} />
                                        </TouchableOpacity>
                                    </View>
                                ) : null}

                                <AppText
                                    label="2. Enter the 6-digit code"
                                    fontSize={15}
                                    variant={1}
                                    color={colors.text}
                                    style={{ marginTop: 18 }}
                                />
                                <AppText
                                    label="Use the code currently shown in the authenticator app."
                                    fontSize={13}
                                    color={colors.textSecondary}
                                    style={{ marginTop: 6 }}
                                />
                                <TextInput
                                    style={[styles.input, styles.codeInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.inputBackground }]}
                                    placeholder="000000"
                                    placeholderTextColor={colors.placeholder}
                                    value={code}
                                    onChangeText={setCode}
                                    keyboardType="number-pad"
                                    maxLength={6}
                                    autoComplete="one-time-code"
                                />
                                <TouchableOpacity
                                    style={[styles.btn, (busy || String(code).trim().length < 6) && styles.btnDisabled]}
                                    onPress={confirm}
                                    disabled={busy || String(code).trim().length < 6}
                                >
                                    {busy ? (
                                        <ActivityIndicator color="#fff" />
                                    ) : (
                                        <AppText label="Confirm and turn on" fontSize={15} color="#fff" variant={1} />
                                    )}
                                </TouchableOpacity>
                                <TouchableOpacity
                                    onPress={() => { setSetup(null); setCode(''); setShowManualKey(false); }}
                                    style={[styles.secondaryBtn, { borderColor: colors.border }]}
                                >
                                    <AppText label="Cancel" fontSize={14} variant={1} color={colors.textSecondary} />
                                </TouchableOpacity>
                            </View>
                        ) : null}

                        {!recoveryCodes && enabled ? (
                            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                                <AppText label="Turn off two-factor sign-in" fontSize={15} variant={1} color={colors.text} />
                                <AppText
                                    label="Enter your password and a current authenticator code, or one unused recovery code."
                                    fontSize={13}
                                    color={colors.textSecondary}
                                    style={{ marginTop: 6, lineHeight: 18 }}
                                />
                                <AppText label="Current password" fontSize={12} color={colors.textTertiary} style={styles.fieldLabel} />
                                <TextInput
                                    style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.inputBackground }]}
                                    placeholder="Password"
                                    placeholderTextColor={colors.placeholder}
                                    value={password}
                                    onChangeText={setPassword}
                                    secureTextEntry
                                />
                                <AppText label="Authenticator or recovery code" fontSize={12} color={colors.textTertiary} style={styles.fieldLabel} />
                                <TextInput
                                    style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.inputBackground }]}
                                    placeholder="6-digit code or recovery code"
                                    placeholderTextColor={colors.placeholder}
                                    value={code}
                                    onChangeText={setCode}
                                    autoCapitalize="characters"
                                    autoCorrect={false}
                                />
                                <TouchableOpacity
                                    style={[styles.dangerBtn, (busy || !password || !String(code).trim()) && styles.btnDisabled]}
                                    onPress={turnOff}
                                    disabled={busy || !password || !String(code).trim()}
                                >
                                    {busy ? (
                                        <ActivityIndicator color="#fff" />
                                    ) : (
                                        <AppText label="Turn off two-factor sign-in" fontSize={15} color="#fff" variant={1} />
                                    )}
                                </TouchableOpacity>
                            </View>
                        ) : null}
                    </ScrollView>
                </KeyboardAvoidingView>
            )}
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    container: { flex: 1 },
    body: { padding: 16, paddingBottom: 40 },
    card: {
        marginBottom: 14,
        padding: 16,
        borderRadius: 14,
        borderWidth: StyleSheet.hairlineWidth,
    },
    statusRow: { flexDirection: 'row', alignItems: 'center' },
    iconWrap: {
        width: 44,
        height: 44,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 12,
    },
    pill: {
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 999,
        marginLeft: 8,
    },
    stepRow: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 14 },
    stepBadge: {
        width: 26,
        height: 26,
        borderRadius: 13,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 10,
        marginTop: 1,
    },
    notice: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 10,
        padding: 12,
        borderRadius: 10,
    },
    codeGrid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 12, marginHorizontal: -4 },
    codeChip: {
        width: '50%',
        paddingHorizontal: 4,
        paddingVertical: 4,
    },
    codeChipInner: {
        borderRadius: 8,
        paddingVertical: 10,
        alignItems: 'center',
    },
    qrFrame: {
        marginTop: 14,
        alignSelf: 'center',
        padding: 12,
        borderRadius: 12,
        borderWidth: 1,
    },
    qr: { width: 220, height: 220, backgroundColor: '#fff' },
    keyBox: { marginTop: 10, padding: 12, borderRadius: 10 },
    setupKey: { letterSpacing: 0.6, lineHeight: 24 },
    copyKey: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
    fieldLabel: { marginTop: 14, marginBottom: 6 },
    input: {
        borderWidth: 1,
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 11,
        fontSize: 16,
    },
    codeInput: {
        marginTop: 10,
        textAlign: 'center',
        letterSpacing: 6,
        fontSize: 22,
    },
    btn: {
        marginTop: 16,
        backgroundColor: config.THEME_COLOR,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: 48,
        paddingVertical: 12,
    },
    dangerBtn: {
        marginTop: 16,
        backgroundColor: '#b42318',
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: 48,
        paddingVertical: 12,
    },
    secondaryBtn: {
        marginTop: 10,
        borderWidth: 1,
        borderRadius: 12,
        minHeight: 44,
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'row',
        gap: 8,
    },
    linkBtn: { marginTop: 12, alignSelf: 'center' },
    btnDisabled: { opacity: 0.45 },
});

export default MfaSettings;
