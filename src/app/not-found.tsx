export default function NotFound() {
  return (
    <div className="py-16 text-center">
      <h1 className="text-3xl font-bold">Not found</h1>
      <p className="mt-2 text-ink-soft">That page doesn't exist or isn't public.</p>
      <a href="/" className="btn-secondary mt-6">Go home</a>
    </div>
  );
}
