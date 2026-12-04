#!/usr/bin/env node
/**
 * Publish Shopynn Desktop installers to object storage and refresh manifests.
 *
 * Client-facing URLs are always api.shopynn.app proxies — never raw bucket URLs.
 * Storage objects use private ACL; the API streams downloads with credentials.
 *
 * Prerequisites:
 *   - apps/api/.env with S3_BUCKET_NAME, S3_BUCKET_REGION (or S3_REGION), AWS_ACCESSKEYID, AWS_SECRETACCESSKEY
 *   - Built artifacts:
 *       dist/Shopynn-Setup.exe
 *       dist/mac-arm64/Shopynn-mac-arm64.zip
 *
 * Usage:
 *   node apps/desktop/publish-release.mjs
 *   node apps/desktop/publish-release.mjs --dry-run
 */
import { createHash } from "crypto";
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopRoot = __dirname;
const repoRoot = path.resolve(desktopRoot, "../..");
const distDir = path.join(desktopRoot, "dist");
const siteManifestDir = path.join(repoRoot, "apps/site/public/downloads/desktop");
const siteManifestPath = path.join(siteManifestDir, "latest.json");
const dryRun = process.argv.includes("--dry-run");
const manifestOnly = process.argv.includes("--manifest-only");

function loadEnvFile(filePath) {
	if (!existsSync(filePath)) return;
	const text = readFileSync(filePath, "utf8");
	for (const line of text.split("\n")) {
		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith("#")) continue;
		const eq = trimmed.indexOf("=");
		if (eq < 1) continue;
		const key = trimmed.slice(0, eq).trim();
		let value = trimmed.slice(eq + 1).trim();
		if (
			(value.startsWith('"') && value.endsWith('"')) ||
			(value.startsWith("'") && value.endsWith("'"))
		) {
			value = value.slice(1, -1);
		}
		if (process.env[key] === undefined) process.env[key] = value;
	}
}

loadEnvFile(path.join(repoRoot, "apps/api/.env"));
loadEnvFile(path.join(repoRoot, ".env"));

const require = createRequire(path.join(repoRoot, "apps/api/package.json"));
const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");

const pkg = JSON.parse(readFileSync(path.join(desktopRoot, "package.json"), "utf8"));
const version = String(pkg.version || "0.0.0");

const bucket = process.env.S3_BUCKET_NAME;
const region = process.env.S3_BUCKET_REGION || process.env.S3_REGION || "us-east-1";
const accessKeyId = process.env.AWS_ACCESSKEYID;
const secretAccessKey = process.env.AWS_SECRETACCESSKEY;
const apiPublicOrigin = (process.env.API_PUBLIC_URL || "https://api.shopynn.app").replace(/\/$/, "");

if (!bucket || !accessKeyId || !secretAccessKey) {
	console.error(
		"Missing S3 credentials. Set S3_BUCKET_NAME, S3_BUCKET_REGION, AWS_ACCESSKEYID, AWS_SECRETACCESSKEY."
	);
	process.exit(1);
}

const PLATFORM_FILES = {
	macos: {
		filename: "Shopynn-mac-arm64.zip",
		filePath: path.join(distDir, "mac-arm64", "Shopynn-mac-arm64.zip"),
		contentType: "application/zip",
		label: "macOS",
	},
	windows: {
		filename: "Shopynn-Setup.exe",
		filePath: path.join(distDir, "Shopynn-Setup.exe"),
		contentType: "application/octet-stream",
		label: "Windows",
	},
};

function sha256File(filePath) {
	return new Promise((resolve, reject) => {
		const hash = createHash("sha256");
		const stream = createReadStream(filePath);
		stream.on("data", (chunk) => hash.update(chunk));
		stream.on("error", reject);
		stream.on("end", () => resolve(hash.digest("hex")));
	});
}

function publicDownloadUrl(platform) {
	return `${apiPublicOrigin}/api/public/desktop/download/${platform}`;
}

