export const SECTIONS = [
  { id: 'requests', label: 'Requests' },
  { id: 'events', label: 'Events' },
  { id: 'products', label: 'Products' },
  { id: 'orders', label: 'Orders' },
  { id: 'users', label: 'Users' },
  { id: 'subscribers', label: 'Subscribers' },
  { id: 'analytics', label: 'Analytics' },
] as const;
export type Section = (typeof SECTIONS)[number]['id'];

/** What every section component receives from the shell. */
export interface SectionProps {
  /** Toolbar search text (⌘K focuses it). Sections filter their own data with it. */
  query: string;
  /** Toolbar slot: render section controls here with createPortal. Null until mounted. */
  tools: HTMLElement | null;
  /** Empty the toolbar search (for "Clear filters"). */
  clearQuery: () => void;
}
