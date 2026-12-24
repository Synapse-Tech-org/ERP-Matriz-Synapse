/*
 * Textos da tela de setores (D2 da Disbrel). Escrito à mão (diferente de schema-gestao.ts, que é
 * gerado): todos os campos têm default porque frontend e backend têm rollout independente, e um
 * backend anterior serve textos.json sem esta seção.
 */
import { z } from "zod";

export const SetoresTextosSchema = z
  .object({
    titulo: z.string().default("Setores"),
    descricao: z.string().default("Agrupe a equipe por setor. O setor não muda o que cada pessoa vê nem o que pode fazer."),
    vazio: z.string().default("Nenhum setor cadastrado ainda."),
    novo: z.string().default("Novo setor"),
    nome: z.string().default("Nome do setor"),
    criar: z.string().default("Criar setor"),
    salvar: z.string().default("Salvar"),
    cancelar: z.string().default("Cancelar"),
    renomear: z.string().default("Renomear {nome}"),
    integrantes: z.string().default("{n} integrantes"),
    recebeDaTriagem: z.string().default("Recebe da triagem"),
    naoRecebeDaTriagem: z.string().default("Não recebe da triagem"),
    ativo: z.string().default("Ativo"),
    inativo: z.string().default("Inativo"),
    alternarTriagem: z.string().default("Recebe da triagem: {nome}"),
    alternarAtivo: z.string().default("Setor ativo: {nome}"),
    colunaSetor: z.string().default("Setor"),
    semSetor: z.string().default("Sem setor"),
    setorDe: z.string().default("Setores de {nome}"),
    editarSetores: z.string().default("Editar setores de {nome}"),
    verIntegrantes: z.string().default("Ver integrantes de {nome}"),
    ocultarIntegrantes: z.string().default("Ocultar integrantes de {nome}"),
    semIntegrantes: z.string().default("Ninguém neste setor."),
    somenteGestao: z.string().default("Só gestor e administrador criam e editam setores."),
    erroCarregar: z.string().default("Não foi possível carregar os setores."),
    erroSalvar: z.string().default("Não foi possível salvar. Tente de novo."),
    nomeEmUso: z.string().default("Já existe um setor com este nome."),
    setorInativo: z.string().default("Este setor está inativo e não aceita novos integrantes."),
    contagem: z.string().default("{n} setores"),
    contagemUm: z.string().default("1 setor"),
    contagemInativos: z.string().default("{n} inativos"),
    contagemInativosUm: z.string().default("1 inativo"),
    integranteUm: z.string().default("1 integrante"),
    vazioAjuda: z.string().default("Crie setores como Vendas ou Suporte para direcionar a triagem e organizar a equipe."),
    criarPrimeiro: z.string().default("Criar o primeiro setor"),
    nomePlaceholder: z.string().default("Ex.: Suporte"),
    nenhum: z.string().default("Nenhum"),
    campoAjuda: z.string().default("Só setores ativos; pode escolher mais de um. Você pode trocar depois na lista da equipe."),
    semAtivo: z.string().default("Nenhum setor ativo para escolher."),
    irCriar: z.string().default("Criar setor na aba Equipe"),
    usuarioSemSetor: z.string().default("Usuário criado, mas não foi possível definir o setor. Ajuste na lista da equipe."),
    fecharAviso: z.string().default("Fechar aviso"),
  })
  .prefault({});

export type SetoresTextos = z.infer<typeof SetoresTextosSchema>;
