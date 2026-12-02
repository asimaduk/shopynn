import { Node, mergeAttributes } from '@tiptap/core';
import { videoEmbedSrc } from '@/utils/platformArticleHtml';

/** Block embed for a YouTube, Vimeo, Dailymotion, or Loom link. */
export const ArticleVideo = Node.create({
	name: 'articleVideo',
	group: 'block',
	atom: true,
	selectable: true,
	draggable: true,
	addAttributes() {
		return {
			src: { default: null }
		};
	},
	parseHTML() {
		return [
			{
				tag: 'iframe[src]',
				getAttrs: (element) => {
					const src = videoEmbedSrc((element as HTMLElement).getAttribute('src') || '');
					return src ? { src } : false;
				}
			}
		];
	},
	renderHTML({ HTMLAttributes }) {
		const src = videoEmbedSrc(String(HTMLAttributes.src || ''));
		if (!src) return ['div'];
		return [
			'iframe',
			mergeAttributes({
				src,
				title: 'Video',
				allow: 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share',
				allowfullscreen: 'true'
			})
		];
	}
});
