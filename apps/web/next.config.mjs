import { withSerwist } from '@serwist/turbopack';

/** @type {import('next').NextConfig} */
const isDev = process.env.NODE_ENV !== 'production';

const contentSecurityPolicy = [
	"default-src 'self'",
	`script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''} https://challenges.cloudflare.com https://maps.googleapis.com`,
	"style-src 'self' 'unsafe-inline'",
	"img-src 'self' data: blob: https://maps.googleapis.com https://maps.gstatic.com",
	"font-src 'self' data:",
	"connect-src 'self' http: https://challenges.cloudflare.com https://maps.googleapis.com",
	"worker-src 'self' blob:",
	"frame-src https://challenges.cloudflare.com https://www.google.com https://www.youtube-nocookie.com https://player.vimeo.com https://www.dailymotion.com https://www.loom.com",
	"frame-ancestors 'none'",
	"base-uri 'self'",
	"object-src 'none'"
].join('; ');

const securityHeaders = [
	{ key: 'X-Frame-Options', value: 'DENY' },
	{ key: 'Content-Security-Policy', value: contentSecurityPolicy },
	{ key: 'X-Content-Type-Options', value: 'nosniff' },
	{ key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
	// Microphone is used by voice product search.
	{ key: 'Permissions-Policy', value: 'camera=(), geolocation=(), microphone=(self), local-network=(self), loopback-network=(self)' }
];

const nextConfig = {
	reactStrictMode: true,
	poweredByHeader: false,
	typescript: {
		// Dangerously allow production builds to successfully complete even if
		// your project has type errors.
		ignoreBuildErrors: true
	},
	turbopack: {
		resolveAlias: {
			// Silence client-side imports of Node built-ins (formerly webpack resolve.fallback)
			fs: {
				browser: './empty.js'
			}
		}
	},
	async redirects() {
		return [
			{
				source: '/setups/warehouses',
				destination: '/setups/stores',
				permanent: true
			},
			{
				source: '/setups/warehouses/:path*',
				destination: '/setups/stores/:path*',
				permanent: true
			}
		];
	},
	headers: async () => [
		{
			source: '/:path*',
			headers: securityHeaders
		},
		{
			source: '/serwist/:path*',
			headers: [
				{
					key: 'Cache-Control',
					value: 'no-cache, no-store, must-revalidate'
				},
				{
					key: 'Service-Worker-Allowed',
					value: '/'
				}
			]
		},
		{
			source: '/manifest.webmanifest',
			headers: [
				{
					key: 'Cache-Control',
					value: 'public, max-age=0, must-revalidate'
				}
			]
		},
		{
			source: '/assets/fonts/:path*',
			headers: [
				{
					key: 'Cache-Control',
					value: 'public, max-age=31536000, immutable'
				}
			]
		}
	]
};

export default withSerwist(nextConfig);
