import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  LayoutDashboard, Users, Home as HomeIcon, Workflow, Calendar as CalendarIcon,
  MessageSquare, Settings, Plus, X, Search, Phone, Mail, Camera, ChevronRight,
  ChevronLeft, Check, ArrowRight, ArrowLeft, Trash2, Edit2, TrendingUp,
  Bell, LogOut, Menu, MapPin, Ruler, BedDouble, Clock, Cake, ClipboardList,
  Send, ChevronDown
} from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid
} from "recharts";

/* ======================= CONSTANTES ======================= */

const CONTACT_TYPES = [
  { id: "acheteur", label: "Acheteur", color: "#2F6E62" },
  { id: "vendeur", label: "Vendeur", color: "#B4622E" },
  { id: "locataire", label: "Locataire", color: "#3D6A8C" },
  { id: "investisseur", label: "Investisseur", color: "#8F4A20" },
];

const BIEN_TYPES = ["Appartement", "Maison", "Terrain", "Local commercial", "Immeuble"];
const BIEN_STATUTS = [
  { id: "disponible", label: "Disponible", color: "#2F6E62" },
  { id: "sous_offre", label: "Sous offre", color: "#C99A3B" },
  { id: "vendu", label: "Vendu", color: "#52636B" },
  { id: "loue", label: "Loué", color: "#52636B" },
];

const PIPELINE_STAGES = ["Prospection", "Visite", "Offre", "Compromis", "Signature"];

const HISTORY_TYPES = [
  { id: "appel", label: "Appel", icon: Phone },
  { id: "email", label: "E-mail", icon: Mail },
  { id: "visite", label: "Visite", icon: HomeIcon },
  { id: "note", label: "Note", icon: ClipboardList },
];

const DEFAULT_TEMPLATES = [
  {
    id: "t1", channel: "email", nom: "Relance après visite",
    sujet: "Suite à votre visite - {{bien}}",
    corps: "Bonjour {{prenom}},\n\nJe reviens vers vous suite à votre visite du bien {{bien}}. N'hésitez pas à me faire part de vos impressions ou de vos questions.\n\nBien cordialement,\n{{agent}}",
  },
  {
    id: "t2", channel: "sms", nom: "Confirmation de rendez-vous",
    sujet: "",
    corps: "Bonjour {{prenom}}, je vous confirme notre rendez-vous pour la visite du bien {{bien}}. À bientôt, {{agent}}.",
  },
  {
    id: "t3", channel: "email", nom: "Nouveau bien correspondant",
    sujet: "Un bien qui pourrait vous intéresser",
    corps: "Bonjour {{prenom}},\n\nUn nouveau bien correspondant à vos critères vient d'entrer au catalogue : {{bien}}. Souhaitez-vous organiser une visite ?\n\nBien à vous,\n{{agent}}",
  },
];

const COLORS_CHART = ["#B4622E", "#2F6E62", "#3D6A8C", "#C99A3B", "#8F4A20"];

/* ======================= UTILITAIRES ======================= */

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

const todayISO = () => new Date().toISOString().slice(0, 10);

const formatMoney = (n) =>
  new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(n || 0);

const formatDate = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso + (iso.length === 10 ? "T00:00:00" : ""));
  if (isNaN(d)) return "—";
  return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" });
};

const daysUntil = (iso) => {
  if (!iso) return null;
  const today = new Date(todayISO());
  const target = new Date(iso.slice(0, 10));
  return Math.round((target - today) / 86400000);
};

// Prochain anniversaire (compare mois/jour uniquement)
const daysUntilBirthday = (iso) => {
  if (!iso) return null;
  const now = new Date(todayISO());
  const b = new Date(iso.slice(0, 10));
  let next = new Date(now.getFullYear(), b.getMonth(), b.getDate());
  if (next < now) next = new Date(now.getFullYear() + 1, b.getMonth(), b.getDate());
  return Math.round((next - now) / 86400000);
};

function compressImage(file, maxW = 640, quality = 0.62) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxW / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/* ======================= STOCKAGE ======================= */

// Quand l'app tourne dans l'environnement Claude, window.storage existe déjà
// et fonctionne tel quel. Une fois déployée de façon autonome (GitHub Pages),
// on la connecte au backend Python (FastAPI + base de données) à la place :
// c'est ce backend qui assure désormais le partage des données en temps réel
// entre tous les agents de l'agence, quel que soit leur appareil.
//
// L'adresse du backend et la clé d'accès se configurent dans docs/index.html
// (variables window.CRM_API_URL et window.CRM_API_KEY), pas ici : ainsi vous
// pouvez changer de serveur sans avoir à recompiler l'application.
if (typeof window !== "undefined" && !window.storage) {
  const API = (window.CRM_API_URL || "").replace(/\/$/, "");
  const headers = () => ({
    "Content-Type": "application/json",
    ...(window.CRM_API_KEY ? { "X-API-Key": window.CRM_API_KEY } : {}),
  });

  // Le stockage "personnel" (ex. quel agent est connecté sur CET appareil)
  // reste local au navigateur : il ne doit jamais être partagé entre agents,
  // sinon la connexion d'un agent écraserait celle des autres sur le serveur.
  const localNs = (key) => `crm-immo:local:${key}`;

  window.storage = {
    async get(key, shared) {
      if (!shared) {
        const raw = window.localStorage.getItem(localNs(key));
        if (raw === null) throw new Error("not found");
        return { key, value: raw, shared: false };
      }
      const res = await fetch(`${API}/api/storage/${encodeURIComponent(key)}?shared=true`, { headers: headers() });
      if (res.status === 404) throw new Error("not found");
      if (!res.ok) throw new Error(`storage error (${res.status})`);
      return res.json();
    },
    async set(key, value, shared) {
      if (!shared) {
        window.localStorage.setItem(localNs(key), value);
        return { key, value, shared: false };
      }
      const res = await fetch(`${API}/api/storage/${encodeURIComponent(key)}?shared=true`, {
        method: "PUT", headers: headers(), body: JSON.stringify({ value }),
      });
      if (!res.ok) throw new Error(`storage error (${res.status})`);
      return res.json();
    },
    async delete(key, shared) {
      if (!shared) {
        window.localStorage.removeItem(localNs(key));
        return { key, deleted: true, shared: false };
      }
      const res = await fetch(`${API}/api/storage/${encodeURIComponent(key)}?shared=true`, { method: "DELETE", headers: headers() });
      if (!res.ok) throw new Error(`storage error (${res.status})`);
      return res.json();
    },
    async list(prefix, shared) {
      if (!shared) {
        const p = localNs(prefix || "");
        const keys = Object.keys(window.localStorage).filter((k) => k.startsWith(p));
        return { keys, prefix, shared: false };
      }
      const res = await fetch(`${API}/api/storage?prefix=${encodeURIComponent(prefix || "")}&shared=true`, { headers: headers() });
      if (!res.ok) throw new Error(`storage error (${res.status})`);
      return res.json();
    },
  };
}

function useSharedList(key, fallback) {
  const [data, setData] = useState(fallback);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await window.storage.get(key, true);
        if (alive) setData(res && res.value ? JSON.parse(res.value) : fallback);
      } catch (e) {
        if (alive) setData(fallback);
      } finally {
        if (alive) setLoaded(true);
      }
    })();
    return () => { alive = false; };
  }, [key]);

  const persist = useCallback(async (next) => {
    setData(next);
    try {
      await window.storage.set(key, JSON.stringify(next), true);
    } catch (e) {
      console.error("Erreur de sauvegarde", key, e);
    }
  }, [key]);

  return [data, persist, loaded];
}

function usePersonal(key, fallback) {
  const [data, setData] = useState(fallback);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await window.storage.get(key, false);
        if (alive) setData(res && res.value ? JSON.parse(res.value) : fallback);
      } catch (e) {
        if (alive) setData(fallback);
      } finally {
        if (alive) setLoaded(true);
      }
    })();
    return () => { alive = false; };
  }, [key]);
  const persist = useCallback(async (next) => {
    setData(next);
    try { await window.storage.set(key, JSON.stringify(next), false); } catch (e) { console.error(e); }
  }, [key]);
  return [data, persist, loaded];
}

/* ======================= UI PRIMITIVES ======================= */

const GlobalStyle = () => (
  <style>{`
    @import url('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600;9..144,700&family=Inter:wght@400;500;600;700&family=IBM+Plex+Mono:wght@500&display=swap');

    .crm-root {
      --bg: #F6F2EC;
      --surface: #FFFFFF;
      --surface-alt: #EFE8DA;
      --ink: #1B2A2E;
      --ink-soft: #5B6B6E;
      --line: #E1D9C7;
      --copper: #B4622E;
      --copper-dark: #8F4A20;
      --teal: #2F6E62;
      --teal-dark: #1B3A3E;
      --gold: #C99A3B;
      --danger: #B3403B;
      font-family: 'Inter', system-ui, sans-serif;
      color: var(--ink);
      background: var(--bg);
      -webkit-font-smoothing: antialiased;
    }
    .crm-root * { box-sizing: border-box; }
    .font-display { font-family: 'Fraunces', serif; }
    .font-mono { font-family: 'IBM Plex Mono', monospace; }

    .crm-scroll::-webkit-scrollbar { width: 6px; height: 6px; }
    .crm-scroll::-webkit-scrollbar-thumb { background: var(--line); border-radius: 4px; }

    .card {
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: 14px;
    }
    .btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 6px;
      border-radius: 10px; font-weight: 600; font-size: 13.5px; padding: 9px 14px;
      border: 1px solid transparent; cursor: pointer; transition: all .15s ease; white-space: nowrap;
    }
    .btn:active { transform: scale(0.97); }
    .btn-primary { background: var(--copper); color: #fff; }
    .btn-primary:hover { background: var(--copper-dark); }
    .btn-ghost { background: transparent; color: var(--ink); border-color: var(--line); }
    .btn-ghost:hover { background: var(--surface-alt); }
    .btn-teal { background: var(--teal); color: #fff; }
    .btn-teal:hover { background: var(--teal-dark); }
    .btn-danger { background: transparent; color: var(--danger); border-color: #e6c9c7; }
    .btn-danger:hover { background: #fbeceb; }
    .btn-sm { padding: 5px 10px; font-size: 12px; border-radius: 8px; }
    .btn-icon { padding: 8px; border-radius: 10px; }

    .input, .select, .textarea {
      width: 100%; border: 1px solid var(--line); border-radius: 10px;
      padding: 9px 11px; font-size: 14px; font-family: inherit; background: var(--surface);
      color: var(--ink); outline: none;
    }
    .input:focus, .select:focus, .textarea:focus { border-color: var(--copper); box-shadow: 0 0 0 3px rgba(180,98,46,0.12); }
    .label { font-size: 12px; font-weight: 600; color: var(--ink-soft); margin-bottom: 8px; display: block; text-transform: uppercase; letter-spacing: 0.03em; }

    .badge {
      display: inline-flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 700;
      padding: 3px 9px; border-radius: 999px; letter-spacing: 0.01em; white-space: nowrap;
    }

    /* Sceau de mandat - signature visuelle */
    .seal {
      width: 46px; height: 46px; border-radius: 50%; border: 2.5px dashed currentColor;
      display: flex; align-items: center; justify-content: center; flex-shrink: 0;
      font-family: 'Fraunces', serif; font-weight: 700; font-size: 10px; text-align: center;
      line-height: 1.05; transform: rotate(-6deg);
    }

    .tab-btn {
      display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-radius: 10px;
      color: var(--ink-soft); font-weight: 600; font-size: 13.5px; cursor: pointer; transition: all .15s;
    }
    .tab-btn:hover { background: var(--surface-alt); color: var(--ink); }
    .tab-btn.active { background: var(--teal-dark); color: #fff; }

    .bottom-tab {
      display: flex; flex-direction: column; align-items: center; gap: 3px; flex: 1;
      padding: 6px 0 4px; color: var(--ink-soft); font-size: 10.5px; font-weight: 600;
    }
    .bottom-tab.active { color: var(--copper); }

    .modal-backdrop {
      position: fixed; inset: 0; background: rgba(27,42,46,0.45); backdrop-filter: blur(1px);
      display: flex; align-items: flex-end; justify-content: center; z-index: 50;
    }
    @media (min-width: 768px) {
      .modal-backdrop { align-items: center; }
    }
    .modal-panel {
      background: var(--surface); width: 100%; max-width: 560px; max-height: 92vh;
      border-radius: 18px 18px 0 0; overflow-y: auto; animation: slideUp .2s ease;
    }
    @media (min-width: 768px) {
      .modal-panel { border-radius: 16px; }
    }
    @keyframes slideUp { from { transform: translateY(24px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }

    .photo-thumb {
      width: 100%; aspect-ratio: 4/3; object-fit: cover; border-radius: 10px; border: 1px solid var(--line);
    }
  `}</style>
);

