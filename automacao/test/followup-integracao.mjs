import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { Pool } from "pg";
import { PgBoss } from "pg-boss";
import { ControlePostgres } from "../dist/src/followup/controle-postgres.js";
import { AtendimentosPostgres } from "../dist/src/followup/atendimentos-postgres.js";
import { ProcessarAtendimento } from "../dist/src/followup/processar-atendimento.js";
import { ExecutarRodada } from "../dist/src/followup/rodada.js";
import { LimpezaExpedienteFollowup } from "../dist/src/followup/limpeza-expediente.js";
import { chaveLimpezaFollowup } from "../dist/src/followup/configuracao-limpeza.js";
import { RepositorioExecucoesPostgres } from "../dist/src/operacao/postgres.js";
import { lerRegrasCrm } from "../dist/src/followup/configuracao-crm.js";
import { iniciarConversa } from "../dist/src/conversa/runtime.js";
import { MemoriaAgente } from "../dist/src/conversa/agente/memoria.js";
import { chavesPrompt } from "../dist/src/conversa/agente/prompts.js";
import { PendenciasAtendentePostgres } from "../dist/src/conversa/agente/pendencia-atendente.js";
import { idConversa } from "../dist/src/conversa/webhook.js";
import { PendenciasAvaliacaoPostgres } from "../dist/src/conversa/agente/pendencia-avaliacao.js";
import { RespostasFollowupPostgres } from "../dist/src/conversa/agente/resposta-followup.js";
import { conectarBuffer } from "../dist/src/conversa/buffer-redis.js";

// Nao aceita URL externa nem le .env. banco-integracao.sh cria e destroi este fixture.
if (process.env.AUTOMACAO_TESTE_ISOLADO !== "true")
    throw Error("EXECUTAR_PELO_TESTE_DOCKER_ISOLADO");
