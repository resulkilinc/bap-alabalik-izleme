export default function Loading() {
  return (
    <div className="mx-auto flex max-w-[1440px] flex-col gap-4 px-4 py-6 sm:px-6" aria-busy="true" aria-label="Yükleniyor">
      <div className="skeleton h-40 w-full" />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="skeleton h-64" />
        <div className="skeleton h-64" />
        <div className="skeleton h-64" />
      </div>
    </div>
  );
}
