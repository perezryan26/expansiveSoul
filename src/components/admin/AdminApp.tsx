// Admin shell (SPEC §9.1): translucent sidebar, toolbar (title, search, section controls),
// content. Bottom tab bar on mobile. Sections are routed client-side under /admin/*.
import {
  CalendarDays,
  ChartLine,
  Gem,
  Inbox,
  Mail,
  Package,
  Search,
  TriangleAlert,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import Toaster from '../ui/Toaster';
import SignOut from './SignOut';
import { SECTIONS, type Section, type SectionProps } from './sections';
import { Loading } from './ui';
import './admin.css';

const VIEWS: Record<Section, React.LazyExoticComponent<(p: SectionProps) => ReactNode>> = {
  requests: lazy(() => import('./Requests')),
  events: lazy(() => import('./Events')),
  products: lazy(() => import('./Products')),
  orders: lazy(() => import('./Orders')),
  users: lazy(() => import('./Users')),
  subscribers: lazy(() => import('./Subscribers')),
  analytics: lazy(() => import('./Analytics')),
};
const ICONS: Record<Section, LucideIcon> = {
  requests: Inbox,
  events: CalendarDays,
  products: Gem,
  orders: Package,
  users: Users,
  subscribers: Mail,
  analytics: ChartLine,
};

interface Props {
  section: Section;
  badges: { requests: number; orders: number; emailFailures: number; webhookFailures: number };
  email: string;
  /** When Access issued this session (epoch ms). */
  signedInAt: number;
  /** Astro slot: the shared theme toggle. */
  theme?: ReactNode;
}

export default function AdminApp({ section: initial, badges, email, signedInAt, theme }: Props) {
  const [section, setSection] = useState(initial);
  const [query, setQuery] = useState('');
  const [tools, setTools] = useState<HTMLElement | null>(null);
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onPop = () => {
      const s = location.pathname.split('/')[2] as Section;
      if (SECTIONS.some((x) => x.id === s)) setSection(s);
    };
    // ⌘K / Ctrl+K focuses search (SPEC §9.1).
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        search.current?.focus();
        search.current?.select();
      }
    };
    addEventListener('popstate', onPop);
    addEventListener('keydown', onKey);
    return () => {
      removeEventListener('popstate', onPop);
      removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => {
    setQuery('');
    document.title = `${SECTIONS.find((s) => s.id === section)?.label} · Admin`;
  }, [section]);

  const go = (e: React.MouseEvent, s: Section) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    if (s === section) return;
    history.pushState(null, '', `/admin/${s}`);
    setSection(s);
  };

  const label = SECTIONS.find((s) => s.id === section)?.label ?? '';
  const View = VIEWS[section];
  const count = (s: Section) =>
    s === 'requests' ? badges.requests : s === 'orders' ? badges.orders : 0;
  const failures = badges.emailFailures + badges.webhookFailures;

  return (
    <div className="admin" data-admin>
      <aside className="admin-sidebar glass" aria-label="Admin">
        <p className="admin-brand">Admin</p>
        <nav aria-label="Sections">
          <ul>
            {SECTIONS.map((s) => {
              const Icon = ICONS[s.id];
              const n = count(s.id);
              return (
                <li key={s.id}>
                  <a
                    href={`/admin/${s.id}`}
                    aria-current={s.id === section ? 'page' : undefined}
                    onClick={(e) => go(e, s.id)}
                  >
                    <Icon size={18} strokeWidth={1.5} aria-hidden="true" />
                    <span className="nav-label">{s.label}</span>
                    {n > 0 && (
                      <span className="nav-badge tabular" aria-label={`${n} need attention`}>
                        {n}
                      </span>
                    )}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
        {failures > 0 && (
          <p className="admin-alert" role="status">
            <TriangleAlert size={16} strokeWidth={1.5} aria-hidden="true" />
            <span>
              {badges.webhookFailures > 0 &&
                `${badges.webhookFailures} webhook ${badges.webhookFailures === 1 ? 'failure' : 'failures'}`}
              {badges.webhookFailures > 0 && badges.emailFailures > 0 && ' · '}
              {badges.emailFailures > 0 &&
                `${badges.emailFailures} failed ${badges.emailFailures === 1 ? 'email' : 'emails'}`}{' '}
              this week. Details are in Workers Logs.
            </span>
          </p>
        )}
        <div className="admin-sidebar-foot">
          <span className="caption admin-email" title={email}>
            {email}
          </span>
          {theme}
        </div>
      </aside>

      <div className="admin-main">
        <header className="admin-toolbar glass">
          <h1 className="admin-title">{label}</h1>
          <div className="admin-tools" ref={setTools} />
          <label className="admin-search">
            <Search size={16} strokeWidth={1.5} aria-hidden="true" />
            <span className="visually-hidden">Search {label}</span>
            <input
              ref={search}
              type="search"
              className="input"
              placeholder="Search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && (setQuery(''), e.currentTarget.blur())}
            />
            <kbd className="caption" aria-hidden="true">
              ⌘K
            </kbd>
          </label>
          <SignOut signedInAt={signedInAt} />
        </header>
        <div className="admin-content" id="admin-content">
          <Suspense fallback={<Loading />}>
            <View key={section} query={query} tools={tools} clearQuery={() => setQuery('')} />
          </Suspense>
        </div>
      </div>
      <Toaster />
    </div>
  );
}
