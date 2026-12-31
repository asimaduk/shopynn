import React, { useState } from 'react';
import { View, ScrollView, TouchableOpacity, Switch, TextInput, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSelector } from 'react-redux';
import ScreenHeader from '../../components/screen_header';
import AppText from '../../components/text';
import styles from './styles';
import { Lucide } from '@react-native-vector-icons/lucide';
import config from '../../config';
import useTheme from '../../hooks/useTheme';
import { useFocusEffect } from '@react-navigation/native';
import { users as usersApi } from '../../services/api';
import AppModal from '../../components/app_modal';
import { hasPermission } from '../../utils/permissions';
import { formatPhone } from '../../utils/format';
import AppAlert from '../../utils/appAlert';
import { dialPhone } from '../../utils/dialPhone';

const UserDetails = ({ navigation, route }) => {
    const { colors } = useTheme();
    const currentUser = useSelector(({ user }) => user);
    const { user: initialUser, userId } = route.params || {};
    const [user, setUser] = useState(initialUser || {});
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [deleteReason, setDeleteReason] = useState('');
    const [deleting, setDeleting] = useState(false);
    const [resending, setResending] = useState(false);
    const [loading, setLoading] = useState(!initialUser && !!userId);
    const [ownerMfaOn, setOwnerMfaOn] = useState(false);
    const [showMfaReset, setShowMfaReset] = useState(false);
    const [resetPassword, setResetPassword] = useState('');
    const [resetCode, setResetCode] = useState('');
    const [resettingMfa, setResettingMfa] = useState(false);
    const formatDateAndTime = (date) => {
        if (!date) return '';
        const d = new Date(date);
        if (Number.isNaN(d.getTime())) return String(date);
        return (
            d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) +
            ', ' +
            d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
        );
    };

    useFocusEffect(
        React.useCallback(() => {
            const id = userId || initialUser?.id;
            if (!id) {
                return;
            }
            let mounted = true;
            const fetchUser = async () => {
                try {
                    setLoading(true);
                    const apiUser = await usersApi.get(id);
                    if (!mounted || !apiUser) return;
                    const merged = {
                        ...initialUser,
                        ...apiUser,
                        name:
                            apiUser.name ||
                            `${apiUser.first_name || ''} ${apiUser.last_name || ''}`.trim() ||
                            initialUser?.name,
                        isActive:
                            apiUser.isActive ??
                            apiUser.is_active ??
                            initialUser?.isActive ??
                            true,
                        lastLoginAt: apiUser.last_login
                            ? formatDateAndTime(apiUser.last_login)
                            : initialUser?.lastLoginAt
                              ? formatDateAndTime(initialUser.lastLoginAt) || initialUser.lastLoginAt
                              : 'Never',
                        createdAt:
                            formatDateAndTime(apiUser.created_at || apiUser.createdAt) ||
                            initialUser?.createdAt ||
                            '—',
                        role: apiUser.role || initialUser?.role,
                        permissions:
                            apiUser.user_permissions ||
                            apiUser.permissions ||
                            apiUser.settings?.permissions ||
                            initialUser?.permissions ||
                            [],
                    };
                    setUser(merged);
                    try {
                        const mfa = await usersApi.getMfa();
                        if (mounted) setOwnerMfaOn(Boolean(mfa?.enabled));
                    } catch {
                        if (mounted) setOwnerMfaOn(false);
                    }
                } catch (err) {
                    const msg =
                        err?.response?.data?.message ||
                        err?.message ||
                        'Failed to load user details.';
                    AppAlert.alert('Error', msg);
                } finally {
                    if (mounted) {
                        setLoading(false);
                    }
                }
            };
            fetchUser();
            return () => {
                mounted = false;
            };
        }, [userId, initialUser]),
    );

    const backPress = () => navigation.goBack();

    const handleCall = () => {
        void dialPhone(user.phone);
    };

    const isOwnerRoleName = (name) => String(name || '').trim().toLowerCase() === 'super admin';
    const targetIsSuperAdmin = (u) =>
        (Array.isArray(u?.roles) && u.roles.some((r) => isOwnerRoleName(r?.name || r?.code))) ||
        isOwnerRoleName(u?.role);

    const handleToggleActive = (value) => {
        if (String(user?.id) === String(currentUser?.id)) {
            AppAlert.alert('Not allowed', 'You can’t disable your own account.');
            return;
        }
        if (targetIsSuperAdmin(user)) {
            AppAlert.alert('Not allowed', 'Super Admin accounts can’t be disabled from here.');
            return;
        }
        if (!hasPermission(currentUser, 'users.toggle_active')) {
            AppAlert.alert('Not allowed', 'You do not have permission to change user status.');
            return;
        }
        AppAlert.alert(
            value ? 'Enable user' : 'Disable user',
            value ? `Enable ${user.name}? They will be able to sign in again.` : `Disable ${user.name}? They will no longer be able to sign in.`,
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: value ? 'Enable' : 'Disable',
                    onPress: async () => {
                        try {
                            await usersApi.toggleActive({ id: user.id, is_active: value });
                            setUser((u) => ({ ...u, isActive: value }));
                        } catch (err) {
                            const msg = err?.response?.data?.message || err?.message || 'Failed to update user.';
                            AppAlert.alert('Error', msg);
                        }
                    },
                },
            ]
        );
    };

    const handleDelete = () => {
        if (!user?.id) {
            return;
        }
        if (String(user.id) === String(currentUser?.id)) {
            AppAlert.alert('Not allowed', 'You can’t delete your own account here.');
            return;
        }
        if (targetIsSuperAdmin(user)) {
            AppAlert.alert('Not allowed', 'Super Admin accounts can’t be deleted from here.');
            return;
        }
        if (!hasPermission(currentUser, 'users.delete')) {
            AppAlert.alert('Not allowed', 'You do not have permission to delete users.');
            return;
        }
        setDeleteReason('');
        setShowDeleteModal(true);
    };

    const confirmDelete = async () => {
        if (!deleteReason.trim()) {
            AppAlert.alert('Reason required', 'Please provide a reason for deleting this user.');
            return;
        }
        if (!user?.id) return;
        try {
            setDeleting(true);
            await usersApi.delete(user.id, { reason: deleteReason.trim() });
            setUser((u) => ({ ...u, deleted: true }));
            setShowDeleteModal(false);
            AppAlert.alert('Deleted', 'User has been deleted.', [
                { text: 'OK', onPress: () => navigation.goBack() },
            ]);
        } catch (err) {
            const msg =
                err?.response?.data?.message ||
                err?.message ||
                'Failed to delete user.';
            AppAlert.alert('Error', msg);
        } finally {
            setDeleting(false);
        }
    };

    // const handleRoleSelect = async (role) => {
    //     try {
    //         await usersApi.update(user.id, { role });
    //         setUser((u) => ({ ...u, role }));
    //     } catch (err) {
    //         const msg = err?.response?.data?.message || err?.message || 'Failed to update role.';
    //         AppAlert.alert('Error', msg);
    //     }
    //     setShowRolePicker(false);
    // };

    const DetailRow = ({ label, value, icon }) => (
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 15 }}>
            <View style={{ width: 30, alignItems: 'center' }}>
                <Lucide name={icon} size={16} color={colors.textTertiary} />
            </View>
            <View style={{ marginLeft: 10, flex: 1 }}>
                <AppText label={label} fontSize={12} color={colors.textTertiary} />
                <AppText label={value || '—'} fontSize={15} color={colors.text} />
            </View>
        </View>
    );

    const isSelf = Boolean(user?.id) && String(user.id) === String(currentUser?.id);
    const isSuperAdminTarget = targetIsSuperAdmin(user);
    // Own profile: allow edit. Other Super Admins: view only. Everyone else: normal perms.
    const canShowEdit =
        (isSelf || !isSuperAdminTarget) &&
        (isSelf || hasPermission(currentUser, ['users.update', 'users.view']));
    const canShowDelete =
        !isSelf && !isSuperAdminTarget && hasPermission(currentUser, 'users.delete');
    const canShowActiveToggle =
        !isSelf && !isSuperAdminTarget && hasPermission(currentUser, 'users.toggle_active');
    const canResendWelcome =
        !isSelf &&
        !user?.deleted &&
        user?.is_active !== false &&
        user?.isActive !== false &&
        !user?.last_login &&
        Boolean(user?.must_reset_password) &&
        hasPermission(currentUser, ['users.create', 'users.update']);
    const callerIsOwner =
        targetIsSuperAdmin(currentUser) ||
        (Array.isArray(currentUser?.settings?.roles) &&
            currentUser.settings.roles.some((r) => isOwnerRoleName(r?.name || r?.code)));
    const canResetMfa =
        callerIsOwner &&
        !isSelf &&
        !isSuperAdminTarget &&
        !user?.deleted &&
        Boolean(user?.mfa_enabled);

    const handleResendWelcome = async () => {
        if (!user?.id || resending) return;
        try {
            setResending(true);
            await usersApi.resendCredentials(user.id);
            AppAlert.alert('Sent', `Welcome email sent to ${user.email || 'the user'}.`);
        } catch (err) {
            const msg = err?.response?.data?.message || err?.message || 'The welcome email could not be sent.';
            AppAlert.alert('Error', msg);
        } finally {
            setResending(false);
        }
    };

    return (
        <SafeAreaView edges={['bottom', 'left', 'right']} style={[styles.container, { backgroundColor: colors.background }]}>
            <ScreenHeader onPress={backPress} label="User details">
                {!user.deleted && (canShowEdit || canShowDelete) ? (
                    <View style={localStyles.headerActions}>
                        {canShowEdit ? (
                            <TouchableOpacity
                                activeOpacity={0.7}
                                onPress={() => navigation.navigate('UserForm', { user })}
                                style={[localStyles.headerBtn, { backgroundColor: `${config.THEME_COLOR}14` }]}
                                accessibilityLabel="Edit user"
                            >
                                <Lucide name="pencil" color={config.THEME_COLOR} size={17} />
                            </TouchableOpacity>
                        ) : null}
                        {canShowDelete ? (
                            <TouchableOpacity
                                activeOpacity={0.7}
                                onPress={handleDelete}
                                style={[localStyles.headerBtn, { backgroundColor: colors.errorLight || '#fee2e2' }]}
                                accessibilityLabel="Delete user"
                            >
                                <Lucide name="trash-2" color={colors.error || '#ef4444'} size={17} />
                            </TouchableOpacity>
                        ) : null}
                    </View>
                ) : null}
            </ScreenHeader>
            <ScrollView contentContainerStyle={{ padding: 20 }}>
                <View style={{ alignItems: 'center', marginBottom: 24 }}>
                    <View style={{ width: 80, height: 80, borderRadius: 40, backgroundColor: colors.surfaceSecondary, justifyContent: 'center', alignItems: 'center', marginBottom: 10 }}>
                        <Lucide name="user" size={40} color={colors.textTertiary} />
                    </View>
                    <AppText label={user.name} fontSize={22} fontFamily="FiraSans-SemiBold" color={colors.text} />
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
                        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: user.isActive ? config.GREEN_COLOR : colors.error, marginRight: 6 }} />
                        <AppText label={user.deleted ? 'Deleted' : user.isActive ? 'Active' : 'Disabled'} fontSize={14} color={user.deleted ? colors.error : user.isActive ? config.GREEN_COLOR : colors.error} />
                    </View>
                </View>

                <View style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 20, marginBottom: 20, elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 2 }}>
                    <DetailRow label="Email" value={user.email || '—'} icon="mail" />
                    {user.phone ? (
                        <DetailRow label="Phone" value={formatPhone(user.phone)} icon="phone" />
                    ) : null}
                    <DetailRow
                        label="Roles"
                        value={
                            user.roles?.map((role) => role.name || role.code || role.id).filter(Boolean).join(', ') ||
                            '—'
                        }
                        icon="shield"
                    />
                    <DetailRow
                        label="Last login"
                        value={
                            !user.lastLoginAt
                                ? 'Never'
                                : /^\d{4}-\d{2}-\d{2}T/.test(String(user.lastLoginAt))
                                  ? formatDateAndTime(user.lastLoginAt)
                                  : user.lastLoginAt
                        }
                        icon="clock"
                    />
                    <DetailRow
                        label="Created"
                        value={
                            !user.createdAt
                                ? '—'
                                : /^\d{4}-\d{2}-\d{2}/.test(String(user.createdAt))
                                  ? formatDateAndTime(user.createdAt)
                                  : user.createdAt
                        }
                        icon="calendar"
                    />
                    {user.phone ? (
                        <TouchableOpacity
                            activeOpacity={0.7}
                            onPress={handleCall}
                            style={{
                                marginTop: 12,
                                flexDirection: 'row',
                                alignItems: 'center',
                                paddingHorizontal: 14,
                                paddingVertical: 8,
                                borderRadius: 999,
                                backgroundColor: config.THEME_COLOR + '15',
                                alignSelf: 'flex-end'
                            }}
                        >
                            <Lucide name="phone" size={16} color={config.THEME_COLOR} style={{ marginRight: 6 }} />
                            <AppText label="Call user" fontSize={13} color={config.THEME_COLOR} />
                        </TouchableOpacity>
                    ) : null}
                </View>

                {canResendWelcome ? (
                    <TouchableOpacity
                        activeOpacity={0.7}
                        disabled={resending}
                        onPress={handleResendWelcome}
                        style={{
                            backgroundColor: colors.surface,
                            borderRadius: 12,
                            padding: 16,
                            marginBottom: 20,
                            flexDirection: 'row',
                            alignItems: 'center',
                            opacity: resending ? 0.6 : 1,
                        }}
                    >
                        <Lucide name="mail" size={18} color={config.THEME_COLOR} />
                        <AppText
                            label={resending ? 'Sending welcome email…' : 'Resend welcome email'}
                            fontSize={15}
                            color={config.THEME_COLOR}
                            style={{ marginLeft: 10 }}
                        />
                    </TouchableOpacity>
                ) : null}

                {!user.deleted && (user.mfa_enabled || canResetMfa) ? (
                    <View style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 20, marginBottom: 20, elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 2 }}>
                        <AppText label="Two-factor sign-in" fontSize={14} variant={1} color={colors.text} />
                        <AppText
                            label={user.mfa_enabled ? 'On. Sign-in asks for an authenticator code after the password.' : 'Off.'}
                            fontSize={12}
                            color={colors.textSecondary}
                            style={{ marginTop: 6, lineHeight: 18 }}
                        />
                        {canResetMfa ? (
                            <TouchableOpacity
                                activeOpacity={0.7}
                                onPress={() => setShowMfaReset(true)}
                                style={{ marginTop: 14, flexDirection: 'row', alignItems: 'center' }}
                            >
                                <Lucide name="shield-off" size={18} color={colors.error} />
                                <AppText label="Reset two-factor sign-in" fontSize={14} variant={1} color={colors.error} style={{ marginLeft: 8 }} />
                            </TouchableOpacity>
                        ) : null}
                    </View>
                ) : null}

                {!user.deleted && canShowActiveToggle ? (
                    <View style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 20, marginBottom: 20, elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 2 }}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                            <AppText label="Account status" fontSize={14} variant={1} color={colors.text} />
                            <Switch
                                value={user.isActive !== false}
                                onValueChange={handleToggleActive}
                                trackColor={{ false: colors.border, true: config.THEME_COLOR + '80' }}
                                thumbColor={user.isActive ? config.THEME_COLOR : colors.textTertiary}
                            />
                        </View>
                        <AppText label={user.isActive ? 'User can sign in.' : 'User is disabled and cannot sign in.'} fontSize={12} color={colors.textSecondary} />
                    </View>
                ) : null}
                {!user.deleted && isSuperAdminTarget && !isSelf ? (
                    <View style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 20, marginBottom: 20, elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 2 }}>
                        <AppText label="Shop owner" fontSize={14} variant={1} color={colors.text} />
                        <AppText
                            label="Other Super Admin accounts can’t be edited, disabled, or deleted from here."
                            fontSize={12}
                            color={colors.textSecondary}
                            style={{ marginTop: 6, lineHeight: 18 }}
                        />
                    </View>
                ) : null}
                {!user.deleted && isSelf ? (
                    <View style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 20, marginBottom: 20, elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 2 }}>
                        <AppText label="Your account" fontSize={14} variant={1} color={colors.text} />
                        <AppText
                            label="You can update your details. You can’t disable or delete your own account from here."
                            fontSize={12}
                            color={colors.textSecondary}
                            style={{ marginTop: 6, lineHeight: 18 }}
                        />
                    </View>
                ) : null}
                {/* <View style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 20, marginBottom: 20, elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 2 }}>
                    <TouchableOpacity activeOpacity={0.7} onPress={() => setShowRolePicker(true)} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                            <Lucide name="shield" size={20} color={config.THEME_COLOR} />
                            <AppText label="Assign role" fontSize={14} variant={1} color={colors.text} style={{ marginLeft: 10 }} />
                        </View>
                        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                            <AppText label={user.role || 'Select'} fontSize={14} color={colors.textSecondary} />
                            <Lucide name="chevron-right" size={18} color={colors.textTertiary} style={{ marginLeft: 4 }} />
                        </View>
                    </TouchableOpacity>
                </View> */}

                <View style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 20, marginBottom: 20, elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 2 }}>
                    <AppText label="Permissions" fontSize={14} variant={1} color={colors.text} style={{ marginBottom: 12 }} />
                    {user.permissions?.length > 0 ? (
                        user.permissions.map((perm, i) => {
                            const label =
                                (typeof perm === 'string' ? perm : null) ||
                                perm?.name ||
                                perm?.code ||
                                perm?.description ||
                                '';
                            return (
                                <View key={perm?.code || perm?.id || label || i} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
                                    <Lucide name="circle-check" size={16} color={config.GREEN_COLOR} style={{ marginRight: 8 }} />
                                    <AppText label={label} fontSize={13} color={colors.textSecondary} style={{ flex: 1 }} />
                                </View>
                            );
                        })
                    ) : (
                        <AppText label="No specific permissions assigned." fontSize={13} color={colors.textTertiary} />
                    )}
                    {/* {!user.deleted && 
                        <TouchableOpacity activeOpacity={0.7} onPress={() => navigation.navigate('UserForm', { user })} style={{ marginTop: 12 }}>
                            <AppText label="Edit permissions →" fontSize={13} color={config.THEME_COLOR} />
                        </TouchableOpacity>
                    } */}
                </View>
            </ScrollView>

            <AppModal
                title="Reset two-factor sign-in"
                visible={showMfaReset}
                handleClose={() => (!resettingMfa ? setShowMfaReset(false) : undefined)}
                onRequestClose={() => (!resettingMfa ? setShowMfaReset(false) : undefined)}
            >
                <View style={{ padding: 16, paddingBottom: 20 }}>
                    <AppText
                        label={`This turns off two-factor sign-in for ${user.name || 'this person'} and signs them out. Confirm with your password${ownerMfaOn ? ' and your authenticator or recovery code' : ''}.`}
                        fontSize={13}
                        color={colors.textSecondary}
                        style={{ marginBottom: 12, lineHeight: 18 }}
                    />
                    <TextInput
                        style={{
                            color: colors.text,
                            fontSize: 14,
                            borderWidth: 1,
                            borderColor: colors.border,
                            borderRadius: 8,
                            paddingHorizontal: 10,
                            paddingVertical: 10,
                            marginBottom: 10,
                        }}
                        value={resetPassword}
                        onChangeText={setResetPassword}
                        placeholder="Your password"
                        placeholderTextColor={colors.textTertiary}
                        secureTextEntry
                        autoCapitalize="none"
                    />
                    {ownerMfaOn ? (
                        <TextInput
                            style={{
                                color: colors.text,
                                fontSize: 14,
                                borderWidth: 1,
                                borderColor: colors.border,
                                borderRadius: 8,
                                paddingHorizontal: 10,
                                paddingVertical: 10,
                                marginBottom: 10,
                            }}
                            value={resetCode}
                            onChangeText={setResetCode}
                            placeholder="Your authenticator or recovery code"
                            placeholderTextColor={colors.textTertiary}
                            autoCapitalize="characters"
                        />
                    ) : null}
                    <TouchableOpacity
                        activeOpacity={0.7}
                        disabled={resettingMfa || !resetPassword || (ownerMfaOn && !String(resetCode).trim())}
                        onPress={async () => {
                            if (!user?.id || resettingMfa) return;
                            try {
                                setResettingMfa(true);
                                await usersApi.resetStaffMfa(user.id, resetPassword, ownerMfaOn ? String(resetCode).trim() : undefined);
                                setUser((u) => ({ ...u, mfa_enabled: false }));
                                setShowMfaReset(false);
                                setResetPassword('');
                                setResetCode('');
                                AppAlert.alert('Reset', 'Two-factor sign-in is off for this staff account.');
                            } catch (err) {
                                AppAlert.alert(
                                    'Could not reset',
                                    err?.response?.data?.message || err?.message || 'Two-factor sign-in could not be reset.',
                                );
                            } finally {
                                setResettingMfa(false);
                            }
                        }}
                        style={{
                            backgroundColor: colors.error,
                            borderRadius: 10,
                            paddingVertical: 12,
                            alignItems: 'center',
                            opacity: resettingMfa || !resetPassword || (ownerMfaOn && !String(resetCode).trim()) ? 0.5 : 1,
                        }}
                    >
                        <AppText label={resettingMfa ? 'Resetting…' : 'Reset'} fontSize={15} variant={1} color="#fff" />
                    </TouchableOpacity>
                </View>
            </AppModal>

            <AppModal
                title="Delete user"
                visible={showDeleteModal}
                handleClose={() => setShowDeleteModal(false)}
                onRequestClose={() => setShowDeleteModal(false)}
            >
                <View style={{ padding: 16, paddingBottom: 20 }}>
                    <AppText
                        label="This action will permanently delete this user. This cannot be undone."
                        fontSize={13}
                        color={colors.error}
                        style={{ marginBottom: 12 }}
                    />
                    <AppText
                        label="Reason for deletion *"
                        fontSize={14}
                        variant={1}
                        color={colors.text}
                        style={{ marginBottom: 6 }}
                    />
                    <View
                        style={{
                            borderWidth: 1,
                            borderColor: colors.border,
                            borderRadius: 8,
                            paddingHorizontal: 10,
                            paddingVertical: 8,
                            minHeight: 80,
                        }}
                    >
                        <TextInput
                            style={{ color: colors.text, fontSize: 14 }}
                            value={deleteReason}
                            onChangeText={setDeleteReason}
                            placeholder="Enter a short reason (e.g. left company, duplicate account)"
                            placeholderTextColor={colors.placeholder}
                            multiline
                        />
                    </View>
                    <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 16 }}>
                        <TouchableOpacity
                            activeOpacity={0.7}
                            onPress={() => setShowDeleteModal(false)}
                            style={{ paddingVertical: 8, paddingHorizontal: 14, marginRight: 8 }}
                        >
                            <AppText label="Cancel" fontSize={14} color={colors.textSecondary} />
                        </TouchableOpacity>
                        <TouchableOpacity
                            activeOpacity={0.7}
                            onPress={confirmDelete}
                            disabled={deleting}
                            style={{
                                paddingVertical: 8,
                                paddingHorizontal: 16,
                                borderRadius: 999,
                                backgroundColor: colors.error,
                                opacity: deleting ? 0.7 : 1,
                                flexDirection: 'row',
                                alignItems: 'center',
                            }}
                        >
                            <Lucide name="trash-2" size={16} color="#fff" style={{ marginRight: 6 }} />
                            <AppText
                                label={deleting ? 'Deleting...' : 'Delete user'}
                                fontSize={14}
                                color="#fff"
                            />
                        </TouchableOpacity>
                    </View>
                </View>
            </AppModal>
        </SafeAreaView>
    );
};

const localStyles = StyleSheet.create({
    headerActions: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginRight: 4,
    },
    headerBtn: {
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: 'center',
        justifyContent: 'center',
    },
});

export default UserDetails;