function Badge({ children, color, bg }) {
  return (
    <span className="badge" style={{ color: color || "#fff", background: bg || color || "var(--ink-soft)" }}>
      {children}
    </span>
  );
}

function Modal({ title, onClose, children, footer }) {
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal-panel crm-scroll">
        <div className="flex items-center justify-between p-4 border-b" style={{ borderColor: "var(--line)" }}>
          <h3 className="font-display text-lg font-semibold">{title}</h3>
          <button className="btn btn-ghost btn-icon" onClick={onClose}><X size={17} /></button>
        </div>
        <div className="p-4">{children}</div>
        {footer && <div className="p-4 border-t flex gap-2 justify-end" style={{ borderColor: "var(--line)" }}>{footer}</div>}
      </div>
    </div>
  );
}

function EmptyState({ icon: Icon, title, subtitle, action }) {
  return (
    <div className="card flex flex-col items-center justify-center text-center py-14 px-6">
      <div className="rounded-full p-4 mb-3" style={{ background: "var(--surface-alt)", color: "var(--ink-soft)" }}>
        <Icon size={26} />
      </div>
      <div className="font-display text-base font-semibold mb-1">{title}</div>
      <div className="text-sm mb-4" style={{ color: "var(--ink-soft)" }}>{subtitle}</div>
      {action}
    </div>
  );
}

/* ======================= APP ======================= */

export default function App() {
  return <Inner />;
}

function Inner() {
  const [agents, setAgents, agentsLoaded] = useSharedList("crm-agents", []);
  const [contacts, setContacts] = useSharedList("crm-contacts", []);
  const [biens, setBiens] = useSharedList("crm-biens", []);
  const [events, setEvents] = useSharedList("crm-events", []);
  const [templates, setTemplates] = useSharedList("crm-templates", DEFAULT_TEMPLATES);
  const [pipeline, setPipeline] = useSharedList("crm-pipeline", []);
  const [agencyMeta, setAgencyMeta] = useSharedList("crm-agency-meta", { nom: "Mon Agence" });

  const [currentAgentId, setCurrentAgentId, personalLoaded] = usePersonal("crm-current-agent", null);
  const [tab, setTab] = useState("dashboard");
  const [moreOpen, setMoreOpen] = useState(false);

  const ready = agentsLoaded && personalLoaded;
  const currentAgent = agents.find((a) => a.id === currentAgentId) || null;

  if (!ready) {
    return (
      <div className="crm-root min-h-screen flex items-center justify-center">
        <GlobalStyle />
        <div className="text-sm" style={{ color: "var(--ink-soft)" }}>Chargement…</div>
      </div>
    );
  }

  if (!currentAgent) {
    return (
      <div className="crm-root min-h-screen">
        <GlobalStyle />
        <LoginGate
          agents={agents}
          setAgents={setAgents}
          agencyMeta={agencyMeta}
          setAgencyMeta={setAgencyMeta}
          onSelect={(id) => setCurrentAgentId(id)}
        />
      </div>
    );
  }

  const isManager = currentAgent.role === "manager";

  const NAV_ITEMS = [
    { id: "dashboard", label: "Tableau de bord", icon: LayoutDashboard },
    { id: "contacts", label: "Contacts", icon: Users },
    { id: "biens", label: "Biens & mandats", icon: HomeIcon },
    { id: "pipeline", label: "Pipeline", icon: Workflow },
    { id: "agenda", label: "Agenda", icon: CalendarIcon },
    { id: "communication", label: "Communication", icon: MessageSquare },
    ...(isManager ? [{ id: "equipe", label: "Équipe & agence", icon: Settings }] : []),
  ];

  const BOTTOM_ITEMS = NAV_ITEMS.slice(0, 5);

  const ctx = {
    agents, setAgents, contacts, setContacts, biens, setBiens, events, setEvents,
    templates, setTemplates, pipeline, setPipeline, agencyMeta, setAgencyMeta,
    currentAgent, isManager,
  };

  return (
    <div className="crm-root min-h-screen">
      <GlobalStyle />
      <div className="flex" style={{ minHeight: "100vh" }}>
        {/* Sidebar desktop */}
        <aside className="hidden md:flex flex-col w-60 shrink-0 p-4 gap-1 border-r" style={{ borderColor: "var(--line)", background: "var(--surface)" }}>
          <div className="flex items-center gap-2 px-2 mb-5">
            <div className="seal" style={{ width: 34, height: 34, color: "var(--copper)", fontSize: 8 }}>AG</div>
            <div>
              <div className="font-display font-semibold text-sm leading-tight">{agencyMeta.nom}</div>
              <div className="text-[11px]" style={{ color: "var(--ink-soft)" }}>CRM immobilier</div>
            </div>
          </div>
          {NAV_ITEMS.map((item) => (
            <div key={item.id} className={"tab-btn" + (tab === item.id ? " active" : "")} onClick={() => setTab(item.id)}>
              <item.icon size={17} /> {item.label}
            </div>
          ))}
          <div className="mt-auto pt-4 border-t" style={{ borderColor: "var(--line)" }}>
            <AgentSwitcher agents={agents} currentAgent={currentAgent} onSwitch={setCurrentAgentId} onLogout={() => setCurrentAgentId(null)} />
          </div>
        </aside>

        {/* Main */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Top bar mobile */}
          <div className="md:hidden flex items-center justify-between p-3 border-b" style={{ borderColor: "var(--line)", background: "var(--surface)" }}>
            <div className="flex items-center gap-2">
              <div className="seal" style={{ width: 30, height: 30, color: "var(--copper)", fontSize: 7 }}>AG</div>
              <div className="font-display font-semibold text-sm">{agencyMeta.nom}</div>
            </div>
            <button className="btn btn-ghost btn-icon" onClick={() => setMoreOpen(true)}><Menu size={18} /></button>
          </div>

          <div className="flex-1 p-3 md:p-6 crm-scroll" style={{ overflowY: "auto", paddingBottom: "84px" }}>
            {tab === "dashboard" && <Dashboard {...ctx} />}
            {tab === "contacts" && <Contacts {...ctx} />}
            {tab === "biens" && <Biens {...ctx} />}
            {tab === "pipeline" && <Pipeline {...ctx} />}
            {tab === "agenda" && <Agenda {...ctx} />}
            {tab === "communication" && <Communication {...ctx} />}
            {tab === "equipe" && isManager && <Equipe {...ctx} />}
          </div>
        </div>
      </div>

      {/* Bottom nav mobile */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 flex border-t" style={{ borderColor: "var(--line)", background: "var(--surface)", zIndex: 30 }}>
        {BOTTOM_ITEMS.map((item) => (
          <div key={item.id} className={"bottom-tab" + (tab === item.id ? " active" : "")} onClick={() => setTab(item.id)}>
            <item.icon size={19} /> {item.label.split(" ")[0]}
          </div>
        ))}
        <div className="bottom-tab" onClick={() => setMoreOpen(true)}>
          <Menu size={19} /> Plus
        </div>
      </div>

      {moreOpen && (
        <Modal title="Menu" onClose={() => setMoreOpen(false)}>
          <div className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => (
              <div key={item.id} className={"tab-btn" + (tab === item.id ? " active" : "")}
                onClick={() => { setTab(item.id); setMoreOpen(false); }}>
                <item.icon size={17} /> {item.label}
              </div>
            ))}
          </div>
          <div className="mt-4 pt-4 border-t" style={{ borderColor: "var(--line)" }}>
            <AgentSwitcher agents={agents} currentAgent={currentAgent} onSwitch={(id) => { setCurrentAgentId(id); setMoreOpen(false); }} onLogout={() => { setCurrentAgentId(null); setMoreOpen(false); }} />
          </div>
        </Modal>
      )}
    </div>
  );
}