const banco = {
    host: "127.0.0.1",
    port: 5432,
    database: "automacao_fixture",
    user: "automacao_fixture_app",
    password: "senha_destino_de_teste",
    max: 4,
    schema: "public",
};
const pool = new Pool(banco);
const admin = new Pool({
    host: "127.0.0.1",
    database: "crm_fixture",
    user: "postgres",
    password: "senha_admin_de_teste",
    max: 1,
});
const crmPool = new Pool({
    host: "127.0.0.1",
    database: "crm_fixture",
    user: "crm_leitor_fixture",
    password: "fixture",
    max: 2,
});
const painel = new RepositorioExecucoesPostgres(banco);
const boss = new PgBoss({
    schema: "fila_fixture",
    db: { executeSql: (sql, values) => pool.query(sql, values) },
});
boss.on("error", (e) => {
    throw e;
});
try {
    await admin.query(`CREATE ROLE crm_leitor_fixture LOGIN PASSWORD 'fixture';
    CREATE TABLE lead(id uuid PRIMARY KEY,nome text,telefone text);
    CREATE TABLE atendimento(id uuid PRIMARY KEY,lead_id uuid REFERENCES lead(id),status text);
    CREATE TABLE mensagem(id uuid PRIMARY KEY,atendimento_id uuid,remetente_tipo text,conteudo text,status_entrega text,enviado_em timestamptz);
    ALTER TABLE lead ENABLE ROW LEVEL SECURITY; ALTER TABLE lead FORCE ROW LEVEL SECURITY;
    ALTER TABLE atendimento ENABLE ROW LEVEL SECURITY; ALTER TABLE atendimento FORCE ROW LEVEL SECURITY;
    ALTER TABLE mensagem ENABLE ROW LEVEL SECURITY; ALTER TABLE mensagem FORCE ROW LEVEL SECURITY;
    CREATE POLICY servico ON lead USING (current_setting('app.papel',true)='SERVICO');
    CREATE POLICY servico ON atendimento USING (current_setting('app.papel',true)='SERVICO');
    CREATE POLICY servico ON mensagem USING (current_setting('app.papel',true)='SERVICO');
    GRANT SELECT ON lead,atendimento,mensagem TO crm_leitor_fixture;`);
    const consulta = new AtendimentosPostgres(crmPool);
    const controle = new ControlePostgres(pool);
    const redisUrl = "redis://127.0.0.1:6379";
    const bufferFixture = await conectarBuffer(redisUrl,"fixture-buffer",1,()=>{});
    try {
        const atBuffer = randomUUID(), outroBuffer = randomUUID();
        const msgBuffer = {provedor:"evolution",instancia:"hml",telefone:"5511999990001",mensagemId:"buffer-1",
            mensagemRespondidaId:null,conteudo:{tipo:"texto",texto:"primeira"}};
        await bufferFixture.adicionar(atBuffer,msgBuffer);
        await bufferFixture.adicionar(atBuffer,{...msgBuffer,mensagemId:"buffer-2"});
        await bufferFixture.adicionar(outroBuffer,{...msgBuffer,mensagemId:"outro-atendimento"});
        assert.equal(await bufferFixture.retirar(),null);
        const replica = await conectarBuffer(redisUrl,"fixture-buffer",1,()=>{});
        try {
            await new Promise(r=>setTimeout(r,1100));
            const reunidos = (await Promise.all([replica.retirar(),bufferFixture.retirar(),replica.retirar()])).filter(Boolean);
            assert.equal(reunidos.length,2);
            const loteBuffer = reunidos.find(lote=>lote.itens.length===2);
            assert.deepEqual(loteBuffer?.itens.map(m=>m.mensagemId),["buffer-1","buffer-2"]);
            assert.equal(await bufferFixture.vigente(loteBuffer,atBuffer,msgBuffer),true);
            assert.equal(await bufferFixture.vigente(loteBuffer,outroBuffer,msgBuffer),false);
            await bufferFixture.adicionar(atBuffer,{...msgBuffer,mensagemId:"buffer-3"});
            await new Promise(r=>setTimeout(r,1100));
            assert.equal(await replica.retirar(),null,"lote anterior ainda esta em processamento");
            await bufferFixture.concluir(loteBuffer);
            const loteSeguinte = await replica.retirar();
            assert.deepEqual(loteSeguinte.itens.map(m=>m.mensagemId),["buffer-3"]);
            await bufferFixture.concluir(loteBuffer);
            assert.equal(await replica.vigente(loteSeguinte,atBuffer,msgBuffer),true,"conclusao antiga nao solta a reserva nova");
            await bufferFixture.cancelar(atBuffer,msgBuffer);
            assert.equal(await replica.vigente(loteSeguinte,atBuffer,msgBuffer),false);
            await bufferFixture.cancelar(outroBuffer,msgBuffer);
            const audio = {...msgBuffer,mensagemId:"midia",conteudo:{tipo:"midia",formato:"audio"}};
            await bufferFixture.adicionar(atBuffer,msgBuffer);
            const iniciou = Promise.withResolvers();
            const liberar = Promise.withResolvers();
            const preparo = bufferFixture.adicionarMidia(atBuffer,audio,async limite=>{
                assert.equal(limite,false);
                iniciou.resolve();
                return liberar.promise;
            });
            await iniciou.promise;
            await new Promise(r=>setTimeout(r,1100));
            assert.equal(await replica.retirar(),null,"nao responder enquanto a transcricao estiver pendente");
            liberar.resolve("transcricao");
            await preparo;
            const limites = [];
            for (let i=0;i<3;i++) await bufferFixture.adicionarMidia(atBuffer,{...audio,mensagemId:"midia-"+i},async limite=>{
                limites.push(limite);
                return limite ? "limite atingido" : "transcricao";
            });
            assert.deepEqual(limites,[false,false,true]);
            await new Promise(r=>setTimeout(r,1100));
            const comAudio = await replica.retirar();
            assert.equal(comAudio.itens[1].conteudo.textoPreparado,"transcricao");
            assert.equal(comAudio.itens.at(-1).conteudo.textoPreparado,"limite atingido");
            await replica.concluir(comAudio);
            const iniciouCancelamento = Promise.withResolvers();
            const liberarCancelamento = Promise.withResolvers();
            const preparoCancelado = bufferFixture.adicionarMidia(atBuffer,audio,async ()=>{
                iniciouCancelamento.resolve();
                return liberarCancelamento.promise;
            });
            await iniciouCancelamento.promise;
            await replica.cancelar(atBuffer,msgBuffer);
            liberarCancelamento.resolve("nao reinserir");
            await assert.rejects(preparoCancelado,/BUFFER_LOTE_SUPERADO/);
        } finally { replica.fechar(); }
    } finally { bufferFixture.fechar(); }
    const pendenciasAvaliacao = new PendenciasAvaliacaoPostgres(pool);
    const encerradoPorSaida = randomUUID();
    await pendenciasAvaliacao.suprimir(encerradoPorSaida);
    assert.equal(await pendenciasAvaliacao.reservar(encerradoPorSaida),false);
    const convite = {atendimentoId:randomUUID(),atendenteId:randomUUID(),provedor:"evolution",instancia:"fixture",
        telefone:"5511999990001",mensagemOriginalId:"avaliacao-fixture",opcoes:[{id:"fixture",nota:7,comentario:"Bom"}]};
    const agora = new Date();
    const entradaAvaliacao = {provedor:convite.provedor,instancia:convite.instancia,telefone:"551199990001",
        mensagemId:"resposta-fixture",mensagemRespondidaId:convite.mensagemOriginalId,
        conteudo:{tipo:"clique",origem:"botao",opcaoId:"fixture",rotulo:"Bom"}};
    const anterior = {...convite,atendimentoId:randomUUID(),mensagemOriginalId:"convite-anterior",
        iniciadoEm:new Date(+agora-60_000).toISOString()};
    assert.equal(await pendenciasAvaliacao.reservar(anterior.atendimentoId),true);
    await pendenciasAvaliacao.abrir(anterior);
    assert.equal(await pendenciasAvaliacao.reservar(convite.atendimentoId),true);
    await pendenciasAvaliacao.abrir({...convite,iniciadoEm:agora.toISOString()});
    assert.equal((await pendenciasAvaliacao.vigente(entradaAvaliacao,agora)).atendimentoId,convite.atendimentoId);
    assert.equal(await pendenciasAvaliacao.vigente(entradaAvaliacao,new Date(+agora+180*60_000)),null);
    const reivindicacoes = await Promise.all([pendenciasAvaliacao.reivindicar(convite.atendimentoId),
        pendenciasAvaliacao.reivindicar(convite.atendimentoId)]);
    assert.equal(reivindicacoes.filter(Boolean).length,1);
    await pendenciasAvaliacao.resolver(convite.atendimentoId,true);
    assert.equal(await pendenciasAvaliacao.vigente(entradaAvaliacao,agora),null);
    assert.equal(await pendenciasAvaliacao.vigente({...entradaAvaliacao,mensagemRespondidaId:null},agora),null);
    const respostaFollowup = new RespostasFollowupPostgres(pool);
    const leadRecusa = randomUUID();
    await respostaFollowup.recusar(leadRecusa,convite.atendimentoId,convite.telefone);
    assert.equal(await controle.recusou(leadRecusa),true);
    const regra = {
        id: randomUUID(),
        nome: "Fixture",
        tempoMinutos: 1,
        texto: "Ola {nome}",
    };
    const config = lerRegrasCrm(
        {
            parametros: [
                { chave: "followup.limite_envios_por_rodada", valor: "1" },
            ],
            exigeTemplateForaDaJanela: false,
        },
        [regra],
        { exigeJanela: false },
    );
    const ids = [];
    for (let i = 1; i <= 4; i++) {
        const id = `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
        ids.push(id);
        await admin.query(
            "INSERT INTO lead VALUES($1,'Fixture','5561999990000');",
            [id],
        );
        await admin.query("INSERT INTO atendimento VALUES($1,$1,'EM_IA')", [
            id,
        ]);
        await admin.query(
            "INSERT INTO mensagem VALUES($1,$2,'LEAD','ola','ENVIADO',now()-interval '20 minutes')",
            [randomUUID(), id],
        );
        await admin.query(
            "INSERT INTO mensagem VALUES($1,$2,'IA','Bom dia','ENVIADO',now()-interval '10 minutes')",
            [randomUUID(), id],
        );
    }
    assert.equal(
        (await crmPool.query("SELECT count(*) FROM lead")).rows[0].count,
        "0",
        "RLS deve negar sem contexto",
    );
    assert.equal(
        (await consulta.listar(null, 1, ids[3])).length,
        1,
        "consulta paginada em contexto de servico",
    );
    assert.equal(
        (await crmPool.query("SELECT count(*) FROM lead")).rows[0].count,
        "0",
        "SET LOCAL nao pode vazar",
    );
    const a = await consulta.obter(ids[0]);
    assert.equal(a.nome, "Fixture");
    assert.equal(a.ultima.texto, "Bom dia");
    const decisao = {
        acao: "ENVIAR",
        regra,
        texto: "Ola Fixture",
        ciclo: new Date(a.ultimaDoLead.em).toISOString(),
    };
    const idRodada = randomUUID();
    await pool.query(
        "INSERT INTO automacao_infra.followup_rodada(id) VALUES($1)",
        [idRodada],
    );
    const disputas = await Promise.all(
        [1, 2].map(() =>
            controle.reservar(a, decisao, config.botoes, idRodada),
        ),
    );
    assert.equal(
        disputas.filter(Boolean).length,
        1,
        "reserva concorrente unica",
    );
    const reserva = disputas.find(Boolean);
    assert.equal(
        (
            await Promise.all(
                [1, 2].map(() => controle.consumirLimite(idRodada, 1)),
            )
        ).filter(Boolean).length,
        1,
    );
    await controle.liberarLimite(idRodada);
    assert.equal(await controle.consumirLimite(idRodada, 1), true);
    await controle.marcar(reserva.id, "EM_ENVIO");
    const comprovante = await controle.comprovar(
        reserva.id,
        "fixture-provider-1",
    );
    assert.equal(comprovante.texto, "Ola Fixture");
    assert.equal(
        (await controle.pendentes(100)).some((e) => e.id === reserva.id),
        true,
    );
    await controle.registrado(reserva.id, randomUUID());
    assert.equal(
        (await controle.pendentes(100)).some((e) => e.id === reserva.id),
        false,
    );
    assert.equal(
        await controle.reservar(a, decisao, config.botoes, idRodada),
        null,
    );
    await pool.query("INSERT INTO follow_up_opt_outs(lead_id) VALUES($1)", [
        ids[1],
    ]);
    assert.equal(await controle.recusou(ids[1]), true);
    const recusado = await consulta.obter(ids[1]);
    assert.equal(
        await controle.reservar(
            recusado,
            {
                ...decisao,
                ciclo: new Date(recusado.ultimaDoLead.em).toISOString(),
            },
            config.botoes,
            idRodada,
        ),
        null,
    );

    // Rodada completa: leitura SQL real, chamadas externas substituidas por portas de teste.
    let enviados = 0,
        registros = 0;
    const crm = {
        async configuracao() {
            return config;
        },
        async reservar() {
            return { podeEnviar: true, motivo: "" };
        },
        async registrar() {
            registros++;
            return randomUUID();
        },
        async finalizar() {
            throw Error("nao deveria encerrar este fixture");
        },
    };
    const processador = new ProcessarAtendimento(consulta, controle, crm, {
        validar() {},
        async enviar() {
            enviados++;
            return "fixture-provider-" + enviados;
        },
    });
    const rodada = new ExecutarRodada(
        pool,
        consulta,
        crm,
        processador,
        { intervaloMinutos: 1, pagina: 1, retencaoDias: 90 },
        () => false,
    );
    await pool.query(
        "UPDATE automacao_infra.followup_rodada SET iniciado_em=now()-interval '2 minutes',status='success',finalizado_em=now() WHERE id=$1",
        [idRodada],
    );
    // Uma rodada de outro fluxo nao pode adiar o follow-up nem ser marcada como interrompida.
    const sistematica = randomUUID();
    await pool.query("INSERT INTO automacao_infra.followup_rodada(id,fluxo) VALUES ($1,'mensagens-sistematicas')", [sistematica]);
    const nova = randomUUID();
    await rodada.executar(nova);
    assert.equal(enviados, 1, "teto compartilhado da rodada");
    assert.equal(registros, 1);
    assert.equal(
        (
            await pool.query(
                "SELECT count(*) FROM automacao_infra.followup_etapa WHERE rodada_id=$1",
                [nova],
            )
        ).rows[0].count,
        "4",
        "pagina de 1 nao deve truncar candidatos",
    );
    assert.equal(
        (
            await pool.query(
                "SELECT cursor_id FROM automacao_infra.followup_rodada WHERE id=$1",
                [nova],
            )
        ).rows[0].cursor_id,
        ids[3],
    );
    await rodada.executar(nova);
    assert.equal(enviados, 1, "replay da rodada concluida nao envia");
    await pool.query(
        "UPDATE automacao_infra.followup_rodada SET iniciado_em=now()-interval '2 minutes' WHERE id=$1",
        [nova],
    );
    await rodada.executar(randomUUID());
    assert.equal(enviados, 2, "candidato excedente fica para a proxima rodada");
    await painel.preparar();
    const pendencias = new PendenciasAtendentePostgres(pool);
    const contato = {leadId:randomUUID(),provedor:"meta",instancia:"fixture"};
    const pendencia = {id:randomUUID(),atendimentoAnterior:randomUUID(),opcoes:{"ia-sair:fixture":randomUUID()}};
    await pendencias.abrir(contato,pendencia);
    assert.deepEqual(await pendencias.aberta(contato),pendencia);
    assert.equal(await pendencias.aberta({...contato,instancia:"outra"}),null);
    const escolhas = await Promise.all([pendencias.reivindicar(pendencia.id),pendencias.reivindicar(pendencia.id)]);
    assert.equal(escolhas.filter(Boolean).length,1);
    await pendencias.resolver(pendencia.id,true);
    assert.equal(await pendencias.aberta(contato),null);
    assert.equal(await pendencias.reivindicar(pendencia.id),false);
    const pagina = await painel.listar({ pagina: 0, tamanho: 20 });
    assert.ok(pagina.itens.some((e) => e.id === "fu_" + nova));
    assert.ok(pagina.itens.some((e) => e.id === "ms_" + sistematica && e.status === "running"));
    assert.equal(await painel.detalhar("fu_" + sistematica), null);
    assert.equal(await painel.detalhar("ms_" + nova), null);
    const filtrada = await painel.listar({ pagina: 0, tamanho: 20, fluxoId: "mensagens-sistematicas", status: "running" });
    assert.equal(filtrada.total, 1);
    assert.equal(filtrada.itens[0].id, "ms_" + sistematica);
    const vazia = await painel.listar({ pagina: 0, tamanho: 20, fluxoId: "mensagens-sistematicas", status: "error" });
    assert.equal(vazia.total, 0);
    assert.deepEqual(vazia.itens, []);
    const ms = await painel.detalhar("ms_" + sistematica);
    assert.equal(ms.fluxoId, "mensagens-sistematicas");
    const detalhe = await painel.detalhar("fu_" + nova);
    assert.ok(detalhe.etapas.some((e) => e.nome.includes("RECUSA_REGISTRADA")));
    assert.ok((await painel.resumo()).total >= 3);

    // Fila e memoria reais, com CRM e provedor simulados na rede local do teste.
    const telefoneTeste = "5511999990001";
    const sessaoReset = randomUUID(), outraSessao = randomUUID(), leadReset = randomUUID();
    const sessaoUnificada = "lead:" + leadReset;
    const memoriaAgente = new MemoriaAgente(pool);
    await memoriaAgente.registrarTurno(leadReset,"Pedido antigo","Solicitação entendida");
    assert.equal((await memoriaAgente.historico(leadReset,100,randomUUID())).length,2);
    assert.deepEqual(await memoriaAgente.historico(randomUUID(),100),[]);
    const leadEscopo=randomUUID(), atendimentoA=randomUUID(), atendimentoB=randomUUID();
    await memoriaAgente.registrarTurno(leadEscopo,"Primeiro ciclo","Primeira resposta",atendimentoA);
    assert.deepEqual(await memoriaAgente.historico(leadEscopo,100,atendimentoB,"ATENDIMENTO"),[]);
    await memoriaAgente.registrarTurno(leadEscopo,"Segundo ciclo","Segunda resposta",atendimentoB);
    assert.deepEqual((await memoriaAgente.historico(leadEscopo,100,atendimentoB,"ATENDIMENTO")).map(m=>m.content),
        ["Segundo ciclo","Segunda resposta"]);
    assert.deepEqual((await memoriaAgente.historico(leadEscopo,100,atendimentoA,"ATENDIMENTO")).map(m=>m.content),
        ["Primeiro ciclo","Primeira resposta"]);
    assert.equal((await memoriaAgente.historico(leadEscopo,100,atendimentoB)).length,4);
    const legadoEscopo=randomUUID();
    await pool.query("INSERT INTO public.n8n_chat_histories(session_id,message) VALUES ($1,$2::jsonb)",
        [legadoEscopo,JSON.stringify({type:"human",content:"Mensagem legada"})]);
    assert.deepEqual((await memoriaAgente.historico(leadEscopo,100,legadoEscopo,"ATENDIMENTO")).map(m=>m.content),
        ["Mensagem legada"]);
    assert.equal((await memoriaAgente.historico(leadEscopo,100,atendimentoB)).length,5);
    await pool.query("INSERT INTO public.n8n_chat_histories(session_id,message) VALUES ($1,'{}'),($2,'{}')",
        [sessaoReset,outraSessao]);
    const entrada = {provedor:"evolution",instancia:"hml",mensagemId:"reset-fixture",telefone:telefoneTeste,
        mensagemRespondidaId:null,conteudo:{tipo:"texto",texto:"#reset"}};
    const id = idConversa(entrada);
    const rotas = [];
    const servidor = createServer((req,res) => {
        req.resume();
        const rota = new URL(req.url,"http://127.0.0.1").pathname;
        rotas.push(rota);
        const respostas = {
            "/internal/v1/automation-config":{parametros:[{chave:"automacao.comando_reset",valor:"#reset"}]},
            "/internal/v1/mensagens-recebidas/atendimento":{atendimentoId:sessaoReset,leadId:leadReset,ativo:true,status:"EM_IA"},
            ["/internal/v1/atendimentos/"+sessaoReset+"/envios-automacao/reservas"]:
                {atendimentoId:sessaoReset,chave:"conversa:"+id,novaReserva:true},
            "/message/sendText/hml":{key:{id:"wamid.fixture",fromMe:true}},
            ["/internal/v1/atendimentos/"+sessaoReset+"/mensagens-enviadas"]:{},
        };
        res.writeHead(Object.hasOwn(respostas,rota)?200:404,{"Content-Type":"application/json"});
        res.end(JSON.stringify(respostas[rota] ?? {}));
    });
    servidor.listen(0,"127.0.0.1");
    let conversa;
    try {
        await once(servidor,"listening");
        const base = "http://127.0.0.1:"+servidor.address().port;
        conversa = await iniciarConversa({
            AUTOMACAO_CONVERSA_MODO:"AGENTE_IA", AUTOMACAO_NUMEROS_TESTE:telefoneTeste, AUTOMACAO_CRM_URL:base,
            WHATSAPP_PROVEDOR:"evolution", EVOLUTION_HABILITADO:"true", EVOLUTION_INSTANCIA:"hml",
            EVOLUTION_URL_BASE:base, EVOLUTION_API_KEY:"fixture",
            AUTOMACAO_WEBHOOK_REPASSE_TOKEN:"fixture", SYNAPSE_TOKEN_INTERNO:"fixture",
            OPENAI_API_KEY:"fixture",
            AUTOMACAO_REDIS_URL:redisUrl,
        }, banco, {listarPrompts:async () => Object.values(chavesPrompt).map(chave=>({chave,valor:"fixture"}))}, () => {});
        assert.equal(await conversa.entrada.enfileirar(id,entrada),true);
        assert.equal(await conversa.entrada.enfileirar(id,entrada),false);
        await conversa.entrada.registrarDescartes({DUPLICADO:1,FORA_DO_PUBLICO:2,TIPO_IGNORADO:1});
        let detalhe;
        for (let i=0;i<60;i++) {
            detalhe = await painel.detalhar("ia_"+id);
            if (detalhe?.finalizadoEm) break;
            await new Promise(r=>setTimeout(r,250));
        }
        assert.deepEqual(detalhe?.etapas.map(e=>e.nome),
            ["RESET_MEMORIA_LIMPA","ENVIO_ACEITO_PELO_PROVEDOR","REGISTRO_CONCLUIDO_NO_CRM","RESET_CONFIRMADO"]);
        const {rows:memoria} = await pool.query("SELECT session_id FROM public.n8n_chat_histories WHERE session_id=ANY($1)",
            [[sessaoReset,outraSessao,sessaoUnificada]]);
        assert.deepEqual(memoria,[{session_id:outraSessao}]);
        assert.equal(rotas.filter(rota=>rota==="/message/sendText/hml").length,1);
        assert.equal(rotas.length,6,"nao ha chamada para devolver ou alterar o atendimento");
        assert.equal((await painel.listar({fluxoId:"conversa-agente",status:"success",pagina:0,tamanho:10})).total,1);
        const descartadas = await painel.listar({fluxoId:"conversa-agente",status:"discarded",pagina:0,tamanho:10});
        assert.equal(descartadas.total,1);
        assert.deepEqual((await painel.detalhar(descartadas.itens[0].id)).etapas.map(e=>e.nome),
            ["TIPO_IGNORADO (1)","FORA_DO_PUBLICO (2)","DUPLICADO (1)"]);
    } finally {
        try { await conversa?.fechar(); }
        finally { await new Promise((resolve,reject)=>servidor.close(erro=>erro?reject(erro):resolve())); }
    }
    const rodadaLimpeza = randomUUID(), leadLimpeza = randomUUID();
    const estadosLimpeza = ["ADIADO", "RESERVADO", "EM_ENVIO", "INCERTO", "ENVIADO", "ADIADO", "ADIADO"];
    for (const [i, status] of estadosLimpeza.entries()) {
        await pool.query(`INSERT INTO public.follow_ups_temporary
            (follow_up_config_id,lead_id,crm_atendimento_id,status,executor,lead_ultima_mensagem_em,whatsapp_message_id)
            VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            ["ev15-fixture-"+i,leadLimpeza,randomUUID(),status,i===5?"N8N":"TYPESCRIPT",
                i===6?"2026-11-13T18:01:00-03:00":"2026-11-13T17:00:00-03:00",i===4?"recebido":null]);
    }
    const dbLimpeza = await pool.connect();
    try {
        await dbLimpeza.query("INSERT INTO automacao_infra.followup_rodada(id) VALUES($1)",[rodadaLimpeza]);
        const limpeza = new LimpezaExpedienteFollowup(crmPool,()=>Date.parse("2026-11-13T18:05:00-03:00"));
        const faixa = [{dia:5,inicio:"08:00",fim:"18:00"}];
        assert.equal(await limpeza.executar(dbLimpeza,rodadaLimpeza,faixa,leadLimpeza),undefined);
        await dbLimpeza.query("INSERT INTO automacao_infra.prompt_conversa(chave,valor,atualizado_por) VALUES($1,'true','fixture')",[chaveLimpezaFollowup]);
        await limpeza.executar(dbLimpeza,rodadaLimpeza,faixa,leadLimpeza);
        await limpeza.executar(dbLimpeza,rodadaLimpeza,faixa,leadLimpeza);
        const {rows} = await dbLimpeza.query(
            "SELECT status FROM public.follow_ups_temporary WHERE lead_id=$1 ORDER BY follow_up_config_id",[leadLimpeza]);
        assert.deepEqual(rows.map(r=>r.status),["CANCELADO_FIM_EXPEDIENTE",...estadosLimpeza.slice(1)]);
        const detalhe = await painel.detalhar("fu_"+rodadaLimpeza);
        assert.ok(detalhe.etapas.some(e=>e.nome==="FOLLOWUPS_CANCELADOS_FIM_EXPEDIENTE (1)"));
    } finally { dbLimpeza.release(); }
    // O ponto de entrada real de pg-boss executa o handler. Nenhum cron de negocio e ativado aqui.
    await boss.start();
    await boss.createQueue("fixture");
    let resolver;
    const recebido = new Promise((resolve) => {
        resolver = resolve;
    });
    const idJob = await boss.send("fixture", { prova: true });
    await boss.work(
        "fixture",
        { pollingIntervalSeconds: 0.5 },
        async (jobs) => {
            assert.equal(jobs[0].id, idJob);
            resolver();
        },
    );
    let timeout;
    try {
        await Promise.race([
            recebido,
            new Promise((_, reject) => {
                timeout = setTimeout(
                    () => reject(Error("worker nao iniciou")),
                    15000,
                );
            }),
        ]);
    } finally {
        clearTimeout(timeout);
    }
    console.log(
        "OK: SQL real, RLS, paginacao, concorrencia, limite, recusa compartilhada, comprovante, retomada, painel e pg-boss",
    );
} finally {
    await boss.stop({ graceful: true });
    await painel.fechar();
    await crmPool.end();
    await admin.end();
    await pool.end();
}
