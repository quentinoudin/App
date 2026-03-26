import { useState, useEffect, useRef } from "react";
import {
  Home, BarChart2, ArrowLeftRight, Settings, Brain, Wifi, CheckCircle2,
  Moon, Activity, Heart, Footprints, Flame, Droplets, Wind, Thermometer,
  Watch, TrendingUp, Zap, Timer
} from "lucide-react";

// ─── DATA ───────────────────────────────────────────────────────────────────

const STATS_DATA = [
  { day: "L", val: 60 }, { day: "M", val: 75 }, { day: "M", val: 55 },
  { day: "J", val: 80 }, { day: "V", val: 70 }, { day: "S", val: 85 }, { day: "D", val: 65 },
];

const PRESETS = [
  {
    id: "guerrier", label: "Guerrier", emoji: "⚔️", desc: "Combatif & sans peur",
    color: "#ef4444", colorLight: "rgba(239,68,68,0.08)", colorBorder: "rgba(239,68,68,0.2)",
    gradient: "linear-gradient(135deg, #fca5a5, #ef4444)",
    sliders: { calme: 20, concentration: 95, confiance: 90, apaisement: 15, energie: 100 },
    tags: ["Haute énergie", "Assertif", "Focalisé"],
    pulseSpeed: 0.012, nodeSpeed: 3.5,
  },
  {
    id: "zen", label: "Zen Absolu", emoji: "🧘", desc: "Paix intérieure profonde",
    color: "#0d9488", colorLight: "rgba(13,148,136,0.08)", colorBorder: "rgba(13,148,136,0.2)",
    gradient: "linear-gradient(135deg, #5eead4, #0d9488)",
    sliders: { calme: 95, concentration: 40, confiance: 70, apaisement: 98, energie: 25 },
    tags: ["Sérénité", "Lâcher prise", "Équilibre"],
    pulseSpeed: 0.003, nodeSpeed: 0.8,
  },
  {
    id: "flow", label: "Flow Créatif", emoji: "🎨", desc: "Inspiration & légèreté",
    color: "#8b5cf6", colorLight: "rgba(139,92,246,0.08)", colorBorder: "rgba(139,92,246,0.2)",
    gradient: "linear-gradient(135deg, #c4b5fd, #8b5cf6)",
    sliders: { calme: 65, concentration: 70, confiance: 80, apaisement: 60, energie: 75 },
    tags: ["Créativité", "Curiosité", "Fluidité"],
    pulseSpeed: 0.007, nodeSpeed: 2.0,
  },
  {
    id: "leader", label: "Leader", emoji: "👑", desc: "Charisme & autorité",
    color: "#f59e0b", colorLight: "rgba(245,158,11,0.08)", colorBorder: "rgba(245,158,11,0.2)",
    gradient: "linear-gradient(135deg, #fcd34d, #f59e0b)",
    sliders: { calme: 55, concentration: 85, confiance: 98, apaisement: 40, energie: 88 },
    tags: ["Confiance", "Présence", "Décision"],
    pulseSpeed: 0.009, nodeSpeed: 2.8,
  },
  {
    id: "serenite", label: "Sérénité", emoji: "🌿", desc: "Douceur & bienveillance",
    color: "#10b981", colorLight: "rgba(16,185,129,0.08)", colorBorder: "rgba(16,185,129,0.2)",
    gradient: "linear-gradient(135deg, #6ee7b7, #10b981)",
    sliders: { calme: 85, concentration: 50, confiance: 72, apaisement: 88, energie: 45 },
    tags: ["Douceur", "Empathie", "Harmonie"],
    pulseSpeed: 0.004, nodeSpeed: 1.2,
  },
  {
    id: "hyperFocus", label: "Hyper-Focus", emoji: "🎯", desc: "Concentration maximale",
    color: "#3b82f6", colorLight: "rgba(59,130,246,0.08)", colorBorder: "rgba(59,130,246,0.2)",
    gradient: "linear-gradient(135deg, #93c5fd, #3b82f6)",
    sliders: { calme: 45, concentration: 100, confiance: 75, apaisement: 35, energie: 80 },
    tags: ["Laser", "Productivité", "Clarté"],
    pulseSpeed: 0.010, nodeSpeed: 3.0,
  },
];

// ─── NEURAL SPHERE ───────────────────────────────────────────────────────────

