"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export type SideItem = { href: string; label: string; badge?: number; calm?: boolean };

/** A list of sidebar links. The page you are on is marked so you always know where you are. */
export default function SideNav({ items }: { items: SideItem[] }) {
  const path = usePathname() || "/";
  const on = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));
  return (
    <nav className="sidelinks">
      {items.map((i) => (
        <Link key={i.href} href={i.href} className={on(i.href) ? "on" : ""} aria-current={on(i.href) ? "page" : undefined}>
          <span>{i.label}</span>
          {i.badge ? <span className={"badge" + (i.calm ? " calm" : "")}>{i.badge}</span> : null}
        </Link>
      ))}
    </nav>
  );
}
