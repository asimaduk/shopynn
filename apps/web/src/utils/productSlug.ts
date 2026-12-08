/** URL-safe product slug (lowercase kebab-case). */
export function createProductSlug(raw: string, maxLength = 180): string {
	return String(raw || '')
		.toLowerCase()
		.normalize('NFKD')
		.replace(/[\u0300-\u036f]/g, '')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, maxLength)
		.replace(/-+$/g, '');
}
