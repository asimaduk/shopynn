import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { Image, Modal, StyleSheet, TouchableOpacity, View, TextInput, ActivityIndicator, RefreshControl, ScrollView } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Lucide } from '@react-native-vector-icons/lucide';
import Header from '../../components/main_header';
import AppText from '../../components/text';
import { FlashList } from "@shopify/flash-list";
import config from '../../config';
import AppModal from '../../components/app_modal';
import useTheme from '../../hooks/useTheme';
import { products as productsApi, normalizeList } from '../../services/api';
import { formatCurrency, formatQuantity } from '../../utils/format';
import { useSelector } from 'react-redux';
import { canAccessScreen, hasPermission } from '../../utils/permissions';
import TourAnchor from '../../features/tour/TourAnchor';

const TAB_BAR_HEIGHT = 60;

const productImageUri = (imageId) => {
    if (imageId == null || imageId === '') return null;
    return `${config.BASE_API}/images?id=${encodeURIComponent(String(imageId))}`;
};

/** Total units: per-store breakdown when present, otherwise aggregate inventory. */
const productListedQuantity = (item) => {
    const stores = item?.stores_quantities;
    if (Array.isArray(stores) && stores.length > 0) {
        return stores.reduce((acc, curr) => acc + (Number(curr?.quantity_available) || 0), 0);
    }
    return Number(item?.inventory ?? 0);
};

/** Stores at or below their own minimum — the same rule as the Dashboard's reorder list. */
const lowStockStores = (item) => {
    const stores = item?.stores_quantities;
    if (!Array.isArray(stores)) return [];
    return stores.filter((s) => {
        const min = Number(s?.minimum_stock_level);
        return Number.isFinite(min) && min > 0 && (Number(s?.quantity_available) || 0) <= min;
    });
};

const isProductLowStock = (item) => {
    const stock = productListedQuantity(item);
    if (stock === 0) return false;
    if (lowStockStores(item).length > 0) return true;
    const reorder = Number(item?.reorder_quantity ?? 0);
    return reorder > 0 && stock <= reorder;
};

const stockStatusForItem = (item) => {
    const stock = productListedQuantity(item);
    if (stock < 0) {
        return {
            label: 'Below zero',
            tone: 'negative',
            color: '#dc2626',
            bg: 'rgba(220,38,38,0.18)',
            icon: 'trending-down',
        };
    }
    if (stock === 0) {
        return {
            label: 'Out of Stock',
            tone: 'out',
            color: '#ef4444',
            bg: 'rgba(239,68,68,0.18)',
            icon: 'package-x',
        };
    }
    if (isProductLowStock(item)) {
        const lowStores = lowStockStores(item);
        const multiStore = (item?.stores_quantities || []).length > 1;
        return {
            label: multiStore && lowStores.length === 1 && lowStores[0]?.name ? `Low at ${lowStores[0].name}` : 'Low Stock',
            tone: 'low',
            color: '#f59e0b',
            bg: 'rgba(245,158,11,0.18)',
            icon: 'triangle-alert',
        };
    }
    return {
        label: 'In Stock',
        tone: 'ok',
        color: '#10b981',
        bg: 'rgba(16,185,129,0.14)',
        icon: 'circle-check',
    };
};

const productInitials = (name) => {
    const parts = String(name || '')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
    if (!parts.length) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
};

const shortSku = (sku, max = 14) => {
    const s = String(sku || '').trim();
    if (!s) return '';
    if (s.length <= max) return s;
    return `${s.slice(0, max - 1)}…`;
};

