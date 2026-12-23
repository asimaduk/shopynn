import { redirect } from 'next/navigation';

export default function CompanyProfileRoute() {
	redirect('/apps/profile?section=company');
}
