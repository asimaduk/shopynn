import express from "express";
import {
    publicSubscribeNewsletter,
    publicUnsubscribeNewsletter,
    publicOneClickUnsubscribeNewsletter,
} from "../controllers/newsletter.js";
import { publicCreateContactRequest } from "../controllers/contactRequest.js";
import {
    publicStartSiteChat,
    publicGetSiteChat,
    publicSendSiteChatMessage,
} from "../controllers/siteChat.js";
import { getBillingCatalogPublic } from "../controllers/billing.js";
import {
    publicGetStore,
    publicGetStoreCatalog,
    publicGetStoreProduct,
    publicSendStorefrontOtp,
    publicVerifyStorefrontOtp,
    publicCreateStorefrontOrder,
    publicVerifyStorefrontOrderPayment,
} from "../controllers/storefront.js";
import {
    publicDownloadDesktop,
    publicGetDesktopLatest,
} from "../controllers/desktopDownloads.js";
import {
    publicGetPrintAgentLatest,
    publicGetMacosInstallScript,
    publicGetMacosInstallCommand,
    publicDownloadPrintAgent,
} from "../controllers/printAgentDownloads.js";

import { otpSendLimit, credentialCheckLimit, publicFormLimit, publicChatMessageLimit } from "../middleware/rateLimit.js";

const router = express.Router();

router.post("/newsletter/subscribe", publicFormLimit, publicSubscribeNewsletter);
router.post("/newsletter/unsubscribe", publicFormLimit, publicUnsubscribeNewsletter);
router.post("/newsletter/unsubscribe/one-click", publicOneClickUnsubscribeNewsletter);
router.post("/contact", publicFormLimit, publicCreateContactRequest);

router.post("/chat/session", publicFormLimit, publicStartSiteChat);
router.get("/chat/session/:token", publicGetSiteChat);
router.post("/chat/session/:token/messages", publicChatMessageLimit, publicSendSiteChatMessage);

router.get("/billing/catalog", getBillingCatalogPublic);

// Shopynn Desktop installers (binaries proxied; clients never see object-storage URLs)
router.get("/desktop/latest", publicGetDesktopLatest);
router.get("/desktop/download/:platform", publicDownloadDesktop);

// Shopynn Print installers (binaries proxied; clients never see object-storage URLs)
router.get("/print-agent/latest", publicGetPrintAgentLatest);
router.get("/print-agent/install-macos.sh", publicGetMacosInstallScript);
router.get("/print-agent/install-macos.command", publicGetMacosInstallCommand);
router.get("/print-agent/download/:platform", publicDownloadPrintAgent);

// WhatsApp / mobile-web storefront (no auth)
router.get("/store/:code", publicGetStore);
router.get("/store/:code/catalog", publicGetStoreCatalog);
router.get("/store/:code/products/:productId", publicGetStoreProduct);
router.post("/store/:code/otp/send", otpSendLimit, publicSendStorefrontOtp);
router.post("/store/:code/otp/verify", credentialCheckLimit, publicVerifyStorefrontOtp);
router.post("/store/:code/orders", publicFormLimit, publicCreateStorefrontOrder);
router.post("/store/:code/orders/:orderId/payments/verify", publicFormLimit, publicVerifyStorefrontOrderPayment);

export default router;
