import { MaterialReactTable, useMaterialReactTable, MaterialReactTableProps, MRT_Icons } from 'material-react-table';
import { useMemo } from 'react';
import useMediaQuery from '@mui/material/useMediaQuery';
import FuseSvgIcon from '@fuse/core/FuseSvgIcon';
import { Theme } from '@mui/material/styles/createTheme';
import DataTableTopToolbar from './DataTableTopToolbar';

const NARROW_COLUMN_PINNING = { left: [] as string[], right: [] as string[] };
const WIDE_COLUMN_PINNING = {
	left: ['mrt-row-expand', 'mrt-row-select'],
	right: ['mrt-row-actions']
};

/** Display columns drop bottom padding, so a pinned "Actions" label sat above the other headers. */
const ACTIONS_COLUMN_DEF = {
	header: 'Actions',
	size: 120,
	grow: false,
	muiTableHeadCellProps: {
		align: 'center' as const,
		sx: {
			pb: '0.4rem',
			verticalAlign: 'middle',
			'& .Mui-TableHeadCell-Content': {
				justifyContent: 'center',
				alignItems: 'center',
				minHeight: 24
			},
			'& .Mui-TableHeadCell-Content-Labels': {
				flex: '0 1 auto',
				justifyContent: 'center'
			}
		}
	},
	muiTableBodyCellProps: {
		align: 'center' as const,
		sx: {
			justifyContent: 'center',
			textAlign: 'center'
		}
	}
};

const tableIcons: Partial<MRT_Icons> = {
	ArrowDownwardIcon: (props) => (
		<FuseSvgIcon
			size={20}
			{...props}
		>
			heroicons-outline:arrow-down-circle
		</FuseSvgIcon>
	),
	ClearAllIcon: () => <FuseSvgIcon size={20}>heroicons-outline:adjustments-horizontal</FuseSvgIcon>,
	DensityLargeIcon: () => <FuseSvgIcon size={20}>heroicons-outline:bars-3-bottom-left</FuseSvgIcon>,
	DensityMediumIcon: () => <FuseSvgIcon size={20}>heroicons-outline:bars-3</FuseSvgIcon>,
	DensitySmallIcon: () => <FuseSvgIcon size={20}>heroicons-outline:bars-2</FuseSvgIcon>,
	DragHandleIcon: () => (
		<FuseSvgIcon
			className="rotate-45"
			size={14}
		>
			heroicons-outline:arrows-pointing-out
		</FuseSvgIcon>
	),
	FilterListIcon: (props) => (
		<FuseSvgIcon
			size={16}
			{...props}
		>
			heroicons-outline:funnel
		</FuseSvgIcon>
	),
	FilterListOffIcon: () => <FuseSvgIcon size={20}>heroicons-outline:funnel</FuseSvgIcon>,
	FullscreenExitIcon: () => <FuseSvgIcon size={20}>heroicons-outline:arrows-pointing-in</FuseSvgIcon>,
	FullscreenIcon: () => <FuseSvgIcon size={20}>heroicons-outline:arrows-pointing-out</FuseSvgIcon>,
	SearchIcon: (props) => (
		<FuseSvgIcon
			color="action"
			size={20}
			{...props}
		>
			heroicons-outline:magnifying-glass
		</FuseSvgIcon>
	),
	SearchOffIcon: () => <FuseSvgIcon size={20}>heroicons-outline:magnifying-glass</FuseSvgIcon>,
	ViewColumnIcon: () => <FuseSvgIcon size={20}>heroicons-outline:view-columns</FuseSvgIcon>,
	MoreVertIcon: () => <FuseSvgIcon size={20}>heroicons-outline:ellipsis-vertical</FuseSvgIcon>,
	MoreHorizIcon: () => <FuseSvgIcon size={20}>heroicons-outline:ellipsis-horizontal</FuseSvgIcon>,
	SortIcon: (props) => (
		<FuseSvgIcon
			size={20}
			{...props}
		>
			heroicons-outline:arrows-up-down
		</FuseSvgIcon>
	),
	PushPinIcon: (props) => (
		<FuseSvgIcon
			size={20}
			{...props}
		>
			heroicons-outline:bookmark
		</FuseSvgIcon>
	),
	VisibilityOffIcon: () => <FuseSvgIcon size={20}>heroicons-outline:eye-slash</FuseSvgIcon>
};

