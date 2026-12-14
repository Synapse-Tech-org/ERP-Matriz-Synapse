import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const variantesBotao = cva(
  "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-full font-semibold transition-all duration-200 ease-[var(--ease-suave)] disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98] [&_svg]:size-[18px] [&_svg]:shrink-0",
  {
    variants: {
      variante: {
        primario: "bg-azul text-white shadow-[0_6px_16px_-6px_rgb(31_116_224/0.6)] hover:bg-azul-hover hover:shadow-[0_10px_24px_-8px_rgb(31_116_224/0.6)]",
        acento: "bg-[var(--acento)] text-white shadow-[0_6px_16px_-6px_var(--acento)] hover:brightness-95",
        suave: "bg-superficie text-texto ring-1 ring-linha hover:ring-linha-forte hover:bg-white shadow-cartao",
        fantasma: "text-texto-suave hover:text-texto hover:bg-fundo-2",
        link: "rounded-md px-0 text-[var(--acento)] underline-offset-4 hover:underline",
      },
      tamanho: {
        p: "h-9 px-3.5 text-sm",
        m: "h-12 px-5 text-[15px]",
        g: "h-14 px-7 text-base",
        icone: "size-10",
      },
    },
    defaultVariants: { variante: "primario", tamanho: "m" },
  },
);

export function Botao({
  className,
  variante,
  tamanho,
  ...props
}: React.ComponentProps<"button"> & VariantProps<typeof variantesBotao>) {
  return <button type="button" className={cn(variantesBotao({ variante, tamanho }), className)} {...props} />;
}
