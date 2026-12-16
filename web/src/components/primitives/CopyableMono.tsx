import { MonoText } from "@/components/primitives/MonoText";

export interface CopyableMonoProps {
  value: string;
  label?: string;
  className?: string;
}

/** Backward-compatible wrapper: monospace value plus one-click copy action. */
export function CopyableMono({ value, label, className }: CopyableMonoProps) {
  return <MonoText value={value} label={label} copyable className={className} />;
}
