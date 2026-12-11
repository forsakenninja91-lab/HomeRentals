// Material Symbols icon (font loaded in index.html). Names match the glyphs used in the Figma file.
export default function Icon({ name, size = 18, filled = false, className = '' }) {
  return (
    <span
      className={`material-symbols-outlined ${className}`}
      style={{ fontSize: size, fontVariationSettings: filled ? "'FILL' 1" : "'FILL' 0" }}
      aria-hidden="true"
    >
      {name}
    </span>
  );
}
