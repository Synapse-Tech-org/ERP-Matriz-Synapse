import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { BlockList, isIP } from "node:net";
import { Readable } from "node:stream";

const privados = new BlockList();
for (const [rede,prefixo] of [
  ["0.0.0.0",8],["10.0.0.0",8],["100.64.0.0",10],["127.0.0.0",8],["169.254.0.0",16],
  ["172.16.0.0",12],["192.0.0.0",24],["192.0.2.0",24],["192.88.99.0",24],["192.168.0.0",16],
  ["198.18.0.0",15],["198.51.100.0",24],["203.0.113.0",24],["224.0.0.0",3],
] as const) privados.addSubnet(rede,prefixo,"ipv4");
for (const [rede,prefixo] of [["2001::",23],["2001:db8::",32],["2002::",16],["3fff::",20]] as const)
  privados.addSubnet(rede,prefixo,"ipv6");
const ipv6Global = new BlockList();
ipv6Global.addSubnet("2000::",3,"ipv6");

function ipPublico(endereco: string) {
  const familia = isIP(endereco);
  return familia===4 ? !privados.check(endereco,"ipv4") :
    familia===6 && ipv6Global.check(endereco,"ipv6") && !privados.check(endereco,"ipv6");
}

type ResolverHost = (host: string) => Promise<readonly { address:string; family:number }[]>;

export async function resolverMidiaPublica(url: URL,
  resolver: ResolverHost = host => lookup(host,{all:true})) {
  const host = url.hostname.replace(/^\[|\]$/g,"");
  const familia = isIP(host);
  if (!familia && (!host.includes(".") || /(?:^|\.)(?:localhost|local|internal|home\.arpa)\.?$/i.test(host)))
    throw new Error("MIDIA_URL_NAO_AUTORIZADA");
  const ips = familia ? [{address:host,family:familia}] : await resolver(host);
  if (!ips.length || ips.some(ip => ip.family !== isIP(ip.address) || !ipPublico(ip.address)))
    throw new Error("MIDIA_URL_NAO_AUTORIZADA");
  return ips.find(ip => ip.family===4) ?? ips[0]!;
}

export function clienteMidiaPublica(url: URL, ip: Awaited<ReturnType<typeof resolverMidiaPublica>>): typeof fetch {
  return (_entrada,init) => new Promise<Response>((resolve,reject) => {
    // TLS ainda valida o hostname original; o socket nao resolve DNS novamente.
    const requisicao = request(url,{agent:false,family:ip.family,signal:init?.signal ?? undefined,
      lookup:(_host,_opcoes,cb) => cb(null,ip.address,ip.family)}, r => {
      const status = r.statusCode ?? 500;
      if (status >= 300 && status < 400) {
        r.destroy();
        reject(new Error("REDIRECIONAMENTO_DE_MIDIA"));
        return;
      }
      if (status < 200 || status > 599) {
        r.destroy();
        reject(new Error("STATUS_DE_MIDIA_INVALIDO"));
        return;
      }
      const headers = new Headers();
      if (typeof r.headers["content-length"] === "string") headers.set("content-length",r.headers["content-length"]);
      const semCorpo = status===204 || status===205 || status===304;
      if (semCorpo) r.resume();
      resolve(new Response(semCorpo ? null : Readable.toWeb(r) as ReadableStream<Uint8Array>,{status,headers}));
    });
    requisicao.on("error",reject);
    requisicao.end();
  });
}
