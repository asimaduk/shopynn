import React from 'react';
import { StyleSheet, View } from 'react-native';
import AppText from './text';

const STATUS_PILL = {
    SUCCESS: { label: 'Success', color: '#047857', soft: '#D1FAE5' },
    APPROVED: { label: 'Approved', color: '#047857', soft: '#D1FAE5' },
    PAID: { label: 'Paid', color: '#047857', soft: '#D1FAE5' },
    PENDING: { label: 'Pending', color: '#B45309', soft: '#FEF3C7' },
    FAILED: { label: 'Failed', color: '#B91C1C', soft: '#FEE2E2' },
    REJECTED: { label: 'Rejected', color: '#B91C1C', soft: '#FEE2E2' },
    REFUNDED: { label: 'Refunded', color: '#1D4ED8', soft: '#DBEAFE' },
};

function titleCaseStatus(key) {
    return key
        .split(/[_-]+/)
        .map((p) => p.charAt(0) + p.slice(1).toLowerCase())
        .join(' ');
}

/** Compact status label for Quick Vend / float / transaction lists. */
export default function VasStatusPill({ status, style }) {
    const key = String(status || '')
        .trim()
        .toUpperCase();
    const tone = STATUS_PILL[key] || {
        label: key ? titleCaseStatus(key) : 'Unknown',
        color: '#475569',
        soft: '#F1F5F9',
    };
    return (
        <View style={[styles.pill, { backgroundColor: tone.soft }, style]}>
            <View style={[styles.dot, { backgroundColor: tone.color }]} />
            <AppText label={tone.label} fontSize={11} variant={1} color={tone.color} />
        </View>
    );
}

const styles = StyleSheet.create({
    pill: {
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        gap: 6,
        borderRadius: 6,
        paddingHorizontal: 8,
        paddingVertical: 3,
    },
    dot: {
        width: 6,
        height: 6,
        borderRadius: 2,
    },
});
