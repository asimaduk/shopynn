'use client';

import { useEffect, useState } from 'react';
import Container from '@mui/material/Container';
import Typography from '@mui/material/Typography';
import ArticleReader from '@/components/ArticleReader';
import { URLS } from '@/configs/settingsConfig';

type PublicArticle = {
	title: string;
	summary: string | null;
	body: string;
	cover_image_key: string | null;
	published_at: string | null;
};

/** Public reader for published platform articles linked from announcements. */
export default function PublicArticlePage({ slug }: { slug: string }) {
	const [article, setArticle] = useState<PublicArticle | null>(null);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;
		fetch(`${URLS.serverUrl}/platform-articles/public/${encodeURIComponent(slug)}`)
			.then(async (res) => {
				const json = await res.json().catch(() => null);
				if (!res.ok) throw new Error(json?.message || 'Article not found.');
				return json?.data as PublicArticle;
			})
			.then((data) => {
				if (!cancelled) setArticle(data);
			})
			.catch((err: Error) => {
				if (!cancelled) setError(err.message || 'Article not found.');
			});
		return () => {
			cancelled = true;
		};
	}, [slug]);

	return (
		<Container maxWidth="md" sx={{ py: { xs: 6, md: 10 } }}>
			{error ? (
				<Typography color="text.secondary">{error}</Typography>
			) : !article ? (
				<Typography color="text.secondary">Loading…</Typography>
			) : (
				<ArticleReader article={article} />
			)}
		</Container>
	);
}