function AgentSwitcher({ agents, currentAgent, onSwitch, onLogout }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <div className="flex items-center gap-2 px-2 py-2 rounded-lg cursor-pointer" style={{ background: "var(--surface-alt)" }} onClick={() => setOpen((o) => !o)}>
        <div className="rounded-full flex items-center justify-center font-semibold text-xs shrink-0" style={{ width: 30, height: 30, background: "var(--teal-dark)", color: "#fff" }}>
          {currentAgent.nom.slice(0, 2).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold truncate">{currentAgent.nom}</div>
          <div className="text-[10px]" style={{ color: "var(--ink-soft)" }}>{currentAgent.role === "manager" ? "Responsable" : "Agent"}</div>
        </div>
        <ChevronDown size={14} />
      </div>
      {open && (
        <div className="mt-2 flex flex-col gap-1">
          {agents.filter((a) => a.id !== currentAgent.id).map((a) => (
            <div key={a.id} className="text-xs px-2 py-1.5 rounded-lg cursor-pointer hover:bg-black/5" onClick={() => { onSwitch(a.id); setOpen(false); }}>
              Passer à {a.nom}
            </div>
          ))}
          <div className="text-xs px-2 py-1.5 rounded-lg cursor-pointer flex items-center gap-1.5" style={{ color: "var(--danger)" }} onClick={onLogout}>
            <LogOut size={13} /> Changer d'agent
          </div>
        </div>
      )}
    </div>
  );
}

/* ======================= LOGIN GATE ======================= */

