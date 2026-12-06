import Spinner from "./Spinner";
import Icon from "./Icon";

const VARIANTS = {
  primary: "glass-indigo hover:-translate-y-px",
  glass: "glass-panel text-ink hover:-translate-y-px",
  ghost: "text-muted hover:text-ink hover:bg-ink/5",
  danger:
    "border border-missing/30 bg-missing/10 text-missing-ink hover:bg-missing/20",
};
const SIZES = {
  sm: "h-9 px-3.5 text-[13px]",
  md: "h-11 px-5 text-sm",
  lg: "h-12 px-6 text-[15px]",
};

export default function Button({
  as: Tag = "button",
  variant = "primary",
  size = "md",
  loading = false,
  icon,
  className = "",
  children,
  disabled,
  ...rest
}) {
  const isButton = Tag === "button";
  return (
    <Tag
      {...(isButton
        ? { type: rest.type || "button", disabled: disabled || loading }
        : {})}
      className={`inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-full font-semibold transition-[transform,background-color,box-shadow,color] duration-150 ease-out active:scale-[0.96] disabled:pointer-events-none disabled:opacity-50 ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
      {...rest}
    >
      {loading ? <Spinner /> : icon ? <Icon name={icon} size={16} /> : null}
      {children}
    </Tag>
  );
}
