import Avatar from '@mui/material/Avatar';
import Chip from '@mui/material/Chip';
import Typography from '@mui/material/Typography';
import ListItemAvatar from '@mui/material/ListItemAvatar';
import Divider from '@mui/material/Divider';
import NavLinkAdapter from '@fuse/core/NavLinkAdapter';
import ListItemButton from '@mui/material/ListItemButton';
import { Contact } from '../ContactsApi';
import { displayEmail, formatPhone } from '@/utils/formatContact';

type ContactListItemPropsType = {
	contact: Contact;
};

function customerTypeMeta(source?: Contact['source']) {
	if (source === 'account') {
		return {
			label: 'App account',
			color: 'primary' as const,
			sx: undefined as Record<string, unknown> | undefined
		};
	}
	if (source === 'pos') {
		return {
			label: 'In-store',
			color: 'default' as const,
			sx: {
				color: 'text.secondary',
				borderColor: 'divider',
				bgcolor: 'action.hover'
			}
		};
	}
	return null;
}

/**
 * The contact list item.
 */
function ContactListItem(props: ContactListItemPropsType) {
	const { contact } = props;
	const typeMeta = customerTypeMeta(contact.source);
	const phone = formatPhone(contact.phone);
	const detail = contact.address || displayEmail(contact.email);
	const secondary = [phone || null, detail || null].filter(Boolean).join(' · ') || '—';

	return (
		<>
			<ListItemButton
				className="px-8 py-3.5 gap-3"
				sx={{ bgcolor: 'background.paper' }}
				component={NavLinkAdapter}
				prefetch={false}
				to={`/users/customers/${contact.id}`}
			>
				<ListItemAvatar sx={{ minWidth: 48, mr: 0 }}>
					<Avatar
						alt={contact.name}
						src={contact.avatar}
					/>
				</ListItemAvatar>

				<div className="flex min-w-0 flex-1 items-center gap-3">
					<div className="min-w-0 flex-1">
						<Typography className="font-medium leading-5 truncate">{contact.name}</Typography>
						<Typography
							className="mt-0.5 truncate"
							component="div"
							variant="body2"
							color="text.secondary"
						>
							{secondary}
						</Typography>
					</div>

					{typeMeta ? (
						<Chip
							label={typeMeta.label}
							color={typeMeta.color}
							size="small"
							variant="outlined"
							className="shrink-0"
							sx={{ height: 24, fontWeight: 600, ...typeMeta.sx }}
						/>
					) : null}
				</div>
			</ListItemButton>
			<Divider />
		</>
	);
}

export default ContactListItem;
