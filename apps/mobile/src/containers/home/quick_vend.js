import React from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSelector } from 'react-redux';
import ScreenHeader from '../../components/screen_header';
import useTheme from '../../hooks/useTheme';
import { hasPermission, hasFeature } from '../../utils/permissions';
import QuickVendPanel from './QuickVendPanel';

export default function QuickVend({ navigation }) {
    const { colors } = useTheme();
    const appSettings = useSelector((s) => s.appSettings) || {};
    const currentUser = useSelector(({ user }) => user);
    const subscriptionFeatures = useSelector(({ appSettings: s }) => s?.subscriptionFeatures || []);
    const canDeposit =
        hasPermission(currentUser, 'vas.wallet.deposit') &&
        hasFeature(currentUser, 'vas.wallet.deposit', subscriptionFeatures);

    return (
        <SafeAreaView edges={['bottom', 'left', 'right']} style={[styles.safe, { backgroundColor: colors.background }]}>
            <ScreenHeader onPress={() => navigation.goBack()} label="Quick Vend" />
            <View style={styles.body}>
                <QuickVendPanel
                    companyName={
                        appSettings.companyName ||
                        appSettings.receiptCompanyName ||
                        currentUser?.company?.name ||
                        'Shopynn'
                    }
                    warehousePrinterType={
                        currentUser?.warehouse?.printer_type
                    }
                    appSettings={appSettings}
                    canDeposit={canDeposit}
                    navigation={navigation}
                />
            </View>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safe: { flex: 1 },
    body: { flex: 1 },
});
