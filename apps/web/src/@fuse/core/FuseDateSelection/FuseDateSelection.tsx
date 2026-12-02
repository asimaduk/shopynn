'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import { DateCalendar } from '@mui/x-date-pickers/DateCalendar';
import { PickersDay, PickersDayProps } from '@mui/x-date-pickers/PickersDay';
import dayjs, { Dayjs } from 'dayjs';

type Range = { start: Dayjs | null; end: Dayjs | null };

const emptyRange: Range = { start: null, end: null };

const RangeContext = createContext<Range>(emptyRange);

const shortcuts: { label: string; getValue: () => Range }[] = [
	{
		label: 'This week',
		getValue: () => {
			const today = dayjs();
			return { start: today.startOf('week'), end: today.startOf('day') };
		}
	},
	{
		label: 'Last week',
		getValue: () => {
			const prevWeek = dayjs().subtract(7, 'day');
			return { start: prevWeek.startOf('week'), end: prevWeek.endOf('week').startOf('day') };
		}
	},
	{
		label: 'Last 7 days',
		getValue: () => {
			const today = dayjs().startOf('day');
			return { start: today.subtract(7, 'day'), end: today };
		}
	},
	{
		label: 'This month',
		getValue: () => {
			const today = dayjs();
			return { start: today.startOf('month'), end: today.startOf('day') };
		}
	}
];

function sameDay(a: Dayjs | null, b: Dayjs | null) {
	return Boolean(a && b && a.isSame(b, 'day'));
}

function RangeDay(props: PickersDayProps<Dayjs>) {
	const range = useContext(RangeContext);
	const { day, outsideCurrentMonth, ...other } = props;
	const isStart = sameDay(range.start, day);
	const isEnd = sameDay(range.end, day);
	const inRange = Boolean(
		range.start && range.end && day.isAfter(range.start, 'day') && day.isBefore(range.end, 'day')
	);

	return (
		<PickersDay
			{...other}
			day={day}
			outsideCurrentMonth={outsideCurrentMonth}
			disableMargin
			selected={isStart || isEnd}
			sx={(theme) => ({
				...(inRange && {
					borderRadius: 0,
					backgroundColor: alpha(theme.palette.primary.main, 0.16),
					color: theme.palette.text.primary,
					opacity: 1,
					'&:hover, &:focus': {
						backgroundColor: alpha(theme.palette.primary.main, 0.28)
					}
				}),
				...((isStart || isEnd) && {
					borderRadius: isStart && isEnd ? '50%' : isStart ? '50% 0 0 50%' : '0 50% 50% 0',
					opacity: 1,
					'&&.Mui-selected': {
						backgroundColor: theme.palette.primary.main,
						color: theme.palette.primary.contrastText
					},
					'&&.Mui-selected:hover, &&.Mui-selected:focus': {
						backgroundColor: theme.palette.primary.dark
					}
				}),
				...(outsideCurrentMonth && !inRange && !isStart && !isEnd && {
					opacity: 0.45
				})
			})}
		/>
	);
}

function formatBound(day: Dayjs | null) {
	return day ? day.format('MMM D, YYYY') : '…';
}

export default function DateRangeDialog({
	open,
	handleClose
}: {
	open: boolean;
	handleClose: (dates: { startDate: string; endDate: string } | null) => void;
}) {
	const [range, setRange] = useState<Range>(emptyRange);
	const today = dayjs().startOf('day');

	useEffect(() => {
		if (open) setRange(emptyRange);
	}, [open]);

	const pickDay = (day: Dayjs | null) => {
		if (!day || day.startOf('day').isAfter(today, 'day')) return;

		const next = day.startOf('day');
		setRange((current) => {
			if (!current.start || current.end) return { start: next, end: null };
			if (next.isBefore(current.start, 'day')) return { start: next, end: current.start };
			return { start: current.start, end: next };
		});
	};

	const apply = () => {
		if (!range.start || !range.end) return;
		handleClose({
			startDate: range.start.startOf('day').toDate().toJSON(),
			endDate: range.end.hour(23).minute(59).second(59).millisecond(0).toDate().toJSON()
		});
	};

	const cancel = () => handleClose(null);

	return (
		<Dialog
			open={open}
			onClose={cancel}
			fullWidth
			maxWidth="xs"
			aria-labelledby="date-range-title"
		>
			<DialogTitle id="date-range-title">Date range</DialogTitle>
			<DialogContent>
				<Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mb: 1.5 }}>
					{shortcuts.map((item) => {
						const value = item.getValue();
						const active = sameDay(range.start, value.start) && sameDay(range.end, value.end);
						return (
							<Button
								key={item.label}
								size="small"
								variant={active ? 'contained' : 'outlined'}
								onClick={() => setRange(value)}
							>
								{item.label}
							</Button>
						);
					})}
					<Button
						size="small"
						variant="text"
						onClick={() => setRange(emptyRange)}
					>
						Reset
					</Button>
				</Box>
				<Typography
					variant="body2"
					color="text.secondary"
					sx={{ mb: 0.5 }}
				>
					{range.start
						? range.end
							? `${formatBound(range.start)} – ${formatBound(range.end)}`
							: `${formatBound(range.start)} – pick an end date`
						: 'Pick a start date, then an end date'}
				</Typography>
				<RangeContext.Provider value={range}>
					<DateCalendar
						value={range.start}
						onChange={pickDay}
						maxDate={today}
						showDaysOutsideCurrentMonth
						slots={{ day: RangeDay }}
						sx={{ width: '100%', maxWidth: 360, mx: 'auto' }}
					/>
				</RangeContext.Provider>
			</DialogContent>
			<DialogActions>
				<Button onClick={cancel}>Cancel</Button>
				<Button
					variant="contained"
					onClick={apply}
					disabled={!range.start || !range.end}
				>
					Apply
				</Button>
			</DialogActions>
		</Dialog>
	);
}