function NeuralSphere({ preset, isActivating }) {
  const canvasRef = useRef(null);
  const animRef = useRef(null);
  const stateRef = useRef({ preset: null, activating: false, flash: 0 });

  useEffect(() => {
    stateRef.current.preset = preset;
    stateRef.current.activating = isActivating;
    if (isActivating) {
      stateRef.current.flash = 1.0;
    }
  }, [preset, isActivating]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const W = canvas.width, H = canvas.height;
    const cx = W / 2, cy = H / 2;
    const R = Math.min(W, H) * 0.38;

    const nodes = Array.from({ length: 42 }, () => {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      return {
        bx: cx + R * Math.sin(phi) * Math.cos(theta),
        by: cy + R * Math.sin(phi) * Math.sin(theta),
        ox: (Math.random() - 0.5) * 8,
        oy: (Math.random() - 0.5) * 8,
        baseSpeed: 0.003 + Math.random() * 0.004,
        phase: Math.random() * Math.PI * 2,
        size: 1.5 + Math.random() * 2,
      };
    });

    let t = 0;

    const hexToRgb = (hex) => {
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      return `${r},${g},${b}`;
    };

    const draw = () => {
      const { preset: p, flash } = stateRef.current;
      const col = p ? hexToRgb(p.color) : "147,210,235";
      const speedMul = p ? (p.nodeSpeed / 1.5) : 1;
      const pulseFreq = p ? p.pulseSpeed : 0.005;

      // Decay flash
      if (stateRef.current.flash > 0) {
        stateRef.current.flash = Math.max(0, stateRef.current.flash - 0.025);
      }
      const fl = stateRef.current.flash;

      ctx.clearRect(0, 0, W, H);

      // Flash burst on activation
      if (fl > 0) {
        const gBurst = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.6);
        gBurst.addColorStop(0, `rgba(${col},${fl * 0.6})`);
        gBurst.addColorStop(0.5, `rgba(${col},${fl * 0.2})`);
        gBurst.addColorStop(1, `rgba(${col},0)`);
        ctx.beginPath();
        ctx.arc(cx, cy, R * 1.6, 0, Math.PI * 2);
        ctx.fillStyle = gBurst;
        ctx.fill();
      }

      // Outer pulse ring
      const pulseA = 0.08 + Math.sin(t * pulseFreq) * 0.06 + fl * 0.3;
      const gOuter = ctx.createRadialGradient(cx, cy, R * 0.6, cx, cy, R * 1.25);
      gOuter.addColorStop(0, `rgba(${col},${pulseA})`);
      gOuter.addColorStop(1, `rgba(${col},0)`);
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.25, 0, Math.PI * 2);
      ctx.fillStyle = gOuter;
      ctx.fill();

      // Second ring (breathing)
      const pulse2 = 0.05 + Math.sin(t * pulseFreq * 1.3 + 1) * 0.04;
      const gRing2 = ctx.createRadialGradient(cx, cy, R * 0.8, cx, cy, R * 1.5);
      gRing2.addColorStop(0, `rgba(${col},${pulse2})`);
      gRing2.addColorStop(1, `rgba(${col},0)`);
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.5, 0, Math.PI * 2);
      ctx.fillStyle = gRing2;
      ctx.fill();

      // Main sphere
      const gSphere = ctx.createRadialGradient(cx - R * 0.25, cy - R * 0.2, R * 0.05, cx, cy, R);
      if (p) {
        gSphere.addColorStop(0, `rgba(255,255,255,0.9)`);
        gSphere.addColorStop(0.3, `rgba(${col},0.55)`);
        gSphere.addColorStop(0.75, `rgba(${col},0.25)`);
        gSphere.addColorStop(1, `rgba(${col},0.08)`);
      } else {
        gSphere.addColorStop(0, "rgba(220,242,252,0.85)");
        gSphere.addColorStop(0.4, "rgba(147,210,235,0.55)");
        gSphere.addColorStop(0.75, "rgba(90,180,220,0.30)");
        gSphere.addColorStop(1, "rgba(60,150,200,0.10)");
      }
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.fillStyle = gSphere;
      ctx.fill();

      // Border glow
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${col},${0.35 + fl * 0.4})`;
      ctx.lineWidth = 1.5 + fl * 2;
      ctx.stroke();

      // Compute node positions with speed
      const pts = nodes.map(n => ({
        x: n.bx + n.ox * Math.sin(t * n.baseSpeed * speedMul + n.phase),
        y: n.by + n.oy * Math.cos(t * n.baseSpeed * speedMul * 0.8 + n.phase),
        size: n.size,
      }));

      // Connections
      const connDist = 50 + (p ? p.nodeSpeed * 4 : 5);
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < pts.length; j++) {
          const dx = pts[i].x - pts[j].x, dy = pts[i].y - pts[j].y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < connDist) {
            ctx.beginPath();
            ctx.moveTo(pts[i].x, pts[i].y);
            ctx.lineTo(pts[j].x, pts[j].y);
            ctx.strokeStyle = `rgba(${col},${(0.15 + fl * 0.3) * (1 - dist / connDist)})`;
            ctx.lineWidth = 0.8;
            ctx.stroke();
          }
        }
      }

      // Nodes
      pts.forEach(pt => {
        const g = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, pt.size * 3);
        g.addColorStop(0, "rgba(255,255,255,0.95)");
        g.addColorStop(0.4, `rgba(${col},0.7)`);
        g.addColorStop(1, `rgba(${col},0)`);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * 3, 0, Math.PI * 2);
        ctx.fillStyle = g;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * 0.9, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255,255,255,0.95)";
        ctx.fill();
      });

      // Core glow
      const coreSize = R * (0.2 + Math.sin(t * pulseFreq * 2) * 0.03 + fl * 0.15);
      const gCore = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreSize);
      gCore.addColorStop(0, "rgba(255,255,255,0.95)");
      gCore.addColorStop(0.3, `rgba(${col},0.8)`);
      gCore.addColorStop(0.7, `rgba(${col},0.3)`);
      gCore.addColorStop(1, `rgba(${col},0)`);
      ctx.beginPath();
      ctx.arc(cx, cy, coreSize, 0, Math.PI * 2);
      ctx.fillStyle = gCore;
      ctx.fill();

      t++;
      animRef.current = requestAnimationFrame(draw);
    };

    draw();
    return () => cancelAnimationFrame(animRef.current);
  }, []);

  return <canvas ref={canvasRef} width={280} height={280} style={{ width: "100%", height: "100%" }} />;
}

// ─── CIRCULAR PROGRESS ───────────────────────────────────────────────────────

function CircularProgress({ value, max, color, size = 64, stroke = 5, children }) {
  const r = (size - stroke * 2) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ - (value / max) * circ;
  return (
    <div style={{ width: size, height: size, position: "relative", flexShrink: 0 }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e2e8f0" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke}
          strokeDasharray={circ} strokeDashoffset={offset} strokeLinecap="round"
          style={{ transition: "stroke-dashoffset 0.8s ease" }} />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
        {children}
      </div>
    </div>
  );
}

// ─── NEURO NOTIFICATION ──────────────────────────────────────────────────────

const NEURO_MSGS = [
  { prefix: "NEURO-SYNC", msg: "Niveaux de dopamine écrasés." },
  { prefix: "CORTEX-IO",  msg: "Statut : Équilibre forcé." },
  { prefix: "SYN-4.7",   msg: "Résistance émotionnelle supprimée." },
  { prefix: "AXON-ROOT",  msg: "Sérotonine recalibrée à 94%." },
  { prefix: "NEURO-SYNC", msg: "Amygdale : Mode passif activé." },
  { prefix: "LIMBIC-OS",  msg: "Flux thalamique stabilisé." },
];
let neuroMsgIdx = 0;

function BrainWave({ id }) {
  const canvasRef = useRef(null);
  const animRef   = useRef(null);
  const startRef  = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const W = canvas.width, H = canvas.height, mid = H / 2;
    startRef.current = null;

    const draw = (ts) => {
      if (!startRef.current) startRef.current = ts;
      const elapsed = (ts - startRef.current) / 1000;
      const t = Math.min(elapsed / 1.2, 1);
      const eased = t < 0.5 ? 2*t*t : 1 - Math.pow(-2*t+2,2)/2;

      ctx.clearRect(0, 0, W, H);
      ctx.beginPath();
      ctx.strokeStyle = "#22d3ee";
      ctx.lineWidth = 1.5;
      ctx.shadowBlur = 6;
      ctx.shadowColor = "#22d3ee";
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      const steps = 80;
      for (let i = 0; i <= steps; i++) {
        const x = (i / steps) * W;
        const n = i / steps;
        const chaos =
          Math.sin(n*38 + elapsed*12)*10 +
          Math.sin(n*17 + elapsed*8)*6  +
          Math.sin(n*7  + elapsed*5)*4  +
          (Math.random()-0.5)*6;
        const calm  = Math.sin(n*Math.PI*3 + elapsed*1.5) * 4;
        const y = mid + chaos*(1-eased) + calm*eased;
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
      animRef.current = requestAnimationFrame(draw);
    };

    animRef.current = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(animRef.current);
  }, [id]);

  return (
    <canvas ref={canvasRef} width={60} height={26}
      style={{ display: "block" }} />
  );
}

function NeuroNotification({ visible, prefix, msg, onDone }) {
  const [stage, setStage]   = useState("hidden");
  const [waveId, setWaveId] = useState(0);
  const timerRef = useRef(null);

  useEffect(() => {
    if (!visible) return;
    clearTimeout(timerRef.current);
    setStage("entering");
    setWaveId(i => i + 1);
    timerRef.current = setTimeout(() => {
      setStage("leaving");
      setTimeout(() => { setStage("hidden"); onDone?.(); }, 600);
    }, 4000);
    return () => clearTimeout(timerRef.current);
  }, [visible, prefix, msg]);

  if (stage === "hidden") return null;

  const isLeaving = stage === "leaving";

  return (
    <>
      <div style={{
        position: "fixed", top: 14, left: "50%",
        transform: "translateX(-50%)",
        width: "calc(100% - 32px)", maxWidth: 368,
        zIndex: 9999, pointerEvents: "none",
        animation: isLeaving
          ? "nn-leave 0.6s ease forwards"
          : "nn-enter 0.55s cubic-bezier(0.34,1.56,0.64,1) forwards",
      }}>
        <div style={{
          display: "flex", alignItems: "center", gap: 8,
          background: "rgba(0,0,0,0.72)",
          backdropFilter: "blur(28px)", WebkitBackdropFilter: "blur(28px)",
          border: "1px solid rgba(255,255,255,0.09)",
          borderRadius: 999,
          padding: "9px 14px",
          boxShadow: "0 0 18px rgba(34,211,238,0.18), 0 4px 32px rgba(0,0,0,0.55)",
        }}>
          {/* Pulse dot */}
          <div style={{
            width:6, height:6, borderRadius:"50%", flexShrink:0,
            background:"#22d3ee", boxShadow:"0 0 8px #22d3ee",
            animation:"nn-pulse 1.4s ease infinite",
          }}/>

          {/* Prefix badge */}
          <span style={{
            fontFamily:"'Courier New',monospace",
            fontSize:8, fontWeight:700, letterSpacing:"0.12em",
            color:"#22d3ee",
            background:"rgba(34,211,238,0.1)",
            border:"1px solid rgba(34,211,238,0.22)",
            borderRadius:4, padding:"2px 6px",
            flexShrink:0, textTransform:"uppercase", whiteSpace:"nowrap",
          }}>
            {prefix}
          </span>

          {/* Message */}
          <span style={{
            fontFamily:"'Inter','Helvetica Neue',sans-serif",
            fontSize:10, fontWeight:300,
            color:"rgba(226,232,240,0.85)",
            letterSpacing:"0.03em",
            flex:1, whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis",
          }}>
            {msg}
          </span>

          {/* Wave */}
          <div style={{ flexShrink:0, opacity:0.9 }}>
            <BrainWave id={waveId} />
          </div>

          {/* Time */}
          <span style={{
            fontFamily:"'Courier New',monospace",
            fontSize:7, color:"rgba(148,163,184,0.35)", flexShrink:0,
          }}>
            {new Date().toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit",second:"2-digit"})}
          </span>
        </div>
      </div>

      <style>{`
        @keyframes nn-enter {
          0%   { opacity:0; transform:translateX(-50%) scaleX(0.04) scaleY(0.5); }
          45%  { opacity:1; transform:translateX(-50%) scaleX(1.03) scaleY(1.02); }
          70%  { transform:translateX(-50%) scaleX(0.98) scaleY(0.99); }
          100% { opacity:1; transform:translateX(-50%) scaleX(1) scaleY(1); }
        }
        @keyframes nn-leave {
          0%   { opacity:1; transform:translateX(-50%) translateY(0) scaleX(1); }
          60%  { opacity:0.2; transform:translateX(-50%) translateY(-14px) scaleX(0.85); }
          100% { opacity:0; transform:translateX(-50%) translateY(-24px) scaleX(0.35); }
        }
        @keyframes nn-pulse {
          0%,100% { opacity:1; box-shadow:0 0 8px #22d3ee; }
          50%      { opacity:0.35; box-shadow:0 0 3px #22d3ee; }
        }
      `}</style>
    </>
  );
}

// ─── HEART RATE SPARKLINE ─────────────────────────────────────────────────────

function HeartSparkline({ color }) {
  const pts = [62, 65, 63, 78, 72, 68, 75, 71, 69, 74, 70, 73];
  const min = Math.min(...pts), max = Math.max(...pts);
  const W = 120, H = 36;
  const path = pts.map((v, i) => {
    const x = (i / (pts.length - 1)) * W;
    const y = H - ((v - min) / (max - min)) * (H - 6) - 3;
    return `${i === 0 ? "M" : "L"}${x},${y}`;
  }).join(" ");
  return (
    <svg width={W} height={H} style={{ overflow: "visible" }}>
      <path d={path} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={(11 / 11) * W} cy={H - ((pts[11] - min) / (max - min)) * (H - 6) - 3}
        r="3" fill={color} />
    </svg>
  );
}

// ─── MAIN APP ─────────────────────────────────────────────────────────────────

export default function SerenityV4() {
  const [tab, setTab] = useState("home");
  const [notifVisible, setNotifVisible]   = useState(false);
  const [notifPrefix,  setNotifPrefix]    = useState("NEURO-SYNC");
  const [notifMsg,     setNotifMsg]       = useState("");
  const [activePreset, setActivePreset]   = useState(null);
  const [isActivating, setIsActivating]   = useState(false);
  const [sliders, setSliders] = useState({ calme: 72, concentration: 58, confiance: 65, apaisement: 50, energie: 45 });

  const showNotif = (_ignored) => {
    const m = NEURO_MSGS[neuroMsgIdx % NEURO_MSGS.length];
    neuroMsgIdx++;
    setNotifPrefix(m.prefix);
    setNotifMsg(m.msg);
    setNotifVisible(false);
    setTimeout(() => setNotifVisible(true), 30);
  };

  const handlePreset = (preset) => {
    setActivePreset(preset.id);
    setSliders(preset.sliders);
    setIsActivating(true);
    setTimeout(() => setIsActivating(false), 1200);
    showNotif(`✅ Profil « ${preset.label} » activé — Synchronisation en cours...`);
  };

  const handleApply = () => showNotif("✅ Nouvelles intensités synchronisées avec succès.");

  const currentPreset = PRESETS.find(p => p.id === activePreset);

  return (
    <div className="min-h-screen flex justify-center items-start" style={{ background: "#0f172a" }}>
      <div className="w-full max-w-sm min-h-screen flex flex-col relative overflow-hidden"
        style={{ background: "linear-gradient(160deg, #f0f4f8 0%, #e8f0f7 50%, #dde8f0 100%)" }}>

        {/* ── NEURO NOTIFICATION ── */}
        <NeuroNotification
          visible={notifVisible}
          prefix={notifPrefix}
          msg={notifMsg}
          onDone={() => setNotifVisible(false)}
        />

        {/* ── HEADER ── */}
        <div className="flex items-center justify-between px-5 pt-12 pb-2">
          <span className="text-xs font-bold tracking-[0.2em] text-slate-400 uppercase">Régulateur d'Émotions</span>
          <button className="w-8 h-8 rounded-full flex items-center justify-center bg-white/60 backdrop-blur-sm shadow-sm"
            onClick={() => setTab("settings")}>
            <Settings size={15} className="text-slate-400" />
          </button>
        </div>

        {/* ── SCROLL AREA ── */}
        <div className="flex-1 overflow-y-auto pb-28 px-4 space-y-3 pt-2">

          {/* ══════════ HOME ══════════ */}
          {tab === "home" && <>

            {/* Hero — Neural Sphere */}
            <div className="relative rounded-3xl overflow-hidden shadow-md transition-all duration-700"
              style={{
                background: currentPreset
                  ? `linear-gradient(135deg, ${currentPreset.color}18, ${currentPreset.color}38)`
                  : "linear-gradient(135deg, #daeaf5 0%, #c8dff0 40%, #b8d4ea 100%)",
                minHeight: 230,
              }}>
              <div className="absolute -top-10 -right-10 w-56 h-56 rounded-full opacity-20"
                style={{ background: `radial-gradient(circle, ${currentPreset?.color || "#7dd3fc"}, transparent)` }} />
              <div className="absolute -bottom-8 -left-8 w-40 h-40 rounded-full opacity-15"
                style={{ background: `radial-gradient(circle, ${currentPreset?.color || "#a5f3fc"}, transparent)` }} />

              <div className="flex justify-center pt-3" style={{ height: 170 }}>
                <div className="w-48 h-48">
                  <NeuralSphere preset={currentPreset} isActivating={isActivating} />
                </div>
              </div>

              <div className="px-5 pb-5 pt-0">
                {currentPreset ? (
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-lg">{currentPreset.emoji}</span>
                        <p className="font-bold text-base" style={{ color: currentPreset.color }}>
                          Mode {currentPreset.label}
                        </p>
                      </div>
                      <p className="text-slate-500 text-xs mt-0.5">{currentPreset.desc}</p>
                    </div>
                    <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full"
                      style={{ background: `${currentPreset.color}18` }}>
                      <div className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: currentPreset.color }} />
                      <span className="text-[10px] font-bold" style={{ color: currentPreset.color }}>ACTIF</span>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="text-slate-700 font-semibold text-base">Stabilisation émotionnelle active</p>
                    <p className="text-teal-500 text-xs font-medium mt-0.5 flex items-center gap-1">
                      Équilibre émotionnel optimisé <CheckCircle2 size={11} />
                    </p>
                  </>
                )}
              </div>
            </div>

            {/* Presets */}
            <div className="rounded-3xl shadow-sm px-4 pt-4 pb-3"
              style={{ background: "rgba(255,255,255,0.6)", backdropFilter: "blur(14px)", border: "1px solid rgba(255,255,255,0.8)" }}>
              <div className="flex items-center justify-between mb-3">
                <div>
                  <p className="text-[10px] font-bold tracking-widest uppercase text-slate-400">Profils prédéfinis</p>
                  <p className="text-sm font-semibold text-slate-700 mt-0.5">Choisissez votre état</p>
                </div>
                {activePreset && (
                  <button onClick={() => setActivePreset(null)}
                    className="text-[10px] text-slate-400 font-semibold underline underline-offset-2">
                    Réinitialiser
                  </button>
                )}
              </div>

              <div className="flex gap-2.5 overflow-x-auto pb-1 -mx-1 px-1"
                style={{ scrollbarWidth: "none" }}>
                {PRESETS.map(preset => {
                  const isActive = activePreset === preset.id;
                  return (
                    <button key={preset.id} onClick={() => handlePreset(preset)}
                      className="flex-shrink-0 rounded-2xl p-3.5 text-left transition-all duration-300 active:scale-95 relative overflow-hidden"
                      style={{
                        width: 115,
                        background: isActive ? preset.gradient : preset.colorLight,
                        border: `1.5px solid ${isActive ? "transparent" : preset.colorBorder}`,
                        boxShadow: isActive ? `0 8px 20px ${preset.color}30` : "none",
                      }}>
                      <div className="text-2xl mb-2">{preset.emoji}</div>
                      <p className="text-xs font-bold leading-tight" style={{ color: isActive ? "white" : preset.color }}>
                        {preset.label}
                      </p>
                      <p className="text-[10px] mt-0.5 leading-tight" style={{ color: isActive ? "rgba(255,255,255,0.75)" : "#94a3b8" }}>
                        {preset.desc}
                      </p>
                      <div className="flex flex-wrap gap-1 mt-2">
                        {preset.tags.slice(0, 2).map(t => (
                          <span key={t} className="text-[8px] font-semibold px-1.5 py-0.5 rounded-full"
                            style={{ background: isActive ? "rgba(255,255,255,0.2)" : `${preset.color}18`, color: isActive ? "white" : preset.color }}>
                            {t}
                          </span>
                        ))}
                      </div>
                      {isActive && (
                        <div className="absolute top-2.5 right-2.5 w-4 h-4 rounded-full bg-white/30 flex items-center justify-center">
                          <CheckCircle2 size={10} className="text-white" />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {currentPreset && (
                <div className="mt-3 rounded-2xl px-4 py-2.5 flex items-center gap-3"
                  style={{ background: currentPreset.colorLight, border: `1px solid ${currentPreset.colorBorder}` }}>
                  <span className="text-lg">{currentPreset.emoji}</span>
                  <div className="flex-1">
                    <p className="text-xs font-bold" style={{ color: currentPreset.color }}>{currentPreset.label} — Actif</p>
                    <div className="flex gap-1 mt-1">
                      {currentPreset.tags.map(t => (
                        <span key={t} className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full"
                          style={{ background: `${currentPreset.color}18`, color: currentPreset.color }}>{t}</span>
                      ))}
                    </div>
                  </div>
                  <div className="w-2 h-2 rounded-full animate-pulse" style={{ background: currentPreset.color }} />
                </div>
              )}
            </div>
          </>}

          {/* ══════════ SANTÉ (smartwatch) ══════════ */}
          {tab === "health" && <>
            <div className="pt-2 pb-1">
              <p className="text-[10px] font-bold tracking-widest uppercase text-slate-400">Données biométriques</p>
              <h2 className="text-xl font-bold text-slate-700 mt-0.5">Tableau de santé</h2>
            </div>

            {/* Heart rate + sparkline */}
            <div className="rounded-3xl shadow-sm px-5 py-4"
              style={{ background: "rgba(255,255,255,0.6)", backdropFilter: "blur(14px)", border: "1px solid rgba(255,255,255,0.8)" }}>
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl flex items-center justify-center" style={{ background: "rgba(239,68,68,0.1)" }}>
                    <Heart size={16} className="text-red-500" />
                  </div>
                  <div>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Fréquence cardiaque</p>
                    <p className="text-xl font-bold text-slate-800 leading-none">73 <span className="text-sm font-normal text-slate-400">bpm</span></p>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-0.5">
                  <span className="text-[9px] font-semibold text-green-500 bg-green-50 px-2 py-0.5 rounded-full">Normal</span>
                  <p className="text-[10px] text-slate-400">Moy. 68–82 bpm</p>
                </div>
              </div>
              <HeartSparkline color="#ef4444" />
              <div className="flex justify-between mt-2">
                {["06h","09h","12h","15h","18h","21h","Mnt"].map((h, i) => (
                  <span key={i} className="text-[9px] text-slate-300">{h}</span>
                ))}
              </div>
            </div>

            {/* Steps + Calories row */}
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-3xl shadow-sm px-4 py-4"
                style={{ background: "rgba(255,255,255,0.6)", backdropFilter: "blur(14px)", border: "1px solid rgba(255,255,255,0.8)" }}>
                <div className="flex items-center gap-2 mb-3">
                  <div className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ background: "rgba(59,130,246,0.1)" }}>
                    <Footprints size={14} className="text-blue-500" />
                  </div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Pas</p>
                </div>
                <CircularProgress value={8240} max={10000} color="#3b82f6" size={70} stroke={6}>
                  <div className="text-center">
                    <p className="text-sm font-bold text-slate-700 leading-none">8 240</p>
                    <p className="text-[9px] text-slate-400">/ 10k</p>
                  </div>
                </CircularProgress>
                <p className="text-[10px] text-slate-400 mt-2">82% objectif</p>
              </div>

              <div className="rounded-3xl shadow-sm px-4 py-4"
                style={{ background: "rgba(255,255,255,0.6)", backdropFilter: "blur(14px)", border: "1px solid rgba(255,255,255,0.8)" }}>
                <div className="flex items-center gap-2 mb-3">
                  <div className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ background: "rgba(249,115,22,0.1)" }}>
                    <Flame size={14} className="text-orange-500" />
                  </div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Calories</p>
                </div>
                <CircularProgress value={1420} max={2200} color="#f97316" size={70} stroke={6}>
                  <div className="text-center">
                    <p className="text-sm font-bold text-slate-700 leading-none">1 420</p>
                    <p className="text-[9px] text-slate-400">kcal</p>
                  </div>
                </CircularProgress>
                <p className="text-[10px] text-slate-400 mt-2">65% objectif</p>
              </div>
            </div>

            {/* Sleep */}
            <div className="rounded-3xl shadow-sm px-5 py-4"
              style={{ background: "rgba(255,255,255,0.6)", backdropFilter: "blur(14px)", border: "1px solid rgba(255,255,255,0.8)" }}>
              <div className="flex items-center gap-2 mb-4">
                <div className="w-8 h-8 rounded-xl flex items-center justify-center" style={{ background: "rgba(99,102,241,0.1)" }}>
                  <Moon size={16} className="text-indigo-500" />
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Sommeil</p>
                  <p className="text-xl font-bold text-slate-800 leading-none">7h 42 <span className="text-sm font-normal text-slate-400">min</span></p>
                </div>
                <span className="ml-auto text-[9px] font-semibold text-indigo-500 bg-indigo-50 px-2 py-0.5 rounded-full">Bon</span>
              </div>
              {/* Sleep phases bar */}
              <div className="flex h-5 rounded-full overflow-hidden gap-0.5 mb-2">
                <div style={{ width: "18%", background: "#4f46e5" }} className="rounded-l-full" />
                <div style={{ width: "45%", background: "#818cf8" }} />
                <div style={{ width: "25%", background: "#a5b4fc" }} />
                <div style={{ width: "12%", background: "#e0e7ff" }} className="rounded-r-full" />
              </div>
              <div className="flex justify-between text-[9px] font-semibold">
                <span className="text-indigo-700">Profond 1h26</span>
                <span className="text-indigo-400">Léger 3h29</span>
                <span className="text-indigo-300">REM 1h58</span>
                <span className="text-slate-300">Éveil 49m</span>
              </div>
            </div>

            {/* Stress + SpO2 + Resp row */}
            <div className="grid grid-cols-3 gap-2.5">
              {[
                {
                  icon: Activity, color: "#f59e0b", bg: "rgba(245,158,11,0.1)",
                  label: "Stress", value: "52", unit: "/ 100", sub: "Modéré"
                },
                {
                  icon: Droplets, color: "#38bdf8", bg: "rgba(56,189,248,0.1)",
                  label: "SpO₂", value: "97", unit: "%", sub: "Excellent"
                },
                {
                  icon: Wind, color: "#10b981", bg: "rgba(16,185,129,0.1)",
                  label: "Resp.", value: "16", unit: "/min", sub: "Normal"
                },
              ].map(m => {
                const Icon = m.icon;
                return (
                  <div key={m.label} className="rounded-2xl shadow-sm px-3 py-3"
                    style={{ background: "rgba(255,255,255,0.6)", backdropFilter: "blur(14px)", border: "1px solid rgba(255,255,255,0.8)" }}>
                    <div className="w-7 h-7 rounded-lg flex items-center justify-center mb-2" style={{ background: m.bg }}>
                      <Icon size={13} style={{ color: m.color }} />
                    </div>
                    <p className="text-[9px] font-bold text-slate-400 uppercase">{m.label}</p>
                    <p className="text-base font-bold text-slate-700 leading-none mt-0.5">
                      {m.value}<span className="text-[9px] font-normal text-slate-400"> {m.unit}</span>
                    </p>
                    <p className="text-[9px] font-semibold mt-0.5" style={{ color: m.color }}>{m.sub}</p>
                  </div>
                );
              })}
            </div>

            {/* Activity distance + active min */}
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl shadow-sm px-4 py-3"
                style={{ background: "rgba(255,255,255,0.6)", backdropFilter: "blur(14px)", border: "1px solid rgba(255,255,255,0.8)" }}>
                <div className="flex items-center gap-2 mb-2">
                  <TrendingUp size={14} className="text-teal-500" />
                  <p className="text-[9px] font-bold text-slate-400 uppercase">Distance</p>
                </div>
                <p className="text-xl font-bold text-slate-700">6,2 <span className="text-sm font-normal text-slate-400">km</span></p>
                <div className="mt-2 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div className="h-full rounded-full bg-teal-400" style={{ width: "62%" }} />
                </div>
              </div>
              <div className="rounded-2xl shadow-sm px-4 py-3"
                style={{ background: "rgba(255,255,255,0.6)", backdropFilter: "blur(14px)", border: "1px solid rgba(255,255,255,0.8)" }}>
                <div className="flex items-center gap-2 mb-2">
                  <Timer size={14} className="text-violet-500" />
                  <p className="text-[9px] font-bold text-slate-400 uppercase">Min. actives</p>
                </div>
                <p className="text-xl font-bold text-slate-700">48 <span className="text-sm font-normal text-slate-400">min</span></p>
                <div className="mt-2 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div className="h-full rounded-full bg-violet-400" style={{ width: "80%" }} />
                </div>
              </div>
            </div>

            {/* Weekly activity bars */}
            <div className="rounded-3xl shadow-sm px-5 py-4"
              style={{ background: "rgba(255,255,255,0.6)", backdropFilter: "blur(14px)", border: "1px solid rgba(255,255,255,0.8)" }}>
              <p className="text-xs font-bold text-slate-500 mb-4">Activité — 7 jours</p>
              <div className="flex items-end justify-between gap-1.5" style={{ height: 80 }}>
                {[
                  { d: "L", v: 60, a: true },
                  { d: "M", v: 85 },
                  { d: "M", v: 40 },
                  { d: "J", v: 75 },
                  { d: "V", v: 90 },
                  { d: "S", v: 55 },
                  { d: "D", v: 70, today: true },
                ].map((b, i) => (
                  <div key={i} className="flex flex-col items-center gap-1 flex-1">
                    <div className="w-full rounded-t-lg transition-all duration-700"
                      style={{
                        height: `${b.v}%`,
                        background: b.today
                          ? (currentPreset ? currentPreset.gradient : "linear-gradient(to top, #0d9488, #5eead4)")
                          : "rgba(148,163,184,0.3)",
                        border: b.today ? "none" : "none",
                      }} />
                    <span className="text-[9px] text-slate-400 font-medium">{b.d}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Temperature + hydration */}
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl shadow-sm px-4 py-3"
                style={{ background: "rgba(255,255,255,0.6)", backdropFilter: "blur(14px)", border: "1px solid rgba(255,255,255,0.8)" }}>
                <div className="flex items-center gap-2 mb-2">
                  <Thermometer size={14} className="text-rose-400" />
                  <p className="text-[9px] font-bold text-slate-400 uppercase">Température</p>
                </div>
                <p className="text-xl font-bold text-slate-700">36,7<span className="text-sm font-normal text-slate-400"> °C</span></p>
                <p className="text-[9px] font-semibold text-green-500 mt-1">Normale</p>
              </div>
              <div className="rounded-2xl shadow-sm px-4 py-3"
                style={{ background: "rgba(255,255,255,0.6)", backdropFilter: "blur(14px)", border: "1px solid rgba(255,255,255,0.8)" }}>
                <div className="flex items-center gap-2 mb-2">
                  <Droplets size={14} className="text-blue-400" />
                  <p className="text-[9px] font-bold text-slate-400 uppercase">Hydratation</p>
                </div>
                <p className="text-xl font-bold text-slate-700">1,4<span className="text-sm font-normal text-slate-400"> L</span></p>
                <div className="mt-1.5 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div className="h-full rounded-full bg-blue-400" style={{ width: "47%" }} />
                </div>
              </div>
            </div>
          </>}

          {/* ══════════ AJUSTEMENT ══════════ */}
          {tab === "adjust" && <>
            <div className="pt-2 pb-1">
              <p className="text-[10px] font-bold tracking-widest uppercase text-slate-400">Calibration neuronale</p>
              <h2 className="text-xl font-bold text-slate-700 mt-0.5">Ajustez l'intensité</h2>
            </div>
            <div className="rounded-3xl shadow-sm px-5 py-5 space-y-5"
              style={{ background: "rgba(255,255,255,0.6)", backdropFilter: "blur(14px)", border: "1px solid rgba(255,255,255,0.8)" }}>
              {[
                { id: "calme", label: "Calme", color: "#38bdf8" },
                { id: "concentration", label: "Concentration", color: "#34d399" },
                { id: "confiance", label: "Confiance", color: "#818cf8" },
                { id: "apaisement", label: "Apaisement", color: "#0d9488" },
                { id: "energie", label: "Énergie", color: "#f97316" },
              ].map(e => {
                const val = sliders[e.id] ?? 50;
                return (
                  <div key={e.id}>
                    <div className="flex justify-between mb-2">
                      <span className="text-sm font-semibold text-slate-600">{e.label}</span>
                      <span className="text-sm font-bold" style={{ color: e.color }}>{val}%</span>
                    </div>
                    <div className="relative h-2 bg-slate-100 rounded-full">
                      <div className="absolute left-0 top-0 h-full rounded-full transition-all"
                        style={{ width: `${val}%`, background: e.color, opacity: 0.75 }} />
                      <input type="range" min="0" max="100" value={val}
                        onChange={ev => setSliders(p => ({ ...p, [e.id]: +ev.target.value }))}
                        className="absolute inset-0 w-full opacity-0 cursor-pointer h-full" style={{ zIndex: 10 }} />
                      <div className="absolute top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-white shadow-md border-2 transition-all"
                        style={{ left: `calc(${val}% - 10px)`, borderColor: e.color, zIndex: 5, pointerEvents: "none" }} />
                    </div>
                  </div>
                );
              })}
            </div>
            <button onClick={handleApply}
              className="w-full py-4 rounded-2xl text-white font-semibold text-sm shadow-lg active:scale-95 transition-transform"
              style={{ background: currentPreset ? currentPreset.gradient : "linear-gradient(135deg, #0d9488, #38bdf8)" }}>
              Appliquer les réglages
            </button>
          </>}

          {/* ══════════ RÉGLAGES ══════════ */}
          {tab === "settings" && <>
            <div className="pt-2 pb-1">
              <p className="text-[10px] font-bold tracking-widest uppercase text-slate-400">Système</p>
              <h2 className="text-xl font-bold text-slate-700 mt-0.5">Réglages</h2>
            </div>
            <div className="rounded-3xl shadow-sm px-5 py-4 flex items-center gap-4"
              style={{ background: "rgba(255,255,255,0.6)", backdropFilter: "blur(14px)", border: "1px solid rgba(255,255,255,0.8)" }}>
              <div className="w-14 h-14 rounded-full flex items-center justify-center text-white font-bold text-lg"
                style={{ background: "linear-gradient(135deg, #0d9488, #38bdf8)" }}>AD</div>
              <div>
                <p className="font-bold text-slate-700">Alex Dupont</p>
                <p className="text-xs text-slate-400 mt-0.5">alex.dupont@serenity.io</p>
              </div>
            </div>

            {/* Chip info — no battery */}
            <div className="rounded-3xl shadow-sm px-5 py-4"
              style={{ background: "linear-gradient(135deg, #1e293b, #0f172a)", border: "1px solid rgba(255,255,255,0.05)" }}>
              <div className="flex items-center gap-2 mb-4">
                <Brain size={16} className="text-teal-400" />
                <span className="text-white font-semibold text-sm">Puce Neuronale Serenity</span>
                <span className="ml-auto text-xs text-slate-500 font-mono">v2.1</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl p-3" style={{ background: "rgba(255,255,255,0.06)" }}>
                  <div className="flex items-center gap-1 mb-1">
                    <Wifi size={11} className="text-teal-400" />
                    <span className="text-slate-400 text-xs">Statut</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <div className="w-1.5 h-1.5 rounded-full bg-teal-400 animate-pulse" />
                    <span className="text-white text-sm font-semibold">Connectée</span>
                  </div>
                </div>
                <div className="rounded-2xl p-3" style={{ background: "rgba(255,255,255,0.06)" }}>
                  <div className="flex items-center gap-1 mb-1">
                    <Zap size={11} className="text-violet-400" />
                    <span className="text-slate-400 text-xs">Signaux/s</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-white text-sm font-semibold">1 240 Hz</span>
                  </div>
                </div>
              </div>
            </div>

            {[
              { label: "Notifications", desc: "Alertes & synchronisation" },
              { label: "Confidentialité", desc: "Données & permissions" },
              { label: "Mise à jour firmware", desc: "Version 2.1 — À jour" },
              { label: "Assistance", desc: "Support & documentation" },
            ].map(s => (
              <div key={s.label} className="rounded-2xl shadow-sm px-5 py-3.5 flex items-center justify-between"
                style={{ background: "rgba(255,255,255,0.6)", backdropFilter: "blur(14px)", border: "1px solid rgba(255,255,255,0.8)" }}>
                <div>
                  <p className="text-sm font-semibold text-slate-700">{s.label}</p>
                  <p className="text-xs text-slate-400 mt-0.5">{s.desc}</p>
                </div>
                <span className="text-slate-300 text-lg">›</span>
              </div>
            ))}
          </>}
        </div>

        {/* ── BOTTOM NAV ── */}
        <div className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-sm z-40 px-4 pb-4">
          <div className="rounded-2xl px-2 py-2 flex items-center justify-around shadow-2xl"
            style={{ background: "rgba(255,255,255,0.82)", backdropFilter: "blur(20px)", border: "1px solid rgba(255,255,255,0.9)" }}>
            {[
              { id: "home",     icon: Home,          label: "ACCUEIL" },
              { id: "health",   icon: Watch,          label: "SANTÉ" },
              { id: "adjust",   icon: ArrowLeftRight, label: "AJUSTER" },
              { id: "settings", icon: Settings,       label: "RÉGLAGE" },
            ].map(({ id, icon: Icon, label }) => {
              const active = tab === id;
              const color = active ? (currentPreset?.color || "#0d9488") : "#94a3b8";
              return (
                <button key={id} onClick={() => setTab(id)}
                  className="flex flex-col items-center gap-1 px-3 py-1.5 rounded-xl transition-all duration-200">
                  <Icon size={20} style={{ color }} strokeWidth={active ? 2.3 : 1.7} />
                  <span className="text-[9px] font-bold tracking-wider transition-colors" style={{ color }}>
                    {label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <style>{`
          div[style*="scrollbar-width"]::-webkit-scrollbar { display: none; }
        `}</style>
      </div>
    </div>
  );
}
