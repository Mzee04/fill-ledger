export default function Loading() {
  return (
    <div aria-busy="true" aria-live="polite">
      <span style={{ position: "absolute", left: -9999 }}>Loading</span>
      <div className="skeleton" style={{ height: 34, width: 280, marginBottom: 18 }} />
      <div className="grid kpis">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="skeleton" style={{ height: 96 }} />
        ))}
      </div>
      <div className="skeleton" style={{ height: 260, marginTop: 16 }} />
    </div>
  );
}
