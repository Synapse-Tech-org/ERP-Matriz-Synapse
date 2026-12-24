import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { FalhaIdentidade } from "./identidade.js";
import type { ConfiguracaoSetorDoVinculo } from "./setor-do-vinculo-contrato.js";

const chave = "ia.distribuicao.setor_do_vinculo";
const rotaConfig = "/api/v1/automacao/config";
const uuid = "[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}";
const idValido = new RegExp("^" + uuid + "$");

async function chamarCrm<T>(cliente:typeof fetch, base:string, token:string, rota:string, valor?:string):Promise<T> {
  const r = await cliente(new URL(rota, base),{
    method:valor === undefined ? "GET" : "PUT",
    headers:{Authorization:"Bearer "+token, Accept:"application/json",
      ...(valor === undefined ? {} : {"Content-Type":"application/json"})},
    ...(valor === undefined ? {} : {body:JSON.stringify({valor})}),
    redirect:"error",signal:AbortSignal.timeout(5000),
  });
  if (!r.ok) {
    await r.body?.cancel();
    throw new FalhaIdentidade("SETOR_VINCULO_CRM", [400,401,403,404].includes(r.status) ? r.status : 503);
  }
  return await r.json() as T;
}

export function registrarSetorDoVinculo(app:FastifyInstance, base:string,
  tokenDaSessao:(id:string|undefined)=>Promise<string>, cliente:typeof fetch = fetch) {
  async function listar(token:string) {
    const {setores} = await chamarCrm<{setores?:{id:string;nome:string;ativo:boolean;recebeDaTriagem:boolean}[]}>(
      cliente,base,token,"/api/v1/setores");
    if (!Array.isArray(setores)) throw new FalhaIdentidade("CRM_INDISPONIVEL",503);
    return setores.filter(s=>s?.ativo===true && s.recebeDaTriagem===true &&
      typeof s.id==="string" && idValido.test(s.id) && typeof s.nome==="string").map(({id,nome})=>({id,nome}));
  }

  async function executar<T>(req:FastifyRequest,reply:FastifyReply,acao:(token:string)=>Promise<T>) {
    if (req.usuarioPainel?.papel !== "ADMINISTRADOR")
      return reply.code(403).send({codigo:"SETOR_VINCULO_SEM_PERMISSAO"});
    if (req.method!=="GET" && !req.headers.origin)
      return reply.code(403).send({codigo:"ORIGEM_INVALIDA"});
    try { return await acao(await tokenDaSessao(req.cookies.synapse_automacao)); }
    catch (erro) {
      const falha = erro instanceof FalhaIdentidade ? erro : new FalhaIdentidade("CRM_INDISPONIVEL",503);
      return reply.code(falha.status).send({codigo:falha.codigo});
    }
  }

  app.get("/distribuicao/setor-do-vinculo", (req,reply) => executar(req,reply,async token=>{
    const [setores,parametros] = await Promise.all([
      listar(token), chamarCrm<{chave:string;valor:string}[]>(cliente,base,token,rotaConfig),
    ]);
    const setorId = parametros.find(p=>p.chave===chave)?.valor;
    if (typeof setorId!=="string")
      return reply.code(404).send({codigo:"SETOR_VINCULO_NAO_CONFIGURADO"});
    return {setorId:setorId.toLowerCase(),setores} satisfies ConfiguracaoSetorDoVinculo;
  }));
  app.put<{Body:{setorId:string}}>("/distribuicao/setor-do-vinculo",{
    bodyLimit:1024,config:{rateLimit:{max:20,timeWindow:"1 minute"}},
    schema:{body:{type:"object",additionalProperties:false,required:["setorId"],
      properties:{setorId:{type:"string",pattern:"^(?:"+uuid+")?$"}}}},
  }, (req,reply)=>executar(req,reply,async token=>{
    const setorId = req.body.setorId.toLowerCase();
    if (setorId && !(await listar(token)).some(s=>s.id.toLowerCase()===setorId))
      return reply.code(400).send({codigo:"SETOR_VINCULO_INVALIDO"});
    await chamarCrm(cliente,base,token,rotaConfig+"/"+chave,setorId);
    return reply.code(204).send();
  }));
}
