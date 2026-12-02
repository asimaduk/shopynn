'use client';

import { useEffect, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import { useEditor, EditorContent, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import { URLS } from '@/configs/settingsConfig';
import {
	articleBodyHasImage,
	articleBodyHasVideo,
	displayArticleImageSrc,
	rewriteArticleImages,
	rewriteArticleVideos,
	videoEmbedSrc
} from '@/utils/platformArticleHtml';
import { ArticleVideo } from './articleVideoExtension';

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function imageFile(list?: FileList | null) {
	const file = list?.[0];
	if (!file || !IMAGE_TYPES.has(file.type)) return null;
	return file;
}

function promptLink(editor: Editor) {
	const previous = editor.getAttributes('link').href as string | undefined;
	const next = window.prompt('Link URL', previous || 'https://');
	if (next === null) return;
	const href = next.trim();
	if (!href) {
		editor.chain().focus().extendMarkRange('link').unsetLink().run();
		return;
	}
	editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
}

function ToolButton({
	label,
	active,
	disabled,
	onClick,
	children
}: {
	label: string;
	active?: boolean;
	disabled?: boolean;
	onClick: () => void;
	children: string;
}) {
	return (
		<Tooltip title={label}>
			<IconButton
				size="small"
				disabled={disabled}
				onMouseDown={(e) => e.preventDefault()}
				onClick={onClick}
				aria-label={label}
				sx={{
					borderRadius: 1,
					fontSize: 13,
					fontWeight: 700,
					minWidth: 32,
					width: 'auto',
					height: 32,
					px: 0.75,
					bgcolor: active ? 'action.selected' : 'transparent'
				}}
			>
				{children}
			</IconButton>
		</Tooltip>
	);
}

function storeHtml(html: string) {
	return rewriteArticleVideos(rewriteArticleImages(html, URLS.serverUrl, false));
}

function showHtml(html: string) {
	return rewriteArticleVideos(rewriteArticleImages(html, URLS.serverUrl, true));
}

/** WYSIWYG body editor. Stores HTML. Body images are uploaded and kept as Shopynn image URLs. */
export default function ArticleHtmlEditor({
	value,
	onChange,
	onUploadImage
}: {
	value: string;
	onChange: (html: string) => void;
	onUploadImage?: (file: File) => Promise<string | null>;
}) {
	const uploadRef = useRef(onUploadImage);
	uploadRef.current = onUploadImage;
	const fileRef = useRef<HTMLInputElement>(null);
	const editorRef = useRef<Editor | null>(null);
	const [videoOpen, setVideoOpen] = useState(false);
	const [videoUrl, setVideoUrl] = useState('');
	const uploadingRef = useRef(false);
	const [uploading, setUploading] = useState(false);
	const insertRef = useRef<(file: File) => Promise<void>>(async () => {});

	insertRef.current = async (file: File) => {
		const upload = uploadRef.current;
		if (!editorRef.current || !upload || uploadingRef.current) return;
		uploadingRef.current = true;
		setUploading(true);
		try {
			const key = await upload(file);
			if (!key || !editorRef.current) return;
			editorRef.current
				.chain()
				.focus()
				.setImage({ src: displayArticleImageSrc(key, URLS.serverUrl), alt: '' })
				.run();
		} finally {
			uploadingRef.current = false;
			setUploading(false);
		}
	};

	const editor = useEditor({
		immediatelyRender: false,
		extensions: [
			StarterKit.configure({
				heading: { levels: [2, 3] },
				link: { openOnClick: false, autolink: true, HTMLAttributes: { rel: 'noopener noreferrer' } }
			}),
			Image.configure({
				allowBase64: false,
				HTMLAttributes: {
					style: 'display:block;width:fit-content;max-width:100%;height:auto;margin-left:auto;margin-right:auto;'
				}
			}),
			ArticleVideo,
			Placeholder.configure({ placeholder: 'Write the article…' })
		],
		content: showHtml(value || ''),
		editorProps: {
			attributes: {
				class: 'article-editor-body'
			},
			handlePaste: (_view, event) => {
				const file = imageFile(event.clipboardData?.files);
				if (file && uploadRef.current) {
					event.preventDefault();
					void insertRef.current(file);
					return true;
				}
				const pasted = event.clipboardData?.getData('text/plain')?.trim() || '';
				const src = pasted && !pasted.includes('\n') ? videoEmbedSrc(pasted) : null;
				if (!src) return false;
				event.preventDefault();
				editorRef.current?.chain().focus().insertContent({ type: 'articleVideo', attrs: { src } }).run();
				return true;
			},
			handleDrop: (_view, event) => {
				const file = imageFile(event.dataTransfer?.files);
				if (!file || !uploadRef.current) return false;
				event.preventDefault();
				void insertRef.current(file);
				return true;
			}
		},
		onUpdate: ({ editor: current }) => {
			onChange(storeHtml(current.getHTML()));
		}
	});

	editorRef.current = editor;

	useEffect(() => {
		if (!editor) return;
		if (storeHtml(value || '') !== storeHtml(editor.getHTML())) {
			editor.commands.setContent(showHtml(value || ''), { emitUpdate: false });
		}
	}, [editor, value]);

	if (!editor) return null;

	const videoEmbed = videoEmbedSrc(videoUrl.trim());
	const videoInvalid = videoUrl.trim().length > 0 && !videoEmbed;

	const insertVideo = () => {
		if (!videoEmbed) return;
		editor.chain().focus().insertContent({ type: 'articleVideo', attrs: { src: videoEmbed } }).run();
		setVideoUrl('');
		setVideoOpen(false);
	};

	return (
		<Box
			sx={{
				border: 1,
				borderColor: 'divider',
				borderRadius: 1.5,
				overflow: 'hidden',
				'& .article-editor-body': {
					minHeight: 280,
					padding: '12px 14px',
					outline: 'none'
				},
				'& .article-editor-body p': { margin: '0 0 0.75rem' },
				'& .article-editor-body h2': { fontSize: '1.35rem', fontWeight: 800, margin: '1rem 0 0.4rem' },
				'& .article-editor-body h3': { fontSize: '1.1rem', fontWeight: 700, margin: '0.85rem 0 0.35rem' },
				'& .article-editor-body ul, & .article-editor-body ol': { paddingLeft: '1.25rem', margin: '0 0 0.75rem' },
				'& .article-editor-body a': { color: '#0A74DA' },
				'& .article-editor-body img': {
					display: 'block',
					width: 'fit-content',
					maxWidth: '100%',
					height: 'auto',
					borderRadius: 8,
					marginLeft: 'auto',
					marginRight: 'auto'
				},
				'& .article-editor-body iframe': {
					display: 'block',
					width: '100%',
					aspectRatio: '16 / 9',
					border: 0,
					borderRadius: 8,
					margin: '0.75rem 0',
					backgroundColor: 'action.hover'
				},
				'& .article-editor-body p.is-editor-empty:first-of-type::before': {
					content: 'attr(data-placeholder)',
					color: 'text.disabled',
					float: 'left',
					height: 0,
					pointerEvents: 'none'
				}
			}}
		>
			<Box
				sx={{
					display: 'flex',
					flexWrap: 'wrap',
					gap: 0.25,
					px: 0.75,
					py: 0.5,
					borderBottom: 1,
					borderColor: 'divider',
					bgcolor: 'action.hover'
				}}
			>
				<ToolButton label="Bold" active={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()}>
					B
				</ToolButton>
				<ToolButton
					label="Italic"
					active={editor.isActive('italic')}
					onClick={() => editor.chain().focus().toggleItalic().run()}
				>
					I
				</ToolButton>
				<ToolButton
					label="Heading"
					active={editor.isActive('heading', { level: 2 })}
					onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
				>
					H2
				</ToolButton>
				<ToolButton
					label="Subheading"
					active={editor.isActive('heading', { level: 3 })}
					onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
				>
					H3
				</ToolButton>
				<ToolButton
					label="Bullet list"
					active={editor.isActive('bulletList')}
					onClick={() => editor.chain().focus().toggleBulletList().run()}
				>
					•
				</ToolButton>
				<ToolButton
					label="Numbered list"
					active={editor.isActive('orderedList')}
					onClick={() => editor.chain().focus().toggleOrderedList().run()}
				>
					1.
				</ToolButton>
				<ToolButton
					label="Quote"
					active={editor.isActive('blockquote')}
					onClick={() => editor.chain().focus().toggleBlockquote().run()}
				>
					“
				</ToolButton>
				<ToolButton label="Link" active={editor.isActive('link')} onClick={() => promptLink(editor)}>
					↗
				</ToolButton>
				<ToolButton label="Image" disabled={uploading || !onUploadImage} onClick={() => fileRef.current?.click()}>
					{uploading ? '…' : 'Img'}
				</ToolButton>
				<Button
					size="small"
					color="inherit"
					onMouseDown={(e) => e.preventDefault()}
					onClick={() => {
						setVideoUrl('');
						setVideoOpen(true);
					}}
					startIcon={<FuseSvgIcon size={16}>heroicons-outline:play</FuseSvgIcon>}
					sx={{ height: 32, px: 1.25, textTransform: 'none' }}
				>
					Video
				</Button>
				<input
					ref={fileRef}
					hidden
					type="file"
					accept="image/jpeg,image/png,image/webp"
					onChange={(e) => {
						const file = imageFile(e.target.files);
						e.target.value = '';
						if (file) void insertRef.current(file);
					}}
				/>
			</Box>
			<EditorContent editor={editor} />
			<Dialog open={videoOpen} onClose={() => setVideoOpen(false)} maxWidth="sm" fullWidth>
				<DialogTitle>Add a video</DialogTitle>
				<DialogContent>
					<TextField
						autoFocus
						fullWidth
						margin="normal"
						label="Video link"
						placeholder="https://www.youtube.com/watch?v=…"
						value={videoUrl}
						onChange={(e) => setVideoUrl(e.target.value)}
						onKeyDown={(e) => {
							if (e.key === 'Enter' && videoEmbed) insertVideo();
						}}
						error={videoInvalid}
						helperText={
							videoInvalid
								? 'Use a YouTube, Vimeo, Dailymotion, or Loom link.'
								: 'Paste the link from the address bar. The video plays inside the article.'
						}
					/>
					{videoEmbed ? (
						<Box
							component="iframe"
							src={videoEmbed}
							title="Video preview"
							allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
							allowFullScreen
							sx={{
								display: 'block',
								width: '100%',
								aspectRatio: '16 / 9',
								border: 0,
								borderRadius: 1,
								mt: 1
							}}
						/>
					) : null}
				</DialogContent>
				<DialogActions className="px-6 pb-4">
					<Button onClick={() => setVideoOpen(false)}>Cancel</Button>
					<Button variant="contained" color="secondary" disabled={!videoEmbed} onClick={insertVideo}>
						Insert video
					</Button>
				</DialogActions>
			</Dialog>
		</Box>
	);
}

export function articleBodyIsEmpty(html: string) {
	if (articleBodyHasImage(html) || articleBodyHasVideo(html)) return false;
	const text = String(html || '')
		.replace(/<[^>]+>/g, '')
		.replace(/&nbsp;/g, ' ')
		.trim();
	return !text;
}
