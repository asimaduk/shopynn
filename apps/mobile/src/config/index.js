// Production API on Railway via its custom domain (paths are relative to /api).
const RAILWAY_API = 'https://api.shopynn.app/api';
// Emulator/simulator local API (adb reverse / iOS localhost → host).
// Physical device: use machine LAN IP, e.g. http://192.168.x.x:4001/api
const LOCAL_DEV_API = 'http://127.0.0.1:4001/api';
// Release and store builds use production. Switch to LOCAL_DEV_API for local API work.
const BASE_API = RAILWAY_API;

export default {
    test: "test",
    VERSION_NUMBER: '1.0.5',
    BASE_API,
    /** Marketing site (Vercel). Used by About App website / privacy / terms links. */
    MARKETING_SITE_URL: 'https://shopynn.app',
    /** Local receipt agent default (override via More → Invoice & Receipt). Checkout PC with USB printer — not Railway. */
    LOCAL_PRINT_URL: 'http://127.0.0.1:3001/print',
    /** Matches ims-web default theme `themesConfig.default` (Fuse primary / secondary.light) */
    THEME_COLOR: '#0A74DA',
    THEME_COLOR_SHADE: '#6BC9F7',
    OTHER_COLOR: 'rgba(91,127,112)',
    GOLD_COLOR: 'rgba(191,156,106)',
    LIGHT_GREEN_COLOR: 'rgb(238,252,244)',
    GREEN_COLOR: '#62B270',
    /** One-time Whisper STT model (ggml-base.en.bin, ~150MB). Override to host on your CDN in production. */
    VOICE_WHISPER_MODEL_URL:
        'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en.bin',
}

//Vendo — Sell better. Serve faster.