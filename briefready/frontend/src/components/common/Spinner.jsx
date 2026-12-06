export default function Spinner({ className = "" }) {
  return (
    <span
      className={`droplet-spinner ${className}`}
      role="status"
      aria-label="Loading"
    >
      <span />
      <span />
      <span />
    </span>
  );
}
