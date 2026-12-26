#!/usr/bin/env node
/**
 * node scripts/habillage/unwrap.mjs <video> <sortie.jpg>
 *
 * Affiche sur la sortie standard une ligne JSON par étape :
 *   {"progress":0.42,"step":"…"}   puis   {"done":{"width":…,"height":…}}
 *   ou, en cas d'échec :              {"error":"message lisible"}
 * Variable d'environnement FFMPEG_PATH : chemin de ffmpeg (sinon « ffmpeg »).
 */
import { spawn } from "node:child_process";
import {
  UnwrapError, analyseTrack, findTurn, finish, makeAccumulator, makeBlockCollector, makeCollector, roughExtent, makeRefiner, makeShiftEstimator,
} from "./core.mjs";

const FFMPEG = process.env.FFMPEG_PATH || "ffmpeg";
// côté court limité à 1080 px : assez pour les petits textes, raisonnable en calcul
const SCALE = "scale='if(gt(iw,ih),-2,min(1080,iw))':'if(gt(iw,ih),min(1080,ih),-2)'";

// tous les habillages ont la même largeur : collection homogène
// et les mêmes proportions (hauteur imprimée / tour d'une canette 33 cl)
const OUT_W = 1600;
const say = (o) => process.stdout.write(JSON.stringify(o) + "\n");

function run(args, input) {
  return new Promise((resolve, reject) => {
    const p = spawn(FFMPEG, args, { stdio: ["pipe", "pipe", "pipe"] });
    const out = [], err = [];
    p.stdout.on("data", (d) => out.push(d));
    p.stderr.on("data", (d) => err.push(d));
    p.on("error", (e) => reject(new Error(`ffmpeg introuvable (${e.message})`)));
    p.on("close", (code) => (code === 0 ? resolve(Buffer.concat(out)) : reject(new Error(Buffer.concat(err).toString().slice(-500)))));
    if (input) p.stdin.end(input); else p.stdin.end();
  });
}

async function probe(video) {
  const buf = await run(["-v", "error", "-i", video, "-vf", SCALE, "-frames:v", "1", "-f", "image2pipe", "-vcodec", "ppm", "pipe:1"]);
  const m = /^P6\s+(\d+)\s+(\d+)\s+255\s/.exec(buf.subarray(0, 50).toString("latin1"));
  if (!m) throw new UnwrapError("Vidéo illisible : le format du fichier n'est pas reconnu ou le fichier est abîmé. Solution : réessayez avec la vidéo d'origine de la photothèque (MP4 ou MOV).");
  return { W: +m[1], H: +m[2] };
}

/** Décode la vidéo et appelle onFrame(rgb) pour chaque image. */
function decode(video, W, H, onFrame) {
  return new Promise((resolve, reject) => {
    const size = W * H * 3, frame = new Uint8Array(size);
    let fill = 0, count = 0;
    const p = spawn(FFMPEG, ["-v", "error", "-i", video, "-vf", SCALE, "-an", "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"], { stdio: ["ignore", "pipe", "pipe"] });
    const err = [];
    p.stderr.on("data", (d) => err.push(d));
    p.stdout.on("data", (chunk) => {
      let off = 0;
      while (off < chunk.length) {
        const n = Math.min(size - fill, chunk.length - off);
        frame.set(chunk.subarray(off, off + n), fill);
        fill += n; off += n;
        if (fill === size) {
          try { onFrame(frame, count++); } catch (e) { p.kill(); reject(e); return; }
          fill = 0;
        }
      }
    });
    p.on("error", (e) => reject(new Error(`ffmpeg introuvable (${e.message})`)));
    p.on("close", (code) => (code === 0 ? resolve(count) : reject(new Error(Buffer.concat(err).toString().slice(-500)))));
  });
}

async function main() {
  const [video, out, ratioArg] = process.argv.slice(2);
  const ratio = Number(ratioArg) > 0 ? Number(ratioArg) : null;
  if (!video || !out) throw new Error("usage : unwrap.mjs <video> <sortie.jpg>");
  const steps = 10; // une étape par lecture de la vidéo
  let step = 0;
  const stepName = (s) => say({ progress: step / steps, step: s });
  const tick = (i, n) => { if (i % 20 === 0) say({ progress: (step + Math.min(1, i / n)) / steps }); };

  stepName("Lecture de la vidéo");
  const { W, H } = await probe(video);

  const bc = makeBlockCollector(W, H);
  const n = await decode(video, W, H, (f, i) => { bc.add(f); if (i % 20 === 0) say({ progress: Math.min(0.09, i / 6000) }); });
  if (n < 60) throw new UnwrapError(`Vidéo trop courte : ${n} images (environ ${Math.round(n / 30)} s), il en faut au moins 60 (2 s). Solution : filmez un tour et quart complet de la canette.`);
  const ext = roughExtent(bc, H);
  step++; stepName("Repérage de la canette");
  const col = makeCollector(W, H, ext);
  await decode(video, W, H, (f, i) => { col.add(f); tick(i, n); });
  const track = analyseTrack(col, bc, ext, W, H, n);
  bc.blocks.length = 0;

  const est = makeShiftEstimator(W, H, track);
  step++; stepName("Mesure de la rotation");
  await decode(video, W, H, (f, i) => { est.add(f); tick(i, n); });
  const { Sx, centers } = est.finish();
  const geo = est.geo;
  geo.Sx = Sx;
  say({ progress: (step + 1) / steps, step: "Mesure du tour complet" });
  const P = findTurn(Sx, centers, track.Hl, track.Rsil, ratio);
  // grossissement au centre dû à la perspective → distance du téléphone
  const rho = P / (2 * Math.PI) / track.Rsil;
  geo.Rmag = P / (2 * Math.PI);
  geo.K = rho > 1.005 ? (rho * rho + 1) / (rho * rho - 1) : 1e4;

  const A = Math.max(5, Math.round(0.04 * track.Rsil));
  let pano;
  for (const [label, fine] of [["Assemblage", undefined], ["Recalage large", "large"], ["Recalage", false], ["Recalage fin", true]]) {
    if (fine !== undefined) {
      const ref = makeRefiner(W, H, geo, track.Hl, P, pano, fine === "large" ? null : fine);
      step++; stepName(label);
      await decode(video, W, H, (f, i) => { ref.add(f); tick(i, n); });
      ref.apply();
    }
    const acc = makeAccumulator(W, H, geo, track.Hl, P, A);
    step++; stepName(label === "Assemblage" ? "Assemblage" : "Assemblage final");
    await decode(video, W, H, (f, i) => { acc.add(f); tick(i, n); });
    pano = acc.result();
  }
  const { img, width, height } = finish(pano, track.Hl, P);
  const outH = 2 * Math.round((height * OUT_W) / width / 2);
  await run(["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${width}x${height}`, "-i", "pipe:0", "-vf", `scale=${OUT_W}:${outH}:flags=lanczos`, "-q:v", "2", out], Buffer.from(img.buffer));
  say({ done: { width: OUT_W, height: outH } });
}

main().catch((e) => {
  say({ error: e instanceof UnwrapError ? e.message : `Erreur pendant le traitement : ${e.message}` });
  process.exit(1);
});
