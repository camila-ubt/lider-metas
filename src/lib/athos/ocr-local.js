import {interpretarAthos,recomporLinhasOCR,qualidadeAthos,combinarLeituras} from "./interpretar.mjs";

let carregamento;

function comPrazo(promessa,ms,mensagem){
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error(mensagem)),ms);
    Promise.resolve(promessa).then(v=>{clearTimeout(timer);resolve(v);},e=>{clearTimeout(timer);reject(e);});
  });
}
function carregarMotor(){
  if(window.Tesseract?.createWorker)return Promise.resolve(window.Tesseract);
  if(carregamento)return carregamento;
  carregamento=new Promise((resolve,reject)=>{
    const script=document.createElement("script");
    script.src="/ocr/tesseract.min.js";
    script.async=true;
    const timer=setTimeout(()=>{script.remove();reject(Error("Tempo limite ao baixar o motor OCR. Confira a conexão."));},25000);
    script.onload=()=>{clearTimeout(timer);if(window.Tesseract?.createWorker)resolve(window.Tesseract);else{script.remove();reject(Error("Motor OCR inválido."));}};
    script.onerror=()=>{clearTimeout(timer);script.remove();reject(Error("Não foi possível carregar o OCR local. Atualize a página."));};
    document.head.appendChild(script);
  }).catch(e=>{carregamento=null;throw e;});
  return carregamento;
}

async function prepararImagem(blob,modo,regiao=null){
  const url=URL.createObjectURL(blob);
  try{
    const img=await new Promise((resolve,reject)=>{
      const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(Error("Não foi possível abrir a imagem."));i.src=url;
    });
    const canvas=document.createElement("canvas");
    const y0=Math.floor((regiao?.[0]??0)*img.height);
    const y1=Math.ceil((regiao?.[1]??1)*img.height);
    const altura=y1-y0;
    const escala=Math.min(regiao?1.5:1,3400/Math.max(img.width,altura),Math.sqrt(7_500_000/(img.width*altura)));
    canvas.width=Math.max(1,Math.round(img.width*escala));
    canvas.height=Math.max(1,Math.round(altura*escala));
    const ctx=canvas.getContext("2d",{willReadFrequently:true});
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";
    ctx.drawImage(img,0,y0,img.width,altura,0,0,canvas.width,canvas.height);
    // Reduz as faixas verticais de fotos de monitores sem descartar os traços.
    const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
    const w=canvas.width,h=canvas.height,a=pixels.data;
    const cinza=new Uint8Array(w*h);
    for(let i=0,j=0;i<a.length;i+=4,j++)cinza[j]=modo==="faixas"?Math.round((Math.max(a[i],a[i+1],a[i+2])+a[i+1])/2):Math.round(.299*a[i]+.587*a[i+1]+.114*a[i+2]);
    const colunas=new Float64Array(w);
    if(modo==="faixas")for(let y=0;y<h;y+=4)for(let x=0;x<w;x++)colunas[x]+=cinza[y*w+x]/Math.ceil(h/4);
    const fundo=new Float64Array(w);
    if(modo==="faixas")for(let x=0;x<w;x++){let soma=0,n=0;for(let k=Math.max(0,x-8);k<=Math.min(w-1,x+8);k++){soma+=colunas[k];n++;}fundo[x]=soma/n;}
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const j=y*w+x,i=j*4;
      let v=cinza[j];
      if(modo==="suave"&&x>0&&x<w-1)v=(cinza[j-1]+2*v+cinza[j+1])/4;
      if(modo==="suave")v=Math.max(0,Math.min(255,(v-128)*1.25+145));
      if(modo==="faixas")v=Math.max(0,Math.min(255,(v-Math.max(-30,Math.min(30,colunas[x]-fundo[x]))-128)*1.25+145));
      a[i]=a[i+1]=a[i+2]=v;
    }
    ctx.putImageData(pixels,0,0);
    return canvas;
  }finally{URL.revokeObjectURL(url);}
}

