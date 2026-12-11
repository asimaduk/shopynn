'use client';

import Breadcrumbs, { BreadcrumbsProps } from '@mui/material/Breadcrumbs';
import { FuseNavItemType } from '@fuse/core/FuseNavigation/types/FuseNavItemType';
import usePathname from '@fuse/hooks/usePathname';

import Typography from '@mui/material/Typography';
import clsx from 'clsx';
import Link from '@fuse/core/Link';
import useNavigation from './theme-layouts/components/navigation/hooks/useNavigation';

type PageBreadcrumbProps = BreadcrumbsProps & {
	className?: string;
	skipHome?: boolean;
	/** Title for the last crumb, e.g. an invoice number instead of the record id in the URL. */
	currentTitle?: string;
	/** Title for a UUID path segment that is not the last crumb, such as a PO number on a child page. */
	recordTitle?: string;
	/** Keep long titles intact. The default clips each crumb to 8rem. */
	disableTruncate?: boolean;
};

const RECORD_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Function to get the navigation item based on URL
function getNavigationItem(url: string, navigationItems: FuseNavItemType[]): FuseNavItemType {
	for (const item of navigationItems) {
		if (item.url === url) {
			return item;
		}

		if (item.children) {
			const childItem = getNavigationItem(url, item.children);

			if (childItem) {
				return childItem;
			}
		}
	}
	return null;
}

function PageBreadcrumb(props: PageBreadcrumbProps) {
	const { className, skipHome = false, currentTitle, recordTitle, disableTruncate = false, ...rest } = props;
	const pathname = usePathname();
	const { navigation } = useNavigation();

	const crumbs = pathname
		.split('/')
		.filter(Boolean)
		.reduce(
			(acc: { title: string; url: string; preserveCase: boolean }[], part, index, array) => {
				const url = `/${array.slice(0, index + 1).join('/')}`;
				const navItem = getNavigationItem(url, navigation);
				const isLast = index === array.length - 1;
				const isRecordId = RECORD_ID_PATTERN.test(part);
				const recordLabel = isLast ? currentTitle || recordTitle : recordTitle;
				const title =
					(isLast && currentTitle) ||
					navItem?.title ||
					(isRecordId ? recordLabel || 'Details' : part);

				acc.push({
					title,
					url,
					preserveCase: Boolean((isLast && currentTitle) || (isRecordId && recordLabel))
				});
				return acc;
			},
			skipHome ? [] : [{ title: 'Home', url: '/', preserveCase: false }]
		);

	return (
		<Breadcrumbs
			classes={{ ol: 'list-none m-0 p-0' }}
			className={clsx('flex w-full', className)}
			aria-label="breadcrumb"
			color="primary"
			{...rest}
		>
			{crumbs.map((item, index) => (
				<Typography
					component={item.url ? Link : 'span'}
					to={item.url}
					key={index}
					className={clsx(
						'block font-medium tracking-tight',
						!item.preserveCase && 'capitalize',
						!disableTruncate && !item.preserveCase && 'max-w-32 truncate'
					)}
					role="button"
				>
					{item.title}
				</Typography>
			))}
		</Breadcrumbs>
	);
}

export default PageBreadcrumb;
