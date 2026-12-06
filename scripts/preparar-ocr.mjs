// Os arquivos do motor OCR são baixados no build, não as fotografias dos usuários.
import {mkdir,writeFile} from "node:fs/promises";
import {join} from "node:path";
const destino=join(process.cwd(),"public","ocr");
const arquivos={
  "tesseract.min.js":"https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js",
  "worker.min.js":"https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/worker.min.js",
  "tesseract-core-lstm.wasm.js":"https://cdn.jsdelivr.net/npm/tesseract.js-core@6.0.0/tesseract-core-lstm.wasm.js",
  "tesseract-core-lstm.wasm":"https://cdn.jsdelivr.net/npm/tesseract.js-core@6.0.0/tesseract-core-lstm.wasm",
  "por.traineddata.gz":"https://cdn.jsdelivr.net/npm/@tesseract.js-data/por@1.0.0/4.0.0_best_int/por.traineddata.gz"
};
await mkdir(destino,{recursive:true});
await Promise.all(Object.entries(arquivos).map(async ([nome,url])=>{
  let ultimoErro;
  for(let i=0;i<3;i++){
    try{
      const r=await fetch(url,{signal:AbortSignal.timeout(30000)});
      if(!r.ok)throw Error("HTTP "+r.status);
      const bytes=Buffer.from(await r.arrayBuffer());
      if(bytes.length<1000)throw Error("Arquivo incompleto");
      await writeFile(join(destino,nome),bytes);
      console.log("OCR local: "+nome+" preparado.");
      return;
    }catch(e){ultimoErro=e;}
  }
  throw Error("Não foi possível preparar "+nome+": "+ultimoErro?.message);
}));
