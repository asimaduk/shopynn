import PublicArticlePage from './PublicArticlePage';

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
	const { slug } = await params;
	return <PublicArticlePage slug={slug} />;
}
