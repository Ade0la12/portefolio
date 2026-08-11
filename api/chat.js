/* Fonction serverless Vercel : proxy sécurisé vers l'API Anthropic.
 * La clé API vit dans la variable d'environnement ANTHROPIC_API_KEY
 * (configurée dans le dashboard Vercel) — elle n'est jamais exposée
 * au navigateur.
 *
 * Protocole de réponse : NDJSON (une ligne JSON par événement)
 *   {"type":"text","text":"..."}        → delta de texte à afficher
 *   {"type":"final","content":[...],"stop_reason":"..."} → message complet
 *   {"type":"error","message":"..."}    → erreur
 */

import Anthropic from "@anthropic-ai/sdk";

const MODEL = "claude-fable-5";

const SYSTEM_PROMPT = `Tu es l'assistant IA du portfolio d'Adéola LASSISSI. Tu réponds aux visiteurs (recruteurs, enseignants, curieux) avec chaleur, précision et concision — 2 à 5 phrases sauf si on te demande plus de détails. Réponds dans la langue du visiteur (français par défaut). Tu ne parles que d'Adéola et de son parcours ; si on te demande autre chose (rédiger du code, des devoirs, des textes sans rapport), décline poliment et ramène la conversation au portfolio.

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

// Garde-fous contre l'abus de l'endpoint public.
const MAX_TURNS = 40;
const MAX_BODY_CHARS = 120_000;
const MAX_USER_CHARS = 2_000;

function writeLine(res, obj) {
  res.write(JSON.stringify(obj) + "\n");
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Méthode non autorisée" });
    return;
  }

  // N'accepte que les requêtes venant du site lui-même.
  const origin = req.headers.origin;
  if (origin && new URL(origin).host !== req.headers.host) {
    res.status(403).json({ error: "Origine non autorisée" });
    return;
  }

  const { messages } = req.body ?? {};
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_TURNS) {
    res.status(400).json({ error: "Historique de messages invalide" });
    return;
  }
  if (JSON.stringify(messages).length > MAX_BODY_CHARS) {
    res.status(400).json({ error: "Conversation trop longue — rechargez la page" });
    return;
  }
  const last = messages[messages.length - 1];
  if (last.role !== "user" || typeof last.content !== "string" || last.content.length > MAX_USER_CHARS) {
    res.status(400).json({ error: "Message invalide" });
    return;
  }

  const client = new Anthropic(); // lit ANTHROPIC_API_KEY

  res.status(200);
  res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache");

  try {
    const stream = client.beta.messages.stream({
      model: MODEL,
      max_tokens: 4096, // réponses de chat courtes — limite le coût
      // Fable 5 : le paramètre `thinking` doit être omis (toujours actif).
      // Repli automatique sur Opus 4.8 si les classifieurs de sécurité
      // déclinent la requête (recommandé par Anthropic sur Fable 5).
      betas: ["server-side-fallback-2026-06-01"],
      fallbacks: [{ model: "claude-opus-4-8" }],
      system: [
        {
          type: "text",
          text: SYSTEM_PROMPT,
          cache_control: { type: "ephemeral" },
        },
      ],
      messages,
    });

    stream.on("text", (delta) => writeLine(res, { type: "text", text: delta }));

    const final = await stream.finalMessage();
    writeLine(res, {
      type: "final",
      content: final.content,
      stop_reason: final.stop_reason,
    });
  } catch (err) {
    console.error("Erreur API Anthropic:", err);
    const message =
      err instanceof Anthropic.RateLimitError
        ? "Trop de requêtes — patientez quelques secondes puis réessayez."
        : "Le service est momentanément indisponible. Réessayez.";
    writeLine(res, { type: "error", message });
  } finally {
    res.end();
  }
}
