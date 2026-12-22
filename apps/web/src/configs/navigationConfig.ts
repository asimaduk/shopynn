import i18n from '@i18n';
import { FuseNavItemType } from '@fuse/core/FuseNavigation/types/FuseNavItemType';
import en from './navigation-i18n/en';

i18n.addResourceBundle('en', 'navigation', en);

/**
 * Sidebar navigation – workflow-first for shop owners:
 * Dashboard → Sales → Purchases → Inventory → People → Expenses → Setups → Admin → Shops → Outreach
 */
const navigationConfig: FuseNavItemType[] = [
	{
		id: 'dashboards',
		title: 'Dashboard',
		subtitle: 'Overview & reports',
		type: 'group',
		icon: 'heroicons-outline:home',
		translate: 'DASHBOARD',
		children: [
			{
				id: 'dashboards.project',
				title: 'Overview',
				type: 'item',
				icon: 'heroicons-outline:clipboard-document-check',
				url: '/dashboards/analytics',
				requiredPermissions: ['dashboard.view'],
				requiredFeatures: ['dashboard.view']
			},
			{
				id: 'dashboards.tour',
				title: 'Take a tour',
				type: 'item',
				icon: 'heroicons-outline:academic-cap'
			},
			{
				id: 'dashboards.reports',
				title: 'Reports',
				type: 'item',
				icon: 'heroicons-outline:document-chart-bar',
				url: '/reports',
				requiredPermissions: ['reports.view'],
				requiredFeatures: ['reports.view']
			}
		]
	},
	{
		id: 'trading',
		title: 'Sales',
		subtitle: 'Sales, returns & payments',
		type: 'group',
		icon: 'heroicons-outline:shopping-cart',
		children: [
			{
				id: 'trading.new-sale',
				title: 'New sale',
				type: 'item',
				icon: 'heroicons-outline:plus-circle',
				url: '/trading/newsale',
				requiredPermissions: ['sales.create'],
				requiredFeatures: ['sales.create']
			},
			{
				id: 'trading.quick-vend',
				title: 'Quick Vend',
				type: 'item',
				icon: 'heroicons-outline:bolt',
				url: '/trading/quick-vend',
				requiredPermissions: ['vas.vend'],
				requiredFeatures: ['vas.vend']
			},
			{
				id: 'trading.local-sales',
				title: 'Pending sales',
				type: 'item',
				icon: 'heroicons-outline:clock',
				url: '/trading/pending',
				requiredPermissions: ['sales.pending.view'],
				requiredFeatures: ['sales.pending.view']
			},
			{
				id: 'trading.pos-momo-payments',
				title: 'Pending MoMo',
				type: 'item',
				icon: 'heroicons-outline:device-phone-mobile',
				url: '/trading/pos-momo-payments',
				requiredPermissions: ['sales.create'],
				requiredFeatures: ['sales.create']
			},
			{
				id: 'trading.vas-wallet',
				title: 'VAS float',
				type: 'item',
				icon: 'heroicons-outline:wallet',
				url: '/trading/vas-wallet',
				requiredPermissions: ['vas.wallet.view'],
				requiredFeatures: ['vas.wallet.view']
			},
			{
				id: 'trading.vas-transactions',
				title: 'VAS transactions',
				type: 'item',
				icon: 'heroicons-outline:queue-list',
				url: '/trading/vas-transactions',
				requiredPermissions: ['vas.wallet.view'],
				requiredFeatures: ['vas.wallet.view']
			},
			{
				id: 'trading.sales-list',
				title: 'Sales',
				type: 'item',
				icon: 'heroicons-outline:queue-list',
				url: '/trading/sales',
				// exact so /trading/sales/returns and /outstanding do not also highlight Sales
				exact: true,
				requiredPermissions: ['sales.view'],
				requiredFeatures: ['sales.view']
			},
			{
				id: 'trading.sales-returns',
				title: 'Sales returns',
				type: 'item',
				icon: 'heroicons-outline:arrow-uturn-left',
				url: '/trading/sales/returns',
				requiredPermissions: ['returns.view'],
				requiredFeatures: ['returns.view']
			},
			{
				id: 'trading.customer-balances',
				title: 'Customer balances',
				type: 'item',
				icon: 'heroicons-outline:scale',
				url: '/trading/sales/outstanding',
				requiredPermissions: ['sales.view'],
				requiredFeatures: ['sales.view']
			},
			{
				id: 'trading.pos-sale-payments',
				title: 'Sale MoMo payments',
				type: 'item',
				icon: 'heroicons-outline:banknotes',
				url: '/trading/pos-sale-payments',
				requiredPermissions: ['sales.view'],
				requiredFeatures: ['sales.view']
			},
			{
				id: 'trading.pos-shifts',
				title: 'Till shifts',
				type: 'item',
				icon: 'heroicons-outline:calculator',
				url: '/trading/pos-shifts',
				requiredPermissions: ['pos_shifts.view'],
				requiredFeatures: ['pos_shifts.view']
			}
		]
	},
	{
		id: 'purchases',
		title: 'Purchases',
		subtitle: 'Purchases & online orders',
		type: 'group',
		icon: 'heroicons-outline:arrow-down-tray',
		children: [
			{
				id: 'trading.new-purchase',
				title: 'New purchase',
				type: 'item',
				icon: 'heroicons-outline:arrow-down-tray',
				url: '/trading/newpurchase',
				requiredPermissions: ['purchases.create'],
				requiredFeatures: ['purchases.create']
			},
			{
				id: 'trading.purchases-list',
				title: 'Purchases',
				type: 'item',
				icon: 'heroicons-outline:rectangle-stack',
				url: '/trading/purchases',
				// exact so /trading/purchases/outstanding does not also highlight Purchases
				exact: true,
				requiredPermissions: ['purchases.view'],
				requiredFeatures: ['purchases.view']
			},
			{
				id: 'trading.supplier-balances',
				title: 'Supplier balances',
				type: 'item',
				icon: 'heroicons-outline:scale',
				url: '/trading/purchases/outstanding',
				requiredPermissions: ['purchases.view'],
				requiredFeatures: ['purchases.view']
			},
			{
				id: 'trading.purchase-orders',
				title: 'Purchase orders',
				type: 'item',
				icon: 'heroicons-outline:clipboard-document-list',
				url: '/trading/purchase-orders',
				requiredPermissions: ['purchase_orders.view'],
				requiredFeatures: ['purchase_orders.view']
			},
			// —— Online store ——
			{
				id: 'trading.store-orders',
				title: 'Online orders',
				type: 'item',
				icon: 'heroicons-outline:shopping-bag',
				url: '/trading/store-orders',
				requiredPermissions: ['orders.store.view'],
				requiredFeatures: ['orders.store.view']
			},
			{
				id: 'trading.order-payments',
				title: 'Order payments',
				type: 'item',
				icon: 'heroicons-outline:credit-card',
				url: '/trading/order-payments',
				requiredPermissions: ['payments.view'],
				requiredFeatures: ['payments.view']
			},
			{
				id: 'trading.order-settlements',
				title: 'Order settlements',
				type: 'item',
				icon: 'heroicons-outline:building-library',
				url: '/trading/order-settlements',
				requiredPermissions: ['payments.view'],
				requiredFeatures: ['payments.view']
			}
		]
	},
	{
		id: 'inventory',
		title: 'Inventory',
		subtitle: 'Items, stock & movements',
		type: 'group',
		icon: 'heroicons-outline:cube',
		children: [
			{
				id: 'inventory.products',
				title: 'Items',
				type: 'item',
				icon: 'heroicons-outline:circle-stack',
				url: '/inventory/products',
				requiredPermissions: ['inventory.view'],
				requiredFeatures: ['inventory.view']
			},
			{
				id: 'inventory.categories',
				title: 'Categories',
				type: 'item',
				icon: 'heroicons-outline:numbered-list',
				url: '/inventory/categories',
				requiredPermissions: ['categories.view'],
				requiredFeatures: ['categories.view']
			},
			{
				id: 'inventory.transfers',
				title: 'Transfers',
				type: 'item',
				icon: 'heroicons-outline:arrows-right-left',
				url: '/inventory/transfers',
				requiredPermissions: ['transfers.view'],
				requiredFeatures: ['transfers.view']
			},
			{
				id: 'inventory.correct',
				title: 'Correct stock',
				type: 'item',
				icon: 'heroicons-outline:pencil-square',
				url: '/inventory/correct-stock',
				requiredPermissions: ['inventory.correct'],
				requiredFeatures: ['inventory.correct']
			},
			{
				id: 'inventory.adjust.quantities',
				title: 'Stock adjustments',
				type: 'item',
				icon: 'heroicons-outline:adjustments-vertical',
				url: '/inventory/adjustquantities',
				requiredPermissions: ['adjustments.view'],
				requiredFeatures: ['adjustments.view']
			},
			{
				id: 'inventory.stock-count',
				title: 'Stock count',
				type: 'item',
				icon: 'heroicons-outline:clipboard-document-check',
				url: '/inventory/stock-count',
				requiredPermissions: ['stock_counts.view'],
				requiredFeatures: ['stock_counts.view']
			},
			{
				id: 'inventory.reorder',
				title: 'Reorder',
				type: 'item',
				icon: 'heroicons-outline:exclamation-triangle',
				url: '/inventory/reorder',
				requiredPermissions: ['inventory.reorder.view'],
				requiredFeatures: ['inventory.reorder.view']
			},
			// Negative stock stays reachable at /inventory/negative-stock, but it is hidden
			// while sales, transfers, adjustments, and counts already block new negatives.
			{
				id: 'inventory.expiring',
				title: 'Expiring',
				type: 'item',
				icon: 'heroicons-outline:calendar-days',
				url: '/inventory/expiring',
				requiredPermissions: ['inventory.expiring.view'],
				requiredFeatures: ['inventory.expiring.view']
			},
			{
				id: 'inventory.transactions',
				title: 'Stock movements',
				type: 'item',
				icon: 'heroicons-outline:arrow-path',
				url: '/inventory/transactions',
				requiredPermissions: ['products.transactions.view'],
				requiredFeatures: ['products.transactions.view']
			}
		]
	},
	{
		id: 'people',
		title: 'People',
		subtitle: 'Customers & staff',
		type: 'group',
		icon: 'heroicons-outline:user-group',
		children: [
			{
				id: 'people.customers',
				title: 'Customers',
				type: 'item',
				icon: 'heroicons-outline:users',
				url: '/users/customers',
				requiredPermissions: ['customers.view'],
				requiredFeatures: ['customers.view']
			},
			{
				id: 'people.users',
				title: 'Staff',
				type: 'item',
				icon: 'heroicons-outline:user-circle',
				url: '/users/staff',
				requiredPermissions: ['users.view'],
				requiredFeatures: ['users.view']
			}
		]
	},
	{
		id: 'expenses',
		title: 'Expenses',
		subtitle: 'Shop costs',
		type: 'group',
		icon: 'heroicons-outline:banknotes',
		children: [
			{
				id: 'expenses.list',
				title: 'All expenses',
				type: 'item',
				icon: 'heroicons-outline:banknotes',
				url: '/expenses',
				// exact so /expenses/by-category does not also highlight All expenses
				exact: true,
				requiredPermissions: ['expenses.view'],
				requiredFeatures: ['expenses.view']
			},
			{
				id: 'expenses.by-category',
				title: 'By category',
				type: 'item',
				icon: 'heroicons-outline:chart-pie',
				url: '/expenses/by-category',
				requiredPermissions: ['expenses.view'],
				requiredFeatures: ['expenses.view']
			},
			{
				id: 'expenses.categories',
				title: 'Categories',
				type: 'item',
				icon: 'heroicons-outline:tag',
				url: '/expenses/categories',
				requiredPermissions: ['expenses.view'],
				requiredFeatures: ['expenses.view']
			}
		]
	},
	{
		id: 'setups',
		title: 'Setup',
		subtitle: 'Shop, stores & documents',
		type: 'group',
		icon: 'heroicons-outline:cog-6-tooth',
		children: [
			{
				id: 'setups.goLive',
				title: 'Go-live checklist',
				type: 'item',
				icon: 'heroicons-outline:rocket-launch',
				url: '/setup/go-live',
				// The checklist ends in a first sale, so it is only for users who can sell (not agents).
				requiredPermissions: ['sales.create']
			},
			{
				id: 'setups.locations',
				title: 'Locations',
				type: 'item',
				icon: 'heroicons-outline:map-pin',
				url: '/setups/locations',
				requiredPermissions: ['locations.view'],
				requiredFeatures: ['locations.view']
			},
			{
				id: 'setups.stores',
				title: 'Stores',
				type: 'item',
				icon: 'heroicons-outline:building-storefront',
				url: '/setups/stores',
				requiredPermissions: ['warehouses.view'],
				requiredFeatures: ['stores.multi_access']
			},
			{
				id: 'setups.suppliers',
				title: 'Suppliers',
				type: 'item',
				icon: 'heroicons-outline:rectangle-group',
				url: '/setups/suppliers',
				requiredPermissions: ['suppliers.view'],
				requiredFeatures: ['suppliers.view']
			},
			{
				id: 'setups.invoiceReceipt',
				title: 'Invoice & receipt',
				type: 'item',
				icon: 'heroicons-outline:document-text',
				url: '/apps/settings/receipt-settings',
				requiredPermissions: ['receipt_settings.view', 'settings.view']
			},
			{
				id: 'setups.taxSettings',
				title: 'Tax settings',
				type: 'item',
				icon: 'heroicons-outline:receipt-percent',
				url: '/apps/settings/tax-settings',
				requiredPermissions: ['settings.view', 'receipt_settings.view']
			},
			{
				id: 'setups.dataExport',
				title: 'Export products',
				type: 'item',
				icon: 'heroicons-outline:arrow-down-tray',
				url: '/apps/settings/data-export',
				requiredPermissions: ['data_export.view'],
				requiredFeatures: ['data_export.view'],
				featureFlag: 'dataExportBackup'
			}
		]
	},
	{
		id: 'adminTools',
		title: 'Admin',
		subtitle: 'Roles & alerts',
		type: 'group',
		icon: 'heroicons-outline:wrench-screwdriver',
		children: [
			{
				id: 'adminTools.rolesPermissions',
				title: 'Roles & permissions',
				type: 'item',
				icon: 'heroicons-outline:shield-check',
				url: '/roles-permissions',
				requiredPermissions: ['roles.view', 'users.roles.view', 'users.view'],
				requiredFeatures: ['roles.view', 'users.roles.view', 'users.view']
			},
			{
				id: 'adminTools.notifications',
				title: 'Notifications',
				type: 'item',
				icon: 'heroicons-outline:bell',
				url: '/notifications',
				requiredPermissions: ['notifications.view'],
				requiredFeatures: ['notifications.view']
			}
		]
	},
	{
		id: 'platform',
		title: 'Shops',
		subtitle: 'Shops, plans & fees',
		type: 'group',
		icon: 'heroicons-outline:building-office-2',
		children: [
			{
				id: 'platform.merchants',
				title: 'Agents',
				type: 'item',
				icon: 'heroicons-outline:user-group',
				url: '/merchants',
				requiredPermissions: ['merchants.view', 'merchants.operate'],
				requiredFeatures: ['merchants.operate']
			},
			{
				id: 'platform.tenantsDirectory',
				title: 'Shops',
				type: 'item',
				icon: 'heroicons-outline:building-storefront',
				url: '/tenants-directory',
				exact: true,
				requiredPermissions: ['tenants.directory.view'],
				requiredFeatures: ['tenants.directory.view']
			},
			{
				id: 'platform.inactiveShops',
				title: 'Inactive shops',
				type: 'item',
				icon: 'heroicons-outline:user-minus',
				url: '/tenants-directory/inactive',
				requiredPermissions: ['tenants.directory.view'],
				requiredFeatures: ['tenants.directory.view']
			},
			{
				id: 'platform.withdrawalRequests',
				title: 'Withdrawals',
				type: 'item',
				icon: 'heroicons-outline:banknotes',
				url: '/tenants-directory/withdrawals',
				requiredPermissions: ['tenants.directory.view'],
				requiredFeatures: ['tenants.directory.view']
			},
			// —— Billing & config ——
			{
				id: 'platform.billingCatalog',
				title: 'Plans & pricing',
				type: 'item',
				icon: 'heroicons-outline:currency-dollar',
				url: '/billing-catalog',
				requiredPermissions: ['tenants.directory.view'],
				requiredFeatures: ['tenants.directory.view']
			},
			{
				id: 'platform.platformMomoCharge',
				title: 'Platform MoMo fee',
				type: 'item',
				icon: 'heroicons-outline:calculator',
				url: '/tenants-directory/payment-charge',
				requiredPermissions: ['tenants.directory.view'],
				requiredFeatures: ['tenants.directory.view']
			},
			{
				id: 'platform.vasAccess',
				title: 'Quick Vend',
				type: 'item',
				icon: 'heroicons-outline:bolt',
				url: '/tenants-directory/vas-access',
				requiredPermissions: ['tenants.directory.view'],
				requiredFeatures: ['tenants.directory.view']
			},
			{
				id: 'platform.vasOps',
				title: 'VAS ops',
				type: 'item',
				icon: 'heroicons-outline:banknotes',
				url: '/tenants-directory/vas-ops',
				requiredPermissions: ['tenants.directory.view', 'vas.wallet.credit'],
				requiredFeatures: ['tenants.directory.view']
			},
			{
				id: 'platform.signupNotifyEmails',
				title: 'Signup alerts',
				type: 'item',
				icon: 'heroicons-outline:bell-alert',
				url: '/tenants-directory/signup-notifications',
				requiredPermissions: ['tenants.directory.view'],
				requiredFeatures: ['tenants.directory.view']
			},
			{
				id: 'platform.mobileAppVersions',
				title: 'App versions',
				type: 'item',
				icon: 'heroicons-outline:device-phone-mobile',
				url: '/tenants-directory/mobile-app-versions',
				requiredPermissions: ['tenants.directory.view'],
				requiredFeatures: ['tenants.directory.view']
			}
		]
	},
	{
		id: 'outreach',
		title: 'Outreach',
		subtitle: 'Articles, newsletters & inbox',
		type: 'group',
		icon: 'heroicons-outline:megaphone',
		children: [
			{
				id: 'platform.articles',
				title: 'Articles',
				type: 'item',
				icon: 'heroicons-outline:document-text',
				url: '/marketing/articles',
				requiredPermissions: ['tenants.directory.view'],
				requiredFeatures: ['tenants.directory.view']
			},
			{
				id: 'platform.announcements',
				title: 'Announcements',
				type: 'item',
				icon: 'heroicons-outline:speaker-wave',
				url: '/marketing/announcements',
				requiredPermissions: ['tenants.directory.view'],
				requiredFeatures: ['tenants.directory.view']
			},
			{
				id: 'platform.broadcast',
				title: 'Broadcast',
				type: 'item',
				icon: 'heroicons-outline:megaphone',
				url: '/marketing/broadcast',
				requiredPermissions: ['tenants.directory.view', 'broadcasts.send'],
				requiredFeatures: ['tenants.directory.view', 'broadcasts.send']
			},
			{
				id: 'platform.newsletters',
				title: 'Newsletters',
				type: 'item',
				icon: 'heroicons-outline:newspaper',
				url: '/marketing/newsletters',
				requiredPermissions: ['newsletter.campaigns.view'],
				requiredFeatures: ['newsletter.campaigns.view']
			},
			{
				id: 'platform.newsletterSubscribers',
				title: 'Subscribers',
				type: 'item',
				icon: 'heroicons-outline:envelope',
				url: '/marketing/newsletter-subscribers',
				requiredPermissions: ['newsletter.subscribers.view'],
				requiredFeatures: ['newsletter.subscribers.view']
			},
			{
				id: 'platform.contactRequests',
				title: 'Contact requests',
				type: 'item',
				icon: 'heroicons-outline:chat-bubble-left-right',
				url: '/marketing/contact-requests',
				requiredPermissions: ['contact_requests.view'],
				requiredFeatures: ['contact_requests.view']
			},
			{
				id: 'platform.siteChats',
				title: 'Live chat',
				type: 'item',
				icon: 'heroicons-outline:chat-bubble-oval-left-ellipsis',
				url: '/marketing/site-chats',
				requiredPermissions: ['site_chat.sessions.view'],
				requiredFeatures: ['site_chat.sessions.view']
			}
		]
	}
];

export default navigationConfig;
