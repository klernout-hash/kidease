/**
 * HR-01 starter handbook: a plain EN + fr-CA draft that KidEase offers as the
 * national handbook template. The owner (or a manager with the handbook grant)
 * can edit, add or delete every section once it is copied into a draft.
 *
 * Built from public sources, listed per section in
 * specs-12f/HR-01-starter-sources.md. Rules that differ by province or
 * territory are never stated as fact. Each one is a "Verify for your province"
 * line that says where to check. No statute names, ratios or numbers here.
 *
 * Pure data and helpers. No server or database imports.
 */

import {
  HANDBOOK_WORDING_KEYS,
  renderHandbookTemplate,
  withHandbookFooter,
  type HandbookLanguage,
  type HandbookSection,
  type HandbookTemplate,
  type HandbookWordingKey,
  type RenderedHandbookTemplate,
  type WordingStatus,
} from "./staff-handbook.ts";

/** Marker on every line that depends on the province or territory. */
export const HANDBOOK_VERIFY_EN = "Verify for your province";
export const HANDBOOK_VERIFY_FR = "À vérifier pour votre province";

/** A starter section. `verifyForProvince` is true when it holds a province-specific line. */
export type HandbookStarterSection = HandbookSection & { verifyForProvince: boolean };

export const HANDBOOK_STARTER_VERSION = 1;

const verifyEn = (what: string, where: string) =>
  `${HANDBOOK_VERIFY_EN}: ${what} Where to check: ${where}`;
const verifyFr = (what: string, where: string) =>
  `${HANDBOOK_VERIFY_FR} : ${what} Où vérifier : ${where}`;

const LICENSING_EN =
  "your provincial or territorial child care licensing office, or your licensing manual.";
const LICENSING_FR =
  "le bureau des permis de services de garde de votre province ou territoire, ou votre guide de permis.";

