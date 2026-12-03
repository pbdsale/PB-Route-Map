import React from 'react';
import { MapIconKey, MapIconSize } from '../types/map';

export type IconCategory = 'shop_customers' | 'logistics' | 'places';

export interface IconDefinition {
  key: MapIconKey;
  label: string;
  category: IconCategory;
  path: string;
  fillRule?: 'nonzero' | 'evenodd';
  aliases?: string[];
}

export const ICON_CATEGORIES: { id: 'all' | IconCategory; label: string }[] = [
  { id: 'all', label: 'All Icons' },
  { id: 'shop_customers', label: 'Shop & Customers' },
  { id: 'logistics', label: 'Logistics' },
  { id: 'places', label: 'Places' },
];

export const INACTIVE_CUSTOMER_COLOR = '#64748B'; // Unique reserved color for Inactive shops

export interface IconSizeOption {
  value: MapIconSize;
  label: string;
  scale: number;
}

export const ICON_SIZE_OPTIONS: IconSizeOption[] = [
  { value: 'tiny', label: 'Tiny', scale: 0.56 },
  { value: 'very_small', label: 'Very Small', scale: 0.72 },
  { value: 'small', label: 'Small', scale: 0.85 },
  { value: 'regular', label: 'Regular', scale: 1 },
  { value: 'large', label: 'Large', scale: 1.25 },
  { value: 'extra_large', label: 'Extra Large', scale: 1.52 },
];

export const ICON_SIZE_SCALE: Record<MapIconSize, number> = {
  tiny: 0.56,
  very_small: 0.72,
  small: 0.85,
  regular: 1,
  large: 1.25,
  extra_large: 1.52,
};

export function normalizeIconSize(raw: unknown): MapIconSize {
  if (typeof raw === 'string') {
    const clean = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (clean in ICON_SIZE_SCALE) {
      return clean as MapIconSize;
    }
  }
  return 'regular';
}

export const MAP_COLOR_PALETTE: string[] = [
  '#2563EB', // Cobalt Blue
  '#DC2626', // Crimson Red
  '#059669', // Emerald Green
  '#D97706', // Amber
  '#7C3AED', // Violet
  '#0891B2', // Cyan Teal
  '#DB2777', // Magenta Rose
  '#4F46E5', // Indigo
  '#EA580C', // Burnt Orange
  '#0F766E', // Deep Pine
  '#BE123C', // Ruby Rose
  '#65A30D', // Olive Lime
];

