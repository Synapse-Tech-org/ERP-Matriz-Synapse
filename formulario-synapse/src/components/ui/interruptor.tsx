"use client";

import { Switch } from "@base-ui/react/switch";
import { cn } from "@/lib/utils";

export function Interruptor({ className, ...props }: Switch.Root.Props) {
  return (
    <Switch.Root
      className={cn(
        "relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full bg-linha-forte transition-colors duration-300 outline-none focus-visible:shadow-[var(--shadow-foco-azul)] data-[checked]:bg-[var(--acento)]",
        className,
      )}
      {...props}
    >
      <Switch.Thumb className="pointer-events-none block size-[22px] translate-x-[3px] rounded-full bg-white shadow-[0_2px_6px_rgb(20_33_61/0.25)] transition-transform duration-300 ease-[var(--ease-suave)] data-[checked]:translate-x-[23px]" />
    </Switch.Root>
  );
}
