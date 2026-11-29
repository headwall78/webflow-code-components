import * as React from "react";
// Plain CSS is fine here: code components render inside Shadow DOM,
// so class names can't leak into (or be hit by) the Webflow site's styles.
import "./Tag.css";

export interface TagProps {
  label: string;
  variant?: "Light" | "Dark" | "Outline";
}

export function Tag({ label, variant = "Light" }: TagProps) {
  return <span className={`tag tag--${variant.toLowerCase()}`}>{label}</span>;
}