export const MAP_ICON_SET: IconDefinition[] = [
  // --- Shop & Customers Category (16 icons) ---
  {
    key: 'store',
    label: 'Retail Store',
    category: 'shop_customers',
    path: 'M4 7h16l-1.2 4.5a2 2 0 0 1-1.9 1.5H7.1a2 2 0 0 1-1.9-1.5L4 7zm1 6h14v7H5v-7zm4 2v5h6v-5H9z',
    fillRule: 'evenodd',
    aliases: ['shop', 'retail', 'storefront'],
  },
  {
    key: 'customer',
    label: 'Customer',
    category: 'shop_customers',
    path: 'M12 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8zm0 10c4.4 0 8 2.4 8 5.5V21H4v-2.5C4 15.4 7.6 13 12 13z',
    aliases: ['client', 'buyer', 'user', 'person', 'consumer'],
  },
  {
    key: 'vip_customer',
    label: 'VIP Client',
    category: 'shop_customers',
    path: 'M10 4a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zm0 9c3.9 0 7 2.1 7 4.8V20H3v-2.2C3 15.1 6.1 13 10 13zm8.5-9l1 2.2 2.4.3-1.8 1.7.4 2.3-2-1.1-2 1.1.4-2.3-1.8-1.7 2.4-.3 1-2.2z',
    aliases: ['vip', 'key_account', 'premium'],
  },
  {
    key: 'customers_group',
    label: 'Accounts',
    category: 'shop_customers',
    path: 'M9 4a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zm7.5 1.5a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6zM9 13c3.6 0 6.5 2 6.5 4.5V20h-13v-2.5C2.5 15 5.4 13 9 13zm7.8.5c2.7.3 4.7 1.8 4.7 4V20h-4.5v-2.5c0-1.6-.6-3-1.6-4h1.4z',
    aliases: ['customers', 'clients', 'b2b', 'group_buyers'],
  },
  {
    key: 'supermarket',
    label: 'Supermarket',
    category: 'shop_customers',
    path: 'M2 3h2.2a1 1 0 0 1 1 .8L5.7 6H21l-1.9 6.6a2 2 0 0 1-1.9 1.4H8.1a2 2 0 0 1-1.9-1.5L4 5H2V3zm6 13.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm9 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
    aliases: ['cart', 'mart', 'hypermarket', 'minimart'],
  },
  {
    key: 'grocery',
    label: 'Grocery',
    category: 'shop_customers',
    path: 'M6.5 9l4.7-5.5a1 1 0 0 1 1.6 0L17.5 9H20a1 1 0 0 1 1 1.2l-1.7 8.2A2 2 0 0 1 17.3 20H6.7a2 2 0 0 1-2-1.6L3 10.2A1 1 0 0 1 4 9h2.5zm2.4 0h6.2L12 5.4 8.9 9zM9 13v4h2v-4H9zm4 0v4h2v-4h-2z',
    fillRule: 'evenodd',
    aliases: ['basket', 'provisions', 'grocer'],
  },
  {
    key: 'boutique',
    label: 'Boutique',
    category: 'shop_customers',
    path: 'M6 7V6a6 6 0 1 1 12 0v1h2a1 1 0 0 1 1 1v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a1 1 0 0 1 1-1h2zm2 0h8V6a4 4 0 1 0-8 0v1zm2 4a1 1 0 1 0-2 0 4 4 0 0 0 8 0 1 1 0 1 0-2 0 2 2 0 1 1-4 0z',
    fillRule: 'evenodd',
    aliases: ['bag', 'fashion', 'apparel', 'gift'],
  },
  {
    key: 'wholesale',
    label: 'Wholesale',
    category: 'shop_customers',
    path: 'M3 13h8v8H3v-8zm2 2v4h4v-4H5zm8-2h8v8h-8v-8zm2 2v4h4v-4h-4zM8 3h8v8H8V3zm2 2v4h4V5h-4z',
    fillRule: 'evenodd',
    aliases: ['bulk', 'distributor', 'stockist', 'dealer'],
  },
  {
    key: 'cash_cod',
    label: 'Cash / COD',
    category: 'shop_customers',
    path: 'M2 6h20v12H2V6zm10 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6zm-7 1v4h2v-4H5zm12 0v4h2v-4h-2z',
    fillRule: 'evenodd',
    aliases: ['cash', 'cod', 'payment', 'collection'],
  },
  {
    key: 'pos_outlet',
    label: 'POS / Card',
    category: 'shop_customers',
    path: 'M2 6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6zm2 2v2h16V8H4zm2 6v2h5v-2H6z',
    fillRule: 'evenodd',
    aliases: ['card', 'pos', 'credit', 'merchant'],
  },
  {
    key: 'kiosk',
    label: 'Kiosk / Stall',
    category: 'shop_customers',
    path: 'M3 4h18l1 5a2.5 2.5 0 0 1-2.5 2.5A2.5 2.5 0 0 1 17 9a2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1-2.5 2.5A2.5 2.5 0 0 1 2 9l1-5zm1 9h16v7h-2v-5H6v5H4v-7z',
    aliases: ['stall', 'booth', 'market', 'stand'],
  },
  {
    key: 'pharmacy',
    label: 'Pharmacy',
    category: 'shop_customers',
    path: 'M7 3h10v2.5H7V3zm1 3.5h8a2 2 0 0 1 2 2V19a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V8.5a2 2 0 0 1 2-2zm3 3.5v2.5H8.5v2H11V17h2v-2.5h2.5v-2H13V10h-2z',
    fillRule: 'evenodd',
    aliases: ['chemist', 'drugstore', 'dispensary'],
  },
  {
    key: 'electronics',
    label: 'Electronics',
    category: 'shop_customers',
    path: 'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm1 3v12h8V5H8zm4 13.5a1 1 0 1 0 0 2 1 1 0 0 0 0-2z',
    fillRule: 'evenodd',
    aliases: ['mobile', 'phone', 'tech', 'gadget'],
  },
  {
    key: 'bakery',
    label: 'Tea & Cafe',
    category: 'shop_customers',
    path: 'M4 8h12a2 2 0 0 1 2 2v1h1.5a2.5 2.5 0 0 1 0 5H18v1a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8zm14 4v2h1.5a1 1 0 0 0 0-2H18zM7 3h2v3H7V3zm4 0h2v3h-2V3z',
    fillRule: 'evenodd',
    aliases: ['tea', 'coffee', 'cafe_shop', 'hotel'],
  },
  {
    key: 'cake',
    label: 'Cake Shop',
    category: 'shop_customers',
    path: 'M12 2c1 1.2 1.4 2 1.4 2.7a1.4 1.4 0 1 1-2.8 0C10.6 4 11 3.2 12 2zm-1 4.5h2V8h3a2 2 0 0 1 2 2v2H6v-2a2 2 0 0 1 2-2h3V6.5zM4 13h16a1.5 1.5 0 0 1 1.5 1.5V19H2.5v-4.5A1.5 1.5 0 0 1 4 13zm-2 7h20v1.5H2V20z',
    aliases: ['cake', 'cake_shop', 'birthday_cake', 'gateau', 'bakery_cake'],
  },
  {
    key: 'bread_bakery',
    label: 'Bakery / Bread',
    category: 'shop_customers',
    path: 'M5.5 6.5h13a3.5 3.5 0 0 1 1 6.85V18a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-4.65a3.5 3.5 0 0 1 1-6.85zm3 3l1.5 3h1.6l-1.5-3H8.5zm4 0l1.5 3h1.6l-1.5-3h-1.6z',
    fillRule: 'evenodd',
    aliases: ['bakery_shop', 'bread', 'loaf', 'patisserie', 'bekary'],
  },
  {
    key: 'cupcake',
    label: 'Cupcake',
    category: 'shop_customers',
    path: 'M12 2.5a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 0 1 0-3.2zM7.5 6.5c1.2-1 2.8-1.5 4.5-1.5s3.3.5 4.5 1.5c2 0 3.5 1.5 3.5 3.3 0 1.2-.8 2.2-2 2.2H6c-1.2 0-2-1-2-2.2 0-1.8 1.5-3.3 3.5-3.3zm-2 7h13l-1.6 7a1.5 1.5 0 0 1-1.5 1.2H8.6a1.5 1.5 0 0 1-1.5-1.2l-1.6-7zm3.8 1.8l.7 4.5h1.3l-.5-4.5H9.3zm3.4 0l-.5 4.5h1.3l.7-4.5h-1.5z',
    fillRule: 'evenodd',
    aliases: ['cupcake', 'muffin', 'pastry', 'sweet'],
  },
  {
    key: 'donut_pastry',
    label: 'Pastry / Donut',
    category: 'shop_customers',
    path: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 5.8a3.2 3.2 0 1 1 0 6.4 3.2 3.2 0 0 1 0-6.4zM8.5 5.8a1 1 0 1 1 0 2 1 1 0 0 1 0-2zm6.5.5a1 1 0 1 1 0 2 1 1 0 0 1 0-2zm2.5 5a1 1 0 1 1 0 2 1 1 0 0 1 0-2z',
    fillRule: 'evenodd',
    aliases: ['donut', 'doughnut', 'sweet_shop', 'confectionery'],
  },
  {
    key: 'ice_cream',
    label: 'Dessert / Cone',
    category: 'shop_customers',
    path: 'M12 3a4.5 4.5 0 0 0-4.5 4.5c0 .4.05.8.15 1.17A2 2 0 0 0 8 12h8a2 2 0 0 0 .35-3.33c.1-.37.15-.77.15-1.17A4.5 4.5 0 0 0 12 3zM8.2 13.3h7.6L12 22l-3.8-8.7z',
    aliases: ['ice_cream', 'gelato', 'dessert', 'parlor'],
  },
  {
    key: 'order_bag',
    label: 'Order / Sale',
    category: 'shop_customers',
    path: 'M3 4.5A1.5 1.5 0 0 1 4.5 3H11l9.3 9.3a1.8 1.8 0 0 1 0 2.5l-5.5 5.5a1.8 1.8 0 0 1-2.5 0L3 11V4.5zm4 2a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z',
    fillRule: 'evenodd',
    aliases: ['order', 'sale', 'tag', 'promo'],
  },
  {
    key: 'outlet_branch',
    label: 'Showroom',
    category: 'shop_customers',
    path: 'M3 5h18v3l-1.5 2H4.5L3 8V5zm1 6h16v9H4v-9zm3 2v4h4v-4H7zm6 0v7h4v-7h-4z',
    fillRule: 'evenodd',
    aliases: ['showroom', 'outlet', 'branch', 'agency'],
  },

  // --- Logistics & Fleet Category (8 icons) ---
  {
    key: 'depot',
    label: 'Depot',
    category: 'logistics',
    path: 'M3 9.5L12 4l9 5.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1V9.5z',
    aliases: ['warehouse', 'hub'],
  },
  {
    key: 'delivery',
    label: 'Dropoff',
    category: 'logistics',
    path: 'M12 2l8.5 4.5v11L12 22l-8.5-4.5v-11L12 2zm0 2.3L6 7.4l6 3.1 6-3.1-6-3.1zm-6.5 5v6.9l5.5 2.9v-6.9L5.5 9.3zm13 0L13 12.2v6.9l5.5-2.9V9.3z',
    aliases: ['parcel', 'package', 'dropoff'],
  },
  {
    key: 'truck',
    label: 'Fleet',
    category: 'logistics',
    path: 'M2 6h12v9H2V6zm12 3h4.2l2.8 3.2V15h-7V9zm-8.5 9a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm11 0a2 2 0 1 1 0-4 2 2 0 0 1 0 4z',
    aliases: ['van', 'lorry', 'vehicle'],
  },
  {
    key: 'flag',
    label: 'Checkpoint',
    category: 'logistics',
    path: 'M5 3v18h2v-7h11l-2.5-4.5L18 5H7V3H5z',
    aliases: ['junction', 'milestone'],
  },
  {
    key: 'pin',
    label: 'Waypoint',
    category: 'logistics',
    path: 'M12 2a6.5 6.5 0 0 0-6.5 6.5c0 4.6 6.5 13.5 6.5 13.5s6.5-8.9 6.5-13.5A6.5 6.5 0 0 0 12 2zm0 9a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z',
    fillRule: 'evenodd',
    aliases: ['marker', 'stop'],
  },
  {
    key: 'fuel',
    label: 'Fuel / EV',
    category: 'logistics',
    path: 'M4 4h9v16H4V4zm2 2v5h5V6H6zm9 2h2.5l2.5 2.5V17a2 2 0 0 1-4 0v-4h-1V8z',
    fillRule: 'evenodd',
    aliases: ['petrol', 'gas', 'diesel'],
  },
  {
    key: 'wrench',
    label: 'Service',
    category: 'logistics',
    path: 'M20.7 7.3a5.5 5.5 0 0 1-7.4 7.4L6.8 21.2a1.8 1.8 0 0 1-2.5-2.5l6.5-6.5a5.5 5.5 0 0 1 7.4-7.4l-3 3 2.5 2.5 3-3z',
    aliases: ['garage', 'repair', 'maintenance'],
  },
  {
    key: 'anchor',
    label: 'Terminal',
    category: 'logistics',
    path: 'M11 3a2 2 0 1 1 2 0v2h3v2h-3v8.8A5.5 5.5 0 0 0 18 11h2a7.5 7.5 0 0 1-16 0h2a5.5 5.5 0 0 0 5 4.8V7H8V5h3V3z',
    aliases: ['port', 'harbor'],
  },

  // --- Places & Alerts Category (7 icons) ---
  {
    key: 'star',
    label: 'Priority',
    category: 'places',
    path: 'M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9L12 2.5z',
    aliases: ['featured', 'important'],
  },
  {
    key: 'food',
    label: 'Restaurant',
    category: 'places',
    path: 'M6 3v7a3 3 0 0 0 2 2.8V21h2v-8.2A3 3 0 0 0 12 10V3h-2v5H8V3H6zm9 0v10h2v8h2V3h-4z',
    aliases: ['dining', 'lunch', 'cafe'],
  },
  {
    key: 'medical',
    label: 'Medical',
    category: 'places',
    path: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3z',
    aliases: ['clinic', 'hospital'],
  },
  {
    key: 'office',
    label: 'Office',
    category: 'places',
    path: 'M4 21V3h10v6h6v12H4zm3-14v2h2V7H7zm0 4v2h2v-2H7zm0 4v2h2v-2H7zm8-3v2h2v-2h-2zm0 4v2h2v-2h-2z',
    fillRule: 'evenodd',
    aliases: ['hq', 'corporate', 'building'],
  },
  {
    key: 'home',
    label: 'Residential',
    category: 'places',
    path: 'M12 3L2 12h3v9h5v-6h4v6h5v-9h3L12 3z',
    aliases: ['house', 'residence'],
  },
  {
    key: 'camera',
    label: 'Survey',
    category: 'places',
    path: 'M4 7h3l2-2h6l2 2h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zm8 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
    fillRule: 'evenodd',
    aliases: ['photo', 'inspection'],
  },
  {
    key: 'warning',
    label: 'Hazard',
    category: 'places',
    path: 'M12 3L2 20h20L12 3zm-1 6h2v5h-2V9zm0 7h2v2h-2v-2z',
    fillRule: 'evenodd',
    aliases: ['alert', 'caution'],
  },
];