const Inventory = ({ navigation, route }) => {
    const { colors } = useTheme();
    const insets = useSafeAreaInsets();
    const user = useSelector(({ user }) => user);
    const subscriptionFeatures = useSelector(({ appSettings }) => appSettings?.subscriptionFeatures || []);
    const canCreateProduct = canAccessScreen(user, 'ProductForm', subscriptionFeatures);
    const canEditProduct = canCreateProduct;
    const canViewTransactions = canAccessScreen(user, 'ProductTransactions', subscriptionFeatures);
    const canChangePrice = hasPermission(user, 'products.change_price');
    const canCorrectStock = canAccessScreen(user, 'CorrectStock', subscriptionFeatures);
    const [products, setProducts] = useState([]);
    const [filteredProducts, setFilteredProducts] = useState([]);
    const [searchQuery, setSearchQuery] = useState('');
    const [showMenu, setShowMenu] = useState(false);
    const [selectedItem, setSelectedItem] = useState(null);
    const [showPriceChange, setShowPriceChange] = useState(false);
    const [priceForm, setPriceForm] = useState({ retailPrice: '', wholesalePrice: '' });
    const [savingPrice, setSavingPrice] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [refreshing, setRefreshing] = useState(false);
    const [selectedCategory, setSelectedCategory] = useState('all');
    const [stockFilter, setStockFilter] = useState('all'); // all, low, inStock, outStock, negative

    const hasLoadedRef = useRef(false);

    useFocusEffect(
        useCallback(() => {
            loadProducts({ silent: hasLoadedRef.current });
            hasLoadedRef.current = true;
        }, []),
    );

    useEffect(() => {
        filterProducts();
    }, [searchQuery, selectedCategory, stockFilter, products]);

    const loadProducts = async ({ silent = false } = {}) => {
        if (!silent) setIsLoading(true);
        try {
            const raw = await productsApi.list();
            // console.log('products raw', raw);
            const list = normalizeList(raw);
            setProducts(Array.isArray(list) && list.length > 0 ? list : []);
        } catch (error) {
            if (!silent) setProducts([]);
        } finally {
            setIsLoading(false);
        }
    }

    const onRefresh = async () => {
        setRefreshing(true);
        await loadProducts();
        setRefreshing(false);
    }

    const filterProducts = () => {
        let filtered = [...products];

        // Search filter
        if (searchQuery.trim()) {
            filtered = filtered.filter(product =>
                product.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                product.sku.toLowerCase().includes(searchQuery.toLowerCase()) ||
                (product.category && product.category.toLowerCase().includes(searchQuery.toLowerCase()))
            );
        }

        // Category filter
        if (selectedCategory !== 'all') {
            filtered = filtered.filter(product => product.category === selectedCategory);
        }

        // Stock filter
        if (stockFilter === 'low') {
            filtered = filtered.filter((product) => isProductLowStock(product));
        } else if (stockFilter === 'inStock') {
            filtered = filtered.filter(product => productListedQuantity(product) > 0);
        } else if (stockFilter === 'outStock') {
            filtered = filtered.filter(product => productListedQuantity(product) === 0);
        } else if (stockFilter === 'negative') {
            filtered = filtered.filter(product => productListedQuantity(product) < 0);
        }

        setFilteredProducts(filtered);
    }

    const totalProducts = products.length;
    const lowStockCount = products.filter((p) => isProductLowStock(p)).length;
    const outStockCount = products.filter(p => productListedQuantity(p) === 0).length;
    const negativeStockCount = products.filter((p) => productListedQuantity(p) < 0).length;

    const closeMenuThen = (action) => {
        setShowMenu(false);
        setTimeout(action, 100);
    };

    const openPriceChangeModal = () => {
        if (!selectedItem) return;
        setPriceForm({
            retailPrice: String(selectedItem.retail_price ?? selectedItem.unit_price ?? ''),
            wholesalePrice: selectedItem.wholesale_price != null ? String(selectedItem.wholesale_price) : '',
        });
        setShowMenu(false);
        setTimeout(() => setShowPriceChange(true), 150);
    };

    const selectedStockStatus = selectedItem ? stockStatusForItem(selectedItem) : null;
    const selectedUnitPrice =
        Number(String(selectedItem?.unit_price ?? 0).replace(/,/g, '')) || 0;

    return (
        <SafeAreaView style={{flex:1,backgroundColor:colors.background,paddingBottom:0}} edges={['left', 'right']}>
            <TourAnchor id="tour-inventory-header">
                <Header navigation={navigation} screen="inventory"/>
            </TourAnchor>
            
            {/* Header Stats */}
            <View style={styles.headerStats}>
                <View style={[styles.statCard, { backgroundColor: colors.surface }]}>
                    <Lucide name="package" color={config.THEME_COLOR} size={18} />
                    <View style={{marginLeft:8}}>
                        <AppText label={totalProducts.toString()} variant={1} fontSize={18} color={colors.text} />
                        <AppText label={'Products'} fontSize={11} color={colors.textTertiary} />
                    </View>
                </View>
                <View style={[styles.statCard, { backgroundColor: colors.surface }]}>
                    <Lucide name="triangle-alert" color="#f59e0b" size={18} />
                    <View style={{marginLeft:8}}>
                        <AppText label={lowStockCount.toString()} variant={1} fontSize={18} color={colors.text} />
                        <AppText label={'Low Stock'} fontSize={11} color={colors.textTertiary} />
                    </View>
                </View>
                <View style={[styles.statCard, { backgroundColor: colors.surface }]}>
                    <Lucide name={negativeStockCount > 0 ? 'trending-down' : 'package-x'} color="#dc2626" size={18} />
                    <View style={{marginLeft:8}}>
                        <AppText
                            label={(negativeStockCount > 0 ? negativeStockCount : outStockCount).toString()}
                            variant={1}
                            fontSize={18}
                            color={colors.text}
                        />
                        <AppText
                            label={negativeStockCount > 0 ? 'Below zero' : 'Out of Stock'}
                            fontSize={11}
                            color={colors.textTertiary}
                        />
                    </View>
                </View>
            </View>

            {/* Search Bar */}
            {/* <View style={styles.searchContainer}>
                <Lucide name="search" color="#999" size={18} style={{marginLeft:12}} />
                <TextInput
                    style={styles.searchInput}
                    placeholder='Search products...'
                    placeholderTextColor={'#999'}
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                />
                {searchQuery.length > 0 && (
                    <TouchableOpacity
                        activeOpacity={.6}
                        onPress={() => setSearchQuery('')}
                        style={{padding:8,marginRight:8}}>
                        <Lucide name="x" color="#999" size={16} />
                    </TouchableOpacity>
                )}
            </View> */}

            {/* Scan + Filters */}
            <View style={styles.filtersContainer}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{flexGrow:0}}>
                    <TouchableOpacity
                        activeOpacity={.6}
                        onPress={() => navigation.navigate('BarcodeScanner', { returnScreen: 'Search' })}
                        style={[styles.filterChip, { backgroundColor: '#0ea5e918', borderColor: '#0ea5e9' }]}>
                        <Lucide name="scan-barcode" color="#0ea5e9" size={16} style={{marginRight:6}} />
                        <AppText label={'Scan'} fontSize={12} variant={1} color="#0ea5e9" />
                    </TouchableOpacity>
                    <TouchableOpacity
                        activeOpacity={.6}
                        onPress={() => setStockFilter('all')}
                        style={[styles.filterChip, { backgroundColor: colors.surface, borderColor: colors.border }, stockFilter === 'all' && { backgroundColor: config.THEME_COLOR, borderColor: config.THEME_COLOR }]}>
                        <AppText label={'All'} fontSize={12} variant={stockFilter === 'all' ? 1 : 2} color={stockFilter === 'all' ? colors.textInverse : colors.textSecondary} />
                    </TouchableOpacity>
                    <TouchableOpacity
                        activeOpacity={.6}
                        onPress={() => setStockFilter('low')}
                        style={[styles.filterChip, { backgroundColor: colors.surface, borderColor: colors.border }, stockFilter === 'low' && { backgroundColor: config.THEME_COLOR, borderColor: config.THEME_COLOR }]}>
                        <Lucide name="triangle-alert" color={stockFilter === 'low' ? colors.textInverse : '#f59e0b'} size={14} style={{marginRight:4}} />
                        <AppText label={'Low Stock'} fontSize={12} variant={stockFilter === 'low' ? 1 : 2} color={stockFilter === 'low' ? colors.textInverse : colors.textSecondary} />
                    </TouchableOpacity>
                    <TouchableOpacity
                        activeOpacity={.6}
                        onPress={() => setStockFilter('outStock')}
                        style={[styles.filterChip, { backgroundColor: colors.surface, borderColor: colors.border }, stockFilter === 'outStock' && { backgroundColor: config.THEME_COLOR, borderColor: config.THEME_COLOR }]}>
                        <Lucide name="package-x" color={stockFilter === 'outStock' ? colors.textInverse : '#f00'} size={14} style={{marginRight:4}} />
                        <AppText label={'Out of Stock'} fontSize={12} variant={stockFilter === 'outStock' ? 1 : 2} color={stockFilter === 'outStock' ? colors.textInverse : colors.textSecondary} />
                    </TouchableOpacity>
                    <TouchableOpacity
                        activeOpacity={.6}
                        onPress={() => setStockFilter('negative')}
                        style={[styles.filterChip, { backgroundColor: colors.surface, borderColor: colors.border }, stockFilter === 'negative' && { backgroundColor: config.THEME_COLOR, borderColor: config.THEME_COLOR }]}>
                        <Lucide name="trending-down" color={stockFilter === 'negative' ? colors.textInverse : '#dc2626'} size={14} style={{marginRight:4}} />
                        <AppText label={'Below zero'} fontSize={12} variant={stockFilter === 'negative' ? 1 : 2} color={stockFilter === 'negative' ? colors.textInverse : colors.textSecondary} />
                    </TouchableOpacity>
                </ScrollView>
            </View>

            {/* Products List */}
            {isLoading && !refreshing ? (
                <View style={styles.loadingContainer}>
                    <ActivityIndicator size="large" color={config.THEME_COLOR} />
                    <AppText label={'Loading products...'} color={colors.textTertiary} style={{marginTop:10}} />
                </View>
            ) : (
                <FlashList
                    style={{flex:1}}
                    contentContainerStyle={{ padding: 10, paddingBottom: TAB_BAR_HEIGHT + 56 + 24 }}
                    data={filteredProducts}
                    keyExtractor={(item) => `product-${item.id}`}
                    estimatedItemSize={90}
                    maintainVisibleContentPosition={{ disabled: true }}
                    refreshControl={
                        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={config.THEME_COLOR} />
                    }
                    ListEmptyComponent={() => (
                        <View style={styles.emptyContainer}>
                            <Lucide name="package-x" color={colors.border} size={48} />
                            <AppText label={searchQuery ? 'No products found' : 'No products yet'} variant={1} fontSize={16} color={colors.textTertiary} style={{marginTop:12}} />
                            <AppText label={searchQuery ? 'Try a different search term' : 'Tap the + button to add your first product'} fontSize={13} color={colors.textTertiary} style={{marginTop:6,textAlign:'center'}} />
                        </View>
                    )}
                    ListHeaderComponent={() => (
                        filteredProducts.length > 0 && (
                            <View style={styles.listHeader}>
                                <AppText label={`${filteredProducts.length} product${filteredProducts.length !== 1 ? 's' : ''}`} fontSize={13} color={colors.textTertiary} />
                            </View>
                        )
                    )}
                    renderItem={({ item }) => {
                        const stockStatus = stockStatusForItem(item);
                        const qtyDisplay = productListedQuantity(item);
                        const isProblem = stockStatus.tone !== 'ok';
                        const skuLabel = shortSku(item.sku);
                        return (
                            <TouchableOpacity
                                activeOpacity={.7}
                                onPress={() => {
                                    setSelectedItem(item);
                                    setShowMenu(true);
                                }} 
                                style={[styles.productCard, { backgroundColor: colors.surface }]}>
                                <View style={[styles.productImageContainer, { backgroundColor: colors.surfaceSecondary }]}>
                                    {item.thumbnail ? (
                                        <Image
                                            source={{ uri: productImageUri(item.thumbnail) }}
                                            style={styles.productImage}
                                            resizeMode="cover"
                                        />
                                    ) : (
                                        <View style={[styles.productImageFallback, { backgroundColor: `${config.THEME_COLOR}22` }]}>
                                            <AppText
                                                label={productInitials(item.name)}
                                                variant={1}
                                                fontSize={15}
                                                color={config.THEME_COLOR}
                                            />
                                        </View>
                                    )}
                                </View>
                                <View style={styles.productInfo}>
                                    <AppText
                                        label={item.name}
                                        variant={1}
                                        fontSize={15}
                                        color={colors.text}
                                        numberOfLines={1}
                                    />
                                    <AppText
                                        label={
                                            Array.isArray(item.category_names) && item.category_names.length > 0
                                                ? item.category_names.filter(Boolean).join(', ')
                                                : 'Uncategorized'
                                        }
                                        variant={2}
                                        fontSize={12}
                                        color={colors.textTertiary}
                                        numberOfLines={1}
                                        style={{ marginTop: 2 }}
                                    />
                                    <View style={styles.productMeta}>
                                        <View style={styles.metaItem}>
                                            <Lucide
                                                name="package"
                                                color={isProblem ? stockStatus.color : colors.textTertiary}
                                                size={12}
                                            />
                                            <AppText
                                                label={`${formatQuantity(qtyDisplay)} units`}
                                                fontSize={11}
                                                variant={isProblem ? 1 : 2}
                                                color={isProblem ? stockStatus.color : colors.textSecondary}
                                                style={{ marginLeft: 4 }}
                                            />
                                        </View>
                                        {skuLabel ? (
                                            <View style={[styles.metaItem, { flexShrink: 1 }]}>
                                                <Lucide name="hash" color={colors.textTertiary} size={11} />
                                                <AppText
                                                    label={skuLabel}
                                                    fontSize={11}
                                                    color={colors.textTertiary}
                                                    numberOfLines={1}
                                                    style={{ marginLeft: 3, flexShrink: 1 }}
                                                />
                                            </View>
                                        ) : null}
                                    </View>
                                </View>
                                <View style={styles.trailingBlock}>
                                    <AppText
                                        label={formatCurrency(Number(String(item.unit_price ?? 0).replace(/,/g, '')) || 0)}
                                        variant={1}
                                        fontSize={15}
                                        color={colors.text}
                                        style={{ fontVariant: ['tabular-nums'] }}
                                    />
                                    <View style={styles.trailingBottom}>
                                        {isProblem ? (
                                            <View style={[styles.stockIconWrap, { backgroundColor: stockStatus.bg }]}>
                                                <Lucide name={stockStatus.icon} size={13} color={stockStatus.color} />
                                            </View>
                                        ) : (
                                            <View style={styles.stockIconSpacer} />
                                        )}
                                        <Lucide name="chevron-right" color={colors.border} size={18} />
                                    </View>
                                </View>
                            </TouchableOpacity>
                        );
                    }}
                />
            )}

            {/* Add Product Button - positioned above tab bar */}
            {canCreateProduct && (
                <TourAnchor
                    id="tour-inventory-add"
                    style={[styles.addButton, { bottom: TAB_BAR_HEIGHT + insets.bottom + 12, padding: 0 }]}
                >
                    <TouchableOpacity
                        activeOpacity={.8}
                        onPress={() => navigation.navigate("ProductForm")}
                        style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                        <Lucide name='plus' color={'#fff'} size={24} />
                    </TouchableOpacity>
                </TourAnchor>
            )}

            {/* Product Menu Modal */}
            <AppModal
                title={selectedItem?.name || 'Product'}
                visible={showMenu}
                handleClose={() => {
                    setShowMenu(false);
                    setSelectedItem(null);
                }}
                onRequestClose={() => {
                    setShowMenu(false);
                    setSelectedItem(null);
                }}>
                <View style={styles.modalContent}>
                    {selectedItem ? (
                        <View style={[styles.modalSummary, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}>
                            <View style={styles.modalSummaryTop}>
                                {selectedItem.thumbnail ? (
                                    <Image
                                        source={{ uri: productImageUri(selectedItem.thumbnail) }}
                                        style={[styles.modalSummaryImage, { backgroundColor: colors.surface }]}
                                        resizeMode="cover"
                                    />
                                ) : (
                                    <View style={[styles.modalSummaryImage, styles.modalHeroFallback, { backgroundColor: colors.surface }]}>
                                        <AppText label={productInitials(selectedItem.name)} variant={1} fontSize={14} color={colors.primary} />
                                    </View>
                                )}
                                <View style={{ flex: 1, minWidth: 0 }}>
                                    <AppText
                                        label={`SKU ${selectedItem.sku || '—'}`}
                                        fontSize={12}
                                        color={colors.textSecondary}
                                    />
                                    {selectedStockStatus ? (
                                        <View style={[styles.modalStatusChip, { backgroundColor: selectedStockStatus.bg, alignSelf: 'flex-start', marginTop: 6 }]}>
                                            <View style={[styles.stockDot, { backgroundColor: selectedStockStatus.color }]} />
                                            <AppText
                                                label={selectedStockStatus.label}
                                                fontSize={11}
                                                variant={1}
                                                color={selectedStockStatus.color}
                                                style={{ marginLeft: 5 }}
                                            />
                                        </View>
                                    ) : null}
                                </View>
                            </View>
                            <View style={styles.modalMetricRow}>
                                <View style={[styles.modalMetric, { backgroundColor: colors.surface }]}>
                                    <AppText label="On hand" fontSize={11} color={colors.textTertiary} />
                                    <AppText
                                        label={formatQuantity(productListedQuantity(selectedItem))}
                                        variant={1}
                                        fontSize={18}
                                        color={colors.text}
                                        style={{ marginTop: 2 }}
                                    />
                                </View>
                                <View style={[styles.modalMetric, { backgroundColor: colors.surface }]}>
                                    <AppText label="Retail" fontSize={11} color={colors.textTertiary} />
                                    <AppText
                                        label={formatCurrency(selectedUnitPrice)}
                                        variant={1}
                                        fontSize={18}
                                        color={colors.primary}
                                        style={{ marginTop: 2 }}
                                    />
                                </View>
                            </View>
                            {Number(selectedItem.reorder_quantity) > 0 ? (
                                <AppText
                                    label={`Reorder at ${formatQuantity(selectedItem.reorder_quantity)}`}
                                    fontSize={12}
                                    color={colors.textSecondary}
                                    style={{ marginTop: 8 }}
                                />
                            ) : null}
                        </View>
                    ) : null}

                    <View style={[styles.modalActionList, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                        {[
                            {
                                key: 'details',
                                show: true,
                                icon: 'file-text',
                                iconBg: colors.primaryShade,
                                iconColor: colors.primary,
                                title: 'Details',
                                subtitle: 'Full product info',
                                onPress: () => closeMenuThen(() => navigation.navigate('ProductDetails', { product: selectedItem })),
                            },
                            {
                                key: 'correct',
                                show: canCorrectStock,
                                icon: 'clipboard-check',
                                iconBg: colors.successLight,
                                iconColor: colors.success,
                                title: 'Correct stock',
                                subtitle: 'Set the counted quantity',
                                onPress: () => closeMenuThen(() => navigation.navigate('CorrectStock', { product: selectedItem })),
                            },
                            {
                                key: 'transactions',
                                show: canViewTransactions,
                                icon: 'history',
                                iconBg: colors.successLight,
                                iconColor: colors.success,
                                title: 'Transactions',
                                subtitle: 'Sales and stock history',
                                onPress: () => closeMenuThen(() => navigation.navigate('ProductTransactions', { product: selectedItem })),
                            },
                            {
                                key: 'edit',
                                show: canEditProduct,
                                icon: 'pencil',
                                iconBg: colors.warningLight,
                                iconColor: colors.warning,
                                title: 'Edit',
                                subtitle: 'Update product details',
                                onPress: () => closeMenuThen(() => navigation.navigate('ProductForm', { product: selectedItem })),
                            },
                            {
                                key: 'price',
                                show: canChangePrice,
                                icon: 'badge-cent',
                                iconBg: colors.primaryShade,
                                iconColor: colors.primary,
                                title: 'Price',
                                subtitle: 'Retail and wholesale',
                                onPress: openPriceChangeModal,
                            },
                        ].filter((action) => action.show).map((action, index, list) => (
                            <TouchableOpacity
                                key={action.key}
                                activeOpacity={0.7}
                                onPress={action.onPress}
                                style={[
                                    styles.modalActionRow,
                                    index < list.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.border },
                                ]}
                            >
                                <View style={[styles.modalActionIconWrap, { backgroundColor: action.iconBg }]}>
                                    <Lucide name={action.icon} color={action.iconColor} size={18} />
                                </View>
                                <View style={{ flex: 1, minWidth: 0 }}>
                                    <AppText label={action.title} variant={1} fontSize={15} color={colors.text} />
                                    <AppText label={action.subtitle} fontSize={12} color={colors.textTertiary} style={{ marginTop: 2 }} />
                                </View>
                                <Lucide name="chevron-right" size={18} color={colors.textTertiary} />
                            </TouchableOpacity>
                        ))}
                    </View>
                </View>
            </AppModal>

            {/* Price Change Modal */}
            <AppModal
                title={'Change Price'}
                visible={showPriceChange}
                handleClose={() => {
                    setShowPriceChange(false);
                    setSavingPrice(false);
                }}
                onRequestClose={() => {
                    setShowPriceChange(false);
                    setSavingPrice(false);
                }}>
                <View style={[styles.priceModalContent, { backgroundColor: colors.surface }]}>
                    {selectedItem && (
                        <View style={[styles.priceHeader, { borderBottomColor: colors.border }]}>
                            <View style={styles.priceHeaderTitleRow}>
                                <AppText
                                    label={selectedItem.name}
                                    variant={1}
                                    fontSize={15}
                                    color={colors.text}
                                    numberOfLines={1}
                                    style={{ flex: 1 }}
                                />
                                <AppText
                                    label={`SKU: ${selectedItem.sku}`}
                                    fontSize={11}
                                    color={colors.textTertiary}
                                    style={{ marginLeft: 8 }}
                                />
                            </View>
                            <View style={styles.priceSummaryRow}>
                                <View style={[styles.priceSummaryChip, { backgroundColor: colors.surfaceSecondary }]}>
                                    <Lucide name="tag" size={14} color={config.THEME_COLOR} />
                                    <AppText
                                        label={`Retail: ${formatCurrency(Number(String(selectedItem.retail_price ?? selectedItem.unit_price ?? 0).replace(/,/g, '')) || 0)}`}
                                        fontSize={11}
                                        color={colors.text}
                                        style={{ marginLeft: 6 }}
                                    />
                                </View>
                                {(selectedItem.wholesale_price ?? null) !== null && (
                                    <View style={[styles.priceSummaryChip, { backgroundColor: colors.surfaceSecondary }]}>
                                        <Lucide name="badge-percent" size={14} color={config.THEME_COLOR} />
                                        <AppText
                                            label={`Wholesale / Alternative: ${formatCurrency(Number(String(selectedItem.wholesale_price || 0).replace(/,/g, '')) || 0)}`}
                                            fontSize={11}
                                            color={colors.text}
                                            style={{ marginLeft: 6 }}
                                        />
                                    </View>
                                )}
                            </View>
                        </View>
                    )}

                    <AppText
                        label="Update the prices below. Changes apply to all future sales."
                        fontSize={12}
                        color={colors.textTertiary}
                        style={{ marginBottom: 10 }}
                    />

                    <View style={{ marginBottom: 12 }}>
                        <View style={styles.priceLabelRow}>
                            <AppText label={'Retail price'} fontSize={13} color={colors.text} />
                            <AppText
                                label="required"
                                fontSize={11}
                                color={colors.error}
                                style={{ marginLeft: 6 }}
                            />
                        </View>
                        <View style={[styles.priceInputRow, { borderColor: colors.border, backgroundColor: colors.inputBackground }]}>
                            <AppText label={'GH₵'} fontSize={14} color={colors.textSecondary} />
                            <TextInput
                                keyboardType="decimal-pad"
                                value={priceForm.retailPrice}
                                onChangeText={(text) => setPriceForm((prev) => ({ ...prev, retailPrice: text }))}
                                style={[styles.priceInput, { color: colors.text }]}
                                placeholder="0.00"
                                placeholderTextColor={colors.placeholder}
                            />
                        </View>
                    </View>
                    <View style={{ marginBottom: 4 }}>
                        <AppText label={'Wholesale price (optional)'} fontSize={13} color={colors.text} />
                        <View style={[styles.priceInputRow, { borderColor: colors.border, backgroundColor: colors.inputBackground }]}>
                            <AppText label={'GH₵'} fontSize={14} color={colors.textSecondary} />
                            <TextInput
                                keyboardType="decimal-pad"
                                value={priceForm.wholesalePrice}
                                onChangeText={(text) => setPriceForm((prev) => ({ ...prev, wholesalePrice: text }))}
                                style={[styles.priceInput, { color: colors.text }]}
                                placeholder="0.00"
                                placeholderTextColor={colors.placeholder}
                            />
                        </View>
                    </View>

                    <AppText
                        label="Tip: Leave wholesale empty if you don’t use a separate wholesale price."
                        fontSize={11}
                        color={colors.textTertiary}
                        style={{ marginTop: 6, marginBottom: 10 }}
                    />

                    <TouchableOpacity
                        activeOpacity={0.8}
                        disabled={savingPrice}
                        onPress={async () => {
                            if (!selectedItem) {
                                setShowPriceChange(false);
                                return;
                            }
                            const retail = parseFloat((priceForm.retailPrice || '').replace(/,/g, ''));
                            if (isNaN(retail) || retail <= 0) {
                                alert('Please enter a valid retail price');
                                return;
                            }
                            const wholesaleRaw = (priceForm.wholesalePrice || '').replace(/,/g, '');
                            const wholesale = wholesaleRaw ? parseFloat(wholesaleRaw) : null;
                            if (wholesaleRaw && (isNaN(wholesale) || wholesale <= 0)) {
                                alert('Please enter a valid wholesale price');
                                return;
                            }
                            try {
                                setSavingPrice(true);
                                await productsApi.changePrice({
                                    id: selectedItem.id,
                                    unit_price: retail,
                                    alt_price: wholesale,
                                });
                                await loadProducts();
                                setShowPriceChange(false);
                            } catch (e) {
                                alert('Failed to update price. Please try again.');
                            } finally {
                                setSavingPrice(false);
                            }
                        }}
                        style={[
                            styles.priceSaveButton,
                            { backgroundColor: config.THEME_COLOR },
                            savingPrice && styles.saveButtonDisabled,
                        ]}>
                        {savingPrice ? (
                            <ActivityIndicator color={'#fff'} />
                        ) : (
                            <>
                                <Lucide name="save" size={18} color={'#fff'} style={{ marginRight: 8 }} />
                                <AppText label="Save Price" fontSize={15} color={'#fff'} variant={1} />
                            </>
                        )}
                    </TouchableOpacity>
                </View>
            </AppModal>
        </SafeAreaView>
    )
}

export default Inventory;

const styles = StyleSheet.create({
    // Header stats
    headerStats: {
        flexDirection:'row',
        padding:10,
        gap:10
    },
    statCard: {
        flex:1,
        flexDirection:'row',
        alignItems:'center',
        padding:12,
        borderRadius:5,
        shadowColor:'#000',
        shadowOffset:{width:0,height:1},
        shadowOpacity:0.05,
        shadowRadius:2,
        elevation:2
    },
    // Search
    searchContainer: {
        flexDirection:'row',
        alignItems:'center',
        backgroundColor:'#fff',
        borderRadius:25,
        marginHorizontal:10,
        marginBottom:10,
        borderWidth:1,
        borderColor:'#eee',
        shadowColor:'#000',
        shadowOffset:{width:0,height:1},
        shadowOpacity:0.05,
        shadowRadius:2,
        elevation:2
    },
    searchInput: {
        flex:1,
        height:45,
        marginLeft:8,
        fontFamily:'FiraSans-Regular',
        fontSize:15,
        color:'#4d4d4d',
        paddingRight:10
    },
    // Filters
    filtersContainer: {
        paddingHorizontal:10,
        marginBottom:5
    },
    filterChip: {
        flexDirection:'row',
        alignItems:'center',
        paddingHorizontal:14,
        paddingVertical:8,
        borderRadius:20,
        marginRight:8,
        borderWidth:1,
    },
    // Loading
    loadingContainer: {
        flex:1,
        justifyContent:'center',
        alignItems:'center',
        paddingVertical:40
    },
    // Empty state
    emptyContainer: {
        flex:1,
        justifyContent:'center',
        alignItems:'center',
        paddingVertical:60,
        paddingHorizontal:40
    },
    // List header
    listHeader: {
        paddingBottom:5,
        marginBottom:5
    },
    // Product card
    productCard: {
        flexDirection:'row',
        alignItems:'center',
        borderRadius:5,
        padding:12,
        marginBottom:10,
        shadowColor:'#000',
        shadowOffset:{width:0,height:1},
        shadowOpacity:0.05,
        shadowRadius:2,
        elevation:2
    },
    productImageContainer: {
        width:48,
        height:48,
        borderRadius:10,
        overflow:'hidden',
    },
    productImage: {
        width:'100%',
        height:'100%'
    },
    productImageFallback: {
        width: '100%',
        height: '100%',
        alignItems: 'center',
        justifyContent: 'center',
    },
    productInfo: {
        flex:1,
        marginLeft:12,
        marginRight: 8,
        justifyContent:'center',
        minWidth: 0,
    },
    productHeader: {
        flexDirection:'row',
        justifyContent:'space-between',
        alignItems:'flex-start',
        marginBottom:4
    },
    stockBadge: {
        flexDirection:'row',
        alignItems:'center',
        alignSelf:'flex-end',
        paddingHorizontal:6,
        paddingVertical:2,
        borderRadius:10,
        marginTop:6,
    },
    stockIconWrap: {
        width: 22,
        height: 22,
        borderRadius: 11,
        alignItems: 'center',
        justifyContent: 'center',
    },
    stockIconSpacer: {
        width: 22,
        height: 22,
    },
    stockDot: {
        width:6,
        height:6,
        borderRadius:3
    },
    productMeta: {
        flexDirection:'row',
        alignItems: 'center',
        marginTop:6,
        gap:10,
        minWidth: 0,
    },
    metaItem: {
        flexDirection:'row',
        alignItems:'center',
        maxWidth: '100%',
    },
    trailingBlock: {
        alignItems: 'flex-end',
        justifyContent: 'center',
        minWidth: 72,
    },
    trailingBottom: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 6,
        gap: 2,
    },
    productPrice: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        marginLeft: 8,
    },
    trailingCol: {
        width: 18,
        alignItems: 'center',
    },
    priceRow: {
        flexDirection:'row',
        alignItems:'center',
    },
    // Add button
    addButton: {
        width:56,
        height:56,
        borderRadius:28,
        justifyContent:'center',
        alignItems:'center',
        backgroundColor:config.THEME_COLOR,
        position:'absolute',
        bottom:20,
        right:20,
        shadowColor:'#000',
        shadowOffset:{width:0,height:4},
        shadowOpacity:0.3,
        shadowRadius:8,
        elevation:8
    },
    // Product options modal
    modalContent: {
        paddingHorizontal: 14,
        paddingTop: 12,
        paddingBottom: 16,
    },
    modalSummary: {
        padding: 12,
        borderRadius: 14,
        borderWidth: 1,
        marginBottom: 12,
    },
    modalSummaryTop: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
    },
    modalSummaryImage: {
        width: 52,
        height: 52,
        borderRadius: 12,
    },
    modalHeroFallback: {
        alignItems: 'center',
        justifyContent: 'center',
    },
    modalMetricRow: {
        flexDirection: 'row',
        gap: 8,
        marginTop: 12,
    },
    modalMetric: {
        flex: 1,
        borderRadius: 10,
        paddingHorizontal: 10,
        paddingVertical: 8,
    },
    modalStatusChip: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 999,
        paddingHorizontal: 8,
        paddingVertical: 4,
    },
    modalActionList: {
        borderWidth: 1,
        borderRadius: 14,
        overflow: 'hidden',
    },
    modalActionRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: 12,
        paddingVertical: 12,
    },
    modalActionIconWrap: {
        width: 36,
        height: 36,
        borderRadius: 10,
        justifyContent: 'center',
        alignItems: 'center',
    },
    // Price change modal
    priceModalContent: {
        padding:12
    },
    priceHeader: {
        paddingBottom:10,
        marginBottom:10,
        borderBottomWidth:1
    },
    priceHeaderTitleRow: {
        flexDirection:'row',
        alignItems:'center',
        marginBottom:6
    },
    priceSummaryRow: {
        flexDirection:'row',
        flexWrap:'wrap',
        gap:6
    },
    priceSummaryChip: {
        flexDirection:'row',
        alignItems:'center',
        borderRadius:999,
        paddingHorizontal:10,
        paddingVertical:4
    },
    priceLabelRow: {
        flexDirection:'row',
        alignItems:'center',
        marginBottom:2
    },
    priceInputRow: {
        flexDirection:'row',
        alignItems:'center',
        marginTop:4,
        borderWidth:1,
        borderRadius:8,
        paddingHorizontal:10,
        height:44
    },
    priceInput: {
        flex:1,
        marginLeft:6,
        fontFamily:'FiraSans-Regular',
        fontSize:15
    },
    priceSaveButton: {
        flexDirection:'row',
        alignItems:'center',
        justifyContent:'center',
        height:48,
        borderRadius: 999,
        marginHorizontal:4,
        marginBottom:6,
        marginTop:4
    }
})