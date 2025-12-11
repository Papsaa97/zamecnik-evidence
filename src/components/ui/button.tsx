import * as React from "react";

type Variant = "default" | "outline" | "ghost";
type Size = "default" | "sm" | "icon";

interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

const base =
  "inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2 focus:ring-offset-slate-950 disabled:opacity-50 disabled:pointer-events-none";

const variants: Record<Variant, string> = {
  default: "bg-emerald-500 text-slate-950 hover:bg-emerald-600",
  outline:
    "border border-slate-700 bg-slate-900 text-slate-100 hover:bg-slate-800",
  ghost: "bg-transparent text-slate-100 hover:bg-slate-800/60",
};

const sizes: Record<Size, string> = {
  default: "h-9 px-3 py-1",
  sm: "h-7 px-2 text-xs",
  icon: "h-9 w-9",
};

export function Button({
  className = "",
  variant = "default",
  size = "default",
  ...props
}: ButtonProps) {
  return (
    <button
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    />
  );
}