export const ICON_BY_KEY: Record<MapIconKey, IconDefinition> = MAP_ICON_SET.reduce(
  (acc, item) => {
    acc[item.key] = item;
    return acc;
  },
  {} as Record<MapIconKey, IconDefinition>
);

export function resolveIconKey(raw: string): MapIconKey {
  const normalized = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!normalized) return 'pin';
  if (normalized in ICON_BY_KEY) {
    return normalized as MapIconKey;
  }
  const byLabelOrAlias = MAP_ICON_SET.find(
    (item) =>
      item.label.toLowerCase().replace(/[\s/]+/g, '_') === normalized ||
      item.aliases?.includes(normalized)
  );
  return byLabelOrAlias ? byLabelOrAlias.key : 'pin';
}

export const MapGlyphIcon: React.FC<{
  icon: MapIconKey;
  size?: number;
  className?: string;
}> = ({ icon, size = 16, className = '' }) => {
  const def = ICON_BY_KEY[icon] ?? ICON_BY_KEY.pin;
  const rule = def.fillRule ?? 'nonzero';
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d={def.path} fillRule={rule} clipRule={rule} />
    </svg>
  );
};

interface MarkerPinBadgeProps {
  icon: MapIconKey;
  iconSize?: MapIconSize;
  color: string;
  inactive?: boolean;
  selected?: boolean;
  sequenceNumber?: number | null;
  label?: string;
  showLabel?: boolean;
}

