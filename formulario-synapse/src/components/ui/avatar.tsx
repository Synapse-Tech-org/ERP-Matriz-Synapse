import { cn } from "@/lib/utils";

/** Avatar com inicial. Nunca foto de pessoa real (02, FS-05.02). */
export function Avatar({
  nome,
  cor,
  tamanho = 32,
  className,
  ia,
}: {
  nome: string;
  cor?: string;
  tamanho?: number;
  className?: string;
  ia?: boolean;
}) {
  const inicial = nome.trim().charAt(0).toUpperCase() || "?";
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ring-2 ring-white", className)}
      style={{
        width: tamanho,
        height: tamanho,
        fontSize: tamanho * 0.42,
        background: ia ? "linear-gradient(135deg,#8a76ff,#6e56f8)" : (cor ?? "#94a3b8"),
      }}
      aria-hidden
    >
      {inicial}
    </span>
  );
}

/** Personagens fixos das demonstrações (03, regras gerais). */
export const PERSONAGENS = {
  maria: { nome: "Maria", cor: "#c2876b" },
  joao: { nome: "Seu João", cor: "#7d8b6a" },
  lucia: { nome: "Lúcia", cor: "#b5838d" },
  ana: { nome: "Ana", cor: "#e07a5f" },
  bruno: { nome: "Bruno", cor: "#3d9a8b" },
  carla: { nome: "Carla", cor: "#d4a03b" },
} as const;
