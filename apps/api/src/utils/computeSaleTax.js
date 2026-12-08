function roundMoney(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * Ghana retail tax snapshot for one line (NHIL + GETFund + VAT on levy-inclusive base).
 * @param {{ lineTotal: number, isTaxable?: boolean, settings?: object }} opts
 */
export function computeSaleTax({ lineTotal, isTaxable = true, settings = {} }) {
    const enabled = settings.enabled === true;
    const pricesIncludeTax = settings.prices_include_tax !== false;
    const line = Number(lineTotal) || 0;

    if (!enabled || !isTaxable || line <= 0) {
        return {
            vat: 0,
            nhil: 0,
            getfund: 0,
            tax_amount: 0,
            subtotal_excl: roundMoney(line),
        };
    }

    const nhilDec = (Number(settings.nhil_rate ?? 2.5) || 0) / 100;
    const getfundDec = (Number(settings.getfund_rate ?? 2.5) || 0) / 100;
    const vatDec = (Number(settings.vat_rate ?? 15) || 0) / 100;
    const levyFactor = 1 + nhilDec + getfundDec;
    const totalFactor = levyFactor * (1 + vatDec);

    let subtotal_excl;
    if (pricesIncludeTax) {
        subtotal_excl = roundMoney(line / totalFactor);
    } else {
        subtotal_excl = roundMoney(line);
    }

    const nhil = roundMoney(subtotal_excl * nhilDec);
    const getfund = roundMoney(subtotal_excl * getfundDec);
    const vat = roundMoney((subtotal_excl + nhil + getfund) * vatDec);
    const tax_amount = roundMoney(nhil + getfund + vat);

    return {
        vat,
        nhil,
        getfund,
        tax_amount,
        subtotal_excl,
    };
}

export default { computeSaleTax };