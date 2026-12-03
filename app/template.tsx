/** Re-mounts per navigation so every page fades in (see `.kol-page` in globals.css). */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="kol-page">{children}</div>;
}
