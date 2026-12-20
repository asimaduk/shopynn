const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');
const escpos = require('escpos');
escpos.USB = require('escpos-usb');
const pkg = require('./package.json');

const SHOPYNN_URL = 'https://shopynn.app';
const INSTAGRAM_LINK = 'instagram.com/shopynn.app';
const INSTAGRAM_MARK_PATH = path.join(__dirname, 'assets', 'instagram-mark.png');
const PRINT_DOTS = 576;
const FONT_A_DOTS = 12;
let instagramMark = null;
escpos.Image.load(INSTAGRAM_MARK_PATH, (image) => {
    if (image && image.pixels) instagramMark = image;
    else console.error('Instagram mark could not be loaded:', image && image.message ? image.message : image);
});

function instagramMarkColumns(image) {
    const width = image.size.width;
    const height = image.size.height;
    const bytes = [];
    for (let x = 0; x < width; x++) {
        for (let block = 0; block < 3; block++) {
            let value = 0;
            for (let bit = 0; bit < 8; bit++) {
                const y = block * 8 + bit;
                if (y < height && image.data[y * width + x]) value |= 0x80 >> bit;
            }
            bytes.push(value);
        }
    }
    return Buffer.from(bytes);
}

/** Logo as a 24-dot bit image, then the link in the receipt font on the same line. */
function printInstagramFooter(printer) {
    printer.align('lt').font('a').style('NORMAL').size(0, 0);
    if (!instagramMark) {
        printer.align('ct').text(INSTAGRAM_LINK);
        return;
    }
    const gap = 12;
    const group = instagramMark.size.width + gap + INSTAGRAM_LINK.length * FONT_A_DOTS;
    const left = Math.max(0, Math.floor((PRINT_DOTS - group) / 2));
    const textLeft = left + instagramMark.size.width + gap;
    printer.buffer.write(Buffer.from([0x1b, 0x24, left & 0xff, (left >> 8) & 0xff]));
    printer.buffer.write(Buffer.from([
        0x1b, 0x2a, 33,
        instagramMark.size.width & 0xff,
        (instagramMark.size.width >> 8) & 0xff,
    ]));
    printer.buffer.write(instagramMarkColumns(instagramMark));
    printer.buffer.write(Buffer.from([0x1b, 0x24, textLeft & 0xff, (textLeft >> 8) & 0xff]));
    printer.text(INSTAGRAM_LINK);
}

function finishReceipt(printer, closeDevice = true) {
    return new Promise((resolve) => {
        printer.align('ct').text('');
        printInstagramFooter(printer);
        printer.align('ct').qrimage(SHOPYNN_URL, { type: 'png', mode: 'normal', size: 4, margin: 1 }, (err) => {
            if (err) console.error('QR code could not be printed:', err.message || err);
            printer.align('ct').text('shopynn.app').text('\n').cut();
            if (closeDevice) {
                printer.close();
                resolve();
            } else {
                printer.flush(() => resolve());
            }
        });
    });
}

/** Shops can ask for a customer copy and a shop copy. Anything else stays a single receipt. */
function receiptCopyCount(body) {
    return Number(body?.copies ?? body?.copy_count) === 2 ? 2 : 1;
}

function receiptCopyLabel(copies, index) {
    if (copies < 2) return '';
    return index === 0 ? 'CUSTOMER COPY' : 'SHOP COPY';
}

function printCopyLabel(printer, label) {
    if (!label) return;
    printer.align('ct').style('b').text(label).style('NORMAL');
}

function isReprint(body) {
    return body?.reprint === true || body?.reprint === 'true' || body?.reprint === 1;
}

/** Mode from payment_method (cash/momo/mobile_money/card/store_credit) or payment_type (1 cash, 2 MoMo, 3 card). */
function receiptPaymentMode(body) {
    const method = String(body?.payment_method || body?.paymentType || '').toLowerCase();
    const type = Number(body?.payment_type);
    if (method === 'momo' || method === 'mobile_money' || type === 2) return 'MoMo';
    if (method === 'card' || type === 3) return 'Card';
    if (method === 'store_credit') return 'Store credit';
    if (method === 'cash' || type === 1) return 'Cash';
    return '';
}

function optionalMoney(value) {
    if (value == null || value === '') return null;
    const n = Number(String(value).replace(/,/g, ''));
    return Number.isFinite(n) ? n : null;
}