function LoginGate({ agents, setAgents, agencyMeta, setAgencyMeta, onSelect }) {
  const [step, setStep] = useState(agents.length === 0 ? "setup" : "pick");
  const [agencyNom, setAgencyNom] = useState(agencyMeta.nom || "");
  const [nom, setNom] = useState("");
  const [email, setEmail] = useState("");

  const createFirstManager = async () => {
    if (!nom.trim() || !agencyNom.trim()) return;
    const id = uid();
    await setAgents([{ id, nom: nom.trim(), email: email.trim(), role: "manager" }]);
    await setAgencyMeta({ nom: agencyNom.trim() });
    onSelect(id);
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-6 py-12">
      <div className="w-full max-w-sm">
        <div className="text-center mb-10">
          <div className="flex justify-center mb-6">
            <div style={{ color: "var(--copper)" }}>
              <svg width="60" height="60" viewBox="0 0 52 52" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 24L26 6L48 24" />
                <rect x="8" y="24" width="36" height="22" rx="2" />
                <rect x="20" y="32" width="12" height="14" rx="1.5" />
                <rect x="11" y="28" width="7" height="6" rx="1" />
                <rect x="34" y="28" width="7" height="6" rx="1" />
              </svg>
            </div>
          </div>
          <div className="font-display text-3xl font-semibold">Bienvenue</div>
          <div className="text-sm mt-3" style={{ color: "var(--ink-soft)" }}>Le CRM de votre agence, sur mesure.</div>
        </div>

        {step === "setup" && (
          <div className="card p-7 flex flex-col gap-5">
            <div className="font-display font-semibold text-lg">Créez votre agence</div>
            <div>
              <label className="label">Nom de l'agence</label>
              <input className="input" value={agencyNom} onChange={(e) => setAgencyNom(e.target.value)} placeholder="Ex. Agence des Tilleuls" />
            </div>
            <div>
              <label className="label">Votre nom (responsable)</label>
              <input className="input" value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Ex. Claire Dubois" />
            </div>
            <div>
              <label className="label">E-mail</label>
              <input className="input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="claire@agence.fr" />
            </div>
            <button className="btn btn-primary" style={{ padding: "12px 16px", fontSize: 15 }} onClick={createFirstManager}>Créer mon agence</button>
            <div className="text-xs text-center" style={{ color: "var(--ink-soft)" }}>
              Vous pourrez ajouter vos agents ensuite depuis "Équipe & agence".
            </div>
          </div>
        )}

        {step === "pick" && (
          <div className="card p-7 flex flex-col gap-4">
            <div className="font-display font-semibold text-lg">Qui êtes-vous ?</div>
            {agents.map((a) => (
              <div key={a.id} className="flex items-center gap-4 p-4 rounded-xl cursor-pointer border" style={{ borderColor: "var(--line)" }} onClick={() => onSelect(a.id)}>
                <div className="rounded-full flex items-center justify-center font-semibold text-sm shrink-0" style={{ width: 42, height: 42, background: "var(--teal-dark)", color: "#fff" }}>
                  {a.nom.slice(0, 2).toUpperCase()}
                </div>
                <div className="flex-1">
                  <div className="text-sm font-semibold">{a.nom}</div>
                  <div className="text-xs mt-1" style={{ color: "var(--ink-soft)" }}>{a.role === "manager" ? "Responsable d'agence" : "Agent"}</div>
                </div>
                <ChevronRight size={16} style={{ color: "var(--ink-soft)" }} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ======================= DASHBOARD ======================= */

function Dashboard({ contacts, biens, pipeline, agents, events, currentAgent, isManager }) {
  const visiblePipeline = isManager ? pipeline : pipeline.filter((p) => p.agentId === currentAgent.id);
  const visibleContacts = isManager ? contacts : contacts.filter((c) => c.agentId === currentAgent.id);

  const caTotal = pipeline.filter((p) => p.stage === "Signature").reduce((s, p) => s + (Number(p.commission) || 0), 0);
  const caEquipe = isManager ? caTotal : pipeline.filter((p) => p.stage === "Signature" && p.agentId === currentAgent.id).reduce((s, p) => s + (Number(p.commission) || 0), 0);

  const dealsByMonth = useMemo(() => {
    const map = {};
    pipeline.filter((p) => p.stage === "Signature" && p.dateCloture).forEach((p) => {
      const key = p.dateCloture.slice(0, 7);
      map[key] = (map[key] || 0) + (Number(p.commission) || 0);
    });
    return Object.entries(map).sort().slice(-6).map(([mois, ca]) => ({
      mois: new Date(mois + "-01").toLocaleDateString("fr-FR", { month: "short" }),
      ca,
    }));
  }, [pipeline]);

  const perfByAgent = useMemo(() => {
    return agents.map((a) => ({
      nom: a.nom.split(" ")[0],
      ca: pipeline.filter((p) => p.stage === "Signature" && p.agentId === a.id).reduce((s, p) => s + (Number(p.commission) || 0), 0),
    }));
  }, [agents, pipeline]);

  const relances = useMemo(() => {
    return visibleContacts
      .map((c) => ({ c, jours: daysUntil(c.rappelDate) }))
      .filter((x) => x.jours !== null && x.jours <= 3)
      .sort((a, b) => a.jours - b.jours);
  }, [visibleContacts]);

  const anniversaires = useMemo(() => {
    return visibleContacts
      .map((c) => ({ c, jours: daysUntilBirthday(c.anniversaire) }))
      .filter((x) => x.jours !== null && x.jours <= 14)
      .sort((a, b) => a.jours - b.jours);
  }, [visibleContacts]);

  const prochainEvents = useMemo(() => {
    const src = isManager ? events : events.filter((e) => e.agentId === currentAgent.id);
    return src.map((e) => ({ e, jours: daysUntil(e.date) })).filter((x) => x.jours !== null && x.jours >= 0 && x.jours <= 7).sort((a, b) => a.jours - b.jours);
  }, [events, isManager, currentAgent]);

  const stageCounts = PIPELINE_STAGES.map((s) => ({ stage: s, n: visiblePipeline.filter((p) => p.stage === s).length }));

  return (
    <div className="flex flex-col gap-5">
      <div>
        <div className="font-display text-xl font-semibold">Bonjour {currentAgent.nom.split(" ")[0]} 👋</div>
        <div className="text-sm" style={{ color: "var(--ink-soft)" }}>Voici l'activité {isManager ? "de l'agence" : "de votre portefeuille"} aujourd'hui.</div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label={isManager ? "CA signé (agence)" : "Mon CA signé"} value={formatMoney(caEquipe)} icon={TrendingUp} accent="var(--copper)" />
        <StatCard label="Biens au catalogue" value={biens.length} icon={HomeIcon} accent="var(--teal)" />
        <StatCard label="Contacts actifs" value={visibleContacts.length} icon={Users} accent="var(--gold)" />
        <StatCard label="Dossiers en cours" value={visiblePipeline.filter((p) => p.stage !== "Signature").length} icon={Workflow} accent="var(--teal-dark)" />
      </div>

      <div className="grid md:grid-cols-3 gap-4">
        <div className="card p-4 md:col-span-2">
          <div className="font-display font-semibold mb-3">Chiffre d'affaires signé par mois</div>
          {dealsByMonth.length === 0 ? (
            <div className="text-sm py-8 text-center" style={{ color: "var(--ink-soft)" }}>Aucune signature enregistrée pour le moment.</div>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={dealsByMonth}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
                <XAxis dataKey="mois" tick={{ fontSize: 12, fill: "#5B6B6E" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "#5B6B6E" }} axisLine={false} tickLine={false} width={40} />
                <Tooltip formatter={(v) => formatMoney(v)} contentStyle={{ borderRadius: 10, border: "1px solid #E1D9C7", fontSize: 12 }} />
                <Bar dataKey="ca" fill="#B4622E" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="card p-4">
          <div className="font-display font-semibold mb-3">Pipeline par étape</div>
          <div className="flex flex-col gap-2">
            {stageCounts.map((s) => (
              <div key={s.stage} className="flex items-center justify-between text-sm">
                <span style={{ color: "var(--ink-soft)" }}>{s.stage}</span>
                <span className="font-mono font-semibold">{s.n}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {isManager && (
        <div className="card p-4">
          <div className="font-display font-semibold mb-3">Performance par agent</div>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={perfByAgent} layout="vertical" margin={{ left: 10 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" horizontal={false} />
              <XAxis type="number" tick={{ fontSize: 11, fill: "#5B6B6E" }} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="nom" tick={{ fontSize: 12, fill: "#1B2A2E" }} axisLine={false} tickLine={false} width={70} />
              <Tooltip formatter={(v) => formatMoney(v)} contentStyle={{ borderRadius: 10, border: "1px solid #E1D9C7", fontSize: 12 }} />
              <Bar dataKey="ca" fill="#2F6E62" radius={[0, 6, 6, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      <div className="grid md:grid-cols-3 gap-4">
        <AlertCard icon={Bell} title="Relances à faire" color="var(--copper)" empty="Aucune relance imminente.">
          {relances.map(({ c, jours }) => (
            <div key={c.id} className="text-sm flex items-center justify-between">
              <span>{c.nom}</span>
              <span className="font-mono text-xs" style={{ color: jours < 0 ? "var(--danger)" : "var(--ink-soft)" }}>
                {jours < 0 ? `en retard (${-jours}j)` : jours === 0 ? "aujourd'hui" : `dans ${jours}j`}
              </span>
            </div>
          ))}
        </AlertCard>
        <AlertCard icon={Cake} title="Anniversaires" color="var(--gold)" empty="Aucun anniversaire à venir.">
          {anniversaires.map(({ c, jours }) => (
            <div key={c.id} className="text-sm flex items-center justify-between">
              <span>{c.nom}</span>
              <span className="font-mono text-xs" style={{ color: "var(--ink-soft)" }}>{jours === 0 ? "aujourd'hui 🎂" : `dans ${jours}j`}</span>
            </div>
          ))}
        </AlertCard>
        <AlertCard icon={CalendarIcon} title="Rendez-vous à venir" color="var(--teal)" empty="Rien de prévu cette semaine.">
          {prochainEvents.map(({ e, jours }) => (
            <div key={e.id} className="text-sm flex items-center justify-between">
              <span className="truncate pr-2">{e.titre}</span>
              <span className="font-mono text-xs shrink-0" style={{ color: "var(--ink-soft)" }}>{formatDate(e.date)}</span>
            </div>
          ))}
        </AlertCard>
      </div>
    </div>
  );
}

function StatCard({ label, value, icon: Icon, accent }) {
  return (
    <div className="card p-3.5 flex flex-col gap-2">
      <div className="rounded-lg flex items-center justify-center" style={{ width: 30, height: 30, background: accent + "20", color: accent }}>
        <Icon size={15} />
      </div>
      <div className="font-display text-lg font-semibold leading-none">{value}</div>
      <div className="text-[11px]" style={{ color: "var(--ink-soft)" }}>{label}</div>
    </div>
  );
}

function AlertCard({ icon: Icon, title, color, children, empty }) {
  const hasContent = React.Children.count(children) > 0;
  return (
    <div className="card p-4">
      <div className="flex items-center gap-2 mb-3">
        <Icon size={15} style={{ color }} />
        <div className="font-display font-semibold text-sm">{title}</div>
      </div>
      <div className="flex flex-col gap-2">
        {hasContent ? children : <div className="text-xs" style={{ color: "var(--ink-soft)" }}>{empty}</div>}
      </div>
    </div>
  );
}

/* ======================= CONTACTS ======================= */

function matchBiensForContact(c, biens) {
  if (!["acheteur", "locataire", "investisseur"].includes(c.type)) return [];
  return biens.filter((b) => {
    if (b.statut !== "disponible") return false;
    if (c.villeRecherchee && b.ville && !b.ville.toLowerCase().includes(c.villeRecherchee.toLowerCase())) return false;
    if (c.typeBien && b.type !== c.typeBien) return false;
    if (c.budgetMax && Number(b.prix) > Number(c.budgetMax)) return false;
    if (c.budgetMin && Number(b.prix) < Number(c.budgetMin)) return false;
    if (c.piecesMin && Number(b.pieces) < Number(c.piecesMin)) return false;
    return true;
  });
}

function Contacts({ contacts, setContacts, biens, agents, currentAgent, isManager }) {
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState("tous");
  const [filterAgent, setFilterAgent] = useState("tous");
  const [editing, setEditing] = useState(null);
  const [detail, setDetail] = useState(null);

  const visible = contacts.filter((c) => {
    if (!isManager && c.agentId !== currentAgent.id) return false;
    if (filterAgent !== "tous" && c.agentId !== filterAgent) return false;
    if (filterType !== "tous" && c.type !== filterType) return false;
    if (search && !(c.nom.toLowerCase().includes(search.toLowerCase()) || (c.telephone || "").includes(search))) return false;
    return true;
  });

  const saveContact = async (contact) => {
    const exists = contacts.some((c) => c.id === contact.id);
    await setContacts(exists ? contacts.map((c) => (c.id === contact.id ? contact : c)) : [...contacts, contact]);
    setEditing(null);
    setDetail(contact);
  };

  const deleteContact = async (id) => {
    await setContacts(contacts.filter((c) => c.id !== id));
    setDetail(null);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="font-display text-xl font-semibold">Contacts & prospects</div>
        <button className="btn btn-primary" onClick={() => setEditing({ id: uid(), nom: "", type: "acheteur", agentId: currentAgent.id, historique: [] })}>
          <Plus size={15} /> Nouveau contact
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-[160px]">
          <Search size={14} style={{ position: "absolute", left: 10, top: 11, color: "var(--ink-soft)" }} />
          <input className="input" style={{ paddingLeft: 30 }} placeholder="Rechercher un nom, un téléphone…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className="select" style={{ width: "auto" }} value={filterType} onChange={(e) => setFilterType(e.target.value)}>
          <option value="tous">Tous les types</option>
          {CONTACT_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
        </select>
        {isManager && (
          <select className="select" style={{ width: "auto" }} value={filterAgent} onChange={(e) => setFilterAgent(e.target.value)}>
            <option value="tous">Tous les agents</option>
            {agents.map((a) => <option key={a.id} value={a.id}>{a.nom}</option>)}
          </select>
        )}
      </div>

      {visible.length === 0 ? (
        <EmptyState icon={Users} title="Aucun contact" subtitle="Ajoutez votre premier prospect ou client pour démarrer." action={<button className="btn btn-primary" onClick={() => setEditing({ id: uid(), nom: "", type: "acheteur", agentId: currentAgent.id, historique: [] })}>Ajouter un contact</button>} />
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {visible.map((c) => {
            const typeInfo = CONTACT_TYPES.find((t) => t.id === c.type);
            const agent = agents.find((a) => a.id === c.agentId);
            const relance = daysUntil(c.rappelDate);
            return (
              <div key={c.id} className="card p-3.5 flex flex-col gap-2 cursor-pointer" onClick={() => setDetail(c)}>
                <div className="flex items-center justify-between">
                  <div className="font-semibold text-sm truncate">{c.nom}</div>
                  <Badge color="#fff" bg={typeInfo?.color}>{typeInfo?.label}</Badge>
                </div>
                <div className="flex flex-col gap-1 text-xs" style={{ color: "var(--ink-soft)" }}>
                  {c.telephone && <div className="flex items-center gap-1.5"><Phone size={11} /> {c.telephone}</div>}
                  {c.email && <div className="flex items-center gap-1.5 truncate"><Mail size={11} /> {c.email}</div>}
                </div>
                <div className="flex items-center justify-between mt-1 pt-2 border-t" style={{ borderColor: "var(--line)" }}>
                  <span className="text-[10px]" style={{ color: "var(--ink-soft)" }}>{isManager ? agent?.nom || "—" : (relance !== null ? (relance < 0 ? "Relance en retard" : `Relance dans ${relance}j`) : "Pas de relance")}</span>
                  {relance !== null && relance <= 2 && <Bell size={12} style={{ color: "var(--copper)" }} />}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {editing && (
        <ContactForm
          contact={editing}
          agents={agents}
          onCancel={() => setEditing(null)}
          onSave={saveContact}
        />
      )}

      {detail && !editing && (
        <ContactDetail
          contact={detail}
          agents={agents}
          biens={biens}
          onClose={() => setDetail(null)}
          onEdit={() => setEditing(detail)}
          onDelete={() => deleteContact(detail.id)}
          onUpdate={saveContact}
        />
      )}
    </div>
  );
}

function ContactForm({ contact, agents, onCancel, onSave }) {
  const [f, setF] = useState(contact);
  const set = (k, v) => setF((prev) => ({ ...prev, [k]: v }));
  const needsCriteria = ["acheteur", "locataire", "investisseur"].includes(f.type);

  return (
    <Modal title={contact.nom ? "Modifier le contact" : "Nouveau contact"} onClose={onCancel}
      footer={<>
        <button className="btn btn-ghost" onClick={onCancel}>Annuler</button>
        <button className="btn btn-primary" onClick={() => f.nom.trim() && onSave(f)}>Enregistrer</button>
      </>}>
      <div className="flex flex-col gap-3">
        <div>
          <label className="label">Nom complet</label>
          <input className="input" value={f.nom} onChange={(e) => set("nom", e.target.value)} placeholder="Ex. Marie Lefèvre" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Téléphone</label>
            <input className="input" value={f.telephone || ""} onChange={(e) => set("telephone", e.target.value)} placeholder="06 12 34 56 78" />
          </div>
          <div>
            <label className="label">E-mail</label>
            <input className="input" value={f.email || ""} onChange={(e) => set("email", e.target.value)} placeholder="marie@mail.com" />
          </div>
        </div>
        <div>
          <label className="label">Type de contact</label>
          <div className="flex flex-wrap gap-2">
            {CONTACT_TYPES.map((t) => (
              <button key={t.id} className="btn btn-sm" style={{ background: f.type === t.id ? t.color : "var(--surface-alt)", color: f.type === t.id ? "#fff" : "var(--ink)" }} onClick={() => set("type", t.id)}>{t.label}</button>
            ))}
          </div>
        </div>
        {agents.length > 1 && (
          <div>
            <label className="label">Agent en charge</label>
            <select className="select" value={f.agentId} onChange={(e) => set("agentId", e.target.value)}>
              {agents.map((a) => <option key={a.id} value={a.id}>{a.nom}</option>)}
            </select>
          </div>
        )}
        {needsCriteria && (
          <div className="card p-3" style={{ background: "var(--surface-alt)", borderStyle: "dashed" }}>
            <div className="text-xs font-semibold mb-2 uppercase" style={{ color: "var(--ink-soft)" }}>Critères de recherche</div>
            <div className="grid grid-cols-2 gap-3 mb-3">
              <div>
                <label className="label">Budget min</label>
                <input type="number" className="input" value={f.budgetMin || ""} onChange={(e) => set("budgetMin", e.target.value)} />
              </div>
              <div>
                <label className="label">Budget max</label>
                <input type="number" className="input" value={f.budgetMax || ""} onChange={(e) => set("budgetMax", e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Type de bien</label>
                <select className="select" value={f.typeBien || ""} onChange={(e) => set("typeBien", e.target.value)}>
                  <option value="">Indifférent</option>
                  {BIEN_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Pièces min.</label>
                <input type="number" className="input" value={f.piecesMin || ""} onChange={(e) => set("piecesMin", e.target.value)} />
              </div>
            </div>
            <div className="mt-3">
              <label className="label">Ville recherchée</label>
              <input className="input" value={f.villeRecherchee || ""} onChange={(e) => set("villeRecherchee", e.target.value)} placeholder="Ex. Bordeaux" />
            </div>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Prochaine relance</label>
            <input type="date" className="input" value={f.rappelDate || ""} onChange={(e) => set("rappelDate", e.target.value)} />
          </div>
          <div>
            <label className="label">Date anniversaire</label>
            <input type="date" className="input" value={f.anniversaire || ""} onChange={(e) => set("anniversaire", e.target.value)} />
          </div>
        </div>
        <div>
          <label className="label">Notes</label>
          <textarea className="textarea" rows={3} value={f.notes || ""} onChange={(e) => set("notes", e.target.value)} placeholder="Informations complémentaires…" />
        </div>
      </div>
    </Modal>
  );
}

function ContactDetail({ contact, agents, biens, onClose, onEdit, onDelete, onUpdate }) {
  const [histType, setHistType] = useState("appel");
  const [histNote, setHistNote] = useState("");
  const typeInfo = CONTACT_TYPES.find((t) => t.id === contact.type);
  const agent = agents.find((a) => a.id === contact.agentId);
  const matches = matchBiensForContact(contact, biens);

  const addHistory = () => {
    if (!histNote.trim()) return;
    const entry = { id: uid(), type: histType, note: histNote.trim(), date: new Date().toISOString() };
    onUpdate({ ...contact, historique: [entry, ...(contact.historique || [])] });
    setHistNote("");
  };

  return (
    <Modal title={contact.nom} onClose={onClose} footer={
      <>
        <button className="btn btn-danger" onClick={onDelete}><Trash2 size={14} /> Supprimer</button>
        <button className="btn btn-ghost" onClick={onEdit}><Edit2 size={14} /> Modifier</button>
      </>
    }>
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-2 flex-wrap">
          <Badge color="#fff" bg={typeInfo?.color}>{typeInfo?.label}</Badge>
          {agent && <span className="text-xs" style={{ color: "var(--ink-soft)" }}>Suivi par {agent.nom}</span>}
        </div>
        <div className="grid grid-cols-2 gap-2 text-sm">
          {contact.telephone && <div className="flex items-center gap-1.5"><Phone size={13} /> {contact.telephone}</div>}
          {contact.email && <div className="flex items-center gap-1.5"><Mail size={13} /> {contact.email}</div>}
          {contact.rappelDate && <div className="flex items-center gap-1.5"><Bell size={13} /> Relance {formatDate(contact.rappelDate)}</div>}
          {contact.anniversaire && <div className="flex items-center gap-1.5"><Cake size={13} /> {formatDate(contact.anniversaire)}</div>}
        </div>
        {contact.notes && <div className="text-sm p-3 rounded-lg" style={{ background: "var(--surface-alt)" }}>{contact.notes}</div>}

        {["acheteur", "locataire", "investisseur"].includes(contact.type) && (
          <div>
            <div className="font-display font-semibold text-sm mb-2">Biens correspondants ({matches.length})</div>
            {matches.length === 0 ? (
              <div className="text-xs" style={{ color: "var(--ink-soft)" }}>Aucun bien du catalogue ne correspond actuellement à ces critères.</div>
            ) : (
              <div className="flex flex-col gap-1.5">
                {matches.map((b) => (
                  <div key={b.id} className="text-xs flex items-center justify-between p-2 rounded-lg" style={{ background: "var(--surface-alt)" }}>
                    <span>{b.titre}</span>
                    <span className="font-mono">{formatMoney(b.prix)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div>
          <div className="font-display font-semibold text-sm mb-2">Historique</div>
          <div className="flex gap-2 mb-2">
            <select className="select" style={{ width: "auto" }} value={histType} onChange={(e) => setHistType(e.target.value)}>
              {HISTORY_TYPES.map((h) => <option key={h.id} value={h.id}>{h.label}</option>)}
            </select>
            <input className="input" placeholder="Ajouter une note à l'historique…" value={histNote} onChange={(e) => setHistNote(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addHistory()} />
            <button className="btn btn-ghost btn-icon" onClick={addHistory}><Plus size={15} /></button>
          </div>
          <div className="flex flex-col gap-2 max-h-56 overflow-y-auto crm-scroll pr-1">
            {(contact.historique || []).length === 0 && <div className="text-xs" style={{ color: "var(--ink-soft)" }}>Aucun échange enregistré pour le moment.</div>}
            {(contact.historique || []).map((h) => {
              const HIcon = HISTORY_TYPES.find((t) => t.id === h.type)?.icon || ClipboardList;
              return (
                <div key={h.id} className="flex gap-2 text-xs">
                  <div className="rounded-full flex items-center justify-center shrink-0" style={{ width: 22, height: 22, background: "var(--surface-alt)" }}><HIcon size={11} /></div>
                  <div className="flex-1">
                    <div>{h.note}</div>
                    <div style={{ color: "var(--ink-soft)" }} className="font-mono">{new Date(h.date).toLocaleString("fr-FR")}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </Modal>
  );
}

/* ======================= BIENS & MANDATS ======================= */

function matchContactsForBien(b, contacts) {
  return contacts.filter((c) => matchBiensForContact(c, [b]).length > 0);
}

function Biens({ biens, setBiens, contacts, agents, currentAgent, isManager }) {
  const [filterStatut, setFilterStatut] = useState("tous");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(null);
  const [detail, setDetail] = useState(null);

  const visible = biens.filter((b) => {
    if (filterStatut !== "tous" && b.statut !== filterStatut) return false;
    if (search && !(b.titre.toLowerCase().includes(search.toLowerCase()) || (b.ville || "").toLowerCase().includes(search.toLowerCase()))) return false;
    return true;
  });

  const saveBien = async (bien) => {
    const exists = biens.some((b) => b.id === bien.id);
    await setBiens(exists ? biens.map((b) => (b.id === bien.id ? bien : b)) : [...biens, bien]);
    setEditing(null);
    setDetail(bien);
  };

  const deleteBien = async (id) => {
    await setBiens(biens.filter((b) => b.id !== id));
    setDetail(null);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="font-display text-xl font-semibold">Catalogue des biens & mandats</div>
        <button className="btn btn-primary" onClick={() => setEditing({ id: uid(), titre: "", type: "Appartement", statut: "disponible", mandatType: "simple", agentId: currentAgent.id, photos: [] })}>
          <Plus size={15} /> Nouveau bien
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-[160px]">
          <Search size={14} style={{ position: "absolute", left: 10, top: 11, color: "var(--ink-soft)" }} />
          <input className="input" style={{ paddingLeft: 30 }} placeholder="Rechercher un bien, une ville…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className="select" style={{ width: "auto" }} value={filterStatut} onChange={(e) => setFilterStatut(e.target.value)}>
          <option value="tous">Tous les statuts</option>
          {BIEN_STATUTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </div>

      {visible.length === 0 ? (
        <EmptyState icon={HomeIcon} title="Aucun bien au catalogue" subtitle="Ajoutez un bien pour commencer à constituer votre catalogue." action={<button className="btn btn-primary" onClick={() => setEditing({ id: uid(), titre: "", type: "Appartement", statut: "disponible", mandatType: "simple", agentId: currentAgent.id, photos: [] })}>Ajouter un bien</button>} />
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {visible.map((b) => {
            const statutInfo = BIEN_STATUTS.find((s) => s.id === b.statut);
            const mandatEcheance = daysUntil(b.mandatDateFin);
            return (
              <div key={b.id} className="card overflow-hidden cursor-pointer flex flex-col" onClick={() => setDetail(b)}>
                <div className="relative">
                  {b.photos?.[0] ? (
                    <img src={b.photos[0]} className="w-full" style={{ height: 140, objectFit: "cover" }} />
                  ) : (
                    <div className="w-full flex items-center justify-center" style={{ height: 140, background: "var(--surface-alt)", color: "var(--ink-soft)" }}><HomeIcon size={26} /></div>
                  )}
                  <div className="absolute top-2 left-2"><Badge color="#fff" bg={statutInfo?.color}>{statutInfo?.label}</Badge></div>
                  <div className="absolute top-2 right-2 seal" style={{ width: 34, height: 34, color: "#fff", background: b.mandatType === "exclusif" ? "var(--copper)" : "var(--teal-dark)", fontSize: 7, border: "2px dashed rgba(255,255,255,0.7)" }}>
                    {b.mandatType === "exclusif" ? "EXCL." : "SIMPLE"}
                  </div>
                </div>
                <div className="p-3 flex flex-col gap-1.5">
                  <div className="font-semibold text-sm truncate">{b.titre}</div>
                  <div className="text-xs flex items-center gap-1" style={{ color: "var(--ink-soft)" }}><MapPin size={11} /> {b.ville || "—"}</div>
                  <div className="flex items-center justify-between mt-1">
                    <span className="font-mono font-semibold text-sm">{formatMoney(b.prix)}</span>
                    <span className="text-[11px] flex items-center gap-2" style={{ color: "var(--ink-soft)" }}>
                      {b.surface && <span className="flex items-center gap-0.5"><Ruler size={10} /> {b.surface}m²</span>}
                      {b.pieces && <span className="flex items-center gap-0.5"><BedDouble size={10} /> {b.pieces}p</span>}
                    </span>
                  </div>
                  {mandatEcheance !== null && mandatEcheance <= 30 && mandatEcheance >= 0 && (
                    <div className="text-[10px] flex items-center gap-1 mt-1" style={{ color: "var(--danger)" }}><Clock size={10} /> Mandat expire dans {mandatEcheance}j</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {editing && <BienForm bien={editing} agents={agents} onCancel={() => setEditing(null)} onSave={saveBien} />}
      {detail && !editing && (
        <BienDetail bien={detail} contacts={contacts} agents={agents} onClose={() => setDetail(null)} onEdit={() => setEditing(detail)} onDelete={() => deleteBien(detail.id)} />
      )}
    </div>
  );
}

function BienForm({ bien, agents, onCancel, onSave }) {
  const [f, setF] = useState(bien);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef(null);
  const set = (k, v) => setF((prev) => ({ ...prev, [k]: v }));

  const handleFiles = async (files) => {
    setUploading(true);
    const current = f.photos || [];
    const slots = Math.max(0, 6 - current.length);
    const chosen = Array.from(files).slice(0, slots);
    const compressed = await Promise.all(chosen.map((file) => compressImage(file)));
    setF((prev) => ({ ...prev, photos: [...(prev.photos || []), ...compressed] }));
    setUploading(false);
  };

  const removePhoto = (idx) => setF((prev) => ({ ...prev, photos: prev.photos.filter((_, i) => i !== idx) }));

  return (
    <Modal title={bien.titre ? "Modifier le bien" : "Nouveau bien"} onClose={onCancel}
      footer={<>
        <button className="btn btn-ghost" onClick={onCancel}>Annuler</button>
        <button className="btn btn-primary" onClick={() => f.titre.trim() && onSave(f)}>Enregistrer</button>
      </>}>
      <div className="flex flex-col gap-3">
        <div>
          <label className="label">Titre de l'annonce</label>
          <input className="input" value={f.titre} onChange={(e) => set("titre", e.target.value)} placeholder="Ex. T3 lumineux centre-ville" />
        </div>

        <div>
          <label className="label">Photos ({(f.photos || []).length}/6)</label>
          <div className="grid grid-cols-3 gap-2">
            {(f.photos || []).map((p, i) => (
              <div key={i} className="relative">
                <img src={p} className="photo-thumb" />
                <button className="btn btn-danger btn-icon" style={{ position: "absolute", top: 3, right: 3, padding: 4, background: "rgba(255,255,255,0.9)" }} onClick={() => removePhoto(i)}><X size={12} /></button>
              </div>
            ))}
            {(f.photos || []).length < 6 && (
              <div className="flex flex-col items-center justify-center gap-1 cursor-pointer" style={{ aspectRatio: "4/3", border: "1.5px dashed var(--line)", borderRadius: 10, color: "var(--ink-soft)" }} onClick={() => fileRef.current?.click()}>
                <Camera size={18} />
                <span className="text-[10px]">{uploading ? "…" : "Ajouter"}</span>
              </div>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/*" multiple capture="environment" className="hidden" onChange={(e) => e.target.files.length && handleFiles(e.target.files)} />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Type de bien</label>
            <select className="select" value={f.type} onChange={(e) => set("type", e.target.value)}>
              {BIEN_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Statut</label>
            <select className="select" value={f.statut} onChange={(e) => set("statut", e.target.value)}>
              {BIEN_STATUTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </div>
        </div>

        <div>
          <label className="label">Adresse / ville</label>
          <div className="grid grid-cols-2 gap-3">
            <input className="input" value={f.adresse || ""} onChange={(e) => set("adresse", e.target.value)} placeholder="Adresse" />
            <input className="input" value={f.ville || ""} onChange={(e) => set("ville", e.target.value)} placeholder="Ville" />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="label">Prix (€)</label>
            <input type="number" className="input" value={f.prix || ""} onChange={(e) => set("prix", e.target.value)} />
          </div>
          <div>
            <label className="label">Surface (m²)</label>
            <input type="number" className="input" value={f.surface || ""} onChange={(e) => set("surface", e.target.value)} />
          </div>
          <div>
            <label className="label">Pièces</label>
            <input type="number" className="input" value={f.pieces || ""} onChange={(e) => set("pieces", e.target.value)} />
          </div>
        </div>

        <div className="card p-3" style={{ background: "var(--surface-alt)", borderStyle: "dashed" }}>
          <div className="text-xs font-semibold mb-2 uppercase" style={{ color: "var(--ink-soft)" }}>Mandat</div>
          <div className="flex gap-2 mb-3">
            <button className="btn btn-sm flex-1" style={{ background: f.mandatType === "exclusif" ? "var(--copper)" : "var(--surface)", color: f.mandatType === "exclusif" ? "#fff" : "var(--ink)", borderColor: "var(--line)" }} onClick={() => set("mandatType", "exclusif")}>Exclusif</button>
            <button className="btn btn-sm flex-1" style={{ background: f.mandatType === "simple" ? "var(--teal-dark)" : "var(--surface)", color: f.mandatType === "simple" ? "#fff" : "var(--ink)", borderColor: "var(--line)" }} onClick={() => set("mandatType", "simple")}>Simple</button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Date de signature</label>
              <input type="date" className="input" value={f.mandatDateDebut || ""} onChange={(e) => set("mandatDateDebut", e.target.value)} />
            </div>
            <div>
              <label className="label">Échéance</label>
              <input type="date" className="input" value={f.mandatDateFin || ""} onChange={(e) => set("mandatDateFin", e.target.value)} />
            </div>
          </div>
        </div>

        {agents.length > 1 && (
          <div>
            <label className="label">Agent responsable</label>
            <select className="select" value={f.agentId} onChange={(e) => set("agentId", e.target.value)}>
              {agents.map((a) => <option key={a.id} value={a.id}>{a.nom}</option>)}
            </select>
          </div>
        )}

        <div>
          <label className="label">Description</label>
          <textarea className="textarea" rows={3} value={f.description || ""} onChange={(e) => set("description", e.target.value)} />
        </div>
      </div>
    </Modal>
  );
}

function BienDetail({ bien, contacts, agents, onClose, onEdit, onDelete }) {
  const statutInfo = BIEN_STATUTS.find((s) => s.id === bien.statut);
  const agent = agents.find((a) => a.id === bien.agentId);
  const acquereurs = matchContactsForBien(bien, contacts);

  return (
    <Modal title={bien.titre} onClose={onClose} footer={
      <>
        <button className="btn btn-danger" onClick={onDelete}><Trash2 size={14} /> Supprimer</button>
        <button className="btn btn-ghost" onClick={onEdit}><Edit2 size={14} /> Modifier</button>
      </>
    }>
      <div className="flex flex-col gap-4">
        {bien.photos?.length > 0 && (
          <div className="grid grid-cols-3 gap-2">
            {bien.photos.map((p, i) => <img key={i} src={p} className="photo-thumb" />)}
          </div>
        )}
        <div className="flex items-center gap-2 flex-wrap">
          <Badge color="#fff" bg={statutInfo?.color}>{statutInfo?.label}</Badge>
          <Badge color="#fff" bg={bien.mandatType === "exclusif" ? "var(--copper)" : "var(--teal-dark)"}>Mandat {bien.mandatType}</Badge>
          {agent && <span className="text-xs" style={{ color: "var(--ink-soft)" }}>Suivi par {agent.nom}</span>}
        </div>
        <div className="font-mono text-xl font-semibold">{formatMoney(bien.prix)}</div>
        <div className="grid grid-cols-3 gap-2 text-sm">
          <div className="flex items-center gap-1"><MapPin size={13} /> {bien.ville || "—"}</div>
          <div className="flex items-center gap-1"><Ruler size={13} /> {bien.surface || "—"} m²</div>
          <div className="flex items-center gap-1"><BedDouble size={13} /> {bien.pieces || "—"} pièces</div>
        </div>
        {bien.description && <div className="text-sm p-3 rounded-lg" style={{ background: "var(--surface-alt)" }}>{bien.description}</div>}
        <div className="text-xs" style={{ color: "var(--ink-soft)" }}>
          Mandat du {formatDate(bien.mandatDateDebut)} au {formatDate(bien.mandatDateFin)}
        </div>
        <div>
          <div className="font-display font-semibold text-sm mb-2">Acquéreurs potentiels ({acquereurs.length})</div>
          {acquereurs.length === 0 ? (
            <div className="text-xs" style={{ color: "var(--ink-soft)" }}>Aucun contact ne correspond aux critères de ce bien actuellement.</div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {acquereurs.map((c) => (
                <div key={c.id} className="text-xs flex items-center justify-between p-2 rounded-lg" style={{ background: "var(--surface-alt)" }}>
                  <span>{c.nom}</span>
                  <span style={{ color: "var(--ink-soft)" }}>{c.telephone}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

/* ======================= PIPELINE ======================= */

function Pipeline({ pipeline, setPipeline, contacts, biens, agents, currentAgent, isManager }) {
  const [editing, setEditing] = useState(null);
  const visible = isManager ? pipeline : pipeline.filter((p) => p.agentId === currentAgent.id);

  const saveDeal = async (deal) => {
    const exists = pipeline.some((p) => p.id === deal.id);
    await setPipeline(exists ? pipeline.map((p) => (p.id === deal.id ? deal : p)) : [...pipeline, deal]);
    setEditing(null);
  };

  const moveStage = async (deal, dir) => {
    const idx = PIPELINE_STAGES.indexOf(deal.stage);
    const nextIdx = Math.min(PIPELINE_STAGES.length - 1, Math.max(0, idx + dir));
    const nextStage = PIPELINE_STAGES[nextIdx];
    const patch = { ...deal, stage: nextStage };
    if (nextStage === "Signature" && !patch.dateCloture) patch.dateCloture = todayISO();
    await setPipeline(pipeline.map((p) => (p.id === deal.id ? patch : p)));
  };

  const deleteDeal = async (id) => setPipeline(pipeline.filter((p) => p.id !== id));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="font-display text-xl font-semibold">Pipeline de vente</div>
        <button className="btn btn-primary" onClick={() => setEditing({ id: uid(), stage: "Prospection", agentId: currentAgent.id, commission: "" })}>
          <Plus size={15} /> Nouveau dossier
        </button>
      </div>

      {visible.length === 0 ? (
        <EmptyState icon={Workflow} title="Aucun dossier en cours" subtitle="Créez un dossier pour suivre une négociation de la prospection à la signature." action={<button className="btn btn-primary" onClick={() => setEditing({ id: uid(), stage: "Prospection", agentId: currentAgent.id, commission: "" })}>Créer un dossier</button>} />
      ) : (
        <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
          {PIPELINE_STAGES.map((stage) => (
            <div key={stage} className="flex flex-col gap-2">
              <div className="flex items-center justify-between px-1">
                <div className="font-display font-semibold text-sm">{stage}</div>
                <span className="text-xs font-mono" style={{ color: "var(--ink-soft)" }}>{visible.filter((p) => p.stage === stage).length}</span>
              </div>
              <div className="flex flex-col gap-2">
                {visible.filter((p) => p.stage === stage).map((deal) => {
                  const contact = contacts.find((c) => c.id === deal.contactId);
                  const bien = biens.find((b) => b.id === deal.bienId);
                  const agent = agents.find((a) => a.id === deal.agentId);
                  const idx = PIPELINE_STAGES.indexOf(deal.stage);
                  return (
                    <div key={deal.id} className="card p-3 flex flex-col gap-1.5">
                      <div className="text-sm font-semibold truncate">{contact?.nom || "Contact ?"}</div>
                      <div className="text-xs truncate" style={{ color: "var(--ink-soft)" }}>{bien?.titre || "Bien non lié"}</div>
                      {deal.commission && <div className="font-mono text-xs">{formatMoney(deal.commission)} commission</div>}
                      {isManager && <div className="text-[10px]" style={{ color: "var(--ink-soft)" }}>{agent?.nom}</div>}
                      <div className="flex items-center justify-between mt-1.5 pt-1.5 border-t" style={{ borderColor: "var(--line)" }}>
                        <div className="flex gap-1">
                          <button className="btn btn-ghost btn-icon" style={{ padding: 5 }} disabled={idx === 0} onClick={() => moveStage(deal, -1)}><ArrowLeft size={12} /></button>
                          <button className="btn btn-ghost btn-icon" style={{ padding: 5 }} disabled={idx === PIPELINE_STAGES.length - 1} onClick={() => moveStage(deal, 1)}><ArrowRight size={12} /></button>
                        </div>
                        <div className="flex gap-1">
                          <button className="btn btn-ghost btn-icon" style={{ padding: 5 }} onClick={() => setEditing(deal)}><Edit2 size={12} /></button>
                          <button className="btn btn-danger btn-icon" style={{ padding: 5 }} onClick={() => deleteDeal(deal.id)}><Trash2 size={12} /></button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {editing && <DealForm deal={editing} contacts={contacts} biens={biens} agents={agents} onCancel={() => setEditing(null)} onSave={saveDeal} />}
    </div>
  );
}

function DealForm({ deal, contacts, biens, agents, onCancel, onSave }) {
  const [f, setF] = useState(deal);
  const set = (k, v) => setF((prev) => ({ ...prev, [k]: v }));
  return (
    <Modal title={deal.contactId ? "Modifier le dossier" : "Nouveau dossier"} onClose={onCancel}
      footer={<>
        <button className="btn btn-ghost" onClick={onCancel}>Annuler</button>
        <button className="btn btn-primary" onClick={() => f.contactId && onSave(f)}>Enregistrer</button>
      </>}>
      <div className="flex flex-col gap-3">
        <div>
          <label className="label">Contact</label>
          <select className="select" value={f.contactId || ""} onChange={(e) => set("contactId", e.target.value)}>
            <option value="">Sélectionner un contact</option>
            {contacts.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Bien lié</label>
          <select className="select" value={f.bienId || ""} onChange={(e) => set("bienId", e.target.value)}>
            <option value="">Aucun / à définir</option>
            {biens.map((b) => <option key={b.id} value={b.id}>{b.titre}</option>)}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Étape</label>
            <select className="select" value={f.stage} onChange={(e) => set("stage", e.target.value)}>
              {PIPELINE_STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Commission estimée (€)</label>
            <input type="number" className="input" value={f.commission || ""} onChange={(e) => set("commission", e.target.value)} />
          </div>
        </div>
        {f.stage === "Signature" && (
          <div>
            <label className="label">Date de signature (notaire)</label>
            <input type="date" className="input" value={f.dateCloture || ""} onChange={(e) => set("dateCloture", e.target.value)} />
          </div>
        )}
        {agents.length > 1 && (
          <div>
            <label className="label">Agent</label>
            <select className="select" value={f.agentId} onChange={(e) => set("agentId", e.target.value)}>
              {agents.map((a) => <option key={a.id} value={a.id}>{a.nom}</option>)}
            </select>
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ======================= AGENDA ======================= */

function Agenda({ events, setEvents, contacts, biens, agents, currentAgent, isManager }) {
  const [cursor, setCursor] = useState(new Date());
  const [selectedDay, setSelectedDay] = useState(todayISO());
  const [editing, setEditing] = useState(null);

  const visible = isManager ? events : events.filter((e) => e.agentId === currentAgent.id);

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const firstDay = new Date(year, month, 1);
  const startOffset = (firstDay.getDay() + 6) % 7; // lundi = 0
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = [...Array(startOffset).fill(null), ...Array(daysInMonth).keys()].map((d) => (d === null ? null : d + 1));

  const isoFor = (day) => `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const eventsOn = (iso) => visible.filter((e) => e.date === iso).sort((a, b) => (a.heure || "").localeCompare(b.heure || ""));

  const saveEvent = async (ev) => {
    const exists = events.some((e) => e.id === ev.id);
    await setEvents(exists ? events.map((e) => (e.id === ev.id ? ev : e)) : [...events, ev]);
    setEditing(null);
  };
  const deleteEvent = async (id) => setEvents(events.filter((e) => e.id !== id));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="font-display text-xl font-semibold">Agenda</div>
        <button className="btn btn-primary" onClick={() => setEditing({ id: uid(), date: selectedDay, agentId: currentAgent.id, type: "visite" })}>
          <Plus size={15} /> Nouveau rendez-vous
        </button>
      </div>

      <div className="grid md:grid-cols-3 gap-4">
        <div className="card p-4 md:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <button className="btn btn-ghost btn-icon" onClick={() => setCursor(new Date(year, month - 1, 1))}><ChevronLeft size={16} /></button>
            <div className="font-display font-semibold capitalize">{cursor.toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}</div>
            <button className="btn btn-ghost btn-icon" onClick={() => setCursor(new Date(year, month + 1, 1))}><ChevronRight size={16} /></button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold mb-1" style={{ color: "var(--ink-soft)" }}>
            {["L", "M", "M", "J", "V", "S", "D"].map((d, i) => <div key={i}>{d}</div>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {cells.map((day, i) => {
              if (day === null) return <div key={i} />;
              const iso = isoFor(day);
              const dayEvents = eventsOn(iso);
              const isToday = iso === todayISO();
              const isSelected = iso === selectedDay;
              return (
                <div key={i} onClick={() => setSelectedDay(iso)} className="cursor-pointer rounded-lg p-1.5 flex flex-col items-center gap-1"
                  style={{ background: isSelected ? "var(--teal-dark)" : "transparent", minHeight: 46, border: isToday && !isSelected ? "1.5px solid var(--copper)" : "1px solid transparent" }}>
                  <span className="text-xs font-semibold" style={{ color: isSelected ? "#fff" : "var(--ink)" }}>{day}</span>
                  {dayEvents.length > 0 && <div className="flex gap-0.5">{dayEvents.slice(0, 3).map((_, idx) => <div key={idx} style={{ width: 4, height: 4, borderRadius: "50%", background: isSelected ? "#fff" : "var(--copper)" }} />)}</div>}
                </div>
              );
            })}
          </div>
        </div>

        <div className="card p-4">
          <div className="font-display font-semibold mb-3">{formatDate(selectedDay)}</div>
          <div className="flex flex-col gap-2">
            {eventsOn(selectedDay).length === 0 && <div className="text-xs" style={{ color: "var(--ink-soft)" }}>Aucun rendez-vous ce jour.</div>}
            {eventsOn(selectedDay).map((e) => {
              const contact = contacts.find((c) => c.id === e.contactId);
              const bien = biens.find((b) => b.id === e.bienId);
              const agent = agents.find((a) => a.id === e.agentId);
              return (
                <div key={e.id} className="p-2.5 rounded-lg flex flex-col gap-0.5" style={{ background: "var(--surface-alt)" }}>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold">{e.heure || "—"} · {e.titre}</span>
                    <div className="flex gap-1">
                      <button className="btn btn-ghost btn-icon" style={{ padding: 4 }} onClick={() => setEditing(e)}><Edit2 size={11} /></button>
                      <button className="btn btn-danger btn-icon" style={{ padding: 4 }} onClick={() => deleteEvent(e.id)}><Trash2 size={11} /></button>
                    </div>
                  </div>
                  {contact && <div className="text-xs" style={{ color: "var(--ink-soft)" }}>{contact.nom}</div>}
                  {bien && <div className="text-xs" style={{ color: "var(--ink-soft)" }}>{bien.titre}</div>}
                  {isManager && agent && <div className="text-[10px]" style={{ color: "var(--ink-soft)" }}>{agent.nom}</div>}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {editing && <EventForm event={editing} contacts={contacts} biens={biens} agents={agents} onCancel={() => setEditing(null)} onSave={saveEvent} />}
    </div>
  );
}

function EventForm({ event, contacts, biens, agents, onCancel, onSave }) {
  const [f, setF] = useState(event);
  const set = (k, v) => setF((prev) => ({ ...prev, [k]: v }));
  return (
    <Modal title={event.titre ? "Modifier le rendez-vous" : "Nouveau rendez-vous"} onClose={onCancel}
      footer={<>
        <button className="btn btn-ghost" onClick={onCancel}>Annuler</button>
        <button className="btn btn-primary" onClick={() => f.titre?.trim() && f.date && onSave(f)}>Enregistrer</button>
      </>}>
      <div className="flex flex-col gap-3">
        <div>
          <label className="label">Titre</label>
          <input className="input" value={f.titre || ""} onChange={(e) => set("titre", e.target.value)} placeholder="Ex. Visite appartement Bordeaux" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Date</label>
            <input type="date" className="input" value={f.date} onChange={(e) => set("date", e.target.value)} />
          </div>
          <div>
            <label className="label">Heure</label>
            <input type="time" className="input" value={f.heure || ""} onChange={(e) => set("heure", e.target.value)} />
          </div>
        </div>
        <div>
          <label className="label">Type</label>
          <div className="flex gap-2">
            {["visite", "rendez-vous", "autre"].map((t) => (
              <button key={t} className="btn btn-sm capitalize" style={{ background: f.type === t ? "var(--teal-dark)" : "var(--surface-alt)", color: f.type === t ? "#fff" : "var(--ink)" }} onClick={() => set("type", t)}>{t}</button>
            ))}
          </div>
        </div>
        <div>
          <label className="label">Contact lié</label>
          <select className="select" value={f.contactId || ""} onChange={(e) => set("contactId", e.target.value)}>
            <option value="">Aucun</option>
            {contacts.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Bien lié</label>
          <select className="select" value={f.bienId || ""} onChange={(e) => set("bienId", e.target.value)}>
            <option value="">Aucun</option>
            {biens.map((b) => <option key={b.id} value={b.id}>{b.titre}</option>)}
          </select>
        </div>
        {agents.length > 1 && (
          <div>
            <label className="label">Agent</label>
            <select className="select" value={f.agentId} onChange={(e) => set("agentId", e.target.value)}>
              {agents.map((a) => <option key={a.id} value={a.id}>{a.nom}</option>)}
            </select>
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ======================= COMMUNICATION ======================= */

function fillTemplate(str, vars) {
  return (str || "").replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] || `{{${k}}}`);
}

function Communication({ templates, setTemplates, contacts, biens, currentAgent }) {
  const [editingTpl, setEditingTpl] = useState(null);
  const [sendingTpl, setSendingTpl] = useState(null);

  const saveTpl = async (tpl) => {
    const exists = templates.some((t) => t.id === tpl.id);
    await setTemplates(exists ? templates.map((t) => (t.id === tpl.id ? tpl : t)) : [...templates, tpl]);
    setEditingTpl(null);
  };
  const deleteTpl = async (id) => setTemplates(templates.filter((t) => t.id !== id));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="font-display text-xl font-semibold">Modèles de communication</div>
        <button className="btn btn-primary" onClick={() => setEditingTpl({ id: uid(), channel: "email", nom: "", sujet: "", corps: "" })}>
          <Plus size={15} /> Nouveau modèle
        </button>
      </div>
      <div className="text-xs p-3 rounded-lg" style={{ background: "var(--surface-alt)", color: "var(--ink-soft)" }}>
        Cet espace prépare vos messages ciblés à partir de modèles réutilisables. L'envoi réel par e-mail ou SMS nécessite de connecter un service dédié (ex. messagerie ou passerelle SMS) — ici, un message "envoyé" est enregistré dans l'historique du contact.
      </div>

      <div className="grid sm:grid-cols-2 gap-3">
        {templates.map((t) => (
          <div key={t.id} className="card p-3.5 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <div className="font-semibold text-sm">{t.nom}</div>
              <Badge color="#fff" bg={t.channel === "email" ? "var(--teal)" : "var(--copper)"}>{t.channel === "email" ? "E-mail" : "SMS"}</Badge>
            </div>
            <div className="text-xs line-clamp-2" style={{ color: "var(--ink-soft)" }}>{t.corps}</div>
            <div className="flex items-center justify-between mt-1 pt-2 border-t" style={{ borderColor: "var(--line)" }}>
              <button className="btn btn-teal btn-sm" onClick={() => setSendingTpl(t)}><Send size={12} /> Utiliser</button>
              <div className="flex gap-1">
                <button className="btn btn-ghost btn-icon" style={{ padding: 5 }} onClick={() => setEditingTpl(t)}><Edit2 size={12} /></button>
                <button className="btn btn-danger btn-icon" style={{ padding: 5 }} onClick={() => deleteTpl(t.id)}><Trash2 size={12} /></button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {editingTpl && (
        <Modal title={editingTpl.nom ? "Modifier le modèle" : "Nouveau modèle"} onClose={() => setEditingTpl(null)}
          footer={<>
            <button className="btn btn-ghost" onClick={() => setEditingTpl(null)}>Annuler</button>
            <button className="btn btn-primary" onClick={() => editingTpl.nom.trim() && saveTpl(editingTpl)}>Enregistrer</button>
          </>}>
          <div className="flex flex-col gap-3">
            <div>
              <label className="label">Nom du modèle</label>
              <input className="input" value={editingTpl.nom} onChange={(e) => setEditingTpl({ ...editingTpl, nom: e.target.value })} />
            </div>
            <div>
              <label className="label">Canal</label>
              <div className="flex gap-2">
                <button className="btn btn-sm" style={{ background: editingTpl.channel === "email" ? "var(--teal)" : "var(--surface-alt)", color: editingTpl.channel === "email" ? "#fff" : "var(--ink)" }} onClick={() => setEditingTpl({ ...editingTpl, channel: "email" })}>E-mail</button>
                <button className="btn btn-sm" style={{ background: editingTpl.channel === "sms" ? "var(--copper)" : "var(--surface-alt)", color: editingTpl.channel === "sms" ? "#fff" : "var(--ink)" }} onClick={() => setEditingTpl({ ...editingTpl, channel: "sms" })}>SMS</button>
              </div>
            </div>
            {editingTpl.channel === "email" && (
              <div>
                <label className="label">Sujet</label>
                <input className="input" value={editingTpl.sujet} onChange={(e) => setEditingTpl({ ...editingTpl, sujet: e.target.value })} />
              </div>
            )}
            <div>
              <label className="label">Message (variables : {"{{prenom}}"}, {"{{bien}}"}, {"{{agent}}"})</label>
              <textarea className="textarea" rows={6} value={editingTpl.corps} onChange={(e) => setEditingTpl({ ...editingTpl, corps: e.target.value })} />
            </div>
          </div>
        </Modal>
      )}

      {sendingTpl && <SendModal template={sendingTpl} contacts={contacts} biens={biens} currentAgent={currentAgent} onClose={() => setSendingTpl(null)} />}
    </div>
  );
}

function SendModal({ template, contacts, biens, currentAgent, onClose }) {
  const [contactId, setContactId] = useState("");
  const [bienId, setBienId] = useState("");
  const [sent, setSent] = useState(false);
  const contact = contacts.find((c) => c.id === contactId);
  const bien = biens.find((b) => b.id === bienId);

  const vars = { prenom: contact?.nom?.split(" ")[0] || "{{prenom}}", bien: bien?.titre || "{{bien}}", agent: currentAgent.nom };
  const corpsRendu = fillTemplate(template.corps, vars);
  const sujetRendu = fillTemplate(template.sujet, vars);

  const marquerEnvoye = async () => {
    if (!contact) return;
    const entry = { id: uid(), type: template.channel === "email" ? "email" : "note", note: `${template.channel === "email" ? "E-mail" : "SMS"} envoyé : "${template.nom}"`, date: new Date().toISOString() };
    await window.storage.get("crm-contacts", true).then(async (res) => {
      const list = res && res.value ? JSON.parse(res.value) : [];
      const next = list.map((c) => (c.id === contact.id ? { ...c, historique: [entry, ...(c.historique || [])] } : c));
      await window.storage.set("crm-contacts", JSON.stringify(next), true);
    });
    setSent(true);
  };

  return (
    <Modal title={`Utiliser : ${template.nom}`} onClose={onClose} footer={
      !sent ? (
        <>
          <button className="btn btn-ghost" onClick={onClose}>Annuler</button>
          <button className="btn btn-teal" disabled={!contact} onClick={marquerEnvoye}><Send size={13} /> Marquer comme envoyé</button>
        </>
      ) : <button className="btn btn-primary" onClick={onClose}>Fermer</button>
    }>
      {!sent ? (
        <div className="flex flex-col gap-3">
          <div>
            <label className="label">Destinataire</label>
            <select className="select" value={contactId} onChange={(e) => setContactId(e.target.value)}>
              <option value="">Choisir un contact</option>
              {contacts.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Bien concerné (optionnel)</label>
            <select className="select" value={bienId} onChange={(e) => setBienId(e.target.value)}>
              <option value="">Aucun</option>
              {biens.map((b) => <option key={b.id} value={b.id}>{b.titre}</option>)}
            </select>
          </div>
          <div className="card p-3" style={{ background: "var(--surface-alt)" }}>
            {template.channel === "email" && <div className="text-xs font-semibold mb-2">Objet : {sujetRendu}</div>}
            <div className="text-sm whitespace-pre-wrap">{corpsRendu}</div>
          </div>
        </div>
      ) : (
        <div className="text-sm flex flex-col items-center py-6 gap-2 text-center">
          <Check size={28} style={{ color: "var(--teal)" }} />
          Message enregistré dans l'historique de {contact?.nom}.
        </div>
      )}
    </Modal>
  );
}

/* ======================= ÉQUIPE & AGENCE ======================= */

function Equipe({ agents, setAgents, agencyMeta, setAgencyMeta, currentAgent }) {
  const [editingAgent, setEditingAgent] = useState(null);
  const [nomAgence, setNomAgence] = useState(agencyMeta.nom || "");

  const saveAgent = async (agent) => {
    const exists = agents.some((a) => a.id === agent.id);
    await setAgents(exists ? agents.map((a) => (a.id === agent.id ? agent : a)) : [...agents, agent]);
    setEditingAgent(null);
  };
  const removeAgent = async (id) => {
    if (id === currentAgent.id) return;
    await setAgents(agents.filter((a) => a.id !== id));
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="font-display text-xl font-semibold">Équipe & agence</div>

      <div className="card p-4">
        <div className="font-display font-semibold mb-3">Nom de l'agence</div>
        <div className="flex gap-2">
          <input className="input" value={nomAgence} onChange={(e) => setNomAgence(e.target.value)} />
          <button className="btn btn-primary" onClick={() => setAgencyMeta({ ...agencyMeta, nom: nomAgence })}>Enregistrer</button>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <div className="font-display font-semibold">Agents ({agents.length})</div>
        <button className="btn btn-primary btn-sm" onClick={() => setEditingAgent({ id: uid(), nom: "", email: "", role: "agent" })}>
          <Plus size={14} /> Ajouter un agent
        </button>
      </div>

      <div className="flex flex-col gap-2">
        {agents.map((a) => (
          <div key={a.id} className="card p-3.5 flex items-center gap-3">
            <div className="rounded-full flex items-center justify-center font-semibold text-sm shrink-0" style={{ width: 38, height: 38, background: "var(--teal-dark)", color: "#fff" }}>
              {a.nom.slice(0, 2).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold truncate flex items-center gap-2">{a.nom} {a.id === currentAgent.id && <span className="text-[10px]" style={{ color: "var(--ink-soft)" }}>(vous)</span>}</div>
              <div className="text-xs truncate" style={{ color: "var(--ink-soft)" }}>{a.email || "—"}</div>
            </div>
            <Badge color="#fff" bg={a.role === "manager" ? "var(--copper)" : "var(--teal)"}>{a.role === "manager" ? "Responsable" : "Agent"}</Badge>
            <div className="flex gap-1">
              <button className="btn btn-ghost btn-icon" style={{ padding: 6 }} onClick={() => setEditingAgent(a)}><Edit2 size={13} /></button>
              {a.id !== currentAgent.id && <button className="btn btn-danger btn-icon" style={{ padding: 6 }} onClick={() => removeAgent(a.id)}><Trash2 size={13} /></button>}
            </div>
          </div>
        ))}
      </div>

      {editingAgent && (
        <Modal title={editingAgent.nom ? "Modifier l'agent" : "Nouvel agent"} onClose={() => setEditingAgent(null)}
          footer={<>
            <button className="btn btn-ghost" onClick={() => setEditingAgent(null)}>Annuler</button>
            <button className="btn btn-primary" onClick={() => editingAgent.nom.trim() && saveAgent(editingAgent)}>Enregistrer</button>
          </>}>
          <div className="flex flex-col gap-3">
            <div>
              <label className="label">Nom complet</label>
              <input className="input" value={editingAgent.nom} onChange={(e) => setEditingAgent({ ...editingAgent, nom: e.target.value })} />
            </div>
            <div>
              <label className="label">E-mail</label>
              <input className="input" value={editingAgent.email || ""} onChange={(e) => setEditingAgent({ ...editingAgent, email: e.target.value })} />
            </div>
            <div>
              <label className="label">Rôle</label>
              <div className="flex gap-2">
                <button className="btn btn-sm flex-1" style={{ background: editingAgent.role === "agent" ? "var(--teal)" : "var(--surface-alt)", color: editingAgent.role === "agent" ? "#fff" : "var(--ink)" }} onClick={() => setEditingAgent({ ...editingAgent, role: "agent" })}>Agent</button>
                <button className="btn btn-sm flex-1" style={{ background: editingAgent.role === "manager" ? "var(--copper)" : "var(--surface-alt)", color: editingAgent.role === "manager" ? "#fff" : "var(--ink)" }} onClick={() => setEditingAgent({ ...editingAgent, role: "manager" })}>Responsable</button>
              </div>
              <div className="text-[11px] mt-1.5" style={{ color: "var(--ink-soft)" }}>Un responsable voit les données de tous les agents de l'agence.</div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
