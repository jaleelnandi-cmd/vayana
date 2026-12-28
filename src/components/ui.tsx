import type { ButtonHTMLAttributes, ReactNode } from "react";
import { ArrowLeft } from "lucide-react";

const cx = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(" ");

const STYLES = {
  brand: "bg-brand text-on-brand hover:brightness-110",
  marker: "bg-marker text-on-marker hover:brightness-95",
  plain: "border border-line bg-card text-ink hover:border-brand",
};

export function Button({
  tone = "plain",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: keyof typeof STYLES }) {
  return (
    <button
      type="button"
      className={cx(
        "inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl px-5 py-2 text-base font-semibold transition active:scale-[.98] disabled:opacity-50",
        STYLES[tone],
        className,
      )}
      {...props}
    />
  );
}

export function IconButton({
  label,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx(
        "grid size-11 shrink-0 place-items-center rounded-full transition hover:bg-ink/10 active:scale-95 disabled:opacity-40",
        className,
      )}
      {...props}
    />
  );
}

/** Two or more joined buttons where exactly one is active. */
export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; lang?: string }[];
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cx("flex rounded-2xl bg-ink/8 p-1", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          lang={o.lang}
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={cx(
            "min-h-10 flex-1 rounded-xl px-2.5 text-[.95rem] font-semibold transition",
            o.value === value ? "bg-card text-ink shadow-sm" : "text-muted hover:text-ink",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function TopBar({
  title,
  onBack,
  children,
}: {
  title: string;
  onBack: () => void;
  children?: ReactNode;
}) {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-bg pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex h-14 max-w-3xl items-center gap-1 px-2 md:h-16">
        <IconButton label="Back to home" onClick={onBack}>
          <ArrowLeft />
        </IconButton>
        <h1 className="min-w-0 flex-1 truncate font-display text-lg font-semibold">{title}</h1>
        {children}
      </div>
    </header>
  );
}
