import * as React from "react";

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className = "", ...props }, ref) => {
    return (
      <input
        ref={ref}
        className={`flex h-9 w-full rounded-md border border-slate-700 bg-slate-950 px-2 text-sm text-slate-100 shadow-sm outline-none focus:ring-2 focus:ring-emerald-500 ${className}`}
        {...props}
      />
    );
  }
);

Input.displayName = "Input";
