import test from "node:test";
import assert from "node:assert/strict";
import { criarDownloadMidia } from "../src/conversa/midia/download.js";
import { criarProcessadorMidia } from "../src/conversa/midia/processar.js";
import { baixarLimitado } from "../src/conversa/midia/transporte.js";
import { resolverMidiaPublica } from "../src/conversa/midia/https-publico.js";
import { agruparMensagens } from "../src/conversa/agrupar-mensagens.js";
import { DiagnosticoTurno } from "../src/conversa/diagnostico-turno.js";
import type { MensagemRecebida } from "../src/conversa/entrada.js";

const telefone = "5511999990001";
const base = { provedor:"evolution", instancia:"hml",telefone,mensagemRespondidaId:null,mensagemId:"m1" };
const imagem:MensagemRecebida = {...base,conteudo:{tipo:"midia",formato:"imagem",legenda:"Janela",
  referencia:{tipo:"evolution",jid:telefone+"@s.whatsapp.net"}}};
const jpeg = Buffer.from([255,216,255,0]);

test("Meta nao segue host vindo do metadata se nao for do provedor",async () => {
  let chamadas = 0;
  const meta = criarDownloadMidia({tipo:"meta",base:"https://graph.facebook.com/v25.0",numero:"123",token:"fixture"},
    new Set(),async (_url,init) => {
      assert.equal(init?.redirect,"error");
      assert.equal(new Headers(init?.headers).get("Authorization"),"Bearer fixture");
      chamadas++;
      return Response.json({url:"https://lookaside.fbsbx.com.example.test/x"});
    });
  await assert.rejects(meta.baixar({...base,provedor:"meta",instancia:"123",
    conteudo:{tipo:"midia",formato:"imagem",referencia:{tipo:"meta",id:"456"}}},20),/MIDIA_URL_NAO_AUTORIZADA/);
  assert.equal(chamadas,1);
});

test("Evolution baixa pela chave original; Z-API baixa somente de host autorizado sem credencial",async () => {
  const evo = criarDownloadMidia({tipo:"evolution",base:"http://evolution-internal:8080",instancia:"hml",token:"fixture"},
    new Set(),async (url,init) => {
      assert.equal(String(url),"http://evolution-internal:8080/chat/getBase64FromMediaMessage/hml");
      assert.deepEqual(JSON.parse(String(init?.body)),{message:{key:{id:"m1",fromMe:false,remoteJid:telefone+"@s.whatsapp.net"}},
        convertToMp4:false});
      return Response.json({base64:jpeg.toString("base64")});
    });
  assert.deepEqual(await evo.baixar(imagem,20),jpeg);
  const zapi = criarDownloadMidia({tipo:"z-api",base:"https://api.example.test",token:"fixture",clientToken:"fixture",instancia:"z"},
    new Set(["media.example.test"]),async (_url,init) => {
      assert.deepEqual(Array.from(new Headers(init?.headers)),[]);
      return new Response(Uint8Array.from(jpeg));
    });
  const arquivoZ = (url:string):MensagemRecebida=>({...base,provedor:"z-api",instancia:"z",
    conteudo:{tipo:"midia",formato:"imagem",referencia:{tipo:"z-api",url}}});
  assert.deepEqual(await zapi.baixar(arquivoZ("https://media.example.test/m"),20),jpeg);
  await assert.rejects(zapi.baixar(arquivoZ("https://media.example.test:444/m"),20),/MIDIA_URL_NAO_AUTORIZADA/);
});

test("limite binario protege downloads sem Content-Length e preserva status de falha",async () => {
  const url = new URL("https://media.example.test/");
  await assert.rejects(baixarLimitado(async()=>new Response("1234567890"),url,{},5,1000,"MIDIA_META_DOWNLOAD"),
    /MIDIA_EXCEDE_LIMITE/);
  await assert.rejects(baixarLimitado(async()=>new Response("corpo confidencial",{status:429}),url,{},50,1000,"MIDIA_META_DOWNLOAD"),
    {message:"MIDIA_META_DOWNLOAD_HTTP_429"});
});

