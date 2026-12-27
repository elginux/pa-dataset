// Règles de fraîcheur du dataset PA DGFiP, en un seul endroit.
//
// Trois lecteurs : le build Next.js des sites (assertPaDatasetFresh dans
// index.ts), le validateur (scripts/validate.mjs) et l'alerte de la synthèse
// quotidienne (scripts/alerte-fraicheur.mjs). JavaScript sans dépendance :
// Node le lit seul, le bundler Next.js aussi. Types : fraicheur.d.mts.
//
// Sortie de secours : PA_DATASET_STALE_OK_UNTIL=AAAA-MM-JJ laisse passer un
// build malgré des données trop anciennes, jusqu'à cette date incluse et 7 jours
// au plus après aujourd'hui. Une date passée, trop lointaine ou mal écrite
// bloque le build comme avant, avec la raison. Voir packages/pa-dataset/data/README.md.

/** Âge maximum des données avant blocage des builds (cadence mensuelle + 5 jours). */
export const PA_MAX_AGE_DAYS = 35;
/** Âge à partir duquel la synthèse quotidienne affiche une alerte. */
export const PA_ALERT_AGE_DAYS = 25;
/** Durée maximum de la sortie de secours, comptée depuis aujourd'hui. */
export const PA_STALE_EXIT_MAX_DAYS = 7;
/** Nom de la variable d'environnement de la sortie de secours. */
export const PA_STALE_EXIT_ENV = "PA_DATASET_STALE_OK_UNTIL";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Valeur de la sortie de secours lue dans l'environnement (absente hors Node). */
export function readStaleExitEnv() {
  return globalThis.process?.env?.[PA_STALE_EXIT_ENV];
}

/** Date stricte AAAA-MM-JJ (minuit UTC), ou null si la date n'existe pas. */
export function parseIsoDay(raw) {
  if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}$/u.test(raw)) return null;
  const date = new Date(`${raw}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return null;
  // Refuse les dates qui « débordent » (2027-02-30 devient 2027-03-02).
  return date.toISOString().slice(0, 10) === raw ? date : null;
}

function startOfUtcDay(now) {
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}

/** Jours entiers écoulés depuis la date des données. */
export function ageInDays(lastCheckIso, now = new Date()) {
  const lastCheck = new Date(lastCheckIso);
  return Math.floor((now.getTime() - lastCheck.getTime()) / DAY_MS);
}

/** Date AAAA-MM-JJ décalée de n jours. */
export function addDaysIso(iso, days) {
  const date = new Date(`${iso.slice(0, 10)}T00:00:00.000Z`);
  return new Date(date.getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

/** Libellé français d'une date AAAA-MM-JJ : « 7 janvier 2027 ». */
export function frenchDateLabel(iso) {
  return new Date(`${iso.slice(0, 10)}T00:00:00.000Z`).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Lit la sortie de secours.
 * @returns {{status: "absent"} | {status: "invalid", reason: string} | {status: "valid", until: string, daysAhead: number}}
 */
export function evaluateStaleExit(raw, now = new Date()) {
  if (raw === undefined || raw === null || String(raw).trim() === "") {
    return { status: "absent" };
  }
  const value = String(raw).trim();
  const until = parseIsoDay(value);
  if (!until) {
    return {
      status: "invalid",
      reason: `${PA_STALE_EXIT_ENV}=${value} n'est pas une date AAAA-MM-JJ valide`,
    };
  }
  const daysAhead = Math.round((until.getTime() - startOfUtcDay(now)) / DAY_MS);
  if (daysAhead < 0) {
    return {
      status: "invalid",
      reason: `${PA_STALE_EXIT_ENV}=${value} est dépassée`,
    };
  }
  if (daysAhead > PA_STALE_EXIT_MAX_DAYS) {
    return {
      status: "invalid",
      reason: `${PA_STALE_EXIT_ENV}=${value} est à ${daysAhead} jours, ${PA_STALE_EXIT_MAX_DAYS} jours au plus`,
    };
  }
  return { status: "valid", until: value, daysAhead };
}

/**
 * Décide si un build peut publier le dataset.
 * @returns {{ok: boolean, ageDays: number, error?: string, warning?: string}}
 */
