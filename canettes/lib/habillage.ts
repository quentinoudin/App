import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { getCan, getLabel, setLabel } from "./db";
import { formatFor } from "./canFormats";
import { MEDIA_DIR } from "./storage";

/**
 * Habillage déroulé : le calcul (scripts/habillage/unwrap.mjs) tourne dans un
 * processus Node séparé pour ne pas bloquer l'appli. Une seule vidéo à la fois,
 * les suivantes attendent leur tour.
 */

function ffmpegPath(): string {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  try {
    // ffmpeg fourni par le paquet npm ffmpeg-static (Windows, Mac, Linux)
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const p = require("ffmpeg-static") as string | null;
    if (p && fs.existsSync(p)) return p;
  } catch {
    /* pas installé : on essaie celui du système */
  }
  return "ffmpeg";
}

export function labelDir(canId: number) {
  return path.join(MEDIA_DIR, "cans", String(canId));
}

export function videoPath(canId: number) {
  return path.join(labelDir(canId), "habillage_source.video");
}

type Job = { canId: number; version: number };
const queue: Job[] = [];
let running = false;

export function enqueueLabel(canId: number) {
  const version = Date.now();
  setLabel(canId, { status: "queued", progress: 0, step: "En attente", error: null });
  queue.push({ canId, version });
  void pump();
}

async function pump() {
  if (running) return;
  const job = queue.shift();
  if (!job) return;
  running = true;
  try {
    await runJob(job);
  } finally {
    running = false;
    void pump();
  }
}

function runJob({ canId, version }: Job): Promise<void> {
  return new Promise((resolve) => {
    const rel = `cans/${canId}/habillage_${version}.jpg`;
    const out = path.join(MEDIA_DIR, rel);
    const script = path.join(/*turbopackIgnore: true*/ process.cwd(), "scripts", "habillage", "unwrap.mjs");
    setLabel(canId, { status: "processing", progress: 0, step: "Démarrage" });
    const can = getCan(canId);
    const fmt = can ? formatFor(can.fields.format, can.fields.volume_ml) : null;
    const child = spawn(process.execPath, [script, videoPath(canId), out, ...(fmt ? [String(fmt.ratio)] : [])], {
      env: { ...process.env, FFMPEG_PATH: ffmpegPath() },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let buf = "";
    let finished = false;
    const stderr: string[] = [];
    child.stderr.on("data", (d) => stderr.push(String(d)));
    child.stdout.on("data", (d) => {
      buf += String(d);
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        let msg: { progress?: number; step?: string; done?: { width: number; height: number }; error?: string };
        try {
          msg = JSON.parse(line);
        } catch {
          continue;
        }
        if (msg.done) {
          finished = true;
          // on remplace l'ancien habillage (nom versionné : pas de cache périmé)
          for (const f of fs.readdirSync(labelDir(canId)))
            if (/^habillage_\d+(_vue\d)?\.jpg$/.test(f) && !f.startsWith(path.basename(out, ".jpg"))) fs.rmSync(path.join(labelDir(canId), f), { force: true });
          makeViews(out);
          setLabel(canId, { status: "done", progress: 1, step: null, error: null, file: rel, width: msg.done.width, height: msg.done.height });
        } else if (msg.error) {
          finished = true;
          fail(canId, msg.error);
        } else if (msg.progress !== undefined) {
          setLabel(canId, msg.step ? { progress: msg.progress, step: msg.step } : { progress: msg.progress });
        }
      }
    });
    child.on("error", (e) => {
      finished = true;
      fail(canId, `Impossible de lancer le traitement : ${e.message}`);
      resolve();
    });
    child.on("close", () => {
      if (!finished) fail(canId, `Le traitement s'est arrêté. ${stderr.join("").slice(-300)}`);
      // la vidéo source n'est plus utile (elle est lourde)
      fs.rmSync(videoPath(canId), { force: true });
      resolve();
    });
  });
}

/**
 * Trois vues de la canette tirées de l'habillage (il commence toujours au code-barres) :
 * 1. la face « Coca-Cola goût original », 2. le thème / la série, 3. le texte.
 */
export const VIEW_NAMES = ["Face Coca-Cola", "Thème / série", "Textes"];
const VIEW_SPANS = [[0.32, 0.68], [0.64, 1.0], [0.0, 0.36]];

export function viewFiles(labelFile: string) {
  return VIEW_SPANS.map((_, i) => labelFile.replace(/\.jpg$/, `_vue${i + 1}.jpg`));
}

function makeViews(out: string) {
  const files = viewFiles(out);
  const args = ["-v", "error", "-y", "-i", out];
  VIEW_SPANS.forEach(([a, b], i) => {
    args.push("-vf", `crop=iw*${(b - a).toFixed(3)}:ih:iw*${a}:0`, "-q:v", "2", files[i]);
  });
  spawnSync(ffmpegPath(), args, { stdio: "ignore" });
}

/** Échec : on garde l'habillage précédent s'il existe. */
function fail(canId: number, error: string) {
  const prev = getLabel(canId);
  const keep = !!prev.file && fs.existsSync(path.join(MEDIA_DIR, prev.file));
  setLabel(canId, { status: keep ? "done" : "error", step: null, error });
}
