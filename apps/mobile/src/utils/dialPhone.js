import { Linking } from 'react-native';
import AppAlert from './appAlert';

/** Ghana-friendly tel: URL. Spaces are stripped and local 0XXXXXXXXX becomes +233. */
export function phoneToTelUrl(phone) {
    const raw = String(phone || '').trim();
    let digits = raw.replace(/\D/g, '');
    if (!digits) return '';
    if (digits.length === 10 && digits.startsWith('0')) {
        digits = `233${digits.slice(1)}`;
    }
    if (digits.startsWith('233') || raw.startsWith('+')) return `tel:+${digits}`;
    return `tel:${digits}`;
}

/** Open the phone app. A missing dialer shows a short message, not the system URL error. */
export async function dialPhone(phone) {
    const url = phoneToTelUrl(phone);
    if (!url) return false;
    try {
        await Linking.openURL(url);
        return true;
    } catch (_) {
        AppAlert.alert('Call', 'This device cannot make phone calls.');
        return false;
    }
}