export const HANDBOOK_STARTER_SECTIONS: readonly HandbookStarterSection[] = [
  {
    key: "welcome",
    verifyForProvince: false,
    title_en: "Welcome and our mission",
    title_fr: "Bienvenue et notre mission",
    body_en: [
      "Welcome to {{centre_name}}. We are glad you are on our team.",
      "Our mission: give every child a safe, warm and caring place to play and learn, and give every family a team they can trust.",
      "This handbook explains how we work. Read it, ask questions, and keep it handy. If something here is unclear, talk to your manager.",
    ].join("\n"),
    body_fr: [
      "Bienvenue chez {{centre_name}}. Nous sommes contents de vous compter dans l’équipe.",
      "Notre mission : offrir à chaque enfant un milieu sûr, chaleureux et bienveillant pour jouer et apprendre, et offrir à chaque famille une équipe de confiance.",
      "Ce guide explique notre façon de travailler. Lisez-le, posez vos questions et gardez-le à portée de main. Si quelque chose n’est pas clair, parlez-en à votre gestionnaire.",
    ].join("\n"),
  },
  {
    key: "hours",
    verifyForProvince: false,
    title_en: "Hours and attendance",
    title_fr: "Heures et présence",
    body_en: [
      "Our opening hours and your shifts are set by your manager.",
      "Arrive on time and ready to work. Sign in and out every shift.",
      "If you are sick or late, tell your manager as early as you can, before your shift starts, so children are never left without enough staff.",
      "Ask for time off in writing, as early as you can.",
    ].join("\n"),
    body_fr: [
      "Nos heures d’ouverture et vos quarts de travail sont fixés par votre gestionnaire.",
      "Arrivez à l’heure et prêt à travailler. Signez à l’arrivée et au départ à chaque quart.",
      "Si vous êtes malade ou en retard, avisez votre gestionnaire le plus tôt possible, avant le début du quart, pour que les enfants ne manquent jamais de personnel.",
      "Demandez vos congés par écrit, le plus tôt possible.",
    ].join("\n"),
  },
  {
    key: "conduct",
    verifyForProvince: false,
    title_en: "Code of conduct (summary)",
    title_fr: "Code de conduite (résumé)",
    body_en: [
      "Treat every child, family and co-worker with respect, kindness and fairness.",
      "Children’s safety always comes first.",
      "Never be alone with a child out of sight of others unless your manager has approved it.",
      "No smoking, vaping, alcohol or drugs at work or around children.",
      "Keep your phone put away while you care for children, unless it is part of your job.",
      "Dress for active play, safely and comfortably.",
      "Your manager can share the full code of conduct.",
    ].join("\n"),
    body_fr: [
      "Traitez chaque enfant, chaque famille et chaque collègue avec respect, gentillesse et équité.",
      "La sécurité des enfants passe toujours en premier.",
      "Ne restez jamais seul avec un enfant hors de la vue des autres sans l’accord de votre gestionnaire.",
      "Pas de tabac, de vapotage, d’alcool ni de drogue au travail ou près des enfants.",
      "Rangez votre cellulaire quand vous vous occupez des enfants, sauf si votre travail l’exige.",
      "Habillez-vous pour bouger et jouer, de façon sécuritaire et confortable.",
      "Votre gestionnaire peut vous remettre le code de conduite complet.",
    ].join("\n"),
  },
  {
    key: "supervision",
    verifyForProvince: true,
    title_en: "Child supervision and ratios",
    title_fr: "Supervision des enfants et ratios",
    body_en: [
      "Every child must be supervised at all times: indoors, outdoors, at naps, on outings and during pick-up and drop-off.",
      "Count children often, and always when you move from one place to another.",
      "Only release a child to an adult the family has authorized in writing. If you are not sure, ask your manager first.",
      "We follow {{licensing_rule}} for staff-to-child ratios and group sizes.",
      verifyEn(
        "the staff-to-child ratios, group sizes and supervision rules for each age group.",
        LICENSING_EN,
      ),
    ].join("\n"),
    body_fr: [
      "Chaque enfant doit être surveillé en tout temps : à l’intérieur, à l’extérieur, à la sieste, en sortie, à l’arrivée et au départ.",
      "Comptez les enfants souvent, et toujours quand le groupe change d’endroit.",
      "Ne laissez partir un enfant qu’avec un adulte que la famille a autorisé par écrit. En cas de doute, demandez d’abord à votre gestionnaire.",
      "Nous suivons {{licensing_rule}} pour les ratios personnel-enfants et la taille des groupes.",
      verifyFr(
        "les ratios personnel-enfants, la taille des groupes et les règles de supervision pour chaque groupe d’âge.",
        LICENSING_FR,
      ),
    ].join("\n"),
  },
  {
    key: "safe-sleep",
    verifyForProvince: true,
    title_en: "Safe sleep",
    title_fr: "Sommeil sécuritaire",
    body_en: [
      "Babies sleep on their backs for every sleep, in a crib, cradle or bassinet, with no soft or loose bedding, pillows or toys.",
      "Check sleeping children often. Never leave sleeping children unwatched.",
      "Health Canada’s safe sleep advice is a good guide for families and staff.",
      verifyEn(
        "the rules for sleep and rest, sleep checks, cribs and mats, and any written records.",
        `${LICENSING_EN.slice(0, -1)} Health Canada’s “Safe Sleep” page (canada.ca) for general advice.`,
      ),
    ].join("\n"),
    body_fr: [
      "Les bébés dorment sur le dos à chaque sommeil, dans une couchette, un berceau ou un moïse, sans literie molle ou lâche, sans oreiller ni jouet.",
      "Vérifiez souvent les enfants qui dorment. Ne les laissez jamais sans surveillance.",
      "Les conseils de Santé Canada sur le sommeil sécuritaire sont un bon guide pour les familles et le personnel.",
      verifyFr(
        "les règles sur le sommeil et le repos, les vérifications pendant la sieste, les couchettes et les matelas, et les registres à tenir.",
        `${LICENSING_FR.slice(0, -1)} La page « Sommeil sécuritaire » de Santé Canada (canada.ca) pour les conseils généraux.`,
      ),
    ].join("\n"),
  },
  {
    key: "behaviour",
    verifyForProvince: true,
    title_en: "Guiding children’s behaviour",
    title_fr: "Guider le comportement des enfants",
    body_en: [
      "We guide behaviour with patience, clear limits, praise and redirection.",
      "Never hit, shake, spank or physically punish a child.",
      "Never yell at, shame, threaten, frighten or isolate a child. Never withhold food, drink, sleep, rest or the toilet as a punishment.",
      "If a child’s behaviour worries you, talk to your manager and follow the child’s plan.",
      verifyEn(
        "the full list of practices that are not allowed, and the rules for written behaviour guidance policies.",
        LICENSING_EN,
      ),
    ].join("\n"),
    body_fr: [
      "Nous guidons le comportement avec patience, des limites claires, des encouragements et la redirection.",
      "Ne frappez, ne secouez, ne donnez jamais la fessée et ne punissez jamais physiquement un enfant.",
      "Ne criez jamais après un enfant, ne l’humiliez pas, ne le menacez pas, ne lui faites pas peur et ne l’isolez pas. Ne privez jamais un enfant de nourriture, d’eau, de sommeil, de repos ou de toilette pour le punir.",
      "Si le comportement d’un enfant vous inquiète, parlez-en à votre gestionnaire et suivez le plan prévu pour l’enfant.",
      verifyFr(
        "la liste complète des pratiques interdites et les règles sur la politique écrite d’intervention.",
        LICENSING_FR,
      ),
    ].join("\n"),
  },
  {
    key: "duty-to-report",
    verifyForProvince: true,
    title_en: "Duty to report suspected child abuse",
    title_fr: "Obligation de signaler un mauvais traitement",
    body_en: [
      "Every province and territory requires people to report when they believe a child is being abused or neglected.",
      "If you suspect abuse or neglect, report it yourself to child protection services right away. You do not need proof. Telling your manager does not replace your own report.",
      "If a child is in danger now, call 911.",
      "Tell your manager after you report, unless the concern involves them.",
      verifyEn(
        "who must report, the age limit, the agency to call and its phone number.",
        "your provincial or territorial child protection (child welfare) services.",
      ),
    ].join("\n"),
    body_fr: [
      "Chaque province et territoire oblige à signaler quand on croit qu’un enfant est maltraité ou négligé.",
      "Si vous soupçonnez un mauvais traitement ou de la négligence, faites vous-même un signalement aux services de protection de l’enfance sans attendre. Vous n’avez pas besoin de preuve. En parler à votre gestionnaire ne remplace pas votre signalement.",
      "Si un enfant est en danger immédiat, composez le 911.",
      "Informez votre gestionnaire après le signalement, sauf si la situation le concerne.",
      verifyFr(
        "qui doit signaler, l’âge visé, l’organisme à joindre et son numéro de téléphone.",
        "les services de protection de l’enfance (DPJ au Québec) de votre province ou territoire.",
      ),
    ].join("\n"),
  },
  {
    key: "health-safety",
    verifyForProvince: true,
    title_en: "Health and safety at work",
    title_fr: "Santé et sécurité au travail",
    body_en: [
      "Everyone helps keep our centre safe.",
      "You have the right to know about hazards, to take part in health and safety, and to refuse work you believe is unsafe.",
      "Report any hazard, injury or near miss to your manager the same day.",
      "Wash your hands often. Clean and sanitize toys and surfaces as scheduled.",
      verifyEn(
        "your workplace health and safety law, committee or representative rules, and how to report injuries.",
        "your provincial or territorial workplace health and safety office, or CCOHS (ccohs.ca).",
      ),
    ].join("\n"),
    body_fr: [
      "Tout le monde contribue à la sécurité du milieu de garde.",
      "Vous avez le droit de connaître les dangers, de participer à la santé et à la sécurité, et de refuser un travail que vous croyez dangereux.",
      "Signalez tout danger, toute blessure ou tout incident évité de justesse à votre gestionnaire le jour même.",
      "Lavez-vous les mains souvent. Nettoyez et désinfectez les jouets et les surfaces selon l’horaire prévu.",
      verifyFr(
        "votre loi sur la santé et la sécurité au travail, les règles sur le comité ou le représentant, et comment déclarer une blessure.",
        "l’organisme de santé et sécurité du travail de votre province ou territoire (la CNESST au Québec), ou le CCHST (cchst.ca).",
      ),
    ].join("\n"),
  },
  {
    key: "illness-medication",
    verifyForProvince: true,
    title_en: "Illness, allergies and medication",
    title_fr: "Maladies, allergies et médicaments",
    body_en: [
      "Tell your manager if a child seems sick. Follow our illness policy for when a child must go home.",
      "Know every child’s allergies and care plans in your group. Keep emergency medication close by.",
      "Only give medication with written permission from the parent, exactly as labelled, and write it down every time.",
      "Stay home if you are sick, and follow public health advice.",
      verifyEn(
        "the rules for giving and storing medication, allergy and anaphylaxis plans, and when to tell public health.",
        `${LICENSING_EN.slice(0, -1)} Your local public health office.`,
      ),
    ].join("\n"),
    body_fr: [
      "Avisez votre gestionnaire si un enfant semble malade. Suivez notre politique sur les maladies pour savoir quand un enfant doit retourner à la maison.",
      "Connaissez les allergies et les plans de soins de chaque enfant de votre groupe. Gardez les médicaments d’urgence à portée de main.",
      "Ne donnez un médicament qu’avec l’autorisation écrite du parent, exactement selon l’étiquette, et notez-le chaque fois.",
      "Restez à la maison si vous êtes malade et suivez les conseils de la santé publique.",
      verifyFr(
        "les règles pour donner et ranger les médicaments, les plans d’allergie et d’anaphylaxie, et quand aviser la santé publique.",
        `${LICENSING_FR.slice(0, -1)} Votre bureau local de santé publique.`,
      ),
    ].join("\n"),
  },
  {
    key: "emergency",
    verifyForProvince: true,
    title_en: "Emergencies and evacuation",
    title_fr: "Urgences et évacuation",
    body_en: [
      "Learn our emergency plan, exits and meeting place in your first week.",
      "In an emergency: keep children calm, take your attendance list, count children, and follow your manager’s directions.",
      "Take part in every fire and emergency drill.",
      "Know where the first aid kits and fire extinguishers are.",
      verifyEn(
        "how often fire and emergency drills must happen, and what records to keep.",
        `${LICENSING_EN.slice(0, -1)} Your local fire department.`,
      ),
    ].join("\n"),
    body_fr: [
      "Apprenez notre plan d’urgence, les sorties et le point de rassemblement dès votre première semaine.",
      "En cas d’urgence : gardez les enfants calmes, prenez la liste des présences, comptez les enfants et suivez les consignes de votre gestionnaire.",
      "Participez à chaque exercice d’incendie et d’évacuation.",
      "Sachez où se trouvent les trousses de premiers soins et les extincteurs.",
      verifyFr(
        "la fréquence des exercices d’incendie et d’évacuation, et les registres à tenir.",
        `${LICENSING_FR.slice(0, -1)} Votre service d’incendie local.`,
      ),
    ].join("\n"),
  },
  {
    key: "privacy",
    verifyForProvince: true,
    title_en: "Privacy and confidentiality",
    title_fr: "Vie privée et confidentialité",
    body_en: [
      "What you learn about children, families and co-workers stays private, during and after your job.",
      "Only share information with people who need it to care for the child, or when the law requires it (for example, a child protection report).",
      "Keep files and screens locked. Do not take records home.",
      verifyEn(
        "which privacy law applies to our centre.",
        "the Office of the Privacy Commissioner of Canada (priv.gc.ca) and your provincial privacy commissioner.",
      ),
    ].join("\n"),
    body_fr: [
      "Ce que vous apprenez sur les enfants, les familles et vos collègues reste confidentiel, pendant et après votre emploi.",
      "Ne partagez l’information qu’avec les personnes qui en ont besoin pour prendre soin de l’enfant, ou quand la loi l’exige (par exemple, un signalement en protection de l’enfance).",
      "Gardez les dossiers et les écrans verrouillés. N’apportez pas de dossiers à la maison.",
      verifyFr(
        "quelle loi sur la protection des renseignements personnels s’applique à notre milieu de garde.",
        "le Commissariat à la protection de la vie privée du Canada (priv.gc.ca) et le commissaire à la vie privée de votre province (la Commission d’accès à l’information au Québec).",
      ),
    ].join("\n"),
  },
  {
    key: "social-media",
    verifyForProvince: false,
    title_en: "Social media and photos",
    title_fr: "Médias sociaux et photos",
    body_en: [
      "Never post photos, videos, names or stories about children or families on your own accounts.",
      "Only take photos of children on centre devices, and only of children whose parents gave written consent.",
      "Do not talk about the centre, children or families online. Send questions from parents or media to your manager.",
    ].join("\n"),
    body_fr: [
      "Ne publiez jamais de photos, de vidéos, de noms ou d’histoires sur les enfants ou les familles dans vos comptes personnels.",
      "Prenez des photos des enfants seulement avec les appareils du milieu de garde, et seulement des enfants dont les parents ont donné leur consentement écrit.",
      "Ne parlez pas du milieu de garde, des enfants ou des familles en ligne. Transmettez les questions des parents ou des médias à votre gestionnaire.",
    ].join("\n"),
  },
  {
    key: "checks-training",
    verifyForProvince: true,
    title_en: "Background checks, first aid and training",
    title_fr: "Vérification des antécédents, premiers soins et formation",
    body_en: [
      "Before you start, we need your background check, including a vulnerable sector check where it applies.",
      "Keep your first aid and CPR training, and any early childhood educator registration, up to date. Give your manager a copy each time you renew.",
      "Tell your manager right away about any new charge or conviction.",
      verifyEn(
        "which checks are needed and how often, first aid and CPR rules, and staff training or registration levels.",
        `${LICENSING_EN.slice(0, -1)} Your local police service for checks.`,
      ),
    ].join("\n"),
    body_fr: [
      "Avant votre premier jour, nous avons besoin de votre vérification des antécédents, y compris la vérification pour travailler auprès de personnes vulnérables quand elle s’applique.",
      "Gardez à jour votre formation en premiers soins et en RCR, et votre reconnaissance comme éducatrice ou éducateur à l’enfance, s’il y a lieu. Remettez-en une copie à votre gestionnaire à chaque renouvellement.",
      "Avisez votre gestionnaire sans délai de toute nouvelle accusation ou condamnation.",
      verifyFr(
        "les vérifications exigées et leur fréquence, les règles de premiers soins et de RCR, et les niveaux de formation ou de reconnaissance du personnel.",
        `${LICENSING_FR.slice(0, -1)} Votre service de police local pour les vérifications.`,
      ),
    ].join("\n"),
  },
  {
    key: "pay-time-off",
    verifyForProvince: true,
    title_en: "Pay and time off",
    title_fr: "Paie et congés",
    body_en: [
      "Your pay, pay days, breaks, overtime, vacation, holidays and leaves follow {{employment_law}} and your offer letter.",
      "Check every pay slip. Tell your manager about any mistake.",
      verifyEn(
        "minimum wage, overtime, breaks, vacation, public holidays and job-protected leaves.",
        "the employment standards office for your province or territory (Canada.ca lists them all).",
      ),
    ].join("\n"),
    body_fr: [
      "Votre salaire, les jours de paie, les pauses, les heures supplémentaires, les vacances, les jours fériés et les congés suivent {{employment_law}} et votre lettre d’embauche.",
      "Vérifiez chaque talon de paie. Avisez votre gestionnaire de toute erreur.",
      verifyFr(
        "le salaire minimum, les heures supplémentaires, les pauses, les vacances, les jours fériés et les congés protégés.",
        "l’organisme des normes du travail de votre province ou territoire (la CNESST au Québec; Canada.ca les énumère tous).",
      ),
    ].join("\n"),
  },
  {
    key: "harassment",
    verifyForProvince: true,
    title_en: "Workplace harassment and violence",
    title_fr: "Harcèlement et violence au travail",
    body_en: [
      "Everyone has the right to a workplace free from harassment and violence.",
      "Harassment and violence include any action, comment or conduct that offends, humiliates, threatens or harms someone.",
      "Report it to your manager, or to the owner if it involves your manager. We will look into it promptly and keep it as confidential as we can.",
      "No one will be punished for reporting in good faith.",
      verifyEn(
        "the required written policy, training and investigation steps.",
        "your provincial or territorial workplace health and safety office, or CCOHS (ccohs.ca).",
      ),
    ].join("\n"),
    body_fr: [
      "Tout le monde a droit à un milieu de travail exempt de harcèlement et de violence.",
      "Le harcèlement et la violence comprennent toute action, toute parole ou tout comportement qui offense, humilie, menace ou blesse une personne.",
      "Signalez-le à votre gestionnaire, ou au propriétaire si la situation concerne votre gestionnaire. Nous ferons enquête rapidement, de la façon la plus confidentielle possible.",
      "Personne ne sera puni pour un signalement fait de bonne foi.",
      verifyFr(
        "la politique écrite, la formation et les étapes d’enquête exigées.",
        "l’organisme de santé et sécurité du travail de votre province ou territoire (la CNESST au Québec), ou le CCHST (cchst.ca).",
      ),
    ].join("\n"),
  },
  {
    key: "complaints",
    verifyForProvince: false,
    title_en: "Concerns and complaints",
    title_fr: "Préoccupations et plaintes",
    body_en: [
      "If you have a concern, talk to your manager first. If that does not help, talk to the owner.",
      "If a parent complains to you, stay calm, listen, and pass it to your manager the same day.",
      "We write down every complaint and how we handled it.",
    ].join("\n"),
    body_fr: [
      "Si vous avez une préoccupation, parlez-en d’abord à votre gestionnaire. Si cela ne règle rien, parlez-en au propriétaire.",
      "Si un parent vous fait une plainte, restez calme, écoutez et transmettez-la à votre gestionnaire le jour même.",
      "Nous notons chaque plainte et la façon dont nous l’avons traitée.",
    ].join("\n"),
  },
  {
    key: "acknowledgement",
    verifyForProvince: false,
    title_en: "Acknowledgement",
    title_fr: "Accusé de lecture",
    body_en: [
      "I have read this handbook. I understand it, and I will follow it.",
      "I know I can ask my manager about anything I do not understand.",
      "I know this handbook can change, and that I will be asked to read the new version.",
    ].join("\n"),
    body_fr: [
      "J’ai lu ce guide. Je le comprends et je vais le respecter.",
      "Je sais que je peux poser des questions à mon gestionnaire sur tout ce que je ne comprends pas.",
      "Je sais que ce guide peut changer et qu’on me demandera de lire la nouvelle version.",
    ].join("\n"),
  },
];

