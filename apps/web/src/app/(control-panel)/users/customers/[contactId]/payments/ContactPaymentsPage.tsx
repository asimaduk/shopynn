'use client';

import { useMemo, useState } from 'react';
import GlobalStyles from '@mui/material/GlobalStyles';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import NavLinkAdapter from '@fuse/core/NavLinkAdapter';
import FuseLoading from '@fuse/core/FuseLoading';
import DateRangeDialog from '@fuse/core/FuseDateSelection';
import { useParams } from 'next/navigation';
import { useGetContactPaymentsQuery, useGetContactsItemQuery } from '../../ContactsApi';
import ContactPaymentsHeader from './ContactPaymentsHeader';
import ContactPaymentsTable from './ContactPaymentsTable';

type DateRange = { startDate: string; endDate: string } | null;

export default function ContactPaymentsPage() {
	const { contactId } = useParams<{ contactId: string }>();
	const { data: contact, isLoading, isError } = useGetContactsItemQuery(contactId ?? '', {
		skip: !contactId
	});

	const [dateRange, setDateRange] = useState<DateRange>(null);
	const [dateDialogOpen, setDateDialogOpen] = useState(false);

	const {
		data: payments = [],
		isLoading: paymentsLoading,
		isFetching,
		isError: paymentsError
	} = useGetContactPaymentsQuery(
		{
			contactId: contactId ?? '',
			startDate: dateRange?.startDate,
			endDate: dateRange?.endDate
		},
		{ skip: !contactId }
	);

	const totalAmount = useMemo(
		() => payments.reduce((sum, row) => sum + (Number(row.amount) || 0), 0),
		[payments]
	);

	if (isLoading) return <FuseLoading />;
	if (isError || !contact) {
		return (
			<Box className="p-6 text-center">
				<Typography color="text.secondary">Contact not found.</Typography>
				<Button component={NavLinkAdapter} to="/users/customers" sx={{ mt: 2 }}>
					Back to customers
				</Button>
			</Box>
		);
	}

	const busy = paymentsLoading || isFetching;

	return (
		<>
			<GlobalStyles
				styles={() => ({
					'#root': {
						maxHeight: '100vh'
					}
				})}
			/>
			<div className="w-full h-full flex flex-col px-4">
				<ContactPaymentsHeader
					contactId={contactId ?? ''}
					contactName={contact.name ?? 'Customer'}
					paymentCount={payments.length}
					totalAmount={totalAmount}
					isLoading={busy}
					dateRange={dateRange}
					onOpenDateFilter={() => setDateDialogOpen(true)}
					onClearDateFilter={() => setDateRange(null)}
				/>
				<ContactPaymentsTable data={payments} isLoading={busy} isError={paymentsError} />
			</div>
			<DateRangeDialog
				open={dateDialogOpen}
				handleClose={(dates: DateRange) => {
					if (dates) setDateRange(dates);
					setDateDialogOpen(false);
				}}
			/>
		</>
	);
}