function s3Client() {
	return new S3Client({
		region,
		credentials: { accessKeyId, secretAccessKey },
	});
}

async function uploadBuffer(key, body, contentType, cacheControl) {
	if (dryRun) {
		console.log(`[dry-run] put s3://${bucket}/${key}`);
		return;
	}
	console.log(`Uploading ${key}…`);
	await s3Client().send(
		new PutObjectCommand({
			Bucket: bucket,
			Key: key,
			Body: body,
			ContentType: contentType,
			CacheControl: cacheControl,
		})
	);
	console.log(`Uploaded ${key}`);
}

async function uploadFile(key, filePath, contentType, cacheControl) {
	if (dryRun) {
		console.log(`[dry-run] put s3://${bucket}/${key} from ${filePath}`);
		return;
	}
	console.log(`Uploading ${key} from ${path.basename(filePath)}…`);
	await s3Client().send(
		new PutObjectCommand({
			Bucket: bucket,
			Key: key,
			Body: createReadStream(filePath),
			ContentType: contentType,
			CacheControl: cacheControl,
		})
	);
	console.log(`Uploaded ${key}`);
}

const storagePlatforms = {};
const publicPlatforms = {};
const publishedAt = new Date().toISOString();

for (const [id, meta] of Object.entries(PLATFORM_FILES)) {
	if (!existsSync(meta.filePath)) {
		console.warn(`Skipping ${meta.label}: missing ${meta.filePath}`);
		continue;
	}
	console.log(`Hashing ${meta.filename}…`);
	const sha256 = await sha256File(meta.filePath);
	const size = statSync(meta.filePath).size;
	const versionKey = `desktop/${version}/${meta.filename}`;
	const latestKey = `desktop/latest/${meta.filename}`;
	if (!manifestOnly) {
		await uploadFile(versionKey, meta.filePath, meta.contentType, "private, max-age=31536000");
		await uploadFile(latestKey, meta.filePath, meta.contentType, "private, max-age=300");
	} else {
		console.log(`--manifest-only: keeping existing object ${versionKey}`);
	}

	storagePlatforms[id] = {
		filename: meta.filename,
		storage_key: versionKey,
		sha256,
		size,
	};
	publicPlatforms[id] = {
		filename: meta.filename,
		url: publicDownloadUrl(id),
		sha256,
		size,
	};
	console.log(`${meta.label} ready → ${publicDownloadUrl(id)}`);
	console.log(`  sha256 ${sha256}`);
}

if (!Object.keys(storagePlatforms).length) {
	console.error("No installers found. Build the desktop packages first.");
	process.exit(1);
}

const notes =
	"Install on the shop computer, sign in with the normal Shopynn account, and stay online while using the live dashboard.";

const storageManifest = {
	schema_version: 1,
	name: "Shopynn Desktop",
	version,
	published_at: publishedAt,
	notes,
	platforms: storagePlatforms,
};

const publicManifest = {
	schema_version: 1,
	name: "Shopynn Desktop",
	version,
	published_at: publishedAt,
	notes,
	platforms: publicPlatforms,
};

const storageJson = `${JSON.stringify(storageManifest, null, 2)}\n`;
const publicJson = `${JSON.stringify(publicManifest, null, 2)}\n`;

mkdirSync(siteManifestDir, { recursive: true });
writeFileSync(siteManifestPath, publicJson, "utf8");
console.log(`Wrote ${siteManifestPath}`);

await uploadBuffer(
	"desktop/latest.json",
	Buffer.from(storageJson, "utf8"),
	"application/json; charset=utf-8",
	"private, max-age=60"
);
await uploadBuffer(
	`desktop/${version}/latest.json`,
	Buffer.from(storageJson, "utf8"),
	"application/json; charset=utf-8",
	"private, max-age=31536000"
);

console.log(`API manifest: ${apiPublicOrigin}/api/public/desktop/latest`);
console.log(dryRun ? "Dry run complete." : "Publish complete.");
