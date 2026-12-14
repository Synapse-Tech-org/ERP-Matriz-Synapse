# Formulário Synapse — mockup

"Vamos construir seu CRM juntos." Mockup navegável do formulário de implantação que substitui o Google Forms.
Especificação: pasta `formulario-synapse/` do projeto (01 conceito, 02 roteiro FS-xx.yy, 03 animações ANIM-xx, 04 mapeamento, 05 decisões).

Só interface: sem backend, sem envio. As respostas ficam no `localStorage` do navegador (para "parar e voltar").

## Rodar

```bash
cd formulario-synapse
npm install
npm run dev          # http://localhost:3000
npm run build        # exporta HTML estático em out/
PREVIA_RELATIVA=1 npm run build   # caminhos relativos, para publicar a prévia fora da raiz
```

## Onde mexer

| O quê | Arquivo |
|---|---|
| Capítulos, perguntas, opções, condições, padrões recomendados | `src/dados/perguntas.ts` (códigos FS mantidos) |
| Exemplos por ramo (1ª mensagem, FAQ, modelo de funil) | `src/dados/ramos.ts` |
| Padrões dos componentes especiais (setores, horário, régua…) | `src/dados/padroes.ts` |
| Mensagens do sistema no tom escolhido | `src/dados/textos.ts` |
| Fluxo, validação e resumo da revisão | `src/dados/fluxo.ts` |
| Demonstrações (ANIM-xx) | `src/components/demos/` |
| Prévia viva do CRM | `src/components/previa/previa-crm.tsx` |
| Telas (abertura, capa, pergunta, fechamento, revisão, enviado) | `src/components/telas/` |

Ícones: Remix Icon. `npm run icones` regenera `src/components/ui/icones-mapa.ts` (roda sozinho antes do build).

Stack: Next.js 16 (App Router, export estático) · TypeScript · Tailwind 4 · componentes no padrão shadcn (Base UI) · Framer Motion · Zustand.
