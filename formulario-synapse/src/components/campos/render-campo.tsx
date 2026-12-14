"use client";

import type { Campo, Respostas } from "@/dados/tipos";
import { valorDe } from "@/dados/padroes";
import { useFormulario } from "@/store/formulario";
import { CampoArquivo, CampoChips, CampoDeslizante, CampoInterruptor, CampoNota, CampoSegmentado, CampoTexto } from "./basicos";
import { CampoOpcoes } from "./opcoes";
import { Bolhas, ConstrutorSetores, GradeSemana, GravarAudio, ListaPessoas, ListaTexto, Profissionais, TiposConsulta, Volume, type PropsEspecial } from "./especiais-a";
import { ColunasPodeFalar, ConstrutorFunil, DadosEmpresa, DetalheIntegracoes, EditorFaq, EscolhaSidebar, Gatilhos, MensagensSistema, ReguaFollowup, SeletorCor } from "./especiais-b";

const ESPECIAIS: Record<string, (p: PropsEspecial) => React.ReactNode> = {
  semana: GradeSemana,
  setores: ConstrutorSetores,
  pessoas: ListaPessoas,
  volume: Volume,
  bolhas: Bolhas,
  lista: ListaTexto,
  "gravar-audio": GravarAudio,
  profissionais: Profissionais,
  "tipos-consulta": TiposConsulta,
  funil: ConstrutorFunil,
  gatilhos: Gatilhos,
  faq: EditorFaq,
  "dados-empresa": DadosEmpresa,
  "detalhe-integracoes": DetalheIntegracoes,
  colunas: ColunasPodeFalar,
  cor: SeletorCor,
  sidebar: EscolhaSidebar,
  mensagens: MensagensSistema,
  regua: ReguaFollowup,
};

export function RenderCampo({ campo, r }: { campo: Campo; r: Respostas }) {
  const definirResp = useFormulario((s) => s.definir);
  const valor = valorDe(r, campo);
  const definir = (v: unknown) => definirResp(campo.id, v);
  switch (campo.tipo) {
    case "texto":
      return <CampoTexto campo={campo} valor={valor} definir={definir} r={r} />;
    case "opcoes":
      return <CampoOpcoes campo={campo} valor={valor} definir={definir} r={r} />;
    case "chips":
      return <CampoChips campo={campo} valor={valor} definir={definir} r={r} />;
    case "interruptor":
      return <CampoInterruptor campo={campo} valor={valor} definir={definir} r={r} />;
    case "deslizante":
      return <CampoDeslizante campo={campo} valor={valor} definir={definir} r={r} />;
    case "segmentado":
      return <CampoSegmentado campo={campo} valor={valor} definir={definir} r={r} />;
    case "arquivo":
      return <CampoArquivo campo={campo} valor={valor} definir={definir} r={r} />;
    case "nota":
      return <CampoNota campo={campo} valor={valor} definir={definir} r={r} />;
    case "especial": {
      const C = ESPECIAIS[campo.componente];
      return C ? <C campo={campo} valor={valor} definir={definir} r={r} /> : null;
    }
  }
}
