import { modelFamily } from "@/lib/model-family";

export function ModelBadge({ platform = "", name = "", slug = "" }) {
  const family = modelFamily({ platform, name, slug });
  if (!family) return null;
  const title = family.inferred ? `${family.label}, guessed from the name` : family.label;
  return (
    <span className={`model-badge model-${family.id}`} title={title}>
      {family.label}
      {family.inferred ? <span className="sr-only">, guessed from the name</span> : null}
    </span>
  );
}
