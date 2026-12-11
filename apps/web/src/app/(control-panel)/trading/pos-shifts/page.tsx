'use client';

import PlanFeatureGate from '@auth/PlanFeatureGate';
import TillShiftsPage from './TillShiftsPage';

export default function TradingPosShiftsPage() {
	return (
		<PlanFeatureGate
			requiredPermissions={['pos_shifts.view']}
			requiredFeatures={['pos_shifts.view']}
			featureTitle="Till shifts"
			backHref="/trading/newsale"
		>
			<TillShiftsPage />
		</PlanFeatureGate>
	);
}
