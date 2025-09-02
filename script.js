// v4.3 — transição “preto → imagem” em fade global (sem recortes) + cantos arredondados
const $ = s => document.querySelector(s);
const canvas = $("#stage"), ctx = canvas.getContext("2d");
const W = canvas.width, H = canvas.height;

const form = $("#controlsForm");
const btnStop = $("#btnStop");
const aDownload = $("#downloadLink");
const recNote = $("#recNote");

const inputCity = $("#cityInput");
const inputSpeed = $("#speedInput");
const inputLift = $("#liftSec");
const inputHoldWhite = $("#holdWhite");
const inputMaskSlide = $("#maskSlide");
const inputTrans = $("#transitionSec");
const inputTotal = $("#totalSec");
const inputFinalFade = $("#finalFade");
const inputFiles = $("#fileInput");
const recordToggle = $("#recordToggle");

let imgs = [];
let startTime = 0;
let rafId = null;
let recorder = null;
let recordedChunks = [];

const easeOutCubic = t => 1 - Math.pow(1 - t, 3);

function drawImageCover(img, alpha=1){
  if(!img) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  const s = Math.max(W/img.width, H/img.height);
  ctx.drawImage(img, (W-img.width*s)/2, (H-img.height*s)/2, img.width*s, img.height*s);
  ctx.restore();
}

function measureFont(text, base=180, limitRatio=0.9){
  let fs = base;
  ctx.save();
  ctx.font = `900 ${fs}px system-ui, Arial`;
  while(ctx.measureText(text).width > W*limitRatio && fs > 40){
    fs -= 4;
    ctx.font = `900 ${fs}px system-ui, Arial`;
  }
  ctx.restore();
  return fs;
}
function drawText(text, y, alpha=1, color="#fff"){
  ctx.save();
  ctx.globalAlpha = alpha;
  const fs = measureFont(text);
  ctx.font = `900 ${fs}px system-ui, Arial`;
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, W/2, y);
  ctx.restore();
}

function canRecord(){ return typeof MediaRecorder!=="undefined" && "captureStream" in canvas; }
function startRecording(totalSec,fps=30){
  if(!recordToggle.checked) return;
  if(!canRecord()){ recNote.classList.remove("hidden"); return; }
  recNote.classList.add("hidden");
  const stream = canvas.captureStream(fps);
  const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9") ? "video/webm;codecs=vp9" :
               (MediaRecorder.isTypeSupported("video/webm;codecs=vp8") ? "video/webm;codecs=vp8" : "video/webm");
  recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000 });
  recordedChunks = [];
  recorder.ondataavailable = e => { if(e.data?.size) recordedChunks.push(e.data); };
  recorder.onstop = () => {
    const blob = new Blob(recordedChunks, { type: recorder.mimeType || "video/webm" });
    aDownload.href = URL.createObjectURL(blob);
    aDownload.classList.remove("hidden");
  };
  recorder.start();
  setTimeout(()=>{ if(recorder && recorder.state!=="inactive") recorder.stop(); }, totalSec*1000 + 800);
}
const stopRecording = () => { if(recorder && recorder.state!=="inactive") recorder.stop(); };