test("Z-API aceita host publico novo sem env, mas nao abre destino local ou DNS misto", async () => {
  const dominios = new Map([
    ["cdn-publico.example",[{address:"1.1.1.1",family:4}]],
    ["misto.example",[{address:"1.1.1.1",family:4},{address:"192.168.1.1",family:4}]],
  ]);
  let conexoes = 0;
  const zapi = criarDownloadMidia({tipo:"z-api",base:"https://api.example.test",token:"fixture",clientToken:"fixture",instancia:"z"},
    new Set(),async ()=>assert.fail("nao deve usar fetch sem IP fixo"),true,{
      resolver:url=>resolverMidiaPublica(url,async host=>dominios.get(host)??[]),
      cliente:(url,ip)=>async (_entrada,init) => {
        conexoes++;
        assert.equal(url.hostname,"cdn-publico.example");
        assert.equal(ip.address,"1.1.1.1");
        assert.equal(init?.redirect,"error");
        assert.deepEqual(Array.from(new Headers(init?.headers)),[]);
        return new Response(Uint8Array.from(jpeg));
      },
    });
  const audio = (url:string):MensagemRecebida=>({...base,provedor:"z-api",instancia:"z",
    conteudo:{tipo:"midia",formato:"audio",referencia:{tipo:"z-api",url}}});
  assert.deepEqual(await zapi.baixar(audio("https://cdn-publico.example/arquivo"),20),jpeg);
  for (const url of ["https://localhost/","https://127.1/","https://169.254.169.254/","https://[::ffff:10.0.0.2]/",
    "https://[fd00::1]/","https://misto.example/","https://cdn-publico.example:444/a","http://cdn-publico.example/a"])
    await assert.rejects(zapi.baixar(audio(url),20),/MIDIA_URL_NAO_AUTORIZADA/);
  assert.equal(conexoes,1);
});

test("processa imagem, audio e PDF pelo contrato de cada etapa e sem expor URL ao modelo",async () => {
  const midia = criarProcessadorMidia({baixar:async m => m.conteudo.tipo==="midia" && m.conteudo.formato==="audio"
    ? Buffer.from("OggSfixture") : jpeg },{OPENAI_API_KEY:"fixture",AUTOMACAO_CONVERSA_MODELO_TRANSCRICAO:"fixture-audio"},
  async (url,init) => {
    if (String(url).endsWith("/audio/transcriptions")) {
      assert.ok(init?.body instanceof FormData);
      assert.equal(init.body.get("model"),"fixture-audio");
      assert.equal((init.body.get("file") as File).name,"audio.ogg");
      return Response.json({text:"Ola"});
    }
    assert.match(String(init?.body),/data:image\/jpeg;base64,/);
    assert.deepEqual(JSON.parse(String(init?.body)).messages[0],{role:"system",content:"Prompt de imagem do painel"});
    return Response.json({choices:[{message:{content:"Vidro transparente"}}]});
  },async()=> "Texto do contrato",async()=> "Prompt de imagem do painel");
  const diagnostico = new DiagnosticoTurno();
  assert.equal(await midia(imagem,diagnostico),"Legenda: Janela\nDescricao da imagem: Vidro transparente");
  const corpo = diagnostico.eventos().find(e=>e.caminho==="OPENAI_IMAGEM")?.pedido?.corpo;
  assert.deepEqual(corpo?.messages,[
    {role:"system",content:"Prompt de imagem do painel"},
    {role:"user",content:[{type:"image_url",image_url:{url:"[midia omitida]"}}]},
  ]);
  assert.equal(await midia({...base,conteudo:{tipo:"midia",formato:"audio"}}),"Audio transcrito: Ola");
  assert.equal(await midia({...base,conteudo:{tipo:"midia",formato:"documento"}}),"Texto extraido do PDF: Texto do contrato");
});

test("campo de imagem vazio omite a instrucao sem cancelar o processamento", async () => {
  const midia = criarProcessadorMidia({baixar:async()=>jpeg},{OPENAI_API_KEY:"fixture"},
    async (_url,init) => {
      const {messages} = JSON.parse(String(init?.body));
      assert.deepEqual(messages.map((m:{role:string})=>m.role),["user"]);
      assert.equal(messages[0].content[0].type,"image_url");
      return Response.json({choices:[{message:{content:"Uma janela"}}]});
    },undefined,async()=>"  ");
  assert.match(await midia(imagem),/Uma janela/);
});

test("buffer preserva ordem e ID final e nao passa erro bruto ou arquivo para a IA",async () => {
  const etapas:string[] = [];
  const ultima:MensagemRecebida = {...base,mensagemId:"m3",conteudo:{tipo:"texto",texto:"Qual o preco?"}};
  const resultado = await agruparMensagens([{...base,conteudo:{tipo:"texto",texto:"Ola"}},imagem,ultima],
    async()=>{throw new Error("token nao pode sair");},etapa=>etapas.push(etapa));
  assert.equal(resultado.mensagemId,"m3");
  assert.deepEqual(resultado.conteudo,{tipo:"texto",texto:
    "Ola\nLegenda: Janela\nO cliente enviou imagem, mas nao foi possivel ler o conteudo.\nQual o preco?"});
  assert.deepEqual(etapas,["MIDIA_FALHA_NO_PROCESSAMENTO","BUFFER_LOTE_AGREGADO"]);
});