export function checkPaFreshness({
  lastCheckIso,
  now = new Date(),
  maxAgeDays = PA_MAX_AGE_DAYS,
  staleOkUntil,
}) {
  const ageDays = ageInDays(lastCheckIso, now);
  if (!Number.isFinite(ageDays)) {
    return { ok: false, ageDays, error: `Dataset PA invalide : last_dgfip_check ${lastCheckIso} illisible.` };
  }
  if (ageDays < 0) {
    return {
      ok: false,
      ageDays,
      error: `Dataset PA invalide : last_dgfip_check ${lastCheckIso} est dans le futur.`,
    };
  }
  if (ageDays <= maxAgeDays) return { ok: true, ageDays };

  const base = `Dataset PA trop ancien : ${ageDays} jours (maximum ${maxAgeDays}). Lancer /pa-dataset-refresh avant publication.`;
  const exit = evaluateStaleExit(staleOkUntil, now);
  if (exit.status === "valid") {
    const bar = "!".repeat(72);
    return {
      ok: true,
      ageDays,
      warning: [
        bar,
        `SORTIE DE SECOURS ACTIVE : ${PA_STALE_EXIT_ENV}=${exit.until} (jusqu'au ${frenchDateLabel(exit.until)} inclus).`,
        `Données PA vieilles de ${ageDays} jours (maximum ${maxAgeDays}) : le build passe quand même.`,
        `Les pages affichent « mise à jour en cours ». Mettre à jour le dataset, puis retirer la variable.`,
        bar,
      ].join("\n"),
    };
  }
  if (exit.status === "invalid") {
    return { ok: false, ageDays, error: `${base} Sortie de secours refusée : ${exit.reason}.` };
  }
  return {
    ok: false,
    ageDays,
    error: `${base} Urgence seulement : ${PA_STALE_EXIT_ENV}=AAAA-MM-JJ (${PA_STALE_EXIT_MAX_DAYS} jours au plus) laisse passer le build.`,
  };
}

function shorten(text, max = 140) {
  const flat = String(text).replace(/\s+/gu, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

/** Vrai si le dernier passage automatique n'a pas abouti. */
export function refreshRunFailed(state) {
  if (!state || typeof state !== "object") return true;
  if (state.statut === "erreur" || state.statut === "revue") return true;
  return state.statut === "applique" && state.publication !== "oui";
}

/**
 * Lignes de la synthèse quotidienne : une ligne si tout va bien, deux au plus
 * en cas d'alerte (données de plus de 25 jours ou dernier passage en échec).
 * @param state contenu de dernier.json, ou null s'il est absent ou illisible.
 */
export function paFreshnessReport({ lastCheckIso, now = new Date(), state }) {
  const ageDays = ageInDays(lastCheckIso, now);
  const dataLabel = frenchDateLabel(lastCheckIso);
  const failed = refreshRunFailed(state);
  if (ageDays <= PA_ALERT_AGE_DAYS && !failed) {
    return [`Dataset PA à jour : données du ${dataLabel} (${ageDays} jours), dernier passage réussi.`];
  }
  const lastBuildDay = addDaysIso(lastCheckIso, PA_MAX_AGE_DAYS);
  const daysLeft = Math.round(
    (parseIsoDay(lastBuildDay).getTime() - startOfUtcDay(now)) / DAY_MS,
  );
  const countdown =
    daysLeft >= 0
      ? `Dernier jour de build possible : ${frenchDateLabel(lastBuildDay)} (dans ${daysLeft} jours).`
      : `Builds bloqués depuis le ${frenchDateLabel(addDaysIso(lastBuildDay, 1))}.`;
  const lines = [`ALERTE dataset PA : données du ${dataLabel} (${ageDays} jours). ${countdown}`];
  if (failed) {
    if (!state || typeof state !== "object") {
      lines.push("Dernier passage automatique : état absent ou illisible.");
    } else {
      const what = state.statut === "revue" ? "arrêté pour revue humaine" : "en échec";
      const why = state.raison ? ` : ${shorten(state.raison)}` : "";
      lines.push(`Dernier passage automatique du ${state.jour ?? "?"} ${what}${why}.`);
    }
  }
  return lines;
}