export const MarkerPinBadge: React.FC<MarkerPinBadgeProps> = ({
  icon,
  iconSize = 'regular',
  color,
  inactive = false,
  selected = false,
  sequenceNumber = null,
  label,
  showLabel = false,
}) => {
  const pinColor = inactive ? INACTIVE_CUSTOMER_COLOR : color;
  const scale = ICON_SIZE_SCALE[normalizeIconSize(iconSize)] ?? 1;
  const svgWidth = Math.round(36 * scale);
  const svgHeight = Math.round(42 * scale);
  const glyphSize = Math.max(9, Math.round(17 * scale));
  const glyphTop = Math.max(3, Math.round(7 * scale));
  const compactBadge = scale < 0.8;

  return (
    <div className="relative flex flex-col items-center select-none group cursor-grab active:cursor-grabbing">
      {showLabel && label && (
        <div
          className={`mb-1 max-w-[150px] truncate rounded px-1.5 py-0.5 text-[11px] font-medium shadow-sm pointer-events-none ${
            inactive
              ? 'bg-slate-600/95 text-slate-100 line-through decoration-slate-300'
              : 'bg-slate-900/90 text-white'
          }`}
        >
          {label}
        </div>
      )}
      <div
        className={`relative flex items-center justify-center transition-transform duration-150 ${
          inactive ? 'opacity-80' : ''
        } ${selected ? 'scale-125' : 'group-hover:scale-110'}`}
      >
        <svg
          width={svgWidth}
          height={svgHeight}
          viewBox="0 0 36 42"
          fill="none"
          className="drop-shadow-md"
        >
          <path
            d="M18 1C8.611 1 1 8.611 1 18c0 11.4 17 23 17 23s17-11.6 17-23C35 8.611 27.389 1 18 1z"
            fill={pinColor}
            stroke={selected ? '#0F172A' : inactive ? '#CBD5E1' : '#FFFFFF'}
            strokeWidth={selected ? '2.5' : '2'}
            strokeDasharray={inactive ? '4 2.5' : undefined}
          />
          <circle cx="18" cy="17.5" r="11" fill="#FFFFFF" fillOpacity={inactive ? '0.14' : '0.18'} />
        </svg>
        <div
          className="absolute left-1/2 -translate-x-1/2 text-white pointer-events-none"
          style={{ top: `${glyphTop}px` }}
        >
          <MapGlyphIcon icon={icon} size={glyphSize} />
        </div>
        {sequenceNumber !== null && sequenceNumber > 0 && (
          <span
            className={`absolute -top-1.5 -right-1.5 rounded-full bg-slate-900 text-white font-mono font-semibold flex items-center justify-center border border-white shadow-sm tabular-nums ${
              compactBadge
                ? 'min-w-[14px] h-[14px] px-0.5 text-[8px]'
                : 'min-w-[18px] h-[18px] px-1 text-[10px]'
            }`}
          >
            {sequenceNumber}
          </span>
        )}
        {inactive && (
          <span
            title="Inactive Shop"
            className={`absolute -top-1 -left-1 rounded-full bg-slate-800 text-slate-200 font-bold flex items-center justify-center border border-white shadow-sm ${
              compactBadge ? 'w-3 h-3 text-[7px]' : 'w-4 h-4 text-[9px]'
            }`}
          >
            –
          </span>
        )}
      </div>
    </div>
  );
};
