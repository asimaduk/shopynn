export type AnnouncementImageTarget = 'web' | 'mobile';

export const ANNOUNCEMENT_IMAGE_SPECS: Record<
	AnnouncementImageTarget,
	{ width: number; height: number; label: string; aspect: string }
> = {
	web: { width: 1200, height: 480, label: '1200 × 480 px', aspect: '2.5:1' },
	/** Taller portrait hero — closer to MTN-style promo cards (~4:5). */
	mobile: { width: 1200, height: 1500, label: '1200 × 1500 px', aspect: '4:5' }
};

const TOLERANCE_PX = 2;

export function readImageDimensions(file: File): Promise<{ width: number; height: number }> {
	return new Promise((resolve, reject) => {
		const url = URL.createObjectURL(file);
		const img = new Image();
		img.onload = () => {
			const width = img.naturalWidth || img.width;
			const height = img.naturalHeight || img.height;
			URL.revokeObjectURL(url);
			resolve({ width, height });
		};
		img.onerror = () => {
			URL.revokeObjectURL(url);
			reject(new Error('Could not read image dimensions.'));
		};
		img.src = url;
	});
}

export async function validateAnnouncementImage(
	file: File,
	target: AnnouncementImageTarget
): Promise<{ ok: true; width: number; height: number } | { ok: false; width?: number; height?: number; error: string }> {
	const spec = ANNOUNCEMENT_IMAGE_SPECS[target];
	try {
		const { width, height } = await readImageDimensions(file);
		const widthOk = Math.abs(width - spec.width) <= TOLERANCE_PX;
		const heightOk = Math.abs(height - spec.height) <= TOLERANCE_PX;
		if (!widthOk || !heightOk) {
			return {
				ok: false,
				width,
				height,
				error: `Image must be exactly ${spec.label} (got ${width} × ${height} px).`
			};
		}
		return { ok: true, width, height };
	} catch {
		return { ok: false, error: 'Could not read image dimensions.' };
	}
}
