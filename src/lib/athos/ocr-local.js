import {interpretarAthos} from "./interpretar.mjs";

let carregamento;
function carregarMotor(){
  if(window.Tesseract?.createWorker)return Promise.resolve(window.Tesseract);
  if(carregamento)return carregamento;
  carregamento=new Promise((resolve,reject)=>{
    const script=document.createElement("script");
    script.src="/ocr/tesseract.min.js";
    script.async=true;
    script.onload=()=>window.Tesseract?.createWorker?resolve(window.Tesseract):reject(Error("Motor OCR inválido."));
    script.onerror=()=>reject(Error("Não foi possível carregar o OCR local. Atualize a página."));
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
    worker=await motor.createWorker("por",1,{
      workerPath:raiz+"/worker.min.js",
      corePath:raiz+"/tesseract-core-lstm.wasm.js",
      langPath:raiz,
      logger:m=>{
        if(m.status==="recognizing text")onStatus?.("Lendo texto no celular: "+Math.round(m.progress*100)+"%");
        else if(m.status==="loading language traineddata")onStatus?.("Preparando idioma português...");
      },
    });
    canvas=await prepararImagem(blob);
    await worker.setParameters({tessedit_pageseg_mode:"6",preserve_interword_spaces:"1"});
    const resultado=await worker.recognize(canvas);
    return interpretarAthos(resultado.data.text);
  }finally{
    if(canvas){canvas.width=0;canvas.height=0;}
    if(worker)await worker.terminate();
  }
}
