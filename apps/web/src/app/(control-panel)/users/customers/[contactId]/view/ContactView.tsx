'use client';

import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import NavLinkAdapter from '@fuse/core/NavLinkAdapter';
import { useParams } from 'next/navigation';
import FuseLoading from '@fuse/core/FuseLoading';
import Avatar from '@mui/material/Avatar';
import Typography from '@mui/material/Typography';
import Divider from '@mui/material/Divider';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import Box from '@mui/system/Box';
// import { format } from 'date-fns/format';
import _ from 'lodash';
import { showMessage } from '@fuse/core/FuseMessage/fuseMessageSlice';
import { useAppDispatch } from 'src/store/hooks';
import useNavigate from '@fuse/hooks/useNavigate';
import { useGetContactsItemQuery, useGetContactsCountriesQuery, useGetContactsTagsQuery } from '../../ContactsApi';
import { displayEmail, formatPhone } from '@/utils/formatContact';

/**
 * The contact view.
 */
function ContactView() {
	const { data: countries } = useGetContactsCountriesQuery();
	// const { data: tags } = useGetContactsTagsQuery();
	const routeParams = useParams<{ contactId: string }>();
	const { contactId } = routeParams;
	const {
		data: contact,
		isLoading,
		isError
	} = useGetContactsItemQuery(contactId, {
		skip: !contactId
	});
	const dispatch = useAppDispatch();
	const navigate = useNavigate();

	function getCountryByIso(iso: string) {
		return countries?.find((country) => country.iso === iso);
	}

	if (isLoading) {
		return <FuseLoading className="min-h-screen" />;
	}

	if (isError) {
		setTimeout(() => {
			navigate('/users/customers');
			dispatch(showMessage({ message: 'NOT FOUND' }));
		}, 0);

		return null;
	}

	if (!contact) {
		return null;
	}

	return (
		<>
			<Box
				className="relative w-full h-40 sm:h-48 px-8 sm:px-12"
				sx={{
					backgroundColor: 'background.default'
				}}
			>
				{contact.background && (
					<img
						className="absolute inset-0 object-cover w-full h-full"
						src={contact.background}
						alt="user background"
					/>
				)}
			</Box>
			<div className="relative flex flex-col flex-auto items-center p-6 pt-0 sm:p-12 sm:pt-0">
				<div className="w-full max-w-5xl">
					<div className="flex flex-auto items-end -mt-16">
						<Avatar
							sx={{
								borderWidth: 4,
								borderStyle: 'solid',
								borderColor: 'background.paper',
								backgroundColor: 'background.default',
								color: 'text.secondary'
							}}
							className="w-32 h-32 text-16 font-bold"
							src={contact.avatar}
							alt={contact.name}
						>
							{contact?.name?.charAt(0)}
						</Avatar>
						<div className="flex items-center ml-auto mb-1 gap-2">
							{contact.source === 'account' && contact.user_id ? (
								<Button
									variant="outlined"
									color="secondary"
									component={NavLinkAdapter}
									to={`/users/staff/${contact.user_id}/view`}
								>
									<FuseSvgIcon size={20}>heroicons-outline:user</FuseSvgIcon>
									<span className="mx-2">View user</span>
								</Button>
							) : null}
							{contact.source !== 'account' ? (
								<Button
									variant="contained"
									color="secondary"
									component={NavLinkAdapter}
									to={`/users/customers/${contactId}/edit`}
								>
									<FuseSvgIcon size={20}>heroicons-outline:pencil-square</FuseSvgIcon>
									<span className="mx-2">Edit</span>
								</Button>
							) : null}
						</div>
					</div>

					<div className="mt-3 flex flex-wrap items-center gap-2">
						<Typography className="text-4xl font-bold truncate">{contact.name}</Typography>
						{contact.source === 'account' ? (
							<Chip label="App account" color="primary" variant="outlined" />
						) : contact.source === 'pos' ? (
							<Chip
								label="In-store"
								variant="outlined"
								sx={{ color: 'text.secondary', borderColor: 'divider', bgcolor: 'action.hover' }}
							/>
						) : null}
						{contact.source !== 'account' && Number(contact.loyalty_points) > 0 ? (
							<Chip
								label={`${Number(contact.loyalty_points)} loyalty pts`}
								color="success"
								variant="outlined"
							/>
						) : null}
						{contact.source !== 'account' && Number(contact.store_credit_balance) > 0 ? (
							<Chip
								label={`Credit GHS ${Number(contact.store_credit_balance).toFixed(2)}`}
								variant="outlined"
							/>
						) : null}
					</div>

					{/* <div className="flex flex-wrap items-center mt-2">
						{contact?.tags?.map((id) => (
							<Chip
								key={id}
								label={_.find(tags, { id })?.title}
								className="mr-3 mb-3"
								size="small"
							/>
						))}
					</div> */}

					<Divider className="mt-4 mb-6" />

					{/* Transaction & payment history links */}
					{contact.source !== 'account' ? (
						<Box className="flex flex-wrap gap-2 mb-6">
							<Button
								component={NavLinkAdapter}
								to={`/users/customers/${contactId}/transactions`}
								variant="outlined"
								size="small"
								startIcon={<FuseSvgIcon size={18}>heroicons-outline:arrow-path</FuseSvgIcon>}
							>
								Transaction history
							</Button>
							<Button
								component={NavLinkAdapter}
								to={`/users/customers/${contactId}/payments`}
								variant="outlined"
								size="small"
								startIcon={<FuseSvgIcon size={18}>heroicons-outline:banknotes</FuseSvgIcon>}
							>
								Payment history
							</Button>
						</Box>
					) : (
						<Typography variant="body2" color="text.secondary" className="mb-6">
							POS sales and payment history apply to POS/admin customers only. App customers use online orders on their account.
						</Typography>
					)}

					<div className="flex flex-col space-y-8">
						{contact.phone && (
							<div className="flex items-center">
								<FuseSvgIcon>heroicons-outline:phone</FuseSvgIcon>
								<div className="ml-6 leading-6">{formatPhone(contact.phone)}</div>
							</div>
						)}

						{displayEmail(contact.email) && (
							<div className="flex items-center">
								<FuseSvgIcon>heroicons-outline:envelope</FuseSvgIcon>
								<div className="ml-6 leading-6">{displayEmail(contact.email)}</div>
							</div>
						)}

						{contact?.emails?.length && contact.emails.some((item) => item.email?.length > 0) && (
							<div className="flex">
								<FuseSvgIcon>heroicons-outline:envelope</FuseSvgIcon>
								<div className="min-w-0 ml-6 space-y-1">
									{contact.emails.map(
										(item) =>
											item.email !== '' && (
												<div
													className="flex items-center leading-6"
													key={item.email}
												>
													<a
														className="hover:underline text-primary-500"
														href={`mailto: ${item.email}`}
														target="_blank"
														rel="noreferrer"
													>
														{item.email}
													</a>
													{item.label && (
														<Typography
															className="text-md truncate"
															color="text.secondary"
														>
															<span className="mx-2">&bull;</span>
															<span className="font-medium">{item.label}</span>
														</Typography>
													)}
												</div>
											)
									)}
								</div>
							</div>
						)}

						{contact?.phoneNumbers &&
							contact?.phoneNumbers?.length &&
							contact.phoneNumbers.some((item) => item.phoneNumber?.length > 0) && (
								<div className="flex">
									<FuseSvgIcon>heroicons-outline:phone</FuseSvgIcon>
									<div className="min-w-0 ml-6 space-y-1">
										{contact.phoneNumbers.map(
											(item, index) =>
												item.phoneNumber !== '' && (
													<div
														className="flex items-center leading-6"
														key={index}
													>
														<Box
															className="hidden sm:flex w-6 h-4 overflow-hidden"
															sx={{
																background:
																	"url('/assets/images/apps/contacts/flags.png') no-repeat 0 0",
																backgroundSize: '24px 3876px',
																backgroundPosition: getCountryByIso(item.country)
																	?.flagImagePos
															}}
														/>

														<div className="sm:ml-3 font-mono">
															{getCountryByIso(item.country)?.code}
														</div>

														<div className="ml-2.5 font-mono">{item.phoneNumber}</div>

														{item.label && (
															<Typography
																className="text-md truncate"
																color="text.secondary"
															>
																<span className="mx-2">&bull;</span>
																<span className="font-medium">{item.label}</span>
															</Typography>
														)}
													</div>
												)
										)}
									</div>
								</div>
							)}

						{contact.address && (
							<div className="flex items-center">
								<FuseSvgIcon>heroicons-outline:map-pin</FuseSvgIcon>
								<div className="ml-6 leading-6">{contact.address}</div>
							</div>
						)}

						{/* {contact.birthday && (
							<div className="flex items-center">
								<FuseSvgIcon>heroicons-outline:cake</FuseSvgIcon>
								<div className="ml-6 leading-6">{format(new Date(contact.birthday), 'MMMM d, y')}</div>
							</div>
						)} */}

						{contact.notes && (
							<div className="flex">
								<FuseSvgIcon>heroicons-outline:bars-3-bottom-left</FuseSvgIcon>
								<div className="max-w-none ml-6 prose dark:prose-invert whitespace-pre-wrap">
									{contact.notes}
								</div>
							</div>
						)}
					</div>
				</div>
			</div>
		</>
	);
}

export default ContactView;
