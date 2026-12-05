import React, { useMemo } from 'react';
import { View, ScrollView, StyleSheet, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ScreenHeader from '../../components/screen_header';
import AppText from '../../components/text';
import { Lucide } from '@react-native-vector-icons/lucide';
import config from '../../config';
import useTheme from '../../hooks/useTheme';
import { formatCurrency, formatQuantity } from '../../utils/format';

const TransactionDetails = ({ navigation, route }) => {
    const { colors } = useTheme();
    const { item, saleId: paramSaleId, purchaseId: paramPurchaseId } = route.params || {};
    const isSale = item?.type === 'sale';
    const isStockIn = item?.type === 'stock_in' || item?.type === 'purchase';
    const isOpening = item?.type === 'opening';
    const typeColor = isSale ? colors.error : config.GREEN_COLOR || colors.success;
    const typeBg = isSale ? colors.errorLight : colors.successLight;
    const typeLabel = isOpening ? 'Opening' : isStockIn ? 'Purchase' : 'Sale';

    const amountLabel = (() => {
        if (item?._amount != null && item._amount !== '') {
            return formatCurrency(Number(item._amount) || 0);
        }
        const raw = String(item?.amount ?? '').trim();
        if (/^(GHS|GH₵)/i.test(raw)) return raw.replace(/^(GHS|GH₵)\s?/i, 'GH₵ ').trim();
        const n = Number(String(raw).replace(/[^0-9.-]/g, ''));
        return formatCurrency(Number.isFinite(n) ? n : 0);
    })();

    const qty = Number(item?.quantity);
    const qtyLabel = `${formatQuantity(item?.quantity)} ${qty === 1 ? 'unit' : 'units'}`;

    const saleId = paramSaleId || item?.sale_id || item?.saleId || null;
    const purchaseId = paramPurchaseId || item?.purchase_id || item?.purchaseId || null;
    const canOpenParent = (isSale && !!saleId) || (isStockIn && !!purchaseId);

    const partyLabel = isSale ? 'Sold to' : isStockIn ? 'Received from' : null;
    const partyValue = isSale
        ? item?.customer || 'Walk-in'
        : isStockIn
          ? item?.supplier || '—'
          : null;
    const partyIcon = isSale ? 'users' : 'truck';

    const openParentDocument = () => {
        if (isSale && saleId) {
            navigation.navigate('SaleDetails', { saleId: String(saleId) });
            return;
        }
        if (isStockIn && purchaseId) {
            navigation.navigate('PurchaseDetails', { purchaseId: String(purchaseId) });
        }
    };

    const backPress = () => navigation.goBack();

    const DetailRow = useMemo(() => {
        return function DetailRowInner({ label, value, icon, isLast, onPress }) {
            const row = (
                <View style={[styles.detailRow, !isLast && { marginBottom: 20 }]}>
                    <View style={styles.detailIcon}>
                        <Lucide name={icon} size={18} color={colors.textSecondary} />
                    </View>
                    <View style={styles.detailContent}>
                        <AppText label={label} fontSize={13} color={colors.placeholder} style={{ marginBottom: 2 }} />
                        <AppText
                            label={value}
                            fontSize={16}
                            color={onPress ? config.THEME_COLOR : colors.text}
                            variant={onPress ? 1 : undefined}
                            numberOfLines={2}
                        />
                    </View>
                    {onPress ? <Lucide name="chevron-right" size={18} color={config.THEME_COLOR} /> : null}
                </View>
            );

            if (!onPress) return row;

            return (
                <TouchableOpacity activeOpacity={0.7} onPress={onPress} accessibilityRole="button">
                    {row}
                </TouchableOpacity>
            );
        };
    }, [colors.placeholder, colors.text, colors.textSecondary]);

    return (
        <SafeAreaView edges={['bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.background }}>
            <ScreenHeader onPress={backPress} label={'Transaction Details'} />
            <ScrollView contentContainerStyle={{ padding: 20 }}>
                <View style={styles.hero}>
                    <View style={[styles.heroIcon, { backgroundColor: typeBg }]}>
                        <Lucide
                            name={isOpening ? 'archive' : isStockIn ? 'plus' : 'minus'}
                            size={40}
                            color={typeColor}
                        />
                    </View>
                    <AppText label={amountLabel} fontSize={32} fontFamily="FiraSans-Bold" color={typeColor} />
                    <AppText
                        label={typeLabel}
                        fontSize={14}
                        color={colors.textSecondary}
                        style={[styles.typeBadge, { backgroundColor: colors.surfaceSecondary }]}
                    />
                </View>

                <View style={[styles.card, { backgroundColor: colors.surface, shadowColor: '#000' }]}>
                    <DetailRow label="Description" value={item?.description || '—'} icon="file-text" />
                    <DetailRow label="Line quantity" value={qtyLabel} icon="package" />
                    <DetailRow
                        label="Unit price"
                        value={item?.unit_price != null ? formatCurrency(Number(item.unit_price) || 0) : '—'}
                        icon="banknote"
                    />
                    {partyLabel ? (
                        <DetailRow
                            label={partyLabel}
                            value={partyValue}
                            icon={partyIcon}
                            onPress={canOpenParent ? openParentDocument : undefined}
                        />
                    ) : null}
                    <DetailRow label="Date & Time" value={item?.date || '—'} icon="calendar" />
                    <DetailRow label="User/Attendant" value={item?.user || '—'} icon="user" />
                    <DetailRow
                        label="Reference ID"
                        value={item?.invoice_number || item?.referenceId || 'N/A'}
                        icon="hash"
                        onPress={canOpenParent ? openParentDocument : undefined}
                        isLast={!item?.notes}
                    />

                    {item?.notes ? (
                        <View style={[styles.notesBlock, { borderTopColor: colors.border }]}>
                            <AppText label="Notes" fontSize={14} color={colors.textSecondary} style={{ marginBottom: 5 }} />
                            <AppText label={item.notes} fontSize={15} color={colors.text} style={{ lineHeight: 22 }} />
                        </View>
                    ) : null}
                </View>
            </ScrollView>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    hero: {
        alignItems: 'center',
        marginBottom: 30,
    },
    heroIcon: {
        width: 80,
        height: 80,
        borderRadius: 40,
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 15,
    },
    typeBadge: {
        marginTop: 8,
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 10,
        overflow: 'hidden',
    },
    card: {
        borderRadius: 12,
        padding: 25,
        elevation: 2,
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.1,
        shadowRadius: 2,
    },
    detailRow: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    detailIcon: {
        width: 30,
        alignItems: 'center',
    },
    detailContent: {
        marginLeft: 10,
        flex: 1,
    },
    notesBlock: {
        marginTop: 10,
        borderTopWidth: 1,
        paddingTop: 15,
    },
});

export default TransactionDetails;
