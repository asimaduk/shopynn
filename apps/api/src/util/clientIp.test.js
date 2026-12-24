import { test, describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { getClientIp } from "./clientIp.js";

const SECRET = "test-internal-proxy-secret-0123456789";

/** Minimal Express-like request: `get` reads lowercased header names. */
const fakeReq = ({ ip = "10.0.0.5", headers = {} } = {}) => {
    const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
    return { ip, get: (name) => lower[name.toLowerCase()] };
};

describe("getClientIp", () => {
    let previousSecret;

    beforeEach(() => {
        previousSecret = process.env.INTERNAL_PROXY_SECRET;
        process.env.INTERNAL_PROXY_SECRET = SECRET;
    });

    afterEach(() => {
        if (previousSecret === undefined) delete process.env.INTERNAL_PROXY_SECRET;
        else process.env.INTERNAL_PROXY_SECRET = previousSecret;
    });

    test("valid proxy secret + X-Client-IP resolves to the forwarded browser IP", () => {
        const req = fakeReq({
            ip: "76.76.21.21",
            headers: { "X-Internal-Proxy-Secret": SECRET, "X-Client-IP": "41.202.10.7" },
        });
        assert.equal(getClientIp(req), "41.202.10.7");
    });

    test("accepts a forwarded IPv6 literal", () => {
        const req = fakeReq({
            headers: { "X-Internal-Proxy-Secret": SECRET, "X-Client-IP": "2001:db8::42" },
        });
        assert.equal(getClientIp(req), "2001:db8::42");
    });

    test("no secret header ignores a spoofed X-Client-IP and uses req.ip", () => {
        const req = fakeReq({ ip: "10.0.0.5", headers: { "X-Client-IP": "1.2.3.4" } });
        assert.equal(getClientIp(req), "10.0.0.5");
    });

    test("wrong secret ignores a spoofed X-Client-IP and uses req.ip", () => {
        const req = fakeReq({
            ip: "10.0.0.5",
            headers: { "X-Internal-Proxy-Secret": "not-the-secret", "X-Client-IP": "1.2.3.4" },
        });
        assert.equal(getClientIp(req), "10.0.0.5");
    });

    test("secret that differs only by length is rejected", () => {
        const req = fakeReq({
            ip: "10.0.0.5",
            headers: { "X-Internal-Proxy-Secret": `${SECRET}x`, "X-Client-IP": "1.2.3.4" },
        });
        assert.equal(getClientIp(req), "10.0.0.5");
    });

    test("unset INTERNAL_PROXY_SECRET never trusts X-Client-IP", () => {
        delete process.env.INTERNAL_PROXY_SECRET;
        const req = fakeReq({
            ip: "10.0.0.5",
            headers: { "X-Internal-Proxy-Secret": "", "X-Client-IP": "1.2.3.4" },
        });
        assert.equal(getClientIp(req), "10.0.0.5");
    });

    test("empty configured secret never matches an empty header", () => {
        process.env.INTERNAL_PROXY_SECRET = "   ";
        const req = fakeReq({
            ip: "10.0.0.5",
            headers: { "X-Internal-Proxy-Secret": "   ", "X-Client-IP": "1.2.3.4" },
        });
        assert.equal(getClientIp(req), "10.0.0.5");
    });

    test("valid secret with a malformed X-Client-IP falls back to req.ip", () => {
        const invalid = ["not-an-ip", "1.2.3.4, 5.6.7.8", "1.2.3.4:8080", "", "x".repeat(80)];
        for (const value of invalid) {
            const req = fakeReq({
                ip: "10.0.0.5",
                headers: { "X-Internal-Proxy-Secret": SECRET, "X-Client-IP": value },
            });
            assert.equal(getClientIp(req), "10.0.0.5", `value ${JSON.stringify(value)}`);
        }
    });

    test("valid secret without X-Client-IP falls back to req.ip", () => {
        const req = fakeReq({ ip: "10.0.0.5", headers: { "X-Internal-Proxy-Secret": SECRET } });
        assert.equal(getClientIp(req), "10.0.0.5");
    });

    test("returns null when there is no req.ip and no trusted header", () => {
        assert.equal(getClientIp({ get: () => undefined }), null);
    });
});
