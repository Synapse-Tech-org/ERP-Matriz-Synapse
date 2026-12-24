import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ErroDeApi } from "@/lib/api/errors";
import { EditoresDaFichaSchema } from "@/lib/config/schema-ficha";
import type { CampoCustomizado, LeadFicha } from "@/lib/lead/types";

const salvarFicha = vi.hoisted(() => ({ mutate: vi.fn(), isPending: false }));
const salvarCampo = vi.hoisted(() => ({ mutate: vi.fn(), isPending: false }));
const camposState = vi.hoisted(() => ({ data: [] as CampoCustomizado[] }));

vi.mock("@/lib/config/textos-provider", () => ({
  useTextos: () => ({ painelLead: { editores: EditoresDaFichaSchema.parse({}) } }),
}));
vi.mock("@/lib/lead/use-painel-lead", () => ({
  useSalvarFicha: () => salvarFicha,
  useSalvarCampoDoLead: () => salvarCampo,
  useCamposCustomizados: () => camposState,
}));
vi.mock("@/components/ui/seletor-data", () => ({
  SeletorData: ({ id, valor, onChange }: { id: string; valor: string; onChange: (valor: string) => void }) => (
    <input id={id} value={valor} onChange={(evento) => onChange(evento.target.value)} />
  ),
}));
vi.mock("@/components/ui/seletor", () => ({
  Seletor: ({ id, valor, opcoes, onChange }: {
    id: string;
    valor: string;
    opcoes: { valor: string; rotulo: string }[];
    onChange: (valor: string) => void;
  }) => (
    // eslint-disable-next-line no-restricted-syntax -- dublê de teste do Seletor.
    <select id={id} value={valor} onChange={(evento) => onChange(evento.target.value)}>
      <option value="">-</option>
      {opcoes.map((opcao) => <option key={opcao.valor} value={opcao.valor}>{opcao.rotulo}</option>)}
    </select>
  ),
}));

import { EditorCampoDoLead, EditorCpfDoLead, EditorEmailDoLead } from "./editores-de-dados-do-lead";
import { OutrosDadosDoLead } from "./outros-dados-do-lead";

const lead = {
  id: "lead-1",
  nome: "Maria",
  cpf: "52998224725",
  email: "maria@cliente.com",
  dadosCustomizados: { convenio: "Unimed", vip: true },
} as unknown as LeadFicha;

function campo(dados: Partial<CampoCustomizado> & Pick<CampoCustomizado, "chave" | "rotulo" | "tipo">): CampoCustomizado {
  return { opcoes: [], obrigatorio: false, filtravel: false, ordem: 1, ...dados };
}

function abrir(rotulo: string) {
  fireEvent.click(screen.getByRole("button", { name: `Editar ${rotulo}` }));
  return within(screen.getByRole("dialog"));
}

function salvar() {
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Salvar" }));
}

beforeEach(() => {
  salvarFicha.mutate.mockReset();
  salvarCampo.mutate.mockReset();
  camposState.data = [];
});

describe("editor de CPF", () => {
  it("abre com a máscara e grava só os dígitos", () => {
    render(<EditorCpfDoLead lead={lead} permitido />);
    const entrada = abrir("CPF").getByLabelText("CPF");
    expect(entrada).toHaveValue("529.982.247-25");

    fireEvent.change(entrada, { target: { value: "11144477735" } });
    expect(entrada).toHaveValue("111.444.777-35");
    salvar();

    expect(salvarFicha.mutate).toHaveBeenCalledWith({ cpf: "11144477735" }, expect.any(Object));
  });

  it("bloqueia CPF inválido sem chamar o servidor", () => {
    render(<EditorCpfDoLead lead={lead} permitido />);
    fireEvent.change(abrir("CPF").getByLabelText("CPF"), { target: { value: "111.111.111-11" } });
    salvar();

    expect(screen.getByRole("alert")).toHaveTextContent("Informe um CPF válido.");
    expect(salvarFicha.mutate).not.toHaveBeenCalled();
  });

  it("limpa o CPF quando o campo fica vazio", () => {
    render(<EditorCpfDoLead lead={lead} permitido />);
    fireEvent.change(abrir("CPF").getByLabelText("CPF"), { target: { value: "" } });
    salvar();

    expect(salvarFicha.mutate).toHaveBeenCalledWith({ cpf: "" }, expect.any(Object));
  });

  it("mostra no próprio campo a recusa do backend", () => {
    salvarFicha.mutate.mockImplementation((_dados, retorno: { onError: (falha: unknown) => void }) =>
      retorno.onError(new ErroDeApi(400, { codigo: "CPF_INVALIDO" }, "falha")));
    render(<EditorCpfDoLead lead={lead} permitido />);
    abrir("CPF");
    salvar();

    expect(within(screen.getByRole("dialog")).getByRole("alert")).toHaveTextContent("Informe um CPF válido.");
  });
});

