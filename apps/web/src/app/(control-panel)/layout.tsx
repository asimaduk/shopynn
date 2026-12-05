import PermissionGate from '@auth/PermissionGate';
import { TourProvider } from 'src/features/tour';
import SubscriptionAwareShell from './SubscriptionAwareShell';

function Layout({ children }) {
	return (
		<PermissionGate
			requiredPermissions={[
				'dashboard.view',
				'sales.create',
				'sales.view',
				'purchases.create',
				'purchases.view',
				'inventory.view',
				'categories.view',
				'products.transactions.view',
				'transfers.view',
				'adjustments.view',
				'stock_counts.view',
				'expenses.view',
				'customers.view',
				'users.view',
				'suppliers.view',
				'locations.view',
				'warehouses.view',
				'reports.view',
				'notifications.view',
				'subscription.view',
				'roles.view',
				'settings.view',
				'merchants.operate',
				'merchants.view',
				'tenants.directory.view',
				'newsletter.subscribers.view',
				'newsletter.campaigns.view',
				'newsletter.campaigns.send',
				'broadcasts.send',
				'contact_requests.view',
				'contact_requests.respond',
				'site_chat.sessions.view',
				'site_chat.sessions.respond'
			]}
			fallback={<></>}
		>
			<TourProvider>
				<SubscriptionAwareShell>{children}</SubscriptionAwareShell>
			</TourProvider>
		</PermissionGate>
	);
}

export default Layout;
