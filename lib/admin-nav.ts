import {
  LayoutDashboard,
  Users,
  UserCheck,
  Building2,
  Briefcase,
  FolderTree,
  Coins,
  Banknote,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

/**
 * Admin pages whose body owns the scrolling at desktop sizes (lg wide, >= 700px tall): the
 * header and toolbar stay put and only the table/list scrolls. Every other admin page keeps
 * the normal document scroll. Read by app/admin/layout.tsx and app/admin/template.tsx.
 */
export const ADMIN_DESKTOP_LOCK = [
  '/admin/bookings',
  '/admin/brands/review',
  '/admin/categories',
  '/admin/kols/review',
  '/admin/users',
  '/admin/withdrawals',
];

export const ADMIN_NAV: Array<{ href: string; label: string; icon: LucideIcon; exact?: boolean }> = [
  { href: '/admin', label: 'Tổng quan', icon: LayoutDashboard, exact: true },
  { href: '/admin/users', label: 'Người dùng', icon: Users },
  { href: '/admin/kols/review', label: 'Duyệt KOL', icon: UserCheck },
  { href: '/admin/brands/review', label: 'Duyệt Brand', icon: Building2 },
  { href: '/admin/bookings', label: 'Booking', icon: Briefcase },
  { href: '/admin/categories', label: 'Danh mục', icon: FolderTree },
  { href: '/admin/commission', label: 'Hoa hồng', icon: Coins },
  { href: '/admin/withdrawals', label: 'Rút ngân hàng', icon: Banknote },
];