// escpos-usb calls usb.on() and usb.removeAllListeners() on the package root.
// usb 2.x keeps those EventEmitter methods on usb.usb instead.
const usb = require('usb');
if (typeof usb.on !== 'function' && usb.usb) {
    usb.on = usb.usb.on.bind(usb.usb);
    usb.once = usb.usb.once.bind(usb.usb);
    usb.removeListener = usb.usb.removeListener.bind(usb.usb);
    usb.removeAllListeners = usb.usb.removeAllListeners.bind(usb.usb);
}

// Bound to all interfaces so phones on the shop Wi-Fi can reach it; /print and /pair are
// protected by the pairing key and the browser origin allowlist below instead.
const PRINT_HOST = process.env.PRINT_HOST || '0.0.0.0';
const PRINT_PORT = Number(process.env.PRINT_PORT) || 3001;
const DATA_DIR = process.env.PRINT_DATA_DIR || path.join(__dirname, 'data');

const DEFAULT_ALLOWED_ORIGINS = [
    'https://dashboard.shopynn.app',
    'http://localhost:3000',
    'http://127.0.0.1:3000',
];
const ALLOWED_ORIGINS = new Set([
    ...DEFAULT_ALLOWED_ORIGINS,
    ...String(process.env.PRINT_ALLOWED_ORIGINS || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
]);

const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function normalizeKey(raw) {
    return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function formatKey(key) {
    return key.replace(/(.{5})(?=.)/g, '$1-');
}

/** 10 characters from a 32-letter alphabet (~50 bits), generated once and kept in DATA_DIR. */
function loadOrCreatePairingKey() {
    if (process.env.PRINT_PAIRING_KEY) return normalizeKey(process.env.PRINT_PAIRING_KEY);
    const file = path.join(DATA_DIR, 'pairing-key');
    try {
        const existing = normalizeKey(fs.readFileSync(file, 'utf8'));
        if (existing.length >= 10) return existing;
    } catch (_) {
        /* first run */
    }
    let key = '';
    for (const byte of crypto.randomBytes(10)) key += KEY_ALPHABET[byte % KEY_ALPHABET.length];
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
    fs.writeFileSync(file, key, { mode: 0o600 });
    return key;
}

const PAIRING_KEY = loadOrCreatePairingKey();

function keyMatches(raw) {
    const given = Buffer.from(normalizeKey(raw));
    const expected = Buffer.from(PAIRING_KEY);
    return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

const FAILED_KEY_LIMIT = 10;
const FAILED_KEY_WINDOW_MS = 10 * 60 * 1000;
const failedKeyAttempts = new Map();

function tooManyFailures(ip) {
    const entry = failedKeyAttempts.get(ip);
    if (!entry || Date.now() > entry.resetAt) return false;
    return entry.count >= FAILED_KEY_LIMIT;
}

function recordFailure(ip) {
    const now = Date.now();
    const entry = failedKeyAttempts.get(ip);
    if (!entry || now > entry.resetAt) {
        failedKeyAttempts.set(ip, { count: 1, resetAt: now + FAILED_KEY_WINDOW_MS });
    } else {
        entry.count += 1;
    }
}

function requirePairingKey(req, res, next) {
    const ip = req.ip || 'unknown';
    if (tooManyFailures(ip)) {
        return res.status(429).send({ status: 429, message: 'Too many wrong pairing codes. Try again in 10 minutes.' });
    }
    if (!keyMatches(req.get('X-Print-Key'))) {
        recordFailure(ip);
        return res.status(401).send({
            status: 401,
            code: 'PAIRING_REQUIRED',
            message: 'Enter this print agent’s pairing code in Shopynn (Print agent → Print pairing code).',
        });
    }
    next();
}

let device;

const app = express();

// Browsers may only call the agent from Shopynn pages. Native apps send no Origin.
app.use((req, res, next) => {
    const origin = req.get('Origin');
    if (!origin) return next();
    if (!ALLOWED_ORIGINS.has(origin)) {
        return res.status(403).send({ status: 403, message: 'This website is not allowed to use Shopynn Print.' });
    }
    res.set('Access-Control-Allow-Origin', origin);
    res.set('Vary', 'Origin');
    res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.set('Access-Control-Allow-Headers', 'Content-Type, X-Print-Key');
    if (req.get('Access-Control-Request-Private-Network')) {
        res.set('Access-Control-Allow-Private-Network', 'true');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
});
app.use(express.json({ limit: '256kb' }));

/**
 * Epson TM-T20II on 80mm paper with Font A is ~48 characters per line.
 * (The old 32-char layout targeted ~58mm and looked cramped / tiny on 80mm rolls.)
 */
const LINE_WIDTH = 48;
const DIVIDER = '-'.repeat(LINE_WIDTH);

function formatMoney(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return '0.00';
    return n.toFixed(2);
}

function formatDateTime(dt) {
    try {
        const d = dt ? new Date(dt) : new Date();
        if (Number.isNaN(d.getTime())) return String(dt || '');
        const day = String(d.getDate()).padStart(2, '0');
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        const mon = months[d.getMonth()] || '';
        const year = d.getFullYear();
        let h = d.getHours();
        const m = String(d.getMinutes()).padStart(2, '0');
        const apm = h >= 12 ? 'PM' : 'AM';
        h = h % 12;
        if (h === 0) h = 12;
        return `${day}/${mon}/${year} ${h}:${m} ${apm}`;
    } catch (_) {
        return String(dt || '');
    }
}

/** Thermal printers print one column per ASCII byte. UTF-8 punctuation and accents overflow the line. */
function printerText(value) {
    return String(value ?? '')
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[\u2010-\u2015]/g, '-')
        .replace(/[\u2018\u2019]/g, "'")
        .replace(/[\u201C\u201D]/g, '"')
        .replace(/\u2026/g, '...')
        .replace(/[^\x20-\x7E]/g, '');
}

function truncate(str, max) {
    const s = printerText(str).trim();
    if (s.length <= max) return s;
    if (max <= 3) return s.slice(0, max);
    return `${s.slice(0, max - 3)}...`;
}

function pad(str, width, align = 'left') {
    const s = printerText(str);
    if (s.length >= width) return s.slice(0, width);
    const space = ' '.repeat(width - s.length);
    return align === 'right' ? space + s : s + space;
}

function moneyOrLabel(value) {
    if (typeof value === 'number' || (value !== '' && Number.isFinite(Number(value)))) {
        return formatMoney(value);
    }
    return String(value ?? '');
}

/** 48-char thermal line (80mm Font A): Item(22) Qty(5) Price(10) Amt(11) */
function itemLine(name, qty, price, amount) {
    return (
        pad(truncate(name, 22), 22, 'left') +
        pad(String(qty), 5, 'right') +
        pad(moneyOrLabel(price), 10, 'right') +
        pad(moneyOrLabel(amount), 11, 'right')
    );
}

function wrapText(value, width) {
    const text = printerText(value).trim();
    if (!text) return [];
    const lines = [];
    let rest = text;
    while (rest.length > width) {
        let breakAt = rest.lastIndexOf(' ', width);
        if (breakAt <= 0) breakAt = width;
        lines.push(rest.slice(0, breakAt).trimEnd());
        rest = rest.slice(breakAt).trimStart();
    }
    if (rest) lines.push(rest);
    return lines;
}

/** Header lines stay centered, and anything longer than 48 characters wraps instead of being cut. */
function printCenteredLines(printer, value) {
    for (const line of wrapText(value, LINE_WIDTH)) printer.text(line);
}

/** Up to 3 shop numbers, kept whole and joined the way the old receipts did: 054... / 050... / 024... */
function receiptPhones(company, body) {
    const sources = [
        company?.phones,
        company?.phone,
        company?.phone2,
        company?.phone3,
        company?.contact,
        body?.company_phone,
        body?.company_contact,
    ];
    const phones = [];
    const seen = new Set();
    for (const source of sources) {
        const parts = Array.isArray(source) ? source : [source];
        for (const part of parts) {
            for (const piece of String(part || '').split(/[\/,|;]+|\n/)) {
                const phone = printerText(piece).trim();
                if (!phone) continue;
                const key = phone.replace(/\D/g, '') || phone.toLowerCase();
                if (seen.has(key)) continue;
                seen.add(key);
                phones.push(phone);
                if (phones.length === 3) return phones;
            }
        }
    }
    return phones;
}

function printReceiptPhones(printer, phones) {
    if (!phones.length) return;
    const line = phones.join(' / ');
    if (line.length <= LINE_WIDTH) {
        printer.text(line);
        return;
    }
    let current = phones[0];
    for (let i = 1; i < phones.length; i++) {
        const next = `${current} / ${phones[i]}`;
        if (next.length <= LINE_WIDTH) {
            current = next;
        } else {
            printer.text(current);
            current = phones[i];
        }
    }
    printer.text(current);
}

/** Short names stay on the price line. Longer names print in full above qty, price, and amount. */
function itemReceiptLines(item, qty, price, amount) {
    const name = printerText(item.name || item.product_name || 'Item').trim() || 'Item';
    const description = printerText(item.description || item.product_description || '').trim();
    const detail =
        pad('', 22, 'left') +
        pad(String(qty), 5, 'right') +
        pad(moneyOrLabel(price), 10, 'right') +
        pad(moneyOrLabel(amount), 11, 'right');

    const lines = [];
    if (name.length <= 22 && (!description || description === name)) {
        lines.push(itemLine(name, qty, price, amount));
        return lines;
    }
    lines.push(...wrapText(name, LINE_WIDTH));
    if (description && description !== name) lines.push(...wrapText(description, LINE_WIDTH));
    lines.push(detail);
    return lines;
}

function usbErrorMessage(err) {
    const raw = String(err?.message || err || '').trim();
    if (/NOT_SUPPORTED/i.test(raw)) {
        return (
            'Windows blocked USB access to the printer (libusb not supported). ' +
            'Install WinUSB with Zadig, then try again. ' +
            raw
        );
    }
    return raw;
}

function probeUsbPrinter() {
    try {
        const devices = typeof escpos.USB.findPrinter === 'function' ? escpos.USB.findPrinter() : null;
        if (Array.isArray(devices)) return { connected: devices.length > 0, error: null };
        // Fallback: attempt constructing without opening
        return { connected: true, error: null };
    } catch (err) {
        return { connected: false, error: usbErrorMessage(err) };
    }
}

function releaseDevice() {
    const current = device;
    device = null;
    if (!current) return;
    try {
        current.close();
    } catch (_) {
        /* already closed or never opened */
    }
}

/** escpos-usb can throw LIBUSB errors from open() itself, not only through the callback. */
function openDevice(usbDevice) {
    return new Promise((resolve, reject) => {
        try {
            usbDevice.open((err) => {
                if (err) {
                    releaseDevice();
                    reject(err);
                    return;
                }
                resolve();
            });
        } catch (err) {
            releaseDevice();
            reject(err);
        }
    });
}

app.get('/health', (req, res) => {
    const probe = probeUsbPrinter();
    const printerConnected = probe.connected;
    const suppliedKey = req.get('X-Print-Key');
    let keyValid = null;
    if (suppliedKey) {
        const ip = req.ip || 'unknown';
        if (tooManyFailures(ip)) {
            keyValid = false;
        } else {
            keyValid = keyMatches(suppliedKey);
            if (!keyValid) recordFailure(ip);
        }
    }
    res.status(200).json({
        ok: true,
        service: 'shopynn-print',
        version: pkg.version || '1.0.0',
        printer_connected: printerConnected,
        printer_error: probe.error,
        port: PRINT_PORT,
        pairing_required: true,
        key_valid: keyValid,
    });
});

/** Opens the USB printer, or responds 503 and returns null. */
function ensureDevice(res) {
    if (device) return device;
    try {
        device = new escpos.USB();
        return device;
    } catch (usbErr) {
        const detail = usbErrorMessage(usbErr);
        res.status(503).send({
            status: 503,
            message: /NOT_SUPPORTED|libusb not supported/i.test(detail)
                ? detail
                : 'No USB thermal printer found. Plug in the printer and restart Shopynn Print. ' + detail,
        });
        return null;
    }
}

const PAIR_PRINT_INTERVAL_MS = 30 * 1000;
let lastPairPrintAt = 0;

/**
 * Prints the pairing code on the receipt printer, so only someone standing at the printer can
 * read it. Throttled so it can't be used to waste paper.
 */
app.post('/pair', async (_req, res) => {
    const now = Date.now();
    if (now - lastPairPrintAt < PAIR_PRINT_INTERVAL_MS) {
        return res.status(429).send({ status: 429, message: 'Pairing code was just printed. Check the printer.' });
    }
    if (!ensureDevice(res)) return;
    try {
        await openDevice(device);
        const printer = new escpos.Printer(device, { encoding: 'GB18030' });
        await new Promise((resolve, reject) => {
            try {
                printer
                    .font('a')
                    .align('ct')
                    .text('Shopynn Print pairing code')
                    .text(DIVIDER)
                    .style('b')
                    .size(1, 1)
                    .text(formatKey(PAIRING_KEY))
                    .size(0, 0)
                    .style('NORMAL')
                    .text(DIVIDER)
                    .text('Enter this code in Shopynn')
                    .text('under Print agent.')
                    .text('Keep it private.')
                    .text('\n')
                    .cut()
                    .close();
                resolve();
            } catch (printErr) {
                reject(printErr);
            }
        });
        lastPairPrintAt = Date.now();
        res.status(200).send({ status: 200, message: 'Pairing code printed. Enter it to finish connecting.' });
    } catch (error) {
        releaseDevice();
        console.error('Pairing print failed:', error?.message || error);
        res.status(500).send({
            status: 500,
            message: `Could not print the pairing code: ${usbErrorMessage(error)}`,
        });
    }
});

function formatVasTokenGrouped(token) {
    const digits = String(token || '').replace(/\D/g, '');
    if (!digits) return '';
    return digits.match(/.{1,4}/g).join('-');
}

app.post('/print', requirePairingKey, async (req, res) => {
    try {
        if (!ensureDevice(res)) return;

        const body = req.body || {};
        const receiptType = String(body.receipt_type || body.receiptType || '').toLowerCase();

        if (receiptType === 'vas') {
            const companyName = body?.company?.name || body?.company_name || body?.business_name || 'Shopynn';
            const serviceLabel = body.service_label || body.serviceLabel || body.service_code || 'VAS';
            const destination = body.destination || '—';
            const customerName = body.customer_name || body.customerName || '';
            const amount = Number(body.amount) || 0;
            const commission = Number(body.commission_amount ?? body.commissionAmount) || 0;
            const tokenFormatted =
                body.token_formatted || body.tokenFormatted || formatVasTokenGrouped(body.token);
            const clientRef = body.client_reference || body.clientReference || '';
            const saleDate = body.sale_date || body.created_at || new Date().toISOString();
            const status = body.status || 'SUCCESS';

            const options = { encoding: 'GB18030' };
            await openDevice(device);
            const printer = new escpos.Printer(device, options);

            await new Promise((resolve, reject) => {
                    try {
                        const metaRow = (label, value) => {
                            const left = 14;
                            const right = LINE_WIDTH - left;
                            return (
                                pad(truncate(label, left), left, 'left') +
                                pad(truncate(String(value ?? ''), right), right, 'right')
                            );
                        };

                        const copies = receiptCopyCount(body);
                        const printVasCopy = (copyLabel) => {
                            printer
                                .font('a')
                                .align('ct')
                                .style('b');
                            printCenteredLines(printer, companyName);
                            printer
                                .style('NORMAL')
                                .text('Quick Vend');
                            printCopyLabel(printer, copyLabel);
                            printer
                                .text(DIVIDER)
                                .align('lt')
                                .text(metaRow('Service', serviceLabel))
                                .text(metaRow('To', destination));

                            if (customerName) printer.text(metaRow('Customer', customerName));
                            printer
                                .text(metaRow('Amount', `GHS ${formatMoney(amount)}`))
                                .text(metaRow('Commission', `GHS ${formatMoney(commission)}`))
                                .text(metaRow('Status', status))
                                .text(metaRow('Date', formatDateTime(saleDate)));

                            if (clientRef) printer.text(metaRow('Ref', clientRef));

                            if (tokenFormatted) {
                                printer
                                    .text(DIVIDER)
                                    .align('ct')
                                    .text('ECG TOKEN')
                                    .style('b')
                                    .size(1, 1)
                                    .text(tokenFormatted)
                                    .size(0, 0)
                                    .style('NORMAL')
                                    .text('(enter on meter)')
                                    .align('lt');
                            }

                            printer
                                .text(DIVIDER)
                                .align('ct')
                                .text('Thank you')
                                .text('Powered by Shopynn');
                        };

                        (async () => {
                            for (let i = 0; i < copies; i++) {
                                printVasCopy(receiptCopyLabel(copies, i));
                                await finishReceipt(printer, i === copies - 1);
                            }
                            resolve();
                        })().catch(reject);
                    } catch (printErr) {
                        reject(printErr);
                    }
            });

            console.log('VAS print done!');
            return res.status(200).send({ status: 200, message: 'Print successful' });
        }

        const invoice_number = body.invoice_number || body.invoiceNumber || '-';
        const customer = body.customer || body.customer_name || 'Walk-in';
        const sale_date = body.sale_date || body.created_at || new Date().toISOString();
        const cashier = body.cashier || body.operator || '';
        const paymentMode = receiptPaymentMode(body);
        const rawNotes = String(body.notes || '').trim();
        // Sale screens write "Paid with ..." / "On credit" / "Partial ..." into notes; the payment rows replace it.
        const notes = paymentMode && /^(paid with|on credit|partial \d)/i.test(rawNotes) ? '' : rawNotes;
        const reprint = isReprint(body);
        const companyName = body?.company?.name || body?.company_name || body?.business_name || 'Shopynn';
        const companyTagline = body?.company?.organization || body?.company_organization || body?.company_tagline || '';
        const companyAddress = body?.company?.address || body?.company_address || '';
        const companyLandmark = body?.company?.landmark || body?.company_landmark || '';
        const companyPhones = receiptPhones(body?.company, body);

        const cartItems = Array.isArray(body.products) ? body.products : [];
        if (!cartItems.length) {
            return res.status(400).send({ status: 400, message: 'No products to print.' });
        }

        let total = 0;
        let itemCount = 0;
        for (const cartItem of cartItems) {
            const qty = Number(cartItem.quantity) || 0;
            const unit = Number(cartItem.unit_price) || 0;
            total += qty * unit;
            itemCount += qty;
        }
        const discount = Number(body.discount_amount) || 0;
        if (Number.isFinite(Number(body.total_amount))) {
            total = Number(body.total_amount);
        }

        const options = { encoding: 'GB18030' };
        await openDevice(device);
        const printer = new escpos.Printer(device, options);

        await new Promise((resolve, reject) => {
                try {
                    /** Label left / value right — same right edge as Amount / Items / TOTAL. */
                    const metaRow = (label, value) => {
                        const left = 12;
                        const right = LINE_WIDTH - left;
                        return (
                            pad(truncate(label, left), left, 'left') +
                            pad(truncate(String(value ?? ''), right), right, 'right')
                        );
                    };
                    const AMOUNT_COL = 11;
                    const VALUE_COL = 21; // Price + Amount — room for "GHS 12.00"
                    const LABEL_COL = LINE_WIDTH - VALUE_COL;
                    const footerRow = (label, value) =>
                        pad(truncate(label, LABEL_COL), LABEL_COL, 'left') +
                        pad(String(value), VALUE_COL, 'right');

                    const printPaymentRows = () => {
                        if (!paymentMode) return;
                        const storeCredit = optionalMoney(body.store_credit_applied) || 0;
                        let balance = optionalMoney(body.balance_due);
                        const paid = optionalMoney(body.amount_paid);
                        if (balance == null && paid != null) {
                            balance = Math.max(0, total - paid - storeCredit);
                        }
                        const owes = balance != null && balance > 0.02;
                        const paidSoFar = paid != null ? paid : owes ? Math.max(0, total - balance) : total;
                        printer.text(
                            metaRow('Paid by', owes && paidSoFar <= 0.004 ? 'On credit' : paymentMode)
                        );

                        const paymentNumber = String(body.payment_number || '').trim();
                        const paymentRef = String(
                            body.payment_reference || body.payment_transaction_ref || ''
                        ).trim();
                        if (paymentMode === 'MoMo' && paymentNumber) {
                            printer.text(metaRow('MoMo no.', paymentNumber));
                        }
                        if (paymentRef) printer.text(metaRow('Ref', paymentRef));

                        if (storeCredit > 0.004) {
                            printer.text(footerRow('Store credit', `GHS ${formatMoney(storeCredit)}`));
                        }

                        const tendered = optionalMoney(body.amount_tendered);
                        if (paymentMode === 'Cash' && tendered != null && tendered > 0) {
                            const change = optionalMoney(body.change_amount) ?? Math.max(0, tendered - total);
                            printer
                                .text(footerRow('Tendered', `GHS ${formatMoney(tendered)}`))
                                .text(footerRow('Change', `GHS ${formatMoney(change)}`));
                        }

                        if (owes) {
                            printer
                                .text(footerRow('Paid', `GHS ${formatMoney(paidSoFar)}`))
                                .style('b')
                                .text(footerRow('Balance due', `GHS ${formatMoney(balance)}`))
                                .style('NORMAL');
                        }
                    };

                    const printSaleCopy = (copyLabel) => {
                        printer
                            .font('a')
                            .align('ct')
                            .style('b');
                        printCenteredLines(printer, companyName);
                        printer.style('NORMAL');

                        if (companyTagline) printCenteredLines(printer, companyTagline);
                        if (companyAddress) printCenteredLines(printer, companyAddress);
                        if (companyLandmark) printCenteredLines(printer, companyLandmark);
                        printReceiptPhones(printer, companyPhones);
                        printCopyLabel(printer, copyLabel);
                        if (reprint) printCopyLabel(printer, 'REPRINT');

                        printer
                            .text(DIVIDER)
                            .align('lt')
                            .text(metaRow('Receipt', invoice_number))
                            .text(metaRow('Date', formatDateTime(sale_date)));

                        if (cashier) {
                            printer.text(metaRow('Cashier', cashier));
                        }

                        printer.text(metaRow('Customer', customer));

                        printer
                            .text(DIVIDER)
                            .text(itemLine('Item', 'Qty', 'Price', 'Amount'))
                            .text(DIVIDER);

                        cartItems.forEach((item) => {
                            const qty = Number(item.quantity) || 0;
                            const unit = Number(item.unit_price) || 0;
                            const amount = qty * unit;
                            for (const line of itemReceiptLines(item, qty, unit, amount)) {
                                printer.text(line);
                            }
                        });

                        printer.text(DIVIDER);

                        if (discount > 0) {
                            printer.text(footerRow('Discount', `GHS ${formatMoney(discount)}`));
                        }

                        const taxAmount = Number(body.tax_amount) || 0;
                        if (taxAmount > 0) {
                            const subExcl = body.subtotal_excl_tax;
                            if (subExcl != null && Number.isFinite(Number(subExcl))) {
                                printer.text(footerRow('Excl. tax', `GHS ${formatMoney(subExcl)}`));
                            }
                            const nhil = Number(body.nhil_amount) || 0;
                            const getfund = Number(body.getfund_amount) || 0;
                            const vat = Number(body.vat_amount) || 0;
                            if (nhil > 0) printer.text(footerRow('NHIL', `GHS ${formatMoney(nhil)}`));
                            if (getfund > 0) printer.text(footerRow('GETFund', `GHS ${formatMoney(getfund)}`));
                            if (vat > 0) printer.text(footerRow('VAT', `GHS ${formatMoney(vat)}`));
                            printer.text(footerRow('Tax', `GHS ${formatMoney(taxAmount)}`));
                        }

                        printer.text(
                            pad('Items', LINE_WIDTH - AMOUNT_COL, 'left') +
                                pad(String(itemCount), AMOUNT_COL, 'right')
                        );

                        printer
                            .style('b')
                            .text(footerRow('TOTAL', `GHS ${formatMoney(total)}`))
                            .style('NORMAL');

                        printPaymentRows();

                        if (notes) {
                            printer.text(DIVIDER).text(truncate(notes, LINE_WIDTH * 2));
                        }

                        printer
                            .text(DIVIDER)
                            .align('ct')
                            .text('Thank you for your purchase')
                            .text('Powered by Shopynn');
                    };

                    const copies = receiptCopyCount(body);
                    (async () => {
                        for (let i = 0; i < copies; i++) {
                            printSaleCopy(receiptCopyLabel(copies, i));
                            await finishReceipt(printer, i === copies - 1);
                        }
                        resolve();
                    })().catch(reject);
                } catch (printErr) {
                    reject(printErr);
                }
        });

        console.log('Print done!');
        res.status(200).send({ status: 200, message: 'Print successful' });
    } catch (error) {
        releaseDevice();
        console.error('Print failed:', error);
        const msg = usbErrorMessage(error);
        const hint = /NOT_SUPPORTED/i.test(msg)
            ? ''
            : /LIBUSB|USB|device|access|busy/i.test(msg)
              ? ' Check that the printer is plugged in and not in use by another app.'
              : '';
        res.status(500).send({ status: 500, message: `Print failed: ${msg}.${hint}` });
    }
});

app.listen(PRINT_PORT, PRINT_HOST, () => {
    console.log(`Shopynn Print v${pkg.version || '1.0.0'} listening on http://${PRINT_HOST}:${PRINT_PORT}`);
    console.log('Pair a device from Shopynn: Print agent → Print pairing code.');
});
