import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import { motion } from 'motion/react';
import { useFormContext } from 'react-hook-form';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import _ from 'lodash';
import { v4 as uuidv4 } from 'uuid';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import Link from '@fuse/core/Link';
import useNavigate from '@fuse/hooks/useNavigate';
import {
	type EcommerceProduct,
	useCreateECommerceProductMutation,
	useUpdateECommerceProductMutation,
	useUploadProductImagesMutation,
	useUpdateProductImagesMutation
} from '../../../ECommerceApi';
import toast from 'react-hot-toast';
import { URLS } from '@/configs/settingsConfig';
import ProductBulkImportDialog from './ProductBulkImportDialog';
import useUser from '@auth/useUser';
import { canManageCustomerSignupCodes } from '@auth/permissions';
import { useGetWarehousesQuery } from '../../../../setups/stores/WarehouseApi';
import { createProductSlug } from '@/utils/productSlug';

const MARKETING_SITE_URL = (
	process.env.NEXT_PUBLIC_MARKETING_SITE_URL || 'https://shopynn.app'
).replace(/\/$/, '');

function storefrontProductUrl(referenceCode: string, productSlugOrId: string) {
	const code = String(referenceCode || '')
		.trim()
		.toLowerCase();
	const key = String(productSlugOrId || '').trim();
	if (!code || !key) return '';
	return `${MARKETING_SITE_URL}/s/${encodeURIComponent(code)}/p/${encodeURIComponent(key)}`;
}

function initialsFromProductName(name: string): string {
	const parts = name.trim().split(/\s+/).filter(Boolean);
	if (parts.length >= 2) {
		return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
	}
	if (parts.length === 1 && parts[0].length >= 2) return parts[0].slice(0, 2).toUpperCase();
	if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
	return '?';
}

type ProductHeaderProps = {
	product?: EcommerceProduct | null;
};

type ProductFormFooterProps = {
	updateProcessing: (val: boolean) => void;
	product?: EcommerceProduct | null;
};

