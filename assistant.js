/* ===== Assistant IA du portfolio — propulsé par Claude Fable 5 =====
 *
 * Deux modes, détectés automatiquement :
 *
 * 1. Site déployé (https://...) → le widget appelle /api/chat, une
 *    fonction serverless qui garde la clé API côté serveur. Les
 *    visiteurs n'ont besoin de rien.
 *
 * 2. Test local (fichier ouvert en file://) → la clé est demandée à
 *    l'ouverture et stockée uniquement dans le localStorage de VOTRE
 *    navigateur. Elle n'apparaît jamais dans le code.
 */

const DIRECT_MODE = location.protocol === "file:";
const STORAGE_KEY = "portfolio_ai_key";
const MODEL = "claude-fable-5";

// Utilisé uniquement en mode test local ; en mode déployé, le prompt
// système vit côté serveur dans api/chat.js.
const SYSTEM_PROMPT = `Tu es l'assistant IA du portfolio d'Adéola LASSISSI. Tu réponds aux visiteurs (recruteurs, enseignants, curieux) avec chaleur, précision et concision — 2 à 5 phrases sauf si on te demande plus de détails. Réponds dans la langue du visiteur (français par défaut).

Voici tout ce que tu sais sur Adéola — ne réponds qu'à partir de ces informations, n'invente rien. Si tu ne sais pas, dis-le et invite à le contacter directement.

PROFIL
- Étudiant en 2e année du cycle ingénieur à JUNIA HEI (Lille), spécialité Conception Mécanique.
- Passionné par l'aéronautique, l'automobile et l'industrie.
- Recherche un CONTRAT D'ALTERNANCE pour valider ses 5 années de formation (contrat de professionnalisation ou apprentissage). Mobile sur toute la France.
- Basé à Lyon 7 (69) et Lille (59). Permis B en cours.

COMPÉTENCES
- CAO / Simulation : SolidWorks, SolidWorks Simulation, EFFICN+, FAO, rétro-conception.
- Fabrication : fabrication additive (FDM), UltiMaker Cura, scanner 3D.
- Données / Code : Python, MATLAB, Power BI, SQL (notions), Pack Office.
- Méthodes : calcul de structure, gestion de projet, cahier des charges, 5S.
- Soft skills : travail d'équipe, autonomie, rigueur, adaptabilité, curiosité.

PROJETS ACADÉMIQUES (JUNIA HEI, 2024-2025)
1. Étude et conception d'une prothèse tibiale : calcul et simulation des efforts mécaniques sur modèles existants (SolidWorks Simulation), conception innovante et prototype optimisé pour le confort patient.
2. Intégration d'un système intelligent sur machine CNC : sélection et intégration de capteurs pour la détection de l'origine machine, rédaction d'un cahier des charges fonctionnel et technique, création d'une plateforme de gestion des machines du FabLab CM de JUNIA.

FORMATION
- 2024-2027 : Ingénieur généraliste, spécialité Conception Mécanique — JUNIA HEI, Lille.
- 2022-2024 : Classe préparatoire MPSI — Lycée Marie Stella, Cotonou, Bénin (Mention Bien).
- 2022 : Baccalauréat scientifique série C — Lycée CCMRD, Porto-Novo, Bénin (Mention Assez-Bien).

EXPÉRIENCE
- Depuis décembre 2025 (toujours en cours) : Commis de plonge au restaurant gastronomique étoilé Arborescence, Croix (59) — démarré dans le cadre de la Valorisation de l'Engagement Sociétal (VES) de JUNIA, poursuivi depuis. Méthode HACCP, traçabilité sanitaire (PMS), conduite d'un lave-vaisselle industriel Winterhalter, manipulation de produits chimiques avec EPI, gestion des flux en flux tendu, entretien de porcelaine et verrerie de prestige, tri sélectif et compostage des biodéchets.
- Juillet-août 2023 : Assistant technique (administration réseau et informatique) à la Direction Générale des Impôts (DGI), Cotonou, Bénin — gestion du parc informatique, requêtes SQL, support utilisateurs, documentation technique.

LANGUES
- Français : courant (C1/C2) · Anglais : intermédiaire (B2) · Espagnol : débutant (A1) · Yoruba : langue maternelle.

DIVERS
- Attestation SST Sup (prévention santé et sécurité au travail).
- Membre actif du club sportif ALL Sport La Catho depuis février 2025 (vélo et course à pied).

CONTACT
- Email : m.adeola.lassissi@gmail.com · Téléphone : +33 7 51 07 46 21.
- Pour toute opportunité d'alternance, encourage le visiteur à utiliser le formulaire de contact du site ou l'email ci-dessus. Le CV est téléchargeable depuis la page d'accueil.`;

