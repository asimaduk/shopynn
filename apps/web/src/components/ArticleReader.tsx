'use client';

import { useMemo } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import DOMPurify from 'dompurify';
import { URLS } from '@/configs/settingsConfig';
import { rewriteArticleImages, rewriteArticleVideos } from '@/utils/platformArticleHtml';

export type ArticleReaderArticle = {
	title: string;
	summary?: string | null;
	body?: string | null;
	cover_image_key?: string | null;
	published_at?: string | null;
};

function imageSrc(key?: string | null) {
	if (!key) return null;
	return `${URLS.serverUrl}/images?id=${encodeURIComponent(key)}`;
}

function formatDate(iso?: string | null) {
	if (!iso) return '';
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return '';
	return d.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
}

export function prepareArticleHtml(body?: string | null) {
	const raw = body || '';
	if (!raw.trim()) return '';
	const looksLikeHtml = /<\/?[a-z][\s\S]*>/i.test(raw);
	const source = looksLikeHtml
		? raw
		: raw
				.split(/\n{2,}/)
				.map((paragraph) => `<p>${paragraph.replace(/\n/g, '<br>')}</p>`)
				.join('');
	const clean = DOMPurify.sanitize(source, {
		ALLOWED_TAGS: [
			'p',
			'br',
			'strong',
			'b',
			'em',
			'i',
			'u',
			's',
			'h2',
			'h3',
			'ul',
			'ol',
			'li',
			'a',
			'blockquote',
			'img',
			'iframe'
		],
		ALLOWED_ATTR: ['href', 'target', 'rel', 'src', 'alt', 'title', 'allow', 'allowfullscreen']
	});
	return rewriteArticleVideos(rewriteArticleImages(clean, URLS.serverUrl, true));
}

/** Shared article layout for the public page and the admin preview. */
export default function ArticleReader({ article }: { article: ArticleReaderArticle }) {
	const cover = imageSrc(article.cover_image_key);
	const htmlBody = useMemo(() => prepareArticleHtml(article.body), [article.body]);
	const date = formatDate(article.published_at);

	return (
		<Box className="flex flex-col gap-4">
			{date ? (
				<Typography variant="caption" color="text.secondary">
					{date}
				</Typography>
			) : null}
			<Typography variant="h3" fontWeight={800}>
				{article.title}
			</Typography>
			{article.summary ? (
				<Typography variant="h6" color="text.secondary" fontWeight={400}>
					{article.summary}
				</Typography>
			) : null}
			{cover ? (
				<Box
					component="img"
					src={cover}
					alt=""
					sx={{ width: '100%', borderRadius: 2, objectFit: 'cover', maxHeight: 420 }}
				/>
			) : null}
			<Box
				sx={{
					mt: 1,
					lineHeight: 1.7,
					'& p': { margin: '0 0 0.85rem' },
					'& h2': { fontSize: '1.45rem', fontWeight: 800, margin: '1.25rem 0 0.45rem' },
					'& h3': { fontSize: '1.15rem', fontWeight: 700, margin: '1rem 0 0.4rem' },
					'& ul, & ol': { paddingLeft: '1.25rem', margin: '0 0 0.85rem' },
					'& a': { color: '#0A74DA' },
					'& img': {
						display: 'block',
						width: 'fit-content',
						maxWidth: '100%',
						height: 'auto',
						borderRadius: 8,
						marginLeft: 'auto',
						marginRight: 'auto'
					},
					'& iframe': {
						display: 'block',
						width: '100%',
						aspectRatio: '16 / 9',
						border: 0,
						borderRadius: 8,
						margin: '0.85rem 0'
					},
					'& blockquote': {
						margin: '0 0 0.85rem',
						paddingLeft: '0.9rem',
						borderLeft: '3px solid',
						borderColor: 'divider'
					}
				}}
				dangerouslySetInnerHTML={{ __html: htmlBody }}
			/>
		</Box>
	);
}