function render(p, now){
  const { text, speedMs, liftSec, holdWhite, maskSlide, transitionSec, totalSec, finalFade } = p;
  const t = (now - startTime)/1000;
  const tLiftEnd = liftSec;
  const tWhiteEnd = tLiftEnd + holdWhite;
  const tMaskEnd = tWhiteEnd + maskSlide;
  const tTransEnd = tMaskEnd + transitionSec;
  const tFadeStart = Math.max(totalSec - finalFade, tTransEnd);
  const tEnd = totalSec;

  const frameIdx = Math.floor((now - startTime) / speedMs) % Math.max(imgs.length,1);
  const img = imgs[frameIdx];

  // camada base: preto
  ctx.fillStyle = "#000";
  ctx.fillRect(0,0,W,H);

  // 1) Levantar o texto
  if(t <= tLiftEnd){
    const pLift = easeOutCubic(Math.min(1, t/Math.max(0.001,liftSec)));
    const y = H * (1 - 0.5*pLift);
    drawText(text, y, 1, "#fff");
  }
  // 2) Pausa a branco
  else if(t <= tWhiteEnd){
    drawText(text, H/2, 1, "#fff");
  }
  // 3) Slideshow dentro da palavra
  else if(t <= tMaskEnd){
    if(img){
      drawImageCover(img, 1);
      ctx.globalCompositeOperation = "destination-in";
      drawText(text, H/2, 1, "#fff");
      ctx.globalCompositeOperation = "source-over";
    }
  }
  // 4) Transição para fullscreen (mesma foto por baixo + pano preto a desaparecer + máscara a desaparecer)
  else if(t <= tTransEnd){
    const pr = (t - tMaskEnd) / Math.max(0.001, transitionSec);
    if(img) drawImageCover(img, 1);

    // texto/máscara desvanece 1→0 (evita contorno)
    const textAlpha = 1 - pr;
    if(textAlpha > 0){
      drawImageCover(img, 1);
      ctx.globalCompositeOperation = "destination-in";
      drawText(text, H/2, textAlpha, "#fff");
      ctx.globalCompositeOperation = "source-over";
    }

    // pano preto por cima desaparece (continuidade perfeita)
    ctx.save();
    ctx.globalAlpha = 1 - pr;
    ctx.fillStyle = "#000";
    ctx.fillRect(0,0,W,H);
    ctx.restore();
  }
  // 5) Slideshow fullscreen
  else if(t < tFadeStart){
    if(img) drawImageCover(img, 1);
  }
  // 6) Fade final a preto
  else if(t <= tEnd){
    if(img) drawImageCover(img, 1);
    const fp = (t - tFadeStart) / Math.max(0.001, (tEnd - tFadeStart));
    ctx.fillStyle = `rgba(0,0,0,${Math.min(1, fp)})`;
    ctx.fillRect(0,0,W,H);
  }

  if(t < tEnd){
    rafId = requestAnimationFrame(ts => render(p, ts));
  } else {
    stopRecording();
  }
}

async function filesToBitmaps(files){
  const list = Array.from(files||[]);
  return Promise.all(list.map(async f=>{
    const url = URL.createObjectURL(f);
    const bmp = await createImageBitmap(await (await fetch(url)).blob());
    return bmp;
  }));
}

form.addEventListener("submit", async e=>{
  e.preventDefault();
  cancelAnimationFrame(rafId);
  stopRecording();
  aDownload.classList.add("hidden");
  recNote.classList.add("hidden");
  ctx.fillStyle="#000"; ctx.fillRect(0,0,W,H);

  if(!inputFiles.files.length) return alert("Seleciona fotos primeiro.");
  imgs = await filesToBitmaps(inputFiles.files);

  const params = {
    text: inputCity.value.trim() || "Cidade",
    speedMs: Math.max(10, parseInt(inputSpeed.value,10) || 100),
    liftSec: Math.max(0.2, parseFloat(inputLift.value) || 1.0),
    holdWhite: Math.max(0.1, parseFloat(inputHoldWhite.value) || 0.5),
    maskSlide: Math.max(0.5, parseFloat(inputMaskSlide.value) || 1.0),
    transitionSec: Math.max(0.3, parseFloat(inputTrans.value) || 0.8),
    totalSec: Math.max(5, parseFloat(inputTotal.value) || 10),
    finalFade: Math.max(0.3, parseFloat(inputFinalFade.value) || 1.2),
  };

  startTime = performance.now();
  if(recordToggle.checked) startRecording(params.totalSec, 30);
  rafId = requestAnimationFrame(ts => render(params, ts));
});

btnStop.addEventListener("click", ()=>{
  stopRecording();
  cancelAnimationFrame(rafId);
});

// frame inicial
ctx.fillStyle="#000"; ctx.fillRect(0,0,W,H);
