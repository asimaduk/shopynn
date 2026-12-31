import { test, describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { decryptMfaSecret, encryptMfaSecret } from "./mfaCrypto.js";

describe("mfa secret encryption", () => {
    let previousKey;
    let previousJwt;

    beforeEach(() => {
        previousKey = process.env.MFA_ENCRYPTION_KEY;
        previousJwt = process.env.JWT_SECRET;
        process.env.MFA_ENCRYPTION_KEY = "test-mfa-key";
    });

    afterEach(() => {
        if (previousKey === undefined) delete process.env.MFA_ENCRYPTION_KEY;
        else process.env.MFA_ENCRYPTION_KEY = previousKey;
        if (previousJwt === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = previousJwt;
    });

    test("round-trips a secret", () => {
        const stored = encryptMfaSecret("JBSWY3DPEHPK3PXP");
        assert.notEqual(stored, "JBSWY3DPEHPK3PXP");
        assert.equal(decryptMfaSecret(stored), "JBSWY3DPEHPK3PXP");
    });

    test("rejects a tampered payload", () => {
        const stored = encryptMfaSecret("JBSWY3DPEHPK3PXP");
        const tampered = `${stored.slice(0, -2)}aa`;
        assert.throws(() => decryptMfaSecret(tampered));
    });
});
