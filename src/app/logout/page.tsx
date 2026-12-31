import { logoutAction } from "@/server/actions/auth";

export const metadata = { robots: { index: false } };

export default function Logout() {
  return (
    <form action={logoutAction} className="mx-auto max-w-sm text-center">
      <h1 className="mb-4 text-2xl font-bold">Sign out?</h1>
      <button className="btn-primary">Sign out</button>
    </form>
  );
}
