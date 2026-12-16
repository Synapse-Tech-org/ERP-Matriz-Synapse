import { z } from "zod";

/**
 * Textos dos editores de dados da ficha (E253). Padrões para tolerar instância com `textos.json`
 * anterior; a fonte personalizável é `painelLead.editores`.
 */
export const EditoresDaFichaSchema = z
  .object({
    editar: z.string().default("Editar {campo}"),
    salvar: z.string().default("Salvar"),
    cancelar: z.string().default("Cancelar"),
    salvando: z.string().default("Salvando…"),
    erroSalvar: z.string().default("Não foi possível salvar. Tente novamente."),
    semPermissao: z.string().default("Você não tem permissão para editar os dados deste contato."),
    naoEncontrado: z.string().default("O contato não está mais disponível para edição. Atualize a conversa."),
    preenchimentoObrigatorio: z.string().default("Preencha este campo."),
    campoObrigatorio: z.string().default("Obrigatório"),
    naoInformado: z.string().default("Não informado"),
    cpf: z.string().default("CPF"),
    cpfPlaceholder: z.string().default("000.000.000-00"),
    cpfInvalido: z.string().default("Informe um CPF válido."),
    email: z.string().default("E-mail"),
    emailInvalido: z.string().default("Informe um e-mail válido."),
    nascimento: z.string().default("Data de nascimento"),
    nascimentoCurto: z.string().default("Nascimento"),
    nascimentoFutura: z.string().default("A data de nascimento não pode estar no futuro."),
    idadeUm: z.string().default("{n} ano"),
    idadeVarios: z.string().default("{n} anos"),
    numeroInvalido: z.string().default("Informe um número inteiro."),
    sim: z.string().default("Sim"),
    nao: z.string().default("Não"),
    selecione: z.string().default("Selecione"),
    selecioneData: z.string().default("Selecione a data"),
    outrosDados: z.string().default("Outros dados"),
  })
  .prefault({});

export type TextosEditoresDaFicha = z.infer<typeof EditoresDaFichaSchema>;