const SUGGESTIONS = [
  "Quel est son parcours ?",
  "Parle-moi de ses projets",
  "Que recherche-t-il ?",
  "Quelles sont ses compétences ?",
];

// ---------- État ----------
let AnthropicSDK = null; // chargé à la demande (mode local uniquement)
let client = null;
let history = []; // [{role, content}] — le contenu assistant garde les blocs complets
let busy = false;

// ---------- Construction du DOM ----------
const fab = document.createElement("button");
fab.className = "ai-fab";
fab.setAttribute("aria-label", "Ouvrir l'assistant IA");
fab.innerHTML = `<svg viewBox="0 0 24 24"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M18 15l.8 2.2L21 18l-2.2.8L18 21l-.8-2.2L15 18l2.2-.8z"/></svg>`;

const panel = document.createElement("div");
panel.className = "ai-panel";
panel.innerHTML = `
  <div class="ai-header">
    <div class="ai-avatar">✦</div>
    <div class="ai-header-info">
      <h3>Assistant d'Adéola</h3>
      <p><span class="ai-status-dot"></span> Propulsé par Claude Fable 5</p>
    </div>
    <div class="ai-header-actions">
      ${DIRECT_MODE ? '<button class="ai-icon-btn" id="ai-settings" title="Changer la clé API">⚙</button>' : ""}
      <button class="ai-icon-btn" id="ai-close" title="Fermer">✕</button>
    </div>
  </div>
  <div class="ai-body" id="ai-body"></div>
`;

document.body.appendChild(fab);
document.body.appendChild(panel);

// En mode déployé, on ne montre le bouton que si le backend /api/chat
// existe réellement (Vercel). Sur un hébergeur purement statique comme
// GitHub Pages, le widget reste invisible plutôt que d'afficher un
// assistant en panne.
if (!DIRECT_MODE) {
  fab.style.display = "none";
  fetch("/api/chat", { method: "GET" })
    .then((r) => {
      // 405 = la fonction existe (elle refuse juste le GET) ; 404 = absente.
      if (r.status !== 404) fab.style.display = "";
    })
    .catch(() => { /* backend injoignable : le bouton reste masqué */ });
}

const body = panel.querySelector("#ai-body");
body.style.cssText = "display:flex;flex-direction:column;flex:1;min-height:0;";

fab.addEventListener("click", () => {
  panel.classList.toggle("open");
  if (panel.classList.contains("open")) init();
});
panel.querySelector("#ai-close").addEventListener("click", () => panel.classList.remove("open"));
panel.querySelector("#ai-settings")?.addEventListener("click", () => {
  localStorage.removeItem(STORAGE_KEY);
  client = null;
  init();
});

// ---------- Écrans ----------
function init() {
  if (!DIRECT_MODE) {
    if (!body.querySelector("#ai-messages")) renderChat();
    return;
  }
  const key = localStorage.getItem(STORAGE_KEY);
  if (!key) {
    renderSetup();
  } else if (!client) {
    createClient(key).then(renderChat);
  }
}

async function createClient(key) {
  if (!AnthropicSDK) {
    const mod = await import("https://esm.run/@anthropic-ai/sdk");
    AnthropicSDK = mod.default;
  }
  client = new AnthropicSDK({
    apiKey: key,
    // Mode test local uniquement : la clé reste dans votre navigateur.
    dangerouslyAllowBrowser: true,
  });
}

