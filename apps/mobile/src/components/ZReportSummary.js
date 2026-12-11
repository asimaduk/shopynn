import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Lucide } from '@react-native-vector-icons/lucide';
import AppText from './text';
import config from '../config';
import useTheme from '../hooks/useTheme';

function money(n) {
    const v = Number(n);
    return Number.isFinite(v) ? `GH₵ ${v.toFixed(2)}` : '—';
}

function formatWhen(iso) {
    if (!iso) return null;
    const d = new Date(iso);
    if (!Number.isFinite(d.getTime())) return null;
    return d.toLocaleString('en-GB', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
    });
}

function paymentIcon(method) {
    const key = String(method || '').toLowerCase();
    if (key.includes('cash')) return 'banknote';
    if (key.includes('momo') || key.includes('mobile')) return 'smartphone';
    if (key.includes('card')) return 'credit-card';
    if (key.includes('credit')) return 'clipboard-list';
    return 'wallet';
}

function toneColor(tone, colors) {
    if (tone === 'success') return '#16a34a';
    if (tone === 'warning') return '#d97706';
    if (tone === 'primary') return config.THEME_COLOR;
    return colors.textSecondary;
}

function IconBadge({ name, tone }) {
    const { colors } = useTheme();
    const color = toneColor(tone, colors);
    return (
        <View style={[styles.badge, { backgroundColor: `${color}1F` }]}>
            <Lucide name={name} size={16} color={color} />
        </View>
    );
}

function DetailRow({ icon, tone, label, value, strong }) {
    const { colors } = useTheme();
    return (
        <View style={styles.row}>
            <IconBadge name={icon} tone={tone} />
            <AppText label={label} fontSize={13} color={colors.text} style={{ flex: 1 }} numberOfLines={2} />
            <AppText
                label={value}
                variant={1}
                fontSize={strong ? 14 : 13}
                color={colors.text}
            />
        </View>
    );
}

function StatCard({ icon, tone, label, value }) {
    const { colors } = useTheme();
    const color = toneColor(tone, colors);
    return (
        <View style={[styles.stat, { borderColor: `${color}47`, backgroundColor: `${color}14` }]}>
            <View style={styles.statHead}>
                <IconBadge name={icon} tone={tone} />
            </View>
            <AppText label={label} fontSize={10} color={colors.textSecondary} numberOfLines={1} />
            <AppText label={value} variant={1} fontSize={13} color={colors.text} numberOfLines={1} style={{ marginTop: 2 }} />
        </View>
    );
}

function Chip({ icon, label }) {
    const { colors } = useTheme();
    return (
        <View style={[styles.chip, { borderColor: colors.border, backgroundColor: colors.surfaceSecondary || colors.background }]}>
            <Lucide name={icon} size={14} color={colors.textSecondary} />
            <AppText label={label} fontSize={12} variant={1} color={colors.text} style={{ marginLeft: 6, flexShrink: 1 }} numberOfLines={2} />
        </View>
    );
}

export default function ZReportSummary({ report }) {
    const { colors } = useTheme();
    if (!report) return null;
    const open = report.shift?.status !== 'closed';
    const variance = report.cash_variance;
    const varianceOff = variance != null && Math.abs(Number(variance)) > 0.02;
    const varianceTone = variance == null ? 'neutral' : varianceOff ? 'warning' : 'success';
    const opened = formatWhen(report.shift?.opened_at);
    const closed = formatWhen(report.shift?.closed_at);
    const openedBy = String(report.shift?.opened_by_name || '').trim();
    const when = [openedBy, opened && `opened ${opened}`, !open && closed && `closed ${closed}`].filter(Boolean).join(' · ');
    const payments = report.payments_by_method || [];

    return (
        <View style={{ gap: 10 }}>
            <View style={styles.chips}>
                <Chip icon="monitor" label={`Register ${report.shift?.register_code || '—'}`} />
                <Chip icon="store" label={report.shift?.warehouse_name || 'Store'} />
                {when ? <Chip icon="clock" label={when} /> : null}
            </View>

            <View style={[styles.card, { borderColor: colors.border }]}>
                <DetailRow
                    icon="shopping-bag"
                    tone="primary"
                    label="Sales"
                    value={`${report.sale_count || 0} · ${money(report.sales_total)}`}
                    strong
                />
                <DetailRow icon="banknote" tone="success" label="Cash sales" value={money(report.cash_sales)} />
                <DetailRow icon="package" tone="neutral" label="Opening float" value={money(report.opening_float)} />
                <DetailRow icon="log-out" tone="warning" label="Cash out" value={money(report.cash_out)} />
            </View>

            <View style={styles.stats}>
                <StatCard icon="calculator" tone="primary" label="Expected cash" value={money(report.expected_cash)} />
                <StatCard
                    icon="clipboard-check"
                    tone="neutral"
                    label="Counted cash"
                    value={report.counted_cash == null ? '—' : money(report.counted_cash)}
                />
                <StatCard
                    icon={varianceOff ? 'triangle-alert' : 'circle-check'}
                    tone={varianceTone}
                    label="Variance"
                    value={variance == null ? '—' : money(variance)}
                />
            </View>

            {payments.length ? (
                <View style={[styles.card, { borderColor: colors.border }]}>
                    <View style={styles.payHead}>
                        <Lucide name="list" size={14} color={colors.textSecondary} />
                        <AppText label="Payments" fontSize={11} variant={1} color={colors.textSecondary} style={{ marginLeft: 6 }} />
                    </View>
                    {payments.map((p) => (
                        <DetailRow
                            key={p.method}
                            icon={paymentIcon(p.method)}
                            tone="neutral"
                            label={String(p.method || '').replace(/\b\w/g, (c) => c.toUpperCase())}
                            value={money(p.total)}
                        />
                    ))}
                </View>
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: {
        flexDirection: 'row',
        alignItems: 'center',
        borderWidth: 1,
        borderRadius: 10,
        paddingHorizontal: 10,
        paddingVertical: 7,
        maxWidth: '100%',
    },
    card: { borderWidth: 1, borderRadius: 12, overflow: 'hidden' },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingHorizontal: 12,
        paddingVertical: 8,
    },
    badge: {
        width: 32,
        height: 32,
        borderRadius: 8,
        alignItems: 'center',
        justifyContent: 'center',
    },
    stats: { flexDirection: 'row', gap: 8 },
    stat: {
        flex: 1,
        borderWidth: 1,
        borderRadius: 12,
        padding: 10,
        minWidth: 0,
    },
    statHead: { marginBottom: 6 },
    payHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingTop: 10, paddingBottom: 2 },
});