/** Keys of sections that hold a province-specific line. */
export const HANDBOOK_STARTER_VERIFY_KEYS: readonly string[] = HANDBOOK_STARTER_SECTIONS.filter(
  (row) => row.verifyForProvince,
).map((row) => row.key);

/** Plain stored sections (no `verifyForProvince`), as `handbook_versions.sections` expects. */
export function handbookStarterSections(): HandbookSection[] {
  return HANDBOOK_STARTER_SECTIONS.map(({ key, title_en, title_fr, body_en, body_fr }) => ({
    key,
    title_en,
    title_fr,
    body_en,
    body_fr,
  }));
}

/**
 * The starter as the national template row. No wording values are set, so
 * every {{employment_law}} / {{licensing_rule}} renders the generic province
 * phrase and is reported as a placeholder until Admin confirms it.
 */
export function handbookStarterTemplate(): HandbookTemplate {
  return {
    kind: "handbook",
    province: null,
    sections: withHandbookFooter(handbookStarterSections()),
    version: HANDBOOK_STARTER_VERSION,
  };
}

/** Table of contents in one language, in section order. */
export function handbookStarterToc(language: HandbookLanguage): string[] {
  return HANDBOOK_STARTER_SECTIONS.map((row) => (language === "fr" ? row.title_fr : row.title_en));
}

export type HandbookStarterDraft = RenderedHandbookTemplate & {
  /** Section keys the owner should check against their province's rules. */
  verifyKeys: string[];
  /** Status of each Admin-editable wording value used in the text. */
  wordingStatus: Record<HandbookWordingKey, WordingStatus>;
};

/** Fill the starter for one centre. Everything in the result is editable by the owner. */
export function renderHandbookStarter(input: {
  province: string | null | undefined;
  centreName: string;
  national?: HandbookTemplate | null;
}): HandbookStarterDraft {
  const template = input.national ?? handbookStarterTemplate();
  const rendered = renderHandbookTemplate({
    template,
    national: input.national ?? null,
    province: input.province,
    centreName: input.centreName,
  });
  const wordingStatus = Object.fromEntries(
    HANDBOOK_WORDING_KEYS.map((key) => [
      key,
      rendered.placeholders.includes(key) ? "placeholder" : "confirmed",
    ]),
  ) as Record<HandbookWordingKey, WordingStatus>;
  return { ...rendered, verifyKeys: [...HANDBOOK_STARTER_VERIFY_KEYS], wordingStatus };
}