describe("editor de e-mail", () => {
  it("grava um e-mail válido", () => {
    render(<EditorEmailDoLead lead={lead} permitido />);
    fireEvent.change(abrir("E-mail").getByLabelText("E-mail"), { target: { value: " nova@cliente.com " } });
    salvar();

    expect(salvarFicha.mutate).toHaveBeenCalledWith({ email: "nova@cliente.com" }, expect.any(Object));
  });

  it("bloqueia um formato inválido", () => {
    render(<EditorEmailDoLead lead={lead} permitido />);
    fireEvent.change(abrir("E-mail").getByLabelText("E-mail"), { target: { value: "maria@cliente" } });
    salvar();

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(salvarFicha.mutate).not.toHaveBeenCalled();
  });
});

describe("editor de campo da instância", () => {
  it.each([
    ["TEXTO", [], "Bradesco", "Bradesco"],
    ["NUMERO", [], "42", "42"],
    ["DATA", [], "2020-01-31", "2020-01-31"],
    ["LISTA", ["Ouro", "Prata"], "Prata", "Prata"],
  ] as const)("grava só a chave do campo %s", (tipo, opcoes, digitado, gravado) => {
    render(<EditorCampoDoLead lead={lead} permitido campo={campo({ chave: "extra", rotulo: "Extra", tipo, opcoes: [...opcoes] })} />);
    fireEvent.change(abrir("Extra").getByLabelText("Extra"), { target: { value: digitado } });
    salvar();

    expect(salvarCampo.mutate).toHaveBeenCalledWith({ chave: "extra", valor: gravado }, expect.any(Object));
    expect(salvarFicha.mutate).not.toHaveBeenCalled();
  });

  it("grava o booleano como booleano", () => {
    render(<EditorCampoDoLead lead={lead} permitido campo={campo({ chave: "vip", rotulo: "VIP", tipo: "BOOLEANO" })} />);
    fireEvent.click(abrir("VIP").getByRole("switch", { name: "VIP" }));
    salvar();

    expect(salvarCampo.mutate).toHaveBeenCalledWith({ chave: "vip", valor: false }, expect.any(Object));
  });

  it("não aceita texto em campo numérico", () => {
    render(<EditorCampoDoLead lead={lead} permitido campo={campo({ chave: "n", rotulo: "Número", tipo: "NUMERO" })} />);
    fireEvent.change(abrir("Número").getByLabelText("Número"), { target: { value: "doze" } });
    salvar();

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(salvarCampo.mutate).not.toHaveBeenCalled();
  });

  it("exige o campo obrigatório", () => {
    render(<EditorCampoDoLead lead={lead} permitido campo={campo({ chave: "convenio", rotulo: "Convênio", tipo: "TEXTO", obrigatorio: true })} />);
    const dialogo = abrir("Convênio");
    fireEvent.change(dialogo.getByRole("textbox"), { target: { value: "  " } });
    salvar();

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(salvarCampo.mutate).not.toHaveBeenCalled();
  });

  it("bloqueia nascimento no futuro", () => {
    render(
      <EditorCampoDoLead lead={lead} permitido nascimento
        campo={campo({ chave: "data_nascimento", rotulo: "Data de nascimento", tipo: "DATA" })} />,
    );
    fireEvent.change(abrir("Data de nascimento").getByLabelText("Data de nascimento"), {
      target: { value: "2999-01-01" },
    });
    salvar();

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(salvarCampo.mutate).not.toHaveBeenCalled();
  });

  it("sem permissão não há lápis", () => {
    render(
      <>
        <EditorCpfDoLead lead={lead} permitido={false} />
        <EditorEmailDoLead lead={lead} permitido={false} />
        <EditorCampoDoLead lead={lead} permitido={false} campo={campo({ chave: "x", rotulo: "X", tipo: "TEXTO" })} />
      </>,
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("Outros dados", () => {
  const nascimento = campo({ chave: "data_nascimento", rotulo: "Data de nascimento", tipo: "DATA" });

  it("sem campo cadastrado a seção não existe", () => {
    camposState.data = [nascimento];
    const { container } = render(<OutrosDadosDoLead lead={lead} permitido />);
    expect(container).toBeEmptyDOMElement();
  });

  it("lista os campos na ordem cadastrada, sem repetir o nascimento", () => {
    camposState.data = [
      campo({ chave: "vip", rotulo: "VIP", tipo: "BOOLEANO", ordem: 3 }),
      nascimento,
      campo({ chave: "convenio", rotulo: "Convênio", tipo: "TEXTO", ordem: 2, obrigatorio: true }),
      campo({ chave: "retorno", rotulo: "Retorno", tipo: "DATA", ordem: 4 }),
    ];
    const { container } = render(<OutrosDadosDoLead lead={lead} permitido={false} />);

    const linhas = Array.from(container.querySelectorAll('[data-slot="ficha-dado"]'), (linha) => linha.textContent);
    expect(linhas).toEqual(["Convênio *Unimed", "VIPSim", "RetornoNão informado"]);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
