'use client';

import { Suspense } from 'react';
import PlanFeatureGate from '@auth/PlanFeatureGate';
import CorrectStock from './CorrectStock';

export default function CorrectStockPage() {
	return (
		<PlanFeatureGate
			requiredPermissions={['inventory.correct']}
			requiredFeatures={['inventory.correct']}
			featureTitle="Correct stock"
			backHref="/inventory/products"
		>
			<Suspense fallback={null}>
				<CorrectStock />
			</Suspense>
		</PlanFeatureGate>
	);
}
