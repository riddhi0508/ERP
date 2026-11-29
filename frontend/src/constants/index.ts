import type {
  Product,
  ProductCode,
  CapacityOption,
  DesignType,
  Variation,
} from '@/models';

export const APP_NAME = 'Rajyog Industries';
/** Shown under the name in the sidebar. */
export const APP_MODULE = 'ERP';

export const DESIGN_TYPES: DesignType[] = ['Detachable', 'Monoblock'];

export const VARIATIONS: Variation[] = ['GMP', 'Non GMP'];

export const PRODUCTS: Product[] = [
  {
    code: 'ANF',
    name: 'ANF',
    fullName: 'Agitated Nutsche Filter',
    description: 'Closed filtration system for hazardous & sterile product separation.',
    hasDesignType: true,
  },
  {
    code: 'ANFD',
    name: 'ANFD',
    fullName: 'Agitated Nutsche Filter Dryer',
    description: 'Combined filtration & vacuum drying under cGMP conditions.',
    hasDesignType: true,
  },
  {
    code: 'RCVD',
    name: 'RCVD',
    fullName: 'Rotary Cone Vacuum Dryer',
    description: 'Conical rotating dryer for heat-sensitive, free-flowing powders.',
    hasDesignType: false,
  },
  {
    code: 'RVPD',
    name: 'RVPD',
    fullName: 'Rotary Vacuum Paddle Dryer',
    description: 'Paddle-based vacuum dryer for solvent recovery & low-temperature drying.',
    hasDesignType: false,
  },
  {
    code: 'REACTOR',
    name: 'Reactor',
    fullName: 'Process Reactor',
    description: 'Jacketed reaction vessels for chemical & pharmaceutical synthesis.',
    hasDesignType: false,
  },
  {
    code: 'TANKS',
    name: 'Tanks',
    fullName: 'Storage Tanks',
    description: 'Vertical & horizontal storage tanks in SS316 / SS304 / IS2062.',
    hasDesignType: false,
  },
];

export const PRODUCT_CODE_LIST: ProductCode[] = PRODUCTS.map((p) => p.code);

// IMPORTANT: these capacities MUST match lib/capacity.dart in the Flutter app
// (values in KL, not liters) because get_anfd_3kl.php and any future
// get_<product>_<capacity>.php endpoints are keyed off these exact strings
// (e.g. "3kl" -> table `anfd_3kl`). The previous version of this file used
// invented liter-based values (100 L, 250 L, ...) that never matched any
// backend table, so BOM lookups always failed silently for every capacity.
//
// `id` doubles as the value sent to the backend (lowercased, no spaces).
export const CAPACITIES: Record<ProductCode, CapacityOption[]> = {
  ANF: [
    { id: '1kl', label: '1 KL', valueLiters: 1000 },
    { id: '1.5kl', label: '1.5 KL', valueLiters: 1500 },
    { id: '2kl', label: '2 KL', valueLiters: 2000 },
    { id: '3kl', label: '3 KL', valueLiters: 3000 },
    { id: '5kl', label: '5 KL', valueLiters: 5000 },
    { id: '6kl', label: '6 KL', valueLiters: 6000 },
    { id: '7kl', label: '7 KL', valueLiters: 7000 },
    { id: '10kl', label: '10 KL', valueLiters: 10000 },
  ],
  ANFD: [
    { id: '1kl', label: '1 KL', valueLiters: 1000 },
    { id: '1.5kl', label: '1.5 KL', valueLiters: 1500 },
    { id: '2kl', label: '2 KL', valueLiters: 2000 },
    { id: '3kl', label: '3 KL', valueLiters: 3000 },
    { id: '5kl', label: '5 KL', valueLiters: 5000 },
    { id: '6kl', label: '6 KL', valueLiters: 6000 },
    { id: '7kl', label: '7 KL', valueLiters: 7000 },
    { id: '10kl', label: '10 KL', valueLiters: 10000 },
  ],
  RCVD: [
    { id: '1kl', label: '1 KL', valueLiters: 1000 },
    { id: '1.5kl', label: '1.5 KL', valueLiters: 1500 },
    { id: '2kl', label: '2 KL', valueLiters: 2000 },
    { id: '2.5kl', label: '2.5 KL', valueLiters: 2500 },
    { id: '3kl', label: '3 KL', valueLiters: 3000 },
    { id: '4.5kl', label: '4.5 KL', valueLiters: 4500 },
  ],
  RVPD: [
    { id: '1kl', label: '1 KL', valueLiters: 1000 },
    { id: '1.5kl', label: '1.5 KL', valueLiters: 1500 },
    { id: '2kl', label: '2 KL', valueLiters: 2000 },
    { id: '5kl', label: '5 KL', valueLiters: 5000 },
    { id: '6kl', label: '6 KL', valueLiters: 6000 },
  ],
  // Flutter has no capacity picker for Reactor/Tanks (goes straight to a
  // placeholder "Reactor Page" screen) — keep this empty to match, rather
  // than inventing options the backend has no data for.
  REACTOR: [],
  TANKS: [],
};

export const MATERIAL_CATEGORIES = [
  'Metal',
  'Pipe',
  'Circle',
  'Patta',
  'Accessories',
] as const;