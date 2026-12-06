import {interpretarAthos} from "./interpretar.mjs";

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

async function prepararImagem(blob){
  const url=URL.createObjectURL(blob);
  try{
    const img=await new Promise((resolve,reject)=>{
      const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(Error("Não foi possível abrir a imagem."));i.src=url;
    });
    const canvas=document.createElement("canvas");
    const escala=Math.min(2,2400/Math.max(img.width,img.height));
    canvas.width=Math.max(1,Math.round(img.width*escala));
    canvas.height=Math.max(1,Math.round(img.height*escala));
    const ctx=canvas.getContext("2d",{willReadFrequently:true});
    ctx.filter="grayscale(100%) contrast(145%)";
    ctx.drawImage(img,0,0,canvas.width,canvas.height);
    return canvas;
  }finally{URL.revokeObjectURL(url);}
}

export async function lerAthosLocal(blob,onStatus){
  onStatus?.("Carregando motor de leitura local...");
  const motor=await carregarMotor();
  let worker;
  let canvas;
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
        if(m.status==="recognizing text")onStatus?.("Lendo texto no celular: "+Math.round(m.progress*100)+"%");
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
    onStatus?.("Preparando fotografia...");
    canvas=await comPrazo(prepararImagem(blob),20000,"Não foi possível preparar a fotografia.");
    await comPrazo(Promise.race([worker.setParameters({tessedit_pageseg_mode:"6",preserve_interword_spaces:"1"}),erroWorker]),15000,"Não foi possível configurar o OCR.");
    const resultado=await comPrazo(Promise.race([worker.recognize(canvas),erroWorker]),120000,"O reconhecimento excedeu o tempo limite. Tente uma foto mais próxima da tabela.");
    return interpretarAthos(resultado.data.text);
  }finally{
    if(canvas){canvas.width=0;canvas.height=0;}
    if(worker)await worker.terminate().catch(()=>{});
  }
}
