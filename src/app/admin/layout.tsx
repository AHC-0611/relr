import { requireUser } from "@/server/session";
import { notFound, redirect } from "next/navigation";
import { config } from "@/lib/config";

export const metadata = { robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (!config.adminUiEnabled) notFound();
  const u = await requireUser("/admin");
  if (u.staffRole === "none") redirect("/");
  const links = [
    ["/admin", "Overview"],
    ["/admin/queue", "Queue"],
    ["/admin/disputes", "Disputes"],
    ["/admin/users", "Reviewers"],
    ["/admin/audit", "Audit"],
    ["/admin/dev", "Dev toggles"],
  ];
  return (
    <div className="space-y-6">
      <nav className="flex flex-wrap items-center gap-1 border-b border-paper-line pb-3 text-sm">
        <span className="eyebrow mr-3">Admin · {u.staffRole}</span>
        {links.map(([href, label]) => (
          <a key={href} href={href} className="btn-quiet">{label}</a>
        ))}
      </nav>
      {children}
    </div>
  );
}
