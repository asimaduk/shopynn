import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { base32Decode, base32Encode, otpauthUri, totpCode, verifyTotp } from "./totp.js";

describe("totp", () => {
    test("base32 round-trips a secret", () => {
        const raw = Buffer.from("shopynn-mfa-secret!!");
        assert.deepEqual(base32Decode(base32Encode(raw)), raw);
    });

    test("accepts the current code and rejects a wrong one", () => {
        const secret = base32Encode(Buffer.from("12345678901234567890"));
        const now = 1_700_000_000_000;
        const code = totpCode(secret, now);
        assert.equal(verifyTotp(secret, code, now), true);
        assert.equal(verifyTotp(secret, "000000", now), false);
        assert.equal(verifyTotp(secret, code, now + 30_000), true);
        assert.equal(verifyTotp(secret, code, now + 90_000), false);
    });

    test("otpauth uri names the issuer and account", () => {
        const uri = otpauthUri({ secret: "ABC", email: "owner@shop.test" });
        assert.match(uri, /^otpauth:\/\/totp\/Shopynn%3Aowner%40shop\.test\?/);
        assert.match(uri, /secret=ABC/);
        assert.match(uri, /issuer=Shopynn/);
    });
});
