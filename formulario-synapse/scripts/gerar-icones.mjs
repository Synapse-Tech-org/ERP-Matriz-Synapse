// Gera src/components/ui/icones-mapa.ts só com os ícones usados (evita empacotar os ~3000 do Remix Icon).
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import * as remix from "@remixicon/react";

const arquivos = [];
const andar = (d) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) andar(p);
    else if (/\.(ts|tsx)$/.test(f) && !p.endsWith("icones-mapa.ts")) arquivos.push(p);
  }
};
andar("src");
const usados = new Set();
for (const a of arquivos) for (const m of readFileSync(a, "utf8").matchAll(/["'](Ri[A-Z][A-Za-z0-9]+)["']/g)) usados.add(m[1]);
const faltando = [...usados].filter((n) => !(n in remix));
if (faltando.length) console.error("Ícones inexistentes:", faltando.join(", "));
const ok = [...usados].filter((n) => n in remix).sort();
writeFileSync(
  "src/components/ui/icones-mapa.ts",
  `// Gerado por scripts/gerar-icones.mjs. Não edite à mão.\nimport { ${ok.join(", ")} } from "@remixicon/react";\n\nexport const ICONES: Record<string, unknown> = { ${ok.join(", ")} };\n`,
);
console.log(`${ok.length} ícones`);
