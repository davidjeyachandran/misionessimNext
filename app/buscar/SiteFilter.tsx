import type { Scope } from "./search-api";

const OPTIONS: Array<{ value: Scope; label: string }> = [
  { value: "all", label: "Todos" },
  { value: "sim", label: "Misiones SIM" },
  { value: "historias", label: "Historias" },
];

/** «Todos · Misiones SIM · Historias», as native radios (keyboard and screen-reader friendly). */
export function SiteFilter({ value, onChange }: { value: Scope; onChange: (scope: Scope) => void }) {
  return (
    <fieldset className="mt-3 flex flex-wrap items-center gap-2 text-sm">
      <legend className="sr-only">Buscar en</legend>
      {OPTIONS.map((o) => (
        <label
          key={o.value}
          className="cursor-pointer rounded-full border border-hairline px-3 py-1 text-muted transition-colors has-[:checked]:border-brand has-[:checked]:bg-brand has-[:checked]:text-white has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand/40"
        >
          <input
            type="radio"
            name="sitio"
            value={o.value}
            checked={value === o.value}
            onChange={() => onChange(o.value)}
            className="sr-only"
          />
          {o.label}
        </label>
      ))}
    </fieldset>
  );
}
