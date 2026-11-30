import { calendario, dentroDoExpediente, type Expediente } from "../../sistematicas/regras.js";

export function lerExpedienteFaq(faq:ReadonlyArray<{pergunta:string;resposta:string}>):Expediente[] {
  const normalizar = (s:string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  const resposta = faq.find(f=>/horario|expediente/.test(normalizar(f.pergunta)))?.resposta ?? "";
  const periodos:Expediente[] = [];
  for (const parte of normalizar(resposta).split(/[,;\n.]|\be (?=sabado|domingo)/)) {
    if (/fechad[oa]s?/.test(parte)) continue;
    const dias = /segunda.*sexta/.test(parte) ? [1,2,3,4,5] :
      /sabado/.test(parte) ? [6] : /domingo/.test(parte) ? [0] : [];
    const horas = [...parte.matchAll(/\b(\d{1,2})(?::(\d{2})|h(\d{2})?)?\b/g)]
      .map(m=>m[1]!.padStart(2,"0")+":"+(m[2]??m[3]??"00"));
    const [inicio,fim] = horas;
    if (dias.length && inicio && fim) for (const dia of dias) periodos.push({dia,inicio,fim});
  }
  return periodos;
}

export function retornoExpediente(agora:Date,fuso:string,periodos:Expediente[]) {
  const atual = calendario(agora,fuso);
  if (!periodos.length || dentroDoExpediente(atual,periodos)) return null;
  const data = Date.parse(atual.data+"T00:00:00Z");
  const horaMs = (h:string) => (Number(h.slice(0,2))*60+Number(h.slice(3)))*60_000;
  for (let deslocamento=0;deslocamento<8;deslocamento++) {
    const dia = new Date(data+deslocamento*86_400_000);
    const faixas = periodos.filter(p=>p.dia===dia.getUTCDay()).sort((a,b)=>a.inicio.localeCompare(b.inicio));
    for (const faixa of faixas) {
      const alvo = dia.getTime()+horaMs(faixa.inicio);
      let instante = alvo;
      for (let ajuste=0;ajuste<3;ajuste++) {
        const local = calendario(new Date(instante),fuso);
        instante += alvo-(Date.parse(local.data+"T00:00:00Z")+horaMs(local.hora));
      }
      if (instante>agora.getTime()) return new Date(instante+5*60_000);
    }
  }
  return null;
}
