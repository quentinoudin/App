"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/**
 * Canette 3D réaliste : profil « sleek » 33 cl, couvercle avec languette et
 * gravure d'ouverture, fond bombé, aluminium avec reflets.
 * L'habillage déroulé est posé en entier sur la partie droite de la canette
 * (rien n'est écrasé dans les arrondis du haut et du bas).
 */
export function Can3D({ labelUrl, aspect, diameter }: { labelUrl: string; aspect: number; diameter: number }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(el.clientWidth, el.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
    scene.environment = envTex;

    // ---------- dimensions (mm) ----------
    // modèle construit pour un corps de 58 mm puis mis à l'échelle (largeur) du vrai format ;
    // la hauteur imprimée suit l'habillage : aucune déformation
    const R = 29, sc = diameter / 2 / R;
    const LHm = aspect * Math.PI * diameter; // hauteur réelle de l'impression (mm)
    const LH = LHm;
    const yB0 = 9;                        // début de la partie droite
    const yL0 = yB0 + 0.5, yL1 = yL0 + LH; // étiquette entièrement sur la partie droite
    const yB1 = yL1 + 0.5;                // fin de la partie droite
    const yNeck = yB1 + 11, rNeck = 26.2;
    const yTop = yNeck + 2.2;
    const yLid = yTop - 6.2;
    const H = yTop;

    const camera = new THREE.PerspectiveCamera(30, el.clientWidth / el.clientHeight, 1, 3000);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, H / 2, 0);
    camera.position.set(0, H * 0.75, H * 2.3);
    controls.enableDamping = true;
    controls.minDistance = H * 0.8;
    controls.maxDistance = H * 5;
    controls.autoRotate = true;
    controls.autoRotateSpeed = -1.6; // de gauche à droite
    const stopAuto = () => { controls.autoRotate = false; };
    controls.addEventListener("start", stopAuto);
    const toggle = () => { controls.autoRotate = !controls.autoRotate; };
    renderer.domElement.addEventListener("dblclick", toggle);

    const disposables: { dispose(): void }[] = [renderer, pmrem, envTex];
    const track = <T extends { dispose(): void }>(o: T) => { disposables.push(o); return o; };

    const alu = track(new THREE.MeshPhysicalMaterial({ color: 0xd9dbe0, metalness: 1, roughness: 0.22, side: THREE.DoubleSide }));
    const aluDark = track(new THREE.MeshPhysicalMaterial({ color: 0xb9bcc3, metalness: 1, roughness: 0.32, side: THREE.DoubleSide }));

    type P = [number, number];
    const curve = (a: P, b: P, c: P, n = 12): P[] => {
      const out: P[] = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n, u = 1 - t;
        out.push([u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1]]);
      }
      return out;
    };
    const can = new THREE.Group();
    can.scale.set(sc, 1, sc);
    scene.add(can);
    let printMat: THREE.Material | null = null;
    const lathe = (pts: P[], mat: THREE.Material, seg = 160) => {
      const g = track(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg));
      if (mat === printMat) {
        // l'impression continue sur l'épaule et l'arrondi du bas (comme une vraie canette)
        const uv = g.attributes.uv, pos = g.attributes.position;
        for (let i = 0; i < uv.count; i++) uv.setY(i, (pos.getY(i) - yL0) / LHm);
      }
      const m = new THREE.Mesh(g, mat);
      can.add(m);
      return m;
    };

    // ---------- corps imprimé ----------
    const tex = track(new THREE.TextureLoader().load(labelUrl, (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = renderer.capabilities.getMaxAnisotropy();
      t.needsUpdate = true;
    }));
    const bodyMat = track(new THREE.MeshPhysicalMaterial({ map: tex, metalness: 0.12, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.12 }));
    printMat = bodyMat;
    lathe([[R, yL0], [R, yL1]], bodyMat, 200);
    // au-delà de l'habillage, le bord de l'impression est prolongé : pas de bande grise
    lathe([[R, yB0], [R, yL0]], bodyMat, 200);
    lathe([[R, yL1], [R, yB1], ...curve([R, yB1], [R, yB1 + 5], [27.6, yB1 + 8.5]).slice(1),
      ...curve([27.6, yB1 + 8.5], [rNeck - 0.4, yNeck - 2], [rNeck, yNeck - 0.5]).slice(1)], bodyMat, 200);

    // ---------- fond : bord, anneau d'appui, dôme ----------
    lathe([
      ...curve([20.5, 3.5], [21.2, 0], [22.6, 0], 8),
      ...curve([22.6, 0], [24.5, 0], [25.2, 1.6], 8).slice(1),
      ...curve([25.2, 1.6], [27, 3.2], [27.8, 6], 10).slice(1),
    ], aluDark);
    lathe(curve([27.8, 6], [29, 7.5], [R, yB0], 6), bodyMat, 200);
    lathe([...curve([0, 11], [12, 11], [18.5, 8], 14), ...curve([18.5, 8], [20.6, 6.5], [20.5, 3.5], 8).slice(1)].reverse(), aluDark);

    // ---------- dessus : bourrelet, paroi, rainure, panneau ----------
    lathe([
      [rNeck, yNeck - 0.5],
      ...curve([rNeck, yNeck - 0.5], [rNeck + 0.9, yTop - 1], [rNeck - 0.3, yTop], 10).slice(1),
      ...curve([rNeck - 0.3, yTop], [rNeck - 1.6, yTop + 0.2], [rNeck - 1.9, yTop - 1.4], 8).slice(1),
      [rNeck - 2.6, yLid - 1.2],
      ...curve([rNeck - 2.6, yLid - 1.2], [rNeck - 3.3, yLid - 2.4], [rNeck - 3.9, yLid - 0.9], 8).slice(1),
      ...curve([rNeck - 3.9, yLid - 0.9], [rNeck - 4.2, yLid], [rNeck - 5, yLid], 6).slice(1),
      [17.6, yLid], ...curve([17.6, yLid], [17.1, yLid], [16.9, yLid + 0.45], 4).slice(1),
      [0, yLid + 0.45],
    ].reverse() as P[], alu);

    // gravure de l'ouverture (relief dessiné)
    {
      const S = 1024, cv = document.createElement("canvas");
      cv.width = cv.height = S;
      const c = cv.getContext("2d")!;
      c.fillStyle = "#808080"; c.fillRect(0, 0, S, S);
      const k = S / 34, X = (mm: number) => S / 2 + mm * k, Y = (mm: number) => S / 2 - mm * k;
      c.save(); c.translate(X(0), Y(-7.5));
      c.beginPath(); c.moveTo(-7 * k, -2.5 * k); c.quadraticCurveTo(-7.5 * k, 6.5 * k, 0, 7.2 * k);
      c.quadraticCurveTo(7.5 * k, 6.5 * k, 7 * k, -2.5 * k); c.quadraticCurveTo(0, -5 * k, -7 * k, -2.5 * k); c.closePath();
      c.fillStyle = "#9a9a9a"; c.fill(); c.lineWidth = 0.55 * k; c.strokeStyle = "#3c3c3c"; c.stroke(); c.restore();
      c.beginPath(); c.arc(X(0), Y(0), 4.5 * k, 0, 7); c.lineWidth = 0.5 * k; c.strokeStyle = "#a8a8a8"; c.stroke();
      const bump = track(new THREE.CanvasTexture(cv));
      const g = track(new THREE.CircleGeometry(17, 96)); g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, track(new THREE.MeshPhysicalMaterial({ color: 0xdcdee3, metalness: 1, roughness: 0.25, bumpMap: bump, bumpScale: 1.2 })));
      m.position.y = yLid + 0.47; can.add(m);
    }

    // ---------- languette ----------
    {
      const sh = new THREE.Shape();
      const w = 6.2, L0 = -6.6, L1 = 14.2, rr = 5.6;
      sh.moveTo(-w, L0 + 2); sh.quadraticCurveTo(-w, L0, -w + 2, L0); sh.lineTo(w - 2, L0); sh.quadraticCurveTo(w, L0, w, L0 + 2);
      sh.lineTo(w, L1 - rr); sh.absarc(0, L1 - rr, w, 0, Math.PI, false); sh.closePath();
      const hole = new THREE.Path(); hole.moveTo(-3.8, 4.8); hole.lineTo(3.8, 4.8); hole.absarc(0, 8.6, 3.8, 0, Math.PI, false); hole.closePath();
      sh.holes.push(hole);
      const slot = new THREE.Path(); slot.absarc(0, 0, 1.2, 0, Math.PI * 2, true); sh.holes.push(slot);
      const g = track(new THREE.ExtrudeGeometry(sh, { depth: 0.45, bevelEnabled: true, bevelThickness: 0.35, bevelSize: 0.35, bevelSegments: 3, curveSegments: 40 }));
      g.rotateX(Math.PI / 2);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const z = p.getZ(i); p.setY(i, p.getY(i) + 0.012 * z * z * (z > 0 ? 1 : 0.4)); }
      g.computeVertexNormals();
      const tab = new THREE.Mesh(g, track(new THREE.MeshPhysicalMaterial({ color: 0xc9ccd2, metalness: 1, roughness: 0.18 })));
      tab.position.set(0, yLid + 1.6, 0); tab.rotation.y = Math.PI; can.add(tab);
      const rg = track(new THREE.SphereGeometry(1.5, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2));
      const rivet = new THREE.Mesh(rg, alu); rivet.scale.y = 0.6; rivet.position.set(0, yLid + 2.1, 0); can.add(rivet);
    }

    // ---------- ombre de contact + lumières ----------
    {
      const S = 256, cv = document.createElement("canvas"); cv.width = cv.height = S;
      const c = cv.getContext("2d")!;
      const gr = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
      gr.addColorStop(0, "rgba(0,0,0,0.55)"); gr.addColorStop(0.45, "rgba(0,0,0,0.25)"); gr.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = gr; c.fillRect(0, 0, S, S);
      const g = track(new THREE.PlaneGeometry(110, 110));
      const m = new THREE.Mesh(g, track(new THREE.MeshBasicMaterial({ map: track(new THREE.CanvasTexture(cv)), transparent: true, depthWrite: false })));
      m.rotation.x = -Math.PI / 2; m.position.y = 0.05; scene.add(m);
    }
    const key = new THREE.DirectionalLight(0xffffff, 1.4); key.position.set(120, 200, 160); scene.add(key);
    const rim = new THREE.DirectionalLight(0xbcd4ff, 0.9); rim.position.set(-180, 120, -140); scene.add(rim);

    const ro = new ResizeObserver(() => {
      camera.aspect = el.clientWidth / Math.max(1, el.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(el.clientWidth, el.clientHeight);
    });
    ro.observe(el);

    let raf = 0;
    const loop = () => { controls.update(); renderer.render(scene, camera); raf = requestAnimationFrame(loop); };
    loop();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.removeEventListener("start", stopAuto);
      renderer.domElement.removeEventListener("dblclick", toggle);
      controls.dispose();
      disposables.forEach((d) => d.dispose());
      renderer.domElement.remove();
    };
  }, [labelUrl, aspect]);

  return <div ref={host} className="can3d" />;
}