function DataTable<TData>(props: MaterialReactTableProps<TData>) {
	const { columns, data, initialState: initialStateFromProps, state: stateFromProps, ...rest } = props;
	const isNarrow = useMediaQuery('(max-width:720px)', { noSsr: true });

	// Stable base options — do not depend on `rest` (parents often pass new object literals each render).
	// Keep enableGrouping false by default: TanStack Table grouping can call setState during render
	// (React 19 Strict Mode warns: "state update on a component that hasn't mounted yet").
	const defaults = useMemo(
		() =>
			({
				initialState: {
					density: 'spacious',
					showColumnFilters: false,
					showGlobalFilter: true,
					columnPinning: isNarrow ? NARROW_COLUMN_PINNING : WIDE_COLUMN_PINNING,
					pagination: {
						pageIndex: 0,
						pageSize: 15
					},
					enableFullScreenToggle: false
				},
				enableFullScreenToggle: false,
				enableColumnFilterModes: true,
				enableColumnOrdering: true,
				enableGrouping: false,
				enableColumnPinning: !isNarrow,
				enableFacetedValues: true,
				enableRowActions: true,
				positionActionsColumn: 'last',
				displayColumnDefOptions: {
					'mrt-row-actions': ACTIONS_COLUMN_DEF
				},
				enableRowSelection: true,
				muiBottomToolbarProps: {
					className: 'flex items-center min-h-14 h-14'
				},
				muiTablePaperProps: {
					elevation: 0,
					square: true,
					className: 'flex flex-col flex-auto h-full'
				},
				muiTableContainerProps: {
					className: 'flex-auto'
				},
				enableStickyHeader: true,
				paginationDisplayMode: 'pages',
				positionToolbarAlertBanner: 'top',
				muiPaginationProps: {
					color: 'secondary',
					rowsPerPageOptions: [10, 20, 30],
					shape: 'rounded',
					variant: 'outlined',
					showRowsPerPage: false
				},
				muiSearchTextFieldProps: {
					placeholder: 'Search',
					sx: {
						minWidth: { xs: '100%', sm: 180, md: 260 },
						width: { xs: '100%', sm: 'auto' },
						maxWidth: '100%'
					},
					variant: 'outlined',
					size: 'small'
				},
				muiTopToolbarProps: {
					sx: {
						flexWrap: 'wrap',
						gap: 1,
						'& .MuiBox-root': { flexWrap: 'wrap' }
					}
				},
				muiFilterTextFieldProps: {
					variant: 'outlined',
					size: 'small',
					sx: {
						'& .MuiInputBase-root': {
							padding: '0px 8px',
							height: '32px!important',
							minHeight: '32px!important'
						}
					}
				},
				muiSelectAllCheckboxProps: {
					className: 'w-12'
				},
				muiSelectCheckboxProps: {
					className: 'w-12'
				},
				muiTableBodyRowProps: ({ row, table }) => {
					const { density } = table.getState();

					if (density === 'compact') {
						return {
							sx: {
								backgroundColor: 'initial',
								opacity: 1,
								boxShadow: 'none',
								height: row.getIsPinned() ? `${37}px` : undefined
							}
						};
					}

					return {
						sx: {
							backgroundColor: 'initial',
							opacity: 1,
							boxShadow: 'none',
							height: row.getIsPinned() ? `${density === 'comfortable' ? 53 : 69}px` : undefined
						}
					};
				},
				muiTableHeadCellProps: ({ column }) => ({
					sx: {
						'& .Mui-TableHeadCell-Content-Labels': {
							flex: 1,
							justifyContent: 'space-between'
						},
						'& .Mui-TableHeadCell-Content-Actions': {
							'& > button': {
								marginX: '2px'
							}
						},
						'& .MuiFormHelperText-root': {
							textAlign: 'center',
							marginX: 0,
							color: (theme: Theme) => theme.palette.text.disabled,
							fontSize: 11
						},
						backgroundColor: (theme) => (column.getIsPinned() ? theme.palette.background.paper : 'inherit')
					}
				}),
				mrtTheme: (theme) => ({
					baseBackgroundColor: theme.palette.background.paper,
					menuBackgroundColor: theme.palette.background.paper,
					pinnedRowBackgroundColor: theme.palette.background.paper,
					pinnedColumnBackgroundColor: theme.palette.background.paper
				}),
				renderTopToolbar: (_props) => <DataTableTopToolbar {..._props} />,
				icons: tableIcons
			}) as Partial<MaterialReactTableProps<TData>>,
		[isNarrow]
	);

	const initialState = useMemo(
		() => ({
			...defaults.initialState,
			...(initialStateFromProps ?? {})
		}),
		[defaults.initialState, initialStateFromProps]
	);

	const state = useMemo(
		() => ({
			...(stateFromProps ?? {}),
			...(isNarrow ? { columnPinning: NARROW_COLUMN_PINNING } : {})
		}),
		[stateFromProps, isNarrow]
	);

	const tableInstance = useMaterialReactTable<TData>({
		columns,
		data: data ?? [],
		...defaults,
		...rest,
		state,
		initialState
	});

	return <MaterialReactTable table={tableInstance} />;
}

export default DataTable;