function renderSetup() {
  body.innerHTML = `
    <div class="ai-setup">
      <h4>🔑 Connexion à Claude</h4>
      <p>Pour tester l'assistant en local, collez votre clé API Anthropic.
      Vous pouvez en créer une sur
      <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener">platform.claude.com</a>
      (compte + crédits requis).</p>
      <input type="password" id="ai-key-input" placeholder="sk-ant-..." autocomplete="off" />
      <button class="btn btn-primary" id="ai-key-save">Démarrer</button>
      <p class="ai-setup-warn">⚠ Mode test local : la clé est stockée uniquement dans ce navigateur.
      Sur le site déployé, elle vit côté serveur et ce panneau n'apparaît pas.</p>
    </div>
  `;
  const input = body.querySelector("#ai-key-input");
  const save = async () => {
    const key = input.value.trim();
    if (!key.startsWith("sk-ant-")) {
      input.style.borderColor = "#ef4444";
      input.placeholder = "La clé doit commencer par sk-ant-...";
      input.value = "";
      return;
    }
    localStorage.setItem(STORAGE_KEY, key);
    await createClient(key);
    renderChat();
  };
  body.querySelector("#ai-key-save").addEventListener("click", save);
  input.addEventListener("keydown", (e) => e.key === "Enter" && save());
  input.focus();
}

function renderChat() {
  body.innerHTML = `
    <div class="ai-messages" id="ai-messages"></div>
    <div class="ai-suggestions" id="ai-suggestions"></div>
    <div class="ai-input-row">
      <input type="text" id="ai-input" placeholder="Posez votre question..." autocomplete="off" maxlength="1000" />
      <button class="ai-send" id="ai-send" aria-label="Envoyer">
        <svg viewBox="0 0 24 24"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4z"/></svg>
      </button>
    </div>
    <p class="ai-footer">Assistant expérimental — vérifiez les informations importantes.</p>
  `;

  const sugBox = body.querySelector("#ai-suggestions");
  for (const s of SUGGESTIONS) {
    const chip = document.createElement("button");
    chip.className = "ai-chip";
    chip.textContent = s;
    chip.addEventListener("click", () => send(s));
    sugBox.appendChild(chip);
  }

  const input = body.querySelector("#ai-input");
  const sendBtn = body.querySelector("#ai-send");
  sendBtn.addEventListener("click", () => send(input.value));
  input.addEventListener("keydown", (e) => e.key === "Enter" && send(input.value));

  if (history.length === 0) {
    addMessage(
      "bot",
      "Bonjour 👋 Je suis l'assistant IA d'Adéola. Posez-moi vos questions sur son parcours, ses projets ou ce qu'il recherche !"
    );
  } else {
    for (const m of history) {
      const text = typeof m.content === "string" ? m.content : extractText(m.content);
      if (text) addMessage(m.role === "user" ? "user" : "bot", text);
    }
  }
  input.focus();
}

// ---------- Rendu des messages ----------
function messagesBox() {
  return body.querySelector("#ai-messages");
}

function addMessage(kind, text) {
  const el = document.createElement("div");
  el.className = `ai-msg ${kind}`;
  el.innerHTML = renderMarkdown(text);
  messagesBox().appendChild(el);
  scrollDown();
  return el;
}

function addThinking() {
  const el = document.createElement("div");
  el.className = "ai-thinking";
  el.innerHTML = `<div class="ai-dots"><span></span><span></span><span></span></div> Fable 5 réfléchit...`;
  messagesBox().appendChild(el);
  scrollDown();
  return el;
}

function scrollDown() {
  const box = messagesBox();
  if (box) box.scrollTop = box.scrollHeight;
}

// Mini-markdown : échappe le HTML puis gère gras, code et listes.
function renderMarkdown(text) {
  const esc = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  const lines = esc.split("\n");
  let html = "";
  let inList = false;
  for (const line of lines) {
    if (/^\s*[-•]\s+/.test(line)) {
      if (!inList) { html += "<ul>"; inList = true; }
      html += `<li>${inline(line.replace(/^\s*[-•]\s+/, ""))}</li>`;
    } else {
      if (inList) { html += "</ul>"; inList = false; }
      html += inline(line) + "<br>";
    }
  }
  if (inList) html += "</ul>";
  return html.replace(/(<br>)+$/, "");

  function inline(s) {
    return s
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/`(.+?)`/g, "<code>$1</code>");
  }
}

function extractText(content) {
  return content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("");
}

