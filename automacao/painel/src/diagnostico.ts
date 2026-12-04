export function explicarResultado(resultado: string): string {
  const textos: Record<string, string> = {
    ENVIADO_E_REGISTRADO: "Aceito pelo provedor e registrado no CRM. Entrega e leitura ainda nao comprovadas.",
    ENVIO_ACEITO_PELO_PROVEDOR: "O provedor confirmou o aceite. Isso nao comprova entrega ou leitura no aparelho.",
    REGISTRO_CONCLUIDO_NO_CRM: "O CRM confirmou o registro da mensagem no atendimento.",
    RESET_MEMORIA_LIMPA: "A memoria da IA foi apagada apenas para este atendimento.",
    RESET_MEMORIA_NAO_LIMPA: "Nao foi possivel limpar a memoria. A confirmacao nao foi enviada.",
    TIPO_IGNORADO: "O repasse nao trouxe uma mensagem ou interacao suportada pelo fluxo.",
    FORA_DO_PUBLICO: "O remetente nao pertence ao publico autorizado para esta automacao.",
    DUPLICADO: "A mensagem ja havia sido enfileirada ou processada. Ela nao sera executada novamente.",
    CONVERSA_AGUARDANDO_BUFFER: "Mensagem guardada no buffer. A resposta sera registrada na execucao do lote.",
    BUFFER_LOTE_AGREGADO: "Mensagens deste atendimento agrupadas para uma unica resposta.",
    BUFFER_REDIS_INDISPONIVEL: "O Redis do buffer nao respondeu. Verifique a conexao da automacao com o Redis da stack.",
    HORARIO_FONTE_CRM: "O expediente configurado no CRM foi usado para decidir a transferencia.",
    HORARIO_FONTE_FAQ: "Sem expediente estruturado legivel no CRM; foi usado o horario da FAQ.",
    TRANSFERENCIA_DESTINO_EXPLICITO_VALIDADO_NO_CRM: "O CRM resolveu um unico atendente elegivel para o nome pedido pelo cliente.",
    LEMBRETE_RETORNO_CONFIRMADO_NO_CRM: "O CRM aceitou o lembrete para cinco minutos apos a proxima abertura.",
    TRANSFERIDO_LEMBRETE_NAO_CONFIRMADO: "O atendimento foi transferido, mas o CRM nao confirmou a criacao do lembrete.",
    TRANSFERIDO_SEM_TEXTO_LEMBRETE: "O atendimento foi transferido, mas falta configurar o texto do lembrete.",
    LEMBRETE_SEM_PROXIMA_ABERTURA: "Atendimento transferido, mas nao ha uma proxima abertura configurada.",
    BUFFER_LOTE_SUPERADO: "Este lote perdeu a validade, por exemplo apos um comando de reset. Nao envie novamente.",
    BUFFER_LIMITE_ATINGIDO: "A fila de mensagens deste atendimento atingiu o limite por lote.",
    BUFFER_CONTEXTO_TRUNCADO: "O contexto do lote excedeu o limite; somente o trecho mais recente chegou a IA.",
    MIDIA_PROCESSADA: "O arquivo foi interpretado e o texto entrou no contexto do atendimento.",
    MIDIA_EXCEDE_LIMITE: "Arquivo maior que o limite permitido para o tipo. Nenhum texto foi extraido.",
    MIDIA_URL_NAO_AUTORIZADA: "A origem do arquivo nao esta autorizada. O download foi bloqueado.",
    MIDIA_LIMITE_POR_LOTE: "O lote ja atingiu o limite de arquivos processados.",
    DOCUMENTO_NAO_PDF: "A extracao automatica aceita apenas PDF.",
    PDF_SEM_TEXTO: "O PDF nao tem texto extraivel. PDF digitalizado exige OCR, que ainda nao esta ativo.",
    ENVIADO_REGISTRO_CRM_PENDENTE: "O provedor aceitou o envio, mas o registro no CRM falhou. Recuperar apenas o registro; nao reenviar a mensagem.",
    ENVIO_INCERTO: "Nao foi possivel comprovar o resultado do envio. Conferir o provedor antes de qualquer nova tentativa.",
    ENVIO_SEM_COMPROVANTE: "O codigo antigo nao diferencia rejeicao, falha de conexao e resposta sem ID. Confira o provedor antes de repetir.",
    TRANSFERENCIA_POR_LISTA: "O modo configurado foi lista. O cliente ainda precisa escolher um atendente.",
    LISTA_ATENDENTES_ENVIADA: "O provedor aceitou a lista. A atribuicao depende da escolha do cliente.",
    TRANSFERIDO_COM_AVISO_REGISTRADO: "O CRM confirmou a atribuicao e registrou o aviso aceito pelo provedor.",
    JANELA_LIVRE_FECHADA: "Sem envio: passou a janela de mensagem livre aplicada ao atendimento.",
    LIMITE_DA_RODADA: "Sem envio: o limite de tentativas desta rodada foi atingido.",
    SEM_HISTORICO_DO_CLIENTE: "Sem envio: falta mensagem do cliente ou historico suficiente.",
    ULTIMA_MENSAGEM_NAO_ENVIADA: "Sem envio: a ultima mensagem nao tem status enviado, entregue ou lido.",
    ULTIMA_MENSAGEM_NAO_E_DA_EQUIPE: "Sem envio: a ultima mensagem e do cliente, nao da equipe ou IA.",
    ULTIMA_MENSAGEM_JA_E_FOLLOWUP: "Sem novo envio: a ultima mensagem ja foi reconhecida como follow-up.",
    RECUSA_REGISTRADA: "Sem envio: ha recusa de follow-up registrada para o lead.",
    DESTINATARIO_FORA_DA_LISTA_PERMITIDA: "Sem envio: destinatario fora da lista permitida. Bloqueio esperado do teste, nao falha do WhatsApp.",
    ENCERRADO_SEM_RESPOSTA: "O atendimento foi finalizado pela regra de prazo sem resposta.",
  };
  const codigo = resultado.replace(/ \(\d+\)$/, "");
  if (Object.hasOwn(textos,codigo)) return textos[codigo]!;
  if (codigo.startsWith("MIDIA_") && codigo.endsWith("_TIMEOUT"))
    return "Esta etapa de midia excedeu o tempo permitido. O lote ainda pode usar as outras mensagens.";
  const envio = /^PROVEDOR_(LISTA|TEXTO)_(.+)$/.exec(resultado);
  if (envio) {
    const tipo = envio[1] === "LISTA" ? "lista" : "mensagem de texto";
    const http = /^HTTP_(\d{3})(?:_|$)/.exec(envio[2]!);
    if (http) return "O provedor retornou HTTP " + http[1] + " ao enviar: " + tipo + ".";
    if (envio[2] === "CANAL_LISTA_INDISPONIVEL" || envio[2] === "LISTA_INVALIDA" || envio[2] === "NUMERO_NAO_PERMITIDO")
      return "O executor bloqueou o envio antes de chamar o provedor: " + tipo + ".";
    return "Nao foi possivel confirmar o envio: " + tipo + ". Confira o provedor antes de repetir.";
  }
  const causas: Record<string, string> = {
    RESERVA_CONFLITANTE: "O CRM informou conflito na chave de envio. Conferir a reserva e o atendimento associado; nao reenviar.",
    WAMID_OUTRO_ATENDIMENTO: "O CRM informou que o ID do provedor ja pertence a outro atendimento.",
    ATENDIMENTO_NAO_ENCONTRADO: "O CRM informou que o atendimento nao existe ou nao esta acessivel para esta chamada.",
    WAMID_OBRIGATORIO: "O CRM rejeitou o registro porque o ID do provedor nao foi informado.",
    CHAVE_ENVIO_INVALIDA: "O CRM rejeitou uma chave de envio vazia ou maior que 200 caracteres.",
    TIPO_OBRIGATORIO: "O CRM rejeitou o registro porque o tipo da mensagem nao foi informado.",
    CONTEUDO_OBRIGATORIO: "O CRM rejeitou uma mensagem TEXTO sem conteudo.",
    MIDIA_OBRIGATORIA: "O CRM rejeitou uma mensagem de midia sem referencia de midia.",
    OPCOES_OBRIGATORIAS: "O CRM rejeitou uma mensagem interativa sem opcoes.",
  };
  for (const [codigo, descricao] of Object.entries(causas)) {
    if (resultado.endsWith("_" + codigo)) return descricao;
  }
  if (resultado.includes("NUMERO_NAO_PERMITIDO"))
    return "Envio bloqueado: o numero nao pertence a lista permitida carregada pelo executor.";
  if (resultado.includes("HTTP_401") || resultado.includes("HTTP_403"))
    return "Falha de autenticacao ou permissao na integracao indicada. Conferir a credencial sem repetir envios aceitos.";
  if (resultado.includes("HTTP_404"))
    return "A integracao retornou recurso nao encontrado. Conferir rota/base e existencia do recurso.";
  if (resultado.includes("HTTP_400"))
    return "A integracao rejeitou os dados da requisicao. O codigo nao informa sozinho qual campo foi recusado.";
  if (/FALHA|INCERTO|PENDENTE|INTERROMPID/.test(resultado))
    return "Falha ou resultado pendente. O codigo e os comprovantes abaixo delimitam o que pode ser recuperado sem duplicar envio.";
  return "Atendimento avaliado. Consulte o codigo para identificar a decisao da rodada.";
}
