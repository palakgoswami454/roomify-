export default function Wordmark({ className = "" }) {
  return (
    <span className={`font-display text-[1.7rem] font-semibold leading-none tracking-tight text-olive ${className}`}>
      roomify<span className="text-brass">.</span>
    </span>
  );
}
