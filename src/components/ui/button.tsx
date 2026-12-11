import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"
import { Loader2 } from "lucide-react"
import { motion, type HTMLMotionProps } from "framer-motion"
import { cn } from "@/lib/utils"
import { springs } from "@/lib/motion"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap text-sm font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900/30 disabled:pointer-events-none disabled:opacity-50 select-none cursor-pointer",
  {
    variants: {
      variant: {
        default:
          "bg-slate-900 text-white shadow-xs hover:bg-slate-800 active:bg-slate-950 focus-visible:ring-slate-900/30",
        primary:
          "bg-slate-900 text-white shadow-xs hover:bg-slate-800 active:bg-slate-950 focus-visible:ring-slate-900/30",
        blue:
          "bg-[#1057FB] text-white shadow-xs hover:bg-blue-700 active:bg-blue-800",
        teal:
          "bg-[#0D9B97] text-white shadow-xs hover:bg-[#0b8380] hover:shadow-md",
        destructive:
          "bg-rose-600 text-white shadow-xs hover:bg-rose-700 active:bg-rose-800",
        outline:
          "border border-slate-200 bg-white text-slate-700 shadow-2xs hover:bg-slate-50 hover:border-slate-300 hover:text-slate-900",
        secondary:
          "bg-slate-100 text-slate-900 hover:bg-slate-200/80",
        ghost:
          "text-slate-700 hover:bg-slate-100 hover:text-slate-900",
        link:
          "text-slate-900 underline-offset-4 hover:underline",
        softNavy:
          "bg-slate-900/10 text-slate-900 hover:bg-slate-900/20",
        softTeal:
          "bg-[#0D9B97]/10 text-[#0D9B97] hover:bg-[#0D9B97]/20",
        softSuccess:
          "bg-emerald-50 text-emerald-700 hover:bg-emerald-100/80",
      },
      size: {
        xs: "h-7 px-2.5 text-xs rounded-lg gap-1.5",
        sm: "h-8 px-3 text-xs rounded-xl gap-1.5",
        default: "h-9.5 px-4 text-sm rounded-xl gap-2",
        lg: "h-11 px-5 text-sm rounded-xl gap-2.5",
        icon: "h-9 w-9 rounded-xl",
        iconSm: "h-7.5 w-7.5 rounded-lg",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface ButtonProps
  extends Omit<HTMLMotionProps<"button">, "ref" | "children">,
    VariantProps<typeof buttonVariants> {
  children?: React.ReactNode
  asChild?: boolean
  loading?: boolean
  tactile?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant,
      size,
      asChild = false,
      loading = false,
      tactile = true,
      disabled,
      children,
      whileHover,
      whileTap,
      transition,
      ...props
    },
    ref
  ) => {
    const isInteractive = !disabled && !loading && tactile

    if (asChild) {
      return (
        <Slot
          className={cn(buttonVariants({ variant, size, className }))}
          ref={ref}
          {...(props as any)}
        >
          {children}
        </Slot>
      )
    }

    const isIconSize = size === "icon" || size === "iconSm"
    const defaultHover = isInteractive
      ? isIconSize
        ? { scale: 1.05 }
        : { scale: 1.015, y: -0.5 }
      : undefined

    const defaultTap = isInteractive
      ? isIconSize
        ? { scale: 0.92 }
        : { scale: 0.96 }
      : undefined

    return (
      <motion.button
        ref={ref}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        whileHover={whileHover !== undefined ? whileHover : defaultHover}
        whileTap={whileTap !== undefined ? whileTap : defaultTap}
        transition={transition !== undefined ? transition : springs.snappy}
        className={cn(
          buttonVariants({ variant, size, className }),
          loading && "disabled:opacity-85 cursor-wait",
        )}
        {...props}
      >
        {loading && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
        {children}
      </motion.button>
    )
  }
)
Button.displayName = "Button"

export { Button, buttonVariants }
export default Button
