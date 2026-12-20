import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { DeliveredOrdersPage } from './DeliveredOrdersPage';
import { CancelledOrdersPage } from './CancelledOrdersPage';
import { useSwipeGesture } from '../hooks/useSwipeGesture';
import { NavbarSearchFilter, type FilterOptionItem } from '../components/NavbarSearchFilter';
import type { OrderFilterOption } from '../utils/orderHelpers';

const DELIVERED_FILTER_OPTIONS: FilterOptionItem[] = [
  { value: 'all', label: 'All Orders' },
  { value: 'today', label: 'Today' },
  { value: 'last7', label: 'Last 7 Days' },
  { value: 'paid', label: 'Paid Online' },
  { value: 'cod', label: 'Cash / COD' },
];

const CANCELLED_FILTER_OPTIONS: FilterOptionItem[] = [
  { value: 'all', label: 'All Orders' },
  { value: 'today', label: 'Today' },
  { value: 'last7', label: 'Last 7 Days' },
  { value: 'refund_pending', label: 'Refund Pending' },
  { value: 'refunded', label: 'Refunded' },
];

export interface OrderHistoryPageProps {
  defaultTab?: 'delivered' | 'cancelled';
}

export const OrderHistoryPage: React.FC<OrderHistoryPageProps> = ({ defaultTab }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  // Resolve current active tab
  const resolveCurrentTab = useCallback((): 'delivered' | 'cancelled' => {
    if (defaultTab) return defaultTab;
    if (location.pathname === '/cancelled') return 'cancelled';
    if (location.pathname === '/delivered') return 'delivered';
    const tabParam = searchParams.get('tab');
    if (tabParam === 'cancelled') return 'cancelled';
    return 'delivered';
  }, [defaultTab, location.pathname, searchParams]);

  const [activeTab, setActiveTab] = useState<'delivered' | 'cancelled'>(resolveCurrentTab);
  const [slideDirection, setSlideDirection] = useState<'left' | 'right' | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterOption, setFilterOption] = useState<OrderFilterOption>('all');

  useEffect(() => {
    setActiveTab(resolveCurrentTab());
  }, [resolveCurrentTab]);

  // Match mobile browser / status bar tint to grey navbar while History page is active
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const meta = document.querySelector('meta[name="theme-color"]');
    const previousColor = meta?.getAttribute('content') || '#0f172a';
    if (meta) {
      meta.setAttribute('content', '#e2e8f0');
    }
    return () => {
      if (meta) {
        meta.setAttribute('content', previousColor);
      }
    };
  }, []);

  const handleTabChange = useCallback(
    (tab: 'delivered' | 'cancelled', direction?: 'left' | 'right') => {
      if (direction) {
        setSlideDirection(direction);
      } else if (tab !== activeTab) {
        setSlideDirection(tab === 'cancelled' ? 'right' : 'left');
      }
      setActiveTab(tab);
      setFilterOption('all');
      if (tab === 'delivered') {
        navigate('/delivered', { replace: true });
      } else {
        navigate('/cancelled', { replace: true });
      }
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
    },
    [activeTab, navigate]
  );

  // Circular wrap-around swipe gestures between Delivered and Cancelled
  const handleSwipeLeft = useCallback(() => {
    const nextTab = activeTab === 'delivered' ? 'cancelled' : 'delivered';
    handleTabChange(nextTab, 'right');
  }, [activeTab, handleTabChange]);

  const handleSwipeRight = useCallback(() => {
    const prevTab = activeTab === 'cancelled' ? 'delivered' : 'cancelled';
    handleTabChange(prevTab, 'left');
  }, [activeTab, handleTabChange]);

  const swipeHandlers = useSwipeGesture({
    onSwipeLeft: handleSwipeLeft,
    onSwipeRight: handleSwipeRight,
    minDistance: 40,
    maxPerpendicular: 90,
  });

  return (
    <div
      {...swipeHandlers}
      className="space-y-4 touch-pan-y min-h-[75vh] pt-[120px] sm:pt-[64px] pb-4 overflow-x-clip no-scrollbar"
    >
      {/* Unified Grey Fixed Navbar: 1 line on tablet/laptop (Buttons left, Search right), 2 lines on phone (Buttons top, Search below) */}
      <header
        id="history-unified-navbar"
        className="fixed top-0 inset-x-0 z-30 bg-slate-200 pt-safe border-b border-slate-300 shadow-2xs"
      >
        <div className="w-full max-w-7xl mx-auto px-3 sm:px-6 pt-2 pb-3 sm:py-4 sm:min-h-[76px] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-4">
          {/* Tabs: 1st line on phone, left side on tablet/laptop */}
          <div
            id="history-top-navbar"
            role="tablist"
            aria-label="Order history stages navigation"
            className="order-1 relative grid grid-cols-2 sm:inline-grid shrink-0 w-full sm:w-auto sm:min-w-[220px]"
          >
            {/* Seamless Sliding Burnt Orange Underline */}
            <div
              aria-hidden="true"
              className={`absolute bottom-0 left-0 w-1/2 h-[3px] bg-[#d9541e] transition-transform duration-300 ease-out pointer-events-none ${
                activeTab === 'delivered' ? 'translate-x-0' : 'translate-x-full'
              }`}
            />

            {/* 1st: Delivered */}
            <button
              type="button"
              id="history-nav-btn-delivered"
              role="tab"
              aria-selected={activeTab === 'delivered'}
              onClick={() => handleTabChange('delivered')}
              className={`px-3 py-3.5 sm:py-2.5 min-h-[52px] sm:min-h-[44px] flex items-center justify-center text-xs sm:text-sm tracking-wide cursor-pointer select-none whitespace-nowrap bg-transparent focus:outline-none ${
                activeTab === 'delivered'
                  ? 'font-bold text-[#111111]'
                  : 'font-medium text-[#111111]/65'
              }`}
              title="Delivered and completed orders"
            >
              Delivered
            </button>

            {/* 2nd: Cancelled */}
            <button
              type="button"
              id="history-nav-btn-cancelled"
              role="tab"
              aria-selected={activeTab === 'cancelled'}
              onClick={() => handleTabChange('cancelled')}
              className={`px-3 py-3.5 sm:py-2.5 min-h-[52px] sm:min-h-[44px] flex items-center justify-center text-xs sm:text-sm tracking-wide cursor-pointer select-none whitespace-nowrap bg-transparent focus:outline-none ${
                activeTab === 'cancelled'
                  ? 'font-bold text-[#111111]'
                  : 'font-medium text-[#111111]/65'
              }`}
              title="Cancelled orders and history"
            >
              Cancelled
            </button>
          </div>

          {/* Search Bar + Blue Filter Dropdown: 2nd line on phone, right side on tablet/laptop */}
          <NavbarSearchFilter
            inputId={activeTab === 'delivered' ? 'input-search-delivered' : 'input-search-cancelled'}
            filterButtonId={activeTab === 'delivered' ? 'btn-filter-delivered' : 'btn-filter-cancelled'}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            searchAriaLabel={activeTab === 'delivered' ? 'Search Delivered orders' : 'Search Cancelled orders'}
            placeholder="Search order id.."
            filterValue={filterOption}
            filterOptions={activeTab === 'delivered' ? DELIVERED_FILTER_OPTIONS : CANCELLED_FILTER_OPTIONS}
            onFilterChange={setFilterOption}
            filterAriaLabel={activeTab === 'delivered' ? 'Filter Delivered orders' : 'Filter Cancelled orders'}
          />
        </div>
      </header>

      {/* Dynamic Views: Delivered or Cancelled with circular directional swipe animation */}
      <div
        key={activeTab}
        className={
          slideDirection === 'right'
            ? 'orders-slide-from-right'
            : slideDirection === 'left'
            ? 'orders-slide-from-left'
            : ''
        }
      >
        {activeTab === 'delivered' ? (
          <DeliveredOrdersPage searchQuery={searchQuery} filterOption={filterOption} hideToolbar />
        ) : (
          <CancelledOrdersPage searchQuery={searchQuery} filterOption={filterOption} hideToolbar />
        )}
      </div>
    </div>
  );
};
