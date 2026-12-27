export const CATEGORIES = [
  { value: 'id_card', label: 'ID Card' },
  { value: 'electronics', label: 'Electronics' },
  { value: 'bottle', label: 'Bottle' },
  { value: 'keys', label: 'Keys' },
  { value: 'bag', label: 'Bag' },
  { value: 'wallet', label: 'Wallet' },
  { value: 'books', label: 'Books' },
  { value: 'clothing', label: 'Clothing' },
  { value: 'other', label: 'Other' },
];

export const CATEGORY_LABELS = Object.fromEntries(
  CATEGORIES.map((category) => [category.value, category.label])
);

export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const MAX_RAW_IMAGE_BYTES = 15 * 1024 * 1024;
export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export const STATUS_STYLES = {
  lost: 'bg-rose-50 text-rose-800 border-rose-200',
  found: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  open: 'bg-neutral-100 text-neutral-800 border-neutral-300',
  claimed: 'bg-blue-50 text-blue-800 border-blue-200',
  resolved: 'bg-neutral-100 text-neutral-600 border-neutral-300',
  archived: 'bg-neutral-100 text-neutral-600 border-neutral-300',
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  needs_info: 'bg-amber-50 text-amber-800 border-amber-200',
  approved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  rejected: 'bg-rose-50 text-rose-800 border-rose-200',
  suggested: 'bg-blue-50 text-blue-800 border-blue-200',
  confirmed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  dismissed: 'bg-neutral-100 text-neutral-600 border-neutral-300',
};

export const STATUS_LABELS = {
  lost: 'LOST',
  found: 'FOUND',
  open: 'OPEN',
  claimed: 'CLAIMED',
  resolved: 'RESOLVED',
  archived: 'ARCHIVED',
  pending: 'PENDING',
  needs_info: 'NEEDS INFO',
  approved: 'APPROVED',
  rejected: 'REJECTED',
  suggested: 'SUGGESTED',
  confirmed: 'CONFIRMED',
  dismissed: 'DISMISSED',
};

export function formatShortDate(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}