function ProductHeader({ product }: ProductHeaderProps) {
	const routeParams = useParams<{ slug: string }>();
	const { slug } = routeParams;
	const isNew = slug === 'new';

	const methods = useFormContext();
	const { watch } = methods;

	const [bulkImportOpen, setBulkImportOpen] = useState(false);
	const [shareStoreOpen, setShareStoreOpen] = useState(false);
	const { data: authUser } = useUser();
	const canShareOrderLink = canManageCustomerSignupCodes(authUser);
	const { data: warehouses = [] } = useGetWarehousesQuery(null, {
		skip: !canShareOrderLink || isNew
	});

	const { name } = watch() as EcommerceProduct;
	const title = (name != null ? String(name) : '').trim();
	const displayTitle = title || (isNew ? 'New product' : 'Product');

	const thumbSrc =
		product?.thumbnail &&
		`${URLS.serverUrl}/images?id=${product.thumbnail}&refresh=${Date.now()}`;

	const warehousesWithCode = (warehouses || []).filter((w) => String(w.reference_code || '').trim());

	const openShareForCode = (code: string) => {
		const key = String(product?.slug || '').trim();
		if (!key) {
			toast.error('Save the product with a URL slug before sharing a link.');
			return;
		}
		const url = storefrontProductUrl(code, key);
		const text = `Order ${title || 'this product'} on Shopynn:\n${url}`;
		window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
		setShareStoreOpen(false);
	};

	const shareWhatsAppProductLink = () => {
		const key = String(product?.slug || '').trim();
		if (!key) {
			toast.error('Save the product with a URL slug before sharing a link.');
			return;
		}
		if (!warehousesWithCode.length) {
			toast.error('Set a customer signup code on your store before sharing.');
			return;
		}
		if (warehousesWithCode.length === 1) {
			openShareForCode(String(warehousesWithCode[0].reference_code).trim());
			return;
		}
		setShareStoreOpen(true);
	};

	return (
		<Box
			className="relative px-5 py-7 sm:px-8 sm:py-8"
			sx={{
				background: (theme) =>
					`linear-gradient(135deg, ${alpha(theme.palette.primary.main, 0.1)} 0%, ${alpha(theme.palette.secondary.main, 0.06)} 100%)`
			}}
		>
			<Stack
				direction={{ xs: 'column', sm: 'row' }}
				spacing={3}
				alignItems={{ xs: 'flex-start', sm: 'center' }}
				justifyContent="space-between"
			>
				<motion.div
					className="flex flex-row items-center gap-3 min-w-0"
					initial={{ opacity: 0, x: -12 }}
					animate={{ opacity: 1, x: 0, transition: { duration: 0.35, ease: [0.16, 1, 0.3, 1] } }}
				>
					<Avatar
						variant="rounded"
						src={thumbSrc || undefined}
						alt={displayTitle}
						sx={{
							width: 64,
							height: 64,
							fontSize: '1.35rem',
							fontWeight: 800,
							bgcolor: 'primary.main',
							color: 'primary.contrastText',
							boxShadow: (theme) => `0 8px 24px ${alpha(theme.palette.primary.main, 0.35)}`
						}}
					>
						{initialsFromProductName(displayTitle)}
					</Avatar>
					<Box className="min-w-0">
						<Typography className="text-xl sm:text-2xl font-extrabold tracking-tight truncate" component="h1">
							{displayTitle}
						</Typography>
						<Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
							{isNew ? 'Create a catalog item' : 'Edit product · SKU & pricing in tabs'}
						</Typography>
					</Box>
				</motion.div>

				<motion.div
					className="flex flex-wrap items-center gap-2 w-full sm:w-auto"
					initial={{ opacity: 0, x: 12 }}
					animate={{ opacity: 1, x: 0, transition: { duration: 0.35, ease: [0.16, 1, 0.3, 1] } }}
				>
					<Button
						variant="outlined"
						component={Link}
						to="/inventory/products"
						size="medium"
						sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
						startIcon={<FuseSvgIcon size={18}>heroicons-outline:arrow-left</FuseSvgIcon>}
					>
						Products
					</Button>
					{!isNew && canShareOrderLink ? (
						<Button
							variant="outlined"
							color="success"
							size="medium"
							onClick={shareWhatsAppProductLink}
							sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
							startIcon={<FuseSvgIcon size={18}>heroicons-outline:share</FuseSvgIcon>}
						>
							Share order link
						</Button>
					) : null}
					{isNew && (
						<Button
							variant="outlined"
							color="secondary"
							size="medium"
							startIcon={<FuseSvgIcon size={18}>heroicons-outline:arrow-up-tray</FuseSvgIcon>}
							onClick={() => setBulkImportOpen(true)}
							sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
						>
							Import
						</Button>
					)}
				</motion.div>
			</Stack>
			<ProductBulkImportDialog open={bulkImportOpen} onClose={() => setBulkImportOpen(false)} />
			<Dialog open={shareStoreOpen} onClose={() => setShareStoreOpen(false)} maxWidth="xs" fullWidth>
				<DialogTitle>Share from which store?</DialogTitle>
				<DialogContent dividers>
					<Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
						Choose the store signup code for this product order link.
					</Typography>
					<List disablePadding>
						{warehousesWithCode.map((w) => (
							<ListItemButton
								key={String(w.id)}
								onClick={() => openShareForCode(String(w.reference_code).trim())}
							>
								<ListItemText
									primary={w.name || 'Store'}
									secondary={String(w.reference_code || '').toLowerCase()}
								/>
							</ListItemButton>
						))}
					</List>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setShareStoreOpen(false)}>Cancel</Button>
				</DialogActions>
			</Dialog>
		</Box>
	);
}

/** Primary create/update CTA — place at bottom-right of the product form. */
export function ProductFormFooter({ updateProcessing, product }: ProductFormFooterProps) {
	const routeParams = useParams<{ slug: string }>();
	const { slug } = routeParams;
	const isNew = slug === 'new';
	const { data: authUser } = useUser();

	const [createProduct] = useCreateECommerceProductMutation();
	const [uploadImages] = useUploadProductImagesMutation();
	const [saveProduct] = useUpdateECommerceProductMutation();
	const [updateProductImages] = useUpdateProductImagesMutation();

	const methods = useFormContext();
	const { formState, getValues } = methods;
	const { isValid, dirtyFields } = formState;
	const navigate = useNavigate();

	function base64toBlob(base64Data: string, contentType = '', sliceSize = 512) {
		const byteCharacters = atob(base64Data);
		const byteArrays = [];
		for (let offset = 0; offset < byteCharacters.length; offset += sliceSize) {
			const slice = byteCharacters.slice(offset, offset + sliceSize);
			const byteNumbers = new Array(slice.length);
			for (let i = 0; i < slice.length; i++) {
				byteNumbers[i] = slice.charCodeAt(i);
			}
			const byteArray = new Uint8Array(byteNumbers);
			byteArrays.push(byteArray);
		}
		return new Blob(byteArrays, { type: contentType });
	}

	function handleUploadProductImages(formData: FormData, id: string, type: string) {
		uploadImages(formData)
			.then((resp) => {
				const ids: string[] | undefined = resp.data?.ids;
				if (!ids) {
					updateProcessing(false);
					toast.success('Product uploaded successfully.');
					navigate(`/inventory/products`);
				} else {
					if (type === 'update') {
						const slots = [
							product?.thumbnail || '',
							product?.picture1 || '',
							product?.picture2 || '',
							product?.picture3 || '',
							product?.picture4 || ''
						];

						let nextUploadIdx = 0;
						for (let i = 0; i < slots.length && nextUploadIdx < ids.length; i += 1) {
							if (!slots[i]) {
								slots[i] = ids[nextUploadIdx] || '';
								nextUploadIdx += 1;
							}
						}

						return updateProductImages({
							id,
							thumbnail: slots[0],
							picture1: slots[1],
							picture2: slots[2],
							picture3: slots[3],
							picture4: slots[4]
						});
					}
					return updateProductImages({
						id,
						thumbnail: ids[0] || '',
						picture1: ids[1] || '',
						picture2: ids[2] || '',
						picture3: ids[3] || '',
						picture4: ids[4] || ''
					});
				}
			})
			.then(() => {
				updateProcessing(false);
				toast.success('Product uploaded with all images successfully.');
				navigate(`/inventory/products`);
			})
			.catch((err: Error) => {
				updateProcessing(false);
				toast.error(`An error occurred. Please refresh and try again. Message: ${err.message}`);
			});
	}

	function handleSaveProduct() {
		updateProcessing(true);
		const payload = getValues() as EcommerceProduct;
		if (payload._tags) {
			payload.tags = payload._tags?.split(',').map((t) => t.trim());
		}

		let imgs: { url: string }[] = [];
		if (payload && payload.images) {
			imgs = payload.images.filter((img) => typeof img === 'object') as { url: string }[];
			delete payload.images;
		}

		payload.slug = createProductSlug(payload.slug || payload.name);
		if (!payload.slug) {
			toast.error('URL slug is required.');
			updateProcessing(false);
			return;
		}

		saveProduct(payload)
			.then((res) => {
				const data = res.data as { id?: string } | undefined;
				if (data?.id) {
					const formData = new FormData();
					const productId = data.id;

					const localImgs = imgs.filter((img) => typeof img === 'object' && img.url);

					localImgs.forEach((img, i) => {
						const base64Image = img.url;
						const contentType = base64Image.substring(5, base64Image.indexOf(';'));
						const base64Data = base64Image.substring(base64Image.indexOf(',') + 1);
						const blob = base64toBlob(base64Data, contentType);
						formData.append(uuidv4(), blob);
						if (i === localImgs.length - 1) {
							handleUploadProductImages(formData, productId, 'update');
						}
					});

					toast.success('Product updated successfully.');
					navigate(`/inventory/products`);
				} else {
					toast.error('Attempt failed. Please try again.');
				}
			})
			.catch((err: Error) => {
				toast.error(`Product update failed. Message: ${err.message}`);
			})
			.finally(() => updateProcessing(false));
	}

	function handleCreateProduct() {
		const newProduct = getValues() as EcommerceProduct & {
			opening_quantity?: number | string;
			warehouse_quantities?: { warehouse_id: string; quantity: number | string }[];
		};
		let imgs: { url: string }[] = [];
		if (newProduct && newProduct.images) {
			imgs = newProduct.images as { url: string }[];
			delete newProduct.images;
		}
		if (newProduct._tags) {
			newProduct.tags = newProduct._tags?.split(',').map((t) => t.trim());
		}
		newProduct.slug = createProductSlug(newProduct.slug || newProduct.name);
		if (!newProduct.slug) {
			toast.error('URL slug is required.');
			return;
		}

		const qtyRows = (Array.isArray(newProduct.warehouse_quantities) ? newProduct.warehouse_quantities : [])
			.filter((row) => row?.warehouse_id)
			.map((row) => {
				const qty = Number(row.quantity);
				return {
					warehouse_id: String(row.warehouse_id),
					quantity: Number.isFinite(qty) ? Math.max(0, qty) : 0
				};
			});
		const withStock = qtyRows.filter((row) => row.quantity > 0);
		const homeWarehouseId = String(authUser?.warehouse?.id || '').trim();
		newProduct.warehouse_quantities =
			withStock.length > 0
				? withStock
				: homeWarehouseId
					? [{ warehouse_id: homeWarehouseId, quantity: 0 }]
					: [];
		newProduct.opening_quantity = qtyRows.reduce((sum, row) => sum + row.quantity, 0);

		updateProcessing(true);

		createProduct(newProduct as EcommerceProduct)
			.unwrap()
			.then((data: { id: string }) => {
				if (imgs.length === 0) {
					toast.success('Product uploaded successfully.');
					navigate(`/inventory/products`);
					updateProcessing(false);
				} else {
					const formData = new FormData();
					imgs.forEach((img, i) => {
						const base64Image = img.url;
						const contentType = base64Image.substring(5, base64Image.indexOf(';'));
						const base64Data = base64Image.substring(base64Image.indexOf(',') + 1);
						const blob = base64toBlob(base64Data, contentType);
						formData.append(uuidv4(), blob);
						if (i === imgs.length - 1) {
							handleUploadProductImages(formData, data.id, 'new');
						}
					});
				}
			})
			.catch((err: { data?: { error?: string }; message?: string }) => {
				updateProcessing(false);
				if (err?.data?.error?.includes('sku_unique')) {
					toast.error(`Product code is not unique: ${newProduct.sku}`);
				} else {
					toast.error(`An error occurred. Please try again. ${err.message}`);
				}
			});
	}

	return (
		<Box
			className="flex justify-end px-4 py-4 sm:px-8"
			sx={{
				borderTop: '1px solid',
				borderColor: 'divider',
				bgcolor: (theme) => alpha(theme.palette.background.default, theme.palette.mode === 'dark' ? 0.45 : 0.75),
				position: 'sticky',
				bottom: 0,
				zIndex: 2
			}}
		>
			{isNew ? (
				<Button
					variant="contained"
					color="secondary"
					size="large"
					disabled={_.isEmpty(dirtyFields) || !isValid}
					onClick={handleCreateProduct}
					sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, minWidth: 160 }}
					startIcon={<FuseSvgIcon size={18}>heroicons-outline:plus</FuseSvgIcon>}
				>
					Create product
				</Button>
			) : (
				<Button
					variant="contained"
					color="secondary"
					size="large"
					disabled={_.isEmpty(dirtyFields) || !isValid}
					onClick={handleSaveProduct}
					sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, minWidth: 160 }}
					startIcon={<FuseSvgIcon size={18}>heroicons-outline:check</FuseSvgIcon>}
				>
					Save changes
				</Button>
			)}
		</Box>
	);
}

export default ProductHeader;
