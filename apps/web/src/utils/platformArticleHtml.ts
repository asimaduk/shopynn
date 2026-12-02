const ARTICLE_IMAGE_KEY = /^platform\/articles\/[0-9a-f-]{36}\.(?:png|jpe?g|webp)$/i;

function decodeBasicEntities(value: string) {
	return value
		.replace(/&amp;/g, '&')
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>');
}

function escapeAttr(value: string) {
	return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

/** S3 key for an article body image, or null when the address is not one of ours. */
export function articleImageKey(src: string): string | null {
	const raw = decodeBasicEntities(String(src || '').trim());
	if (!raw || raw.length > 500 || raw.startsWith('//')) return null;
	let url: URL;
	try {
		url = new URL(raw, 'http://article.local');
	} catch {
		return null;
	}
	if (url.username || url.password || url.hash) return null;
	if (/^[a-z][a-z0-9+.-]*:/i.test(raw) && url.protocol !== 'http:' && url.protocol !== 'https:') return null;
	const path = url.pathname.replace(/\/+$/, '') || '/';
	if (path !== '/images' && !path.endsWith('/images')) return null;
	const id = url.searchParams.get('id') || '';
	if (!ARTICLE_IMAGE_KEY.test(id)) return null;
	return id;
}

export function storedArticleImageSrc(key: string) {
	return `/images?id=${encodeURIComponent(key)}`;
}

export function displayArticleImageSrc(key: string, serverUrl: string) {
	const base = String(serverUrl || '').replace(/\/$/, '');
	return `${base}/images?id=${encodeURIComponent(key)}`;
}

function imageTag(src: string, alt: string, centered: boolean) {
	const style = centered
		? ' style="display:block;width:fit-content;max-width:100%;height:auto;margin:0.85rem auto;border-radius:8px"'
		: '';
	return `<img src="${escapeAttr(src)}" alt="${escapeAttr(alt)}"${style}>`;
}

/** Keep only Shopynn article images, and point them at the stored path or the current API. */
export function rewriteArticleImages(html: string, serverUrl: string, display: boolean) {
	return String(html || '').replace(/<img\b[^>]*>/gi, (tag) => {
		const srcMatch = tag.match(/\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
		const key = articleImageKey(srcMatch ? (srcMatch[1] ?? srcMatch[2] ?? '') : '');
		if (!key) return '';
		const altMatch = tag.match(/\salt\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
		const alt = decodeBasicEntities(altMatch ? (altMatch[1] ?? altMatch[2] ?? '') : '');
		const src = display ? displayArticleImageSrc(key, serverUrl) : storedArticleImageSrc(key);
		return imageTag(src, alt, display);
	});
}

export function articleBodyHasImage(html: string) {
	return /<img\b[^>]*>/i.test(html) && rewriteArticleImages(html, '', false).includes('<img ');
}

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const VIMEO_ID = /^\d{6,12}$/;
const VIMEO_HASH = /^[A-Za-z0-9]{6,20}$/;
const DAILYMOTION_ID = /^[A-Za-z0-9]{5,20}$/;
const LOOM_ID = /^[a-f0-9]{32}$/i;

function youtubeEmbed(id: string) {
	return `https://www.youtube-nocookie.com/embed/${id}`;
}

/** Canonical embed URL for a YouTube, Vimeo, Dailymotion, or Loom link. */
export function videoEmbedSrc(input: string): string | null {
	const raw = decodeBasicEntities(String(input || '').trim());
	if (!raw || raw.length > 500 || raw.startsWith('//')) return null;
	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		return null;
	}
	if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
	if (url.username || url.password) return null;
	const host = url.hostname.replace(/^www\./, '').toLowerCase();
	const parts = url.pathname.split('/').filter(Boolean);

	if (host === 'youtu.be' && YOUTUBE_ID.test(parts[0] || '')) return youtubeEmbed(parts[0]);
	if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'm.youtube.com') {
		if (parts[0] === 'watch' && YOUTUBE_ID.test(url.searchParams.get('v') || '')) {
			return youtubeEmbed(url.searchParams.get('v') || '');
		}
		if ((parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live') && YOUTUBE_ID.test(parts[1] || '')) {
			return youtubeEmbed(parts[1]);
		}
	}

	if (host === 'vimeo.com' && VIMEO_ID.test(parts[0] || '')) {
		const hash = parts[1] && VIMEO_HASH.test(parts[1]) ? `?h=${parts[1]}` : '';
		return `https://player.vimeo.com/video/${parts[0]}${hash}`;
	}
	if (host === 'player.vimeo.com' && parts[0] === 'video' && VIMEO_ID.test(parts[1] || '')) {
		const hash = url.searchParams.get('h') || '';
		return `https://player.vimeo.com/video/${parts[1]}${VIMEO_HASH.test(hash) ? `?h=${hash}` : ''}`;
	}

	if (host === 'dai.ly' && DAILYMOTION_ID.test(parts[0] || '')) {
		return `https://www.dailymotion.com/embed/video/${parts[0]}`;
	}
	if (host === 'dailymotion.com') {
		const id =
			parts[0] === 'video'
				? parts[1]
				: parts[0] === 'embed' && parts[1] === 'video'
					? parts[2]
					: '';
		if (DAILYMOTION_ID.test(id || '')) return `https://www.dailymotion.com/embed/video/${id}`;
	}

	if (host === 'loom.com' && (parts[0] === 'share' || parts[0] === 'embed') && LOOM_ID.test(parts[1] || '')) {
		return `https://www.loom.com/embed/${parts[1]}`;
	}

	return null;
}

function iframeTag(src: string) {
	return `<iframe src="${escapeAttr(src)}" title="Video" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe>`;
}

/** Keep only known video-host embeds, rewritten to their canonical player URL. */
export function rewriteArticleVideos(html: string) {
	return String(html || '').replace(/<iframe\b[^>]*>(?:\s*<\/iframe>)?/gi, (tag) => {
		const srcMatch = tag.match(/\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
		const src = videoEmbedSrc(srcMatch ? (srcMatch[1] ?? srcMatch[2] ?? '') : '');
		if (!src) return '';
		return iframeTag(src);
	});
}

export function articleBodyHasVideo(html: string) {
	return /<iframe\b/i.test(html) && rewriteArticleVideos(html).includes('<iframe ');
}
