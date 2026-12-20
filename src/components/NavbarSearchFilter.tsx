import React, { useEffect, useRef, useState } from 'react';
import { Check, Search, SlidersHorizontal, X } from 'lucide-react';
import type { OrderFilterOption } from '../utils/orderHelpers';

export interface FilterOptionItem {
  value: OrderFilterOption;
  label: string;
}

export interface NavbarSearchFilterProps {
  inputId: string;
  filterButtonId: string;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  searchAriaLabel: string;
  placeholder?: string;
  filterValue: OrderFilterOption;
  filterOptions: FilterOptionItem[];
  onFilterChange: (value: OrderFilterOption) => void;
  filterAriaLabel?: string;
}

export const NavbarSearchFilter: React.FC<NavbarSearchFilterProps> = ({
  inputId,
  filterButtonId,
  searchQuery,
  onSearchChange,
  searchAriaLabel,
  placeholder = 'Search order id..',
  filterValue,
  filterOptions,
  onFilterChange,
  filterAriaLabel = 'Filter orders',
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const isFilterActive = filterValue !== 'all';

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (
        containerRef.current &&
        event.target instanceof Node &&
        !containerRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div
      ref={containerRef}
      className="order-2 w-full sm:flex-1 sm:max-w-xs md:max-w-sm lg:max-w-md sm:ml-auto flex items-center gap-2 relative"
    >
      {/* Search Bar (shortened via flex-1 min-w-0 to fit filter button on phone & desktop) */}
      <div className="relative flex-1 min-w-0">
        <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          id={inputId}
          type="text"
          placeholder={placeholder}
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          aria-label={searchAriaLabel}
          className="w-full h-[38px] pl-9 pr-8 text-xs sm:text-sm bg-white border border-slate-300 text-slate-900 placeholder:text-slate-500 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-400/30 focus:border-slate-500 transition"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => onSearchChange('')}
            aria-label="Clear search"
            className="p-1 text-slate-400 hover:text-slate-700 absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Blue Filter Icon (no box) */}
      <button
        id={filterButtonId}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={filterAriaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Filter"
        className={`relative h-[38px] w-[38px] shrink-0 bg-transparent border-0 p-0 flex items-center justify-center transition active:scale-95 cursor-pointer focus:outline-hidden ${
          isFilterActive || open ? 'text-blue-700' : 'text-blue-600 hover:text-blue-700'
        }`}
      >
        <SlidersHorizontal className="w-[18px] h-[18px] stroke-[2.2]" />
        {isFilterActive && (
          <span
            aria-hidden="true"
            className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-blue-600 ring-2 ring-slate-200"
          />
        )}
      </button>

      {/* Minimalist Dropdown Menu */}
      {open && (
        <div
          role="menu"
          aria-label={filterAriaLabel}
          className="absolute right-0 top-[calc(100%+6px)] z-50 w-44 bg-white border border-slate-200 rounded-xl shadow-lg py-1 overflow-hidden"
        >
          {filterOptions.map((option) => {
            const selected = filterValue === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                onClick={() => {
                  onFilterChange(option.value);
                  setOpen(false);
                }}
                className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition cursor-pointer ${
                  selected
                    ? 'bg-blue-50 text-blue-700 font-semibold'
                    : 'text-slate-700 hover:bg-slate-50 font-medium'
                }`}
              >
                <span className="truncate">{option.label}</span>
                {selected && <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
