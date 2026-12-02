export type AnnouncementImageTarget = 'web' | 'mobile';

export type AnnouncementImageSpec = {
	width: number;
	height: number;
	label: string;
	aspect: string;
};

export const MOBILE_ANNOUNCEMENT_IMAGE_VARIANTS: AnnouncementImageSpec[] = [
	/** Taller portrait hero — closer to MTN-style promo cards (~4:5). */
	{ width: 1200, height: 1500, label: '1200 × 1500 px', aspect: '4:5' },
	{ width: 1200, height: 900, label: '1200 × 900 px', aspect: '4:3' },
	{ width: 1200, height: 675, label: '1200 × 675 px', aspect: '16:9' }
];

export const ANNOUNCEMENT_IMAGE_SPECS: Record<
	AnnouncementImageTarget,
	AnnouncementImageSpec & { alternatives?: AnnouncementImageSpec[] }
> = {
	web: { width: 1200, height: 480, label: '1200 × 480 px', aspect: '2.5:1' },
	mobile: {
		...MOBILE_ANNOUNCEMENT_IMAGE_VARIANTS[0],
		alternatives: MOBILE_ANNOUNCEMENT_IMAGE_VARIANTS.slice(1)
	}
};

export function getAllowedSpecsForTarget(target: AnnouncementImageTarget): AnnouncementImageSpec[] {
	return target === 'mobile' ? MOBILE_ANNOUNCEMENT_IMAGE_VARIANTS : [ANNOUNCEMENT_IMAGE_SPECS.web];
}

export function formatAllowedSpecs(target: AnnouncementImageTarget): string {
	const specs = getAllowedSpecsForTarget(target);
	if (specs.length === 1) {
		return `${specs[0].label} (${specs[0].aspect})`;
	}
	const parts = specs.map((s) => `${s.label} (${s.aspect})`);
	return `${parts.slice(0, -1).join(', ')}, or ${parts[parts.length - 1]}`;
}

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
): Promise<
	| { ok: true; width: number; height: number; aspect: string }
	| { ok: false; width?: number; height?: number; error: string }
> {
	const allowed = getAllowedSpecsForTarget(target);
	try {
		const { width, height } = await readImageDimensions(file);
		const matched = allowed.find(
			(spec) =>
				Math.abs(width - spec.width) <= TOLERANCE_PX &&
				Math.abs(height - spec.height) <= TOLERANCE_PX
		);
		if (!matched) {
			return {
				ok: false,
				width,
				height,
				error: `Image must be ${formatAllowedSpecs(target)} (got ${width} × ${height} px).`
			};
		}
		return { ok: true, width, height, aspect: matched.aspect };
	} catch {
		return { ok: false, error: 'Could not read image dimensions.' };
	}
}
