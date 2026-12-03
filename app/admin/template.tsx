/**
 * The admin layout (header + tab bar) persists between admin pages, so only the
 * page body re-mounts here and fades in (see `.kol-page` in globals.css).
 */
export default function AdminTemplate({ children }: { children: React.ReactNode }) {
  return <div className="kol-page">{children}</div>;
}