export async function lerAthosLocal(blob,onStatus){
  onStatus?.("Carregando motor de leitura local...");
  const motor=await carregarMotor();
  let worker;
  let canvas;
  let tentativa=1;
  let etapa="Leitura integral";
  try{
    const raiz=window.location.origin+"/ocr";
    onStatus?.("Inicializando motor OCR no celular...");
    let rejeitarWorker;
    const erroWorker=new Promise((_,reject)=>{rejeitarWorker=reject;});
    const criacao=motor.createWorker("por",1,{
      workerPath:raiz+"/worker.min.js",
      workerBlobURL:false,
      errorHandler:()=>rejeitarWorker(Error("Falha ao inicializar ou executar o motor OCR local. Atualize a página e tente novamente.")),
      corePath:raiz+"/tesseract-core-lstm.wasm.js",
      langPath:raiz,
      logger:m=>{
        if(m.status==="recognizing text")onStatus?.(etapa+" "+tentativa+": "+Math.round(m.progress*100)+"%");
        else if(m.status==="loading language traineddata")onStatus?.("Preparando idioma português: "+Math.round((m.progress||0)*100)+"%");
        else if(m.status==="loading tesseract core")onStatus?.("Carregando núcleo OCR...");
        else if(m.status==="initializing tesseract")onStatus?.("Inicializando reconhecimento...");
        else if(m.status==="initializing api")onStatus?.("Preparando reconhecimento...");
      },
    });
    let abandonado=false;
    criacao.then(w=>{if(abandonado)void w.terminate().catch(()=>{});},()=>{});
    try{
      worker=await comPrazo(Promise.race([criacao,erroWorker]),90000,"O motor OCR não iniciou. Atualize a página ou tente outra conexão.");
    }catch(e){abandonado=true;throw e;}
    let melhor=null;
    let textoMelhor="";
    const leituras=[];
    const diagnosticos=[];
    async function reconhecer(modo,psm,regiao){
      if(canvas){canvas.width=0;canvas.height=0;}
      canvas=await comPrazo(prepararImagem(blob,modo,regiao),30000,"Não foi possível preparar a fotografia.");
      await comPrazo(Promise.race([worker.setParameters({tessedit_pageseg_mode:psm,preserve_interword_spaces:"1"}),erroWorker]),15000,"Não foi possível configurar o OCR.");
      const resultado=await comPrazo(Promise.race([worker.recognize(canvas,{}, {text:true,blocks:true}),erroWorker]),120000,"O reconhecimento excedeu o tempo limite.");
      const textos=[resultado.data.text||"",recomporLinhasOCR(resultado.data.blocks)].filter(Boolean);
      let candidato=null,txt="";
      for(const texto of textos){
        const d=interpretarAthos(texto);
        if(!candidato||qualidadeAthos(d).pontuacao>qualidadeAthos(candidato).pontuacao){candidato=d;txt=texto;}
      }
      if(candidato){leituras.push(candidato);diagnosticos.push(etapa+" "+tentativa+":\n"+txt);}
      if(candidato&&(!melhor||qualidadeAthos(candidato).pontuacao>qualidadeAthos(melhor).pontuacao)){melhor=candidato;textoMelhor=txt;}
    }
    for(const [i,modo,psm] of [[1,"cinza","11"],[2,"suave","6"]]){
      tentativa=i;
      onStatus?.("Preparando leitura integral "+i+"/2...");
      await reconhecer(modo,psm,null);
      if(melhor&&qualidadeAthos(melhor).confere)break;
    }
    if(!melhor||!qualidadeAthos(melhor).confere){
      etapa="Leitura por região";
      // Partes sobrepostas preservam mais resolução e evitam separar uma linha na borda.
      for(const [i,regiao] of [[1,[0,.46]],[2,[.30,.72]],[3,[.56,1]]]){
        tentativa=i;
        onStatus?.("Ampliando região "+i+"/3...");
        await reconhecer("faixas","6",regiao);
      }
      const combinado=combinarLeituras(leituras);
      if(!melhor||qualidadeAthos(combinado).confere||combinado.linhas.length>melhor.linhas.length||qualidadeAthos(combinado).pontuacao>qualidadeAthos(melhor).pontuacao){
        melhor=combinado;
        textoMelhor=diagnosticos.join("\n\n");
      }
    }
    const d=melhor||interpretarAthos("");
    const esperado=d.diasEsperados??leituras.find(l=>l.diasEsperados)?.diasEsperados??null;
    return {...d,diasEsperados:esperado,completo:qualidadeAthos({...d,diasEsperados:esperado}).confere,textoOCR:textoMelhor};
  }finally{
    if(canvas){canvas.width=0;canvas.height=0;}
    if(worker)await worker.terminate().catch(()=>{});
  }
}