// ---------- Envoi ----------
async function send(text) {
  text = (text || "").trim();
  if (!text || busy) return;
  if (DIRECT_MODE && !client) return;
  busy = true;

  const input = body.querySelector("#ai-input");
  const sendBtn = body.querySelector("#ai-send");
  const sugBox = body.querySelector("#ai-suggestions");
  if (input) input.value = "";
  if (sendBtn) sendBtn.disabled = true;
  if (sugBox) sugBox.innerHTML = "";

  addMessage("user", text);
  history.push({ role: "user", content: text });

  const thinkingEl = addThinking();
  let botEl = null;
  let streamed = "";

  const onDelta = (delta) => {
    if (!botEl) {
      thinkingEl.remove();
      botEl = addMessage("bot", "");
    }
    streamed += delta;
    botEl.innerHTML = renderMarkdown(streamed) + '<span class="ai-cursor"></span>';
    scrollDown();
  };

  try {
    const final = DIRECT_MODE ? await askDirect(onDelta) : await askBackend(onDelta);
    thinkingEl.remove();

    if (final.stop_reason === "refusal") {
      if (botEl) botEl.remove();
      history.pop(); // on retire le tour utilisateur refusé
      addMessage("error", "La requête a été déclinée pour des raisons de sécurité. Reformulez votre question.");
    } else {
      const fullText = extractText(final.content);
      if (!botEl) botEl = addMessage("bot", "");
      botEl.innerHTML = renderMarkdown(fullText || streamed);
      // On conserve les blocs complets (thinking inclus) : Fable 5 exige
      // de renvoyer ses blocs de réflexion inchangés au tour suivant.
      history.push({ role: "assistant", content: final.content });
    }
  } catch (err) {
    thinkingEl.remove();
    if (botEl) botEl.remove();
    history.pop();
    addMessage("error", friendlyError(err));
  } finally {
    busy = false;
    if (sendBtn) sendBtn.disabled = false;
    if (input) input.focus();
    scrollDown();
  }
}

// Mode test local : appel direct de l'API avec le SDK navigateur.
async function askDirect(onDelta) {
  const stream = client.beta.messages.stream({
    model: MODEL,
    max_tokens: 4096, // réponses de chat courtes — limite le coût
    // Fable 5 : le paramètre `thinking` doit être omis (toujours actif).
    // Repli automatique sur Opus 4.8 si les classifieurs de sécurité
    // déclinent la requête (recommandé par Anthropic sur Fable 5).
    betas: ["server-side-fallback-2026-06-01"],
    fallbacks: [{ model: "claude-opus-4-8" }],
    system: SYSTEM_PROMPT,
    messages: history,
  });
  stream.on("text", onDelta);
  return stream.finalMessage();
}

// Mode déployé : appel du backend /api/chat (réponse NDJSON en streaming).
async function askBackend(onDelta) {
  const resp = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: history }),
  });

  if (!resp.ok) {
    let message = "Le service est momentanément indisponible. Réessayez.";
    try {
      const data = await resp.json();
      if (data.error) message = data.error;
    } catch { /* réponse non-JSON */ }
    throw new Error(message);
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let final = null;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop(); // dernière ligne possiblement incomplète
    for (const line of lines) {
      if (!line.trim()) continue;
      const event = JSON.parse(line);
      if (event.type === "text") onDelta(event.text);
      else if (event.type === "final") final = event;
      else if (event.type === "error") throw new Error(event.message);
    }
  }

  if (!final) throw new Error("Réponse incomplète du serveur. Réessayez.");
  return final;
}

function friendlyError(err) {
  if (DIRECT_MODE && AnthropicSDK) {
    if (err instanceof AnthropicSDK.AuthenticationError) {
      localStorage.removeItem(STORAGE_KEY);
      client = null;
      return "Clé API invalide ou révoquée. Cliquez sur ⚙ pour en saisir une nouvelle.";
    }
    if (err instanceof AnthropicSDK.RateLimitError) {
      return "Trop de requêtes — patientez quelques secondes puis réessayez.";
    }
    if (err instanceof AnthropicSDK.BadRequestError) {
      return "Requête refusée par l'API : " + (err.message || "vérifiez votre compte (crédits, rétention des données).");
    }
    if (err instanceof AnthropicSDK.APIConnectionError) {
      return "Impossible de joindre l'API Anthropic. Vérifiez votre connexion internet.";
    }
  }
  console.error(err);
  return err?.message || "Une erreur inattendue s'est produite. Réessayez.";
}
