import type { LucideIcon } from "lucide-react";
import { type ButtonHTMLAttributes, type ReactNode, forwardRef } from "react";
import { Tooltip } from "./Tooltip";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** `primary`: the one main action of a view (the accent); `secondary` (default); `ghost`: toolbar-like; `danger`: destructive. */
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
  /** A lucide icon before the label. */
  icon?: LucideIcon;
  /** Shown in a tooltip with the button's title. */
  shortcut?: string;
  /** Tooltip text (defaults to none for labelled buttons). */
  tip?: ReactNode;
  children?: ReactNode;
}

/** A text button. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({ variant = "secondary", size = "md", icon: Icon, shortcut, tip, className, children, type = "button", ...rest }, ref) {
  const button = (
    <button ref={ref} type={type} className={`ui-button ui-button-${variant} ui-button-${size} ${className ?? ""}`} {...rest}>
      {Icon ? <Icon size={size === "sm" ? 14 : 15} strokeWidth={1.75} aria-hidden /> : null}
      {children !== undefined ? <span>{children}</span> : null}
    </button>
  );
  return tip || shortcut ? (
    <Tooltip label={tip ?? children} shortcut={shortcut}>
      {button}
    </Tooltip>
  ) : (
    button
  );
});

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  icon: LucideIcon;
  /** Accessible name and tooltip. */
  label: string;
  shortcut?: string;
  /** A toggled-on state (`aria-pressed`). */
  active?: boolean;
  size?: "sm" | "md" | "lg";
  tooltipSide?: "top" | "bottom" | "left" | "right";
}

/** An icon-only button with a tooltip naming it (and its shortcut). */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton({ icon: Icon, label, shortcut, active, size = "md", tooltipSide = "bottom", className, type = "button", ...rest }, ref) {
  return (
    <Tooltip label={label} shortcut={shortcut} side={tooltipSide}>
      <button ref={ref} type={type} aria-label={label} aria-pressed={active === undefined ? undefined : active} className={`ui-icon-button ui-icon-button-${size} ${active ? "is-active" : ""} ${className ?? ""}`} {...rest}>
        <Icon size={size === "lg" ? 20 : size === "sm" ? 14 : 16} strokeWidth={1.75} aria-hidden />
      </button>
    </Tooltip>
  );
});
