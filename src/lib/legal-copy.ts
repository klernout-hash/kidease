import { PRIVACY_CONTACT_EMAIL, privacyOfficerLine } from "./company";
import { SUPPORT_INBOX_EMAIL } from "./support";
import { COOKIES_ADD_EN, COOKIES_ADD_FR, PRIVACY_ADD_EN, PRIVACY_ADD_FR, TERMS_ADD_EN, TERMS_ADD_FR } from "./legal-copy-v2";

export type LegalProcessor = {
  name: string;
  purpose: string;
  href?: string;
  hrefLabel?: string;
};

export type LegalPath = "/privacy" | "/terms" | "/cookies" | "/account" | "/delete-account" | "/unsubscribe" | "/help" | "/support";

export type LegalBlock =
  | { type: "p"; text: string }
  | { type: "ul"; items: string[] }
  | { type: "processors"; items: LegalProcessor[] }
  | { type: "table"; caption?: string; headers: string[]; rows: string[][] }
  | { type: "link"; to: LegalPath; label: string };

export type LegalSection = {
  id: string;
  title: string;
  blocks: LegalBlock[];
};

export type LegalDoc = {
  kicker: string;
  title: string;
  updated: string;
  intro: string[];
  sections: LegalSection[];
  storeLabel?: string;
  storeItems?: string[];
  officialHref?: string;
  officialLabel?: string;
  contactLead: string;
  /** Privacy questions use this mailbox. Other legal pages keep support. */
  contactEmail?: string;
  /** Operator line, address, and privacy officer on the privacy contact block. */
  showOperator?: boolean;
  disclaimer: string;
};

const UPDATED_EN = "Effective 29 October 2026 · KidEase · Canada";
const UPDATED_FR = "En vigueur le 29 octobre 2026 · KidEase · Canada";

const DISCLAIMER_EN =
  "This page explains how KidEase handles personal information and how the service works. It is not legal advice. Official PIPEDA text lives on the Privacy Commissioner of Canada website.";
const DISCLAIMER_FR =
  "Cette page décrit le traitement des renseignements personnels et le fonctionnement du service. Ce n’est pas un avis juridique. Le texte officiel de la LPRPDE est sur le site du Commissariat à la protection de la vie privée du Canada.";

export const PRIVACY_EN: LegalDoc = {
  kicker: "Privacy",
  title: "PIPEDA & child safety",
  updated: UPDATED_EN,
  intro: [
    "KidEase is a Canadian directory and enrolment tool for provincially or territorially licensed child care across Canada. Parents search nearby centres. Directors claim listings. We are not the care provider. Your care agreement is with the centre. We do not invent licences.",
    "We follow PIPEDA’s consent, limiting-collection, and safeguarding principles. We do not sell or rent personal information. Parents give an account email, consent choices, search needs, and, if they choose, a child profile. A centre sees that profile only after the parent enrols there or confirms a share. KidEase is a parent-and-director tool: not a children’s app.",
  ],
  sections: [
    {
      id: "collect",
      title: "What we collect",
      blocks: [
        {
          type: "ul",
          items: [
            "Account: email, password or sign-in provider, optional phone and profile photo, and role (parent or centre director). Sign in with Apple, Google, or Facebook sends the name and email that provider shares. Apple may use a private relay email. We do not require a name.",
            "Search needs: the area you choose, a child age range, a start date, and a budget.",
            "Child profile, only if you add one: the child’s name and birthdate, plus allergies, an epi-pen flag, medical notes, medications, a doctor’s name and phone, and emergency contacts. Immunization records are optional uploads. You can leave health fields blank. Health text is encrypted at rest when the server has a health key. PostHog, Sentry, and Help chat do not receive those fields. Guests never see them.",
            "Search location you choose: a GPS fix while you search, or a typed address, city, or postal code. We ask before using precise location.",
            "Requests and messages: inquire, book-a-tour, and request-a-spot fields, plus in-app chat with that centre.",
            "Calls: live audio on a KidEase voice call, and live audio and video on a video call. Twilio carries the call. KidEase does not record it. Your phone number stays hidden.",
            "Claim and enrol (directors): centre identity, licence photo, verification code, and the enrol form (name, email, centre, city, phone, message).",
            "Payments: amount, method, status, and a KidEase reference: only if a deposit is recorded in-app. We do not store full card numbers.",
            "Technical: session cookies, device/browser needed to run the site, and first-party search telemetry (a coarse geohash, not a street address).",
            "Phone alerts, only when they are on and you allow them on your phone: a device push token, so an alert reaches that phone. Phone alerts are off today. Turning off notifications in the phone’s settings stops them, and Delete account removes the token.",
          ],
        },
      ],
    },
    {
      id: "use",
      title: "How we use it",
      blocks: [
        {
          type: "ul",
          items: [
            "Show licensed centres near the place you chose and let you filter by distance.",
            "Send your inquiry, tour, or enrolment request to that centre and keep the conversation.",
            "Connect a voice call or video call between you and that centre. The camera and microphone are used only while that call is open.",
            "Let a claimed director manage spots, fees, photos, and family messages.",
            "Notify KidEase support at support@kidease.ca of new accounts, claims, and requests so we can run the service.",
            "Send transactional email (sign-in codes, password reset, claim codes, request notices).",
            "Record a deposit when in-app payment is used, and improve search quality.",
            "We do not use parent accounts for advertising or to train public machine-learning models. Analytics loads only after you choose Allow analytics.",
            "No centre can pay to rank higher. We do not sell parent or child details for ads.",
          ],
        },
      ],
    },
    {
      id: "processors",
      title: "Who processes data for us",
      blocks: [
        {
          type: "p",
          text: "KidEase is the organization responsible for personal information on kidease.ca. These companies process data only to run the named job. Some are in the United States. We give them only what that job needs.",
        },
        {
          type: "processors",
          items: [
            {
              name: "Google Maps, when a map is shown",
              purpose:
                "The map loads Google Maps in your browser. Google sees the IP address of that request and may set a cookie. We send the centre's saved map point, not a child's profile. We do not use Google Ads, and the page does not call Google's address search. If Google Maps does not load, OpenStreetMap tiles are the backup.",
              href: "https://policies.google.com/privacy",
              hrefLabel: "Google Privacy Policy",
            },
            {
              name: "OpenStreetMap (OpenStreetMap Foundation)",
              purpose:
                "We use OpenStreetMap data to turn an address or postal code into a search point. If Google Maps does not load, your browser loads OpenStreetMap tiles instead. The tile server sees your IP address. OpenStreetMap does not get your account or child profiles.",
              href: "https://osmfoundation.org/wiki/Privacy_Policy",
              hrefLabel: "OpenStreetMap Foundation Privacy Policy",
            },
            {
              name: "Google sign-in (OAuth), when you use it",
              purpose:
                "If you tap Continue with Google, Google shares the name and email on that Google account so we can create or open your KidEase session. We do not receive your Google password.",
              href: "https://policies.google.com/privacy",
              hrefLabel: "Google Privacy Policy",
            },
            {
              name: "Better Auth (software we host)",
              purpose:
                "Session and password sign-in run on KidEase’s own servers (Vercel + Neon). Better Auth is the library we use: not a separate company that holds a copy of your account.",
            },
            {
              name: "Apple or Facebook sign-in, only when those buttons are on",
              purpose:
                "If a Continue with Apple or Facebook button is shown and you use it, that provider shares the name and email they allow for sign-in. If the button is not shown, we are not using that provider.",
            },
            {
              name: "Resend",
              purpose:
                "Transactional email we send today: password reset, sign-in verification codes, claim codes, and service notices (new request, claim, support).",
              href: "https://resend.com/legal/privacy-policy",
              hrefLabel: "Resend Privacy Policy",
            },
            {
              name: "Titan Email",
              purpose: "Titan Email: hosts our support mailbox (support@kidease.ca).",
              href: "https://support.titan.email/hc/en-us/articles/360038535773-Titan-Privacy-Policy",
              hrefLabel: "Titan Privacy Policy",
            },
            {
              name: "HighLevel (GoHighLevel), our own contact list, when it is connected",
              purpose:
                "When you create an account, claim a listing, or send a contact, help, tour, or similar form, we copy your name, email, phone if you gave one, organization name, and a tag for that form into KidEase’s own contact list so our team can follow up. It does not get the message you wrote, child profiles, or health fields. KidEase does not send marketing from it, and a daycare never sees these contacts. Store review and test accounts are left out.",
              href: "https://www.gohighlevel.com/privacy-policy",
              hrefLabel: "HighLevel Privacy Policy",
            },
            {
              name: "Vercel",
              purpose: "Hosts the KidEase website and server functions (project kidease-git).",
              href: "https://vercel.com/legal/privacy-policy",
              hrefLabel: "Vercel Privacy Policy",
            },
            {
              name: "Neon",
              purpose: "Postgres database for accounts, listings, messages, child profiles, and payment records.",
              href: "https://neon.tech/privacy-policy",
              hrefLabel: "Neon Privacy Policy",
            },
            {
              name: "Cloudflare, when traffic is proxied through it",
              purpose:
                "DNS or edge protection in front of the site. If a request is not proxied, Cloudflare does not see it.",
              href: "https://www.cloudflare.com/privacypolicy/",
              hrefLabel: "Cloudflare Privacy Policy",
            },
            {
              name: "Stripe",
              purpose:
                "Card, Apple Pay, and Google Pay for bills a daycare sends you through KidEase (Stripe Connect pays the daycare), for a first-month deposit after a centre offers a spot, and for KidEase plan charges when plans are on. We send amount, currency (CAD), the parent’s email for the Stripe invoice or receipt, and a bill, booking, or plan reference: not full card numbers. Stripe processes the card. KidEase does not store the full card number.",
              href: "https://stripe.com/en-ca/privacy",
              hrefLabel: "Stripe Privacy Policy",
            },
            {
              name: "DocuSign, when centre paperwork is sent",
              purpose:
                "eSignature for the licensed centre agreement and enrolment paperwork packs. KidEase sends the provider’s name and email, the document or template, and the envelope status. The signed PDF is stored on that daycare’s KidEase profile for the operator and KidEase staff. Until DocuSign keys are set, centres can still sign the in-app document.",
              href: "https://www.docusign.com/privacy",
              hrefLabel: "DocuSign Privacy Policy",
            },
            {
              name: "PostHog, when product analytics is on",
              purpose:
                "Page views, in-app clicks, feature flags, and privacy-masked session replay so we can improve KidEase. We send a random visitor id or your account id: not your password, email, or child-profile fields. Session replay masks form inputs and on-screen text. PostHog is not an advertising or remarketing pixel.",
              href: "https://posthog.com/privacy",
              hrefLabel: "PostHog Privacy Policy",
            },
            {
              name: "Sentry, when error monitoring is on",
              purpose:
                "Crash and performance reports so we can fix production bugs. We send stack traces, a route tag, and the app version: not cookies, Authorization headers, emails, phone numbers, tokens, or child names. Sentry is not an advertising pixel. On the website and in the iPhone and Android app, crash reports from your device start only after you tap Allow analytics. Errors on KidEase’s own servers are reported without that choice, with the same details removed.",
              href: "https://sentry.io/privacy/",
              hrefLabel: "Sentry Privacy Policy",
            },
            {
              name: "Twilio, for voice and video calls",
              purpose:
                "Live audio on a voice call, and live audio plus video on a video call, between a parent and a daycare. Twilio receives that call media so the two people can hear and see each other. KidEase does not record the call. Phone numbers stay hidden. The Twilio scripts load only on the call page and the video page.",
              href: "https://www.twilio.com/en-us/legal/privacy",
              hrefLabel: "Twilio Privacy Policy",
            },
            {
              name: "Parent helper, when that guide is on",
              purpose:
                "Short answers drawn from KidEase guide pages (fees programs, tours, search). It does not receive child health fields, and it does not invent a spot, a fee, or a licence.",
              href: "/help",
              hrefLabel: "KidEase Help",
            },
          ],
        },
        {
          type: "p",
          text: "A centre you contact is not our processor. They receive what you send so they can reply, tour, or enrol. After that, they are responsible for how their staff handle it.",
        },
      ],
    },
    {
      id: "location",
      title: "Location",
      blocks: [
        {
          type: "p",
          text: "Location is for distance search only: licensed centres near the point you chose. We do not share your location with other parents.",
        },
        {
          type: "ul",
          items: [
            "GPS (precise location): we ask once. The prompt says we use precise location only while you search, and we never request background location. “Use precise location” allows a when-in-use fix. “Not now” leaves you on a typed city, address, or postal code.",
            "While Explore or Search is open and you have allowed when-in-use location, the map can update as you move. We do not request always-on or background location, and we do not track you after you leave the app.",
            "Typed address, city, or postal code: we look it up against OpenStreetMap data to get a map point. If you also allowed GPS, we may send a nearby coordinate so suggestions are local.",
            "The map loads Google Maps in your browser. Google sees that request's IP address and may set a cookie. We do not send your account or a child's profile. If Google Maps does not load, the map uses OpenStreetMap tiles. Typed addresses are looked up with OpenStreetMap data, not Google.",
            "What we keep: your last search point and a yes/no location choice in this browser (local storage). First-party telemetry may store a coarse geohash (about neighbourhood scale) to improve search: not a street address and not a continuous trail.",
            "Raw GPS used to draw the map stays in that browsing session.",
            "Turn it off in your phone or browser location settings, tap “Not now” / change location in the app, or clear this site’s data. That stops new GPS use. It does not delete a request you already sent to a centre.",
          ],
        },
      ],
    },
    {
      id: "cookies",
      title: "Cookies and local storage",
      blocks: [
        {
          type: "p",
          text: "We use cookies and similar storage to keep you signed in and remember search settings. We do not use advertising pixels or ad-tech trackers. On the website and in the iPhone and Android app, a banner asks you to choose Essential (required cookies only) or Allow analytics before we load PostHog. Crash reports from your browser or the app also wait for that Allow tap.",
        },
        { type: "link", to: "/cookies", label: "Read the Cookie Policy" },
      ],
    },
    {
      id: "sharing",
      title: "What a parent shares with a centre",
      blocks: [
        {
          type: "p",
          text: "Nothing goes to a centre until you contact that centre. We do not put your child on a public board or show them to other parents.",
        },
        {
          type: "ul",
          items: [
            `Inquire (💬 Contact): your name, email, and message, plus the listing name and link. That form goes to KidEase (${SUPPORT_INBOX_EMAIL}) so we can help; we may pass it to the centre.`,
            "Book a tour: parent name, the child’s name if you add one, a preferred date, and an optional note. This opens an in-app conversation with that centre.",
            "Request a spot: parent name, the child’s name and birthdate, start date, schedule, days, and an optional message. Sending the request is your consent for that centre to see the profile you attach.",
            "Explicit share: you pick the centres and check a box before we send allergies, epi-pen, medical notes, medications, doctor details, or emergency contacts. We do not send that profile to any other centre, to other parents, or to guests.",
            "Reviews are from verified parents. We do not publish a child’s name on a public review.",
            "Once a centre has the details, its staff are responsible for how they store and use them (their own privacy duties). Use KidEase messages for placement and care: not for marketing lists.",
          ],
        },
      ],
    },
    {
      id: "centres",
      title: "What we expect of centres",
      blocks: [
        {
          type: "p",
          text: "Directors and staff who claim a listing are running an organization, not a personal hobby page. When a parent sends you family or child details, treat them as that child’s information: not KidEase’s to resell, and not yours to use for ads.",
        },
        {
          type: "ul",
          items: [
            "Use parent and child details only to reply, book a tour, enrol, and care for that child.",
            "Limit staff access to people who need it for that job.",
            "Do not post a child’s name, photo, or health details on a public listing or social page. KidEase does not collect those details.",
            "Keep licence, spots, hours, and fees truthful. A false claim can get the listing paused.",
            "If a parent asks you to correct or delete what they sent, handle that request. Deleting a KidEase account does not pull copies off your own paper files or inbox.",
            "Screening certificates (Vulnerable Sector Checks, Child Abuse Registry, Prior Contact) stay with the daycare and the KidEase team. Parents never see the PDF or the person’s name. KidEase reviews files; it does not issue police checks.",
            "You remain responsible for your own PIPEDA (or provincial) duties as a child care operator. KidEase is the platform, not the provider.",
          ],
        },
      ],
    },
    {
      id: "payments",
      title: "Payments (Stripe)",
      blocks: [
        {
          type: "ul",
          items: [
            "Roles: a parent may pay a first-month deposit after the centre offers a spot. KidEase records the payment. The care contract stays between the parent and the centre. Child care is a real-world service, not a digital in-app purchase.",
            "Stripe processes the card, Apple Pay, or Google Pay. KidEase never stores the full card number. We may send Stripe the amount, CAD, payment method type, and identifiers for the booking, parent, and centre.",
            "A parent can note an Interac e-Transfer on the pay page. KidEase stores that note as waiting. The pay page cannot mark the transfer paid.",
            `Refunds follow the centre’s policy. Email ${SUPPORT_INBOX_EMAIL} if a deposit looks wrong. To ask for a refund or to dispute a charge, name the centre and the date. Card refunds go through Stripe after KidEase staff review the request.`,
          ],
        },
      ],
    },
    {
      id: "children",
      title: "Sensitive child data and adults-only accounts",
      blocks: [
        {
          type: "ul",
          items: [
            "A child profile is collected only when a parent types it. The purpose is care and enrolment with a centre the parent chooses: not advertising, not sale, and not training public models. Analytics loads only after you choose Allow analytics, and it does not receive child health fields.",
            "Parental consent: you add the profile. A centre sees health details only after you enrol with that centre or check the share box. You can delete the profile. Delete account removes the profiles we hold.",
            "Only add a child you have the legal right to enrol (parent or guardian).",
            "Accounts are for adults 18 or older: parents, guardians, and centre directors. KidEase is not a children’s app and is not directed at children.",
            "We do not livestream children. Video or voice check-in, if offered, is started by the parent.",
            "Providers must be provincially or territorially licensed before they can claim and edit a listing.",
          ],
        },
      ],
    },
    {
      id: "matrix",
      title: "Purpose and category",
      blocks: [
        {
          type: "table",
          caption: "What each kind of information is for",
          headers: ["Category", "Examples", "Purpose"],
          rows: [
            ["Account", "Name, email, sign-in, role", "Create a session; parent or director desk"],
            ["Location", "GPS or typed place", "Distance search only"],
            ["Child profile", "Name, birthdate, allergies and health info, immunizations, medications, doctor, emergency contacts", "You, and a centre you enrol with or explicitly share with"],
            ["Requests & chat", "Tour, spot request, messages", "Connect that family and that centre"],
            ["Calls", "Live audio, and video on a tour", "Voice or video call with that centre. Not recorded."],
            ["Claim docs", "Licence photo, claim code", "Verify the director runs that centre"],
            ["Payments", "Amount, method, reference", "Hold a spot when payment is used"],
            ["Technical", "Session cookie, coarse geohash, product analytics id", "Stay signed in; improve search and the product"],
          ],
        },
      ],
    },
    {
      id: "border",
      title: "Storage and transfers outside Canada",
      blocks: [
        {
          type: "p",
          text: "KidEase is a Canadian company. Hosting and processors above may store or see data in the United States (Google, Vercel, Resend, Neon, Stripe, HighLevel when connected, DocuSign when centre paperwork is sent, Cloudflare when proxied, PostHog when analytics is on, Sentry when error monitoring is on, Twilio when a voice or video call is open). Today our main database (Neon) is in the AWS us-east-1 region (Virginia), the website and server functions run in Vercel’s Washington, D.C. region (iad1), and PostHog analytics uses PostHog’s US cloud, so account and child-profile records are stored in the United States. We use them only to run this service and rely on their contracts and safeguards. We do not sell the data because it sits on a US server.",
        },
      ],
    },
    {
      id: "email",
      title: "Email, CASL, and future alerts",
      blocks: [
        {
          type: "ul",
          items: [
            "Transactional mail we send without a marketing opt-in: sign-in codes, password reset, claim codes, request and support notices, and similar service mail. These are not promotional.",
            "Search-alert email and any future KidEase news or offers need an unchecked-by-default CASL checkbox. We store who consented, when, the wording they saw, and the email or mobile. Unsubscribe on the Unsubscribe page, in alert or profile settings, or by replying STOP / ARRÊT to a text.",
            "We do not send promotional KidEase campaigns today. SMS alerts stay off until you grant express consent in your profile or alert settings. When enabled, we only text people who opted in, and we honour STOP immediately.",
            "Push or lock-screen alerts, when we enable them, will be opt-in on the device. You can turn them off in the operating system. We will not use push for ads.",
          ],
        },
        { type: "link", to: "/unsubscribe", label: "Unsubscribe from marketing email or SMS" },
      ],
    },
    {
      id: "keep",
      title: "Retention, deletion, and security",
      blocks: [
        {
          type: "ul",
          items: [
            "We keep account, request, message, and payment records while the account is open.",
            "Delete account, under Account, schedules the close. You can restore the account for 30 days. After that KidEase removes your children, messages, bookings, saved centres, director links, profile, and sign-in rows. We keep billing records because tax law requires them, and we keep fraud and security logs. Marketing email or SMS stops on the Unsubscribe page without deleting the account.",
            "Deletion does not erase copies a centre already received, emails already sent to support@kidease.ca, or records a law or chargeback requires us to keep for a time.",
            `You can download your own file from Account > Export. You can also email ${PRIVACY_CONTACT_EMAIL} to access, correct, or delete.`,
            "Security we actually use: HTTPS in transit; signed-in sessions in first-party cookies; OAuth tokens encrypted at rest; email sign-in codes; access checks on parent and director desks; payment card data stays with Stripe; audit events do not store card numbers.",
            "We do not claim the internet is risk-free. If a breach creates a real risk of significant harm, we will notify affected people and the Office of the Privacy Commissioner of Canada as PIPEDA requires.",
          ],
        },
        { type: "link", to: "/delete-account", label: "Delete account" },
      ],
    },
    {
      id: "law-25",
      title: "Quebec Law 25",
      blocks: [
        {
          type: "p",
          text: "This section is for Quebec’s Act respecting the protection of personal information in the private sector, as modernized by Law 25. The PIPEDA sections above still apply.",
        },
        {
          type: "ul",
          items: [
            `Person in charge of the protection of personal information: ${privacyOfficerLine("en")}.`,
            `Access: a signed-in person downloads their own file from Account > Export. It is JSON, with CSV for children, enrolments, messages you sent, invoices, and consents. It does not include other people's messages or card numbers. Correction: edit your profile in Account, or email ${PRIVACY_CONTACT_EMAIL}. Deletion: Delete account schedules closure. It signs you out, removes child profiles we hold, and revokes Sign in with Apple when that sign-in was used. It does not erase a centre's copy or records the law says we keep. When the privacy-request tool is on, Account > Export and the Security page also file that request for ${PRIVACY_CONTACT_EMAIL}. That form does not send an email and does not delete data by itself. If the tool is off, email ${PRIVACY_CONTACT_EMAIL}.`,
            "Consent: an account needs an email. A child profile is optional and parent-controlled. Health details are shared only with a centre you enrol with or explicitly share with. We ask before using precise location. Marketing email and text stay off unless you check the box. Analytics loads only after you choose Allow analytics.",
            "Retention: we keep account, request, message, and payment records while the account is open. Delete account waits 30 days, then removes children, messages, bookings, saved centres, director links, the profile, and sign-in rows. We keep billing records because tax law requires them. We keep fraud and security logs. A centre that already received a message keeps its own copy.",
            "Where data is stored: accounts, listings, messages, child profiles, and payment records are in Neon Postgres, in the AWS us-east-1 region (United States). The website and server functions run on Vercel in the iad1 region (United States). When Cloudflare R2 is configured, listing photos, licence uploads, screening files, and signed contracts are stored in the kidease-media bucket. Our setup notes place that bucket in Western North America. Email we send goes through Resend. Card payments are processed by Stripe. KidEase does not store the full card number. Search maps load Google Maps in the browser, with OpenStreetMap tiles as the backup. Address lookup uses OpenStreetMap data. PostHog analytics (US cloud) and Sentry error reports run only when those tools are on. Analytics and device crash reports wait for Allow analytics. Centre paperwork can use DocuSign when that service is connected. Support mail is hosted in Titan Email at support@kidease.ca.",
            "Confidentiality incidents: if an incident creates a risk of serious injury, we will tell the people affected. We will tell the Commission d'accès à l'information du Québec when Quebec law requires it, and the Office of the Privacy Commissioner of Canada when PIPEDA requires it.",
            `Transfers outside Quebec: Quebec law requires a privacy impact assessment before personal information is communicated outside Quebec. Some processors named on this page may store or see information outside Quebec, including in the United States. We send only what that job needs and rely on their contracts. We do not publish a separate assessment file for each processor on this site. Questions about a transfer go to ${PRIVACY_CONTACT_EMAIL}.`,
          ],
        },
      ],
    },
    {
      id: "qc-home",
      title: "Quebec recognized home daycares",
      blocks: [
        {
          type: "p",
          text: "KidEase is a Canadian company. When we publish a Quebec recognized home daycare (milieu familial reconnu), we follow Quebec's Law 25 and PIPEDA.",
        },
        {
          type: "ul",
          items: [
            "These listings are stored apart from licensed centre listings.",
            "If the name on the source page is a person's name, the public page says Recognized home daycare and the municipality instead.",
            "We show the municipality, the neighbourhood, or the first three characters of the postal code. We do not show a street address or an exact map pin. The map, when we have a town point, is an area circle.",
            "A badge names the bureau coordonnateur and the date we checked their public page, and links to that page.",
            "Phone and email stay hidden until a visitor chooses to show them.",
            "Open spots, when the source lists a number, are shown with that date. The number may be out of date. We do not invent a number.",
            "We do not email or text these providers. Canada's anti-spam law (CASL) applies. The provider can ask us to correct or remove the listing from the page. We store that request for KidEase staff to review. We do not send a message back.",
            "The public directory is on the Recognized home child care page when this list is turned on.",
            `Person in charge of the protection of personal information: ${privacyOfficerLine("en")}. You can also contact the Commission d'accès à l'information du Québec, or the Office of the Privacy Commissioner of Canada.`,
          ],
        },
      ],
    },
    {
      id: "home-address",
      title: "Home daycare addresses",
      blocks: [
        {
          type: "p",
          text: "Family child care, group child care homes, and recognized home daycares show the city and the first three characters of the postal code on public pages. The map is an area circle, not the front door. The exact street and map pin are shared with a signed-in parent after a tour is booked, they enrol, a waitlist place is accepted, or the daycare replies in the inbox. A verified owner can choose to show the street on the public listing. Licensed child care centres keep their street address.",
        },
      ],
    },
    {
      id: "rights",
      title: "Your rights",
      blocks: [
        {
          type: "p",
          text: `You can download your own account file from Account > Export. You can correct your profile in Account. You can schedule deletion on the Delete account page, or by emailing ${PRIVACY_CONTACT_EMAIL}. Delete account does not erase a centre's copy or records the law says we keep. You can withdraw marketing consent on the Unsubscribe page, by closing the account, or by turning off location in the OS. For a PIPEDA complaint you can also contact the Office of the Privacy Commissioner of Canada.`,
        },
      ],
    },
    {
      id: "changes",
      title: "Changes to this page",
      blocks: [
        {
          type: "p",
          text: "We will post a new effective date here when the policy changes. If a change is material and we have your email, we will also send a short notice.",
        },
      ],
    },
  ],
  storeLabel: "What the stores ask us to disclose",
  storeItems: [
    "Location: to search nearby centres. Not shared with other parents.",
    "Contact info: email and name from sign-in.",
    "User content: messages, enrolment notes, and a child profile you add (name, birthdate, and health details you type). Linked to your account. Not used for tracking. A centre sees health details only after you enrol or share.",
    "Identifiers: account id for sign-in.",
    "Payment records: deposit amount and method. Card numbers are never stored here.",
  ],
  officialHref:
    "https://www.priv.gc.ca/en/privacy-topics/privacy-laws-in-canada/the-personal-information-protection-and-electronic-documents-act-pipeda/",
  officialLabel: "Read PIPEDA on the Privacy Commissioner site",
  contactLead: "Privacy questions:",
  contactEmail: PRIVACY_CONTACT_EMAIL,
  showOperator: true,
  disclaimer: DISCLAIMER_EN,
};

export const PRIVACY_FR: LegalDoc = {
  kicker: "Confidentialité",
  title: "LPRPDE et sécurité des enfants",
  updated: UPDATED_FR,
  intro: [
    "KidEase est un répertoire et un outil d’inscription pour des centres de garde permis au Canada (permis provincial ou territorial). Les parents cherchent près d’eux. Les directions réclament leur fiche. Nous ne sommes pas le fournisseur de garde. Le contrat de service est entre vous et le centre. Nous n’inventons pas de permis.",
    "Nous suivons le consentement, la limitation de la collecte et les mesures de protection de la LPRPDE. Nous ne vendons ni ne louons les renseignements personnels. Les parents donnent un courriel de compte, leurs choix de consentement, leurs besoins de recherche et, s’ils le veulent, un profil d’enfant. Un centre voit ce profil seulement après une inscription ou un partage confirmé. KidEase est un outil pour parents et directions: pas une appli pour enfants.",
  ],
  sections: [
    {
      id: "collect",
      title: "Ce que nous recueillons",
      blocks: [
        {
          type: "ul",
          items: [
            "Compte : courriel, mot de passe ou fournisseur de connexion, téléphone et photo facultatifs, et rôle (parent ou direction). Connexion avec Apple, Google ou Facebook envoie le nom et le courriel que ce service partage. Apple peut utiliser un courriel privé. Un nom n’est pas exigé.",
            "Besoins de recherche : le secteur choisi, une tranche d’âge, une date de début et un budget.",
            "Profil d’enfant, seulement si vous l’ajoutez : nom et date de naissance, plus allergies, épinéphrine, notes médicales, médicaments, nom et téléphone du médecin, et contacts d’urgence. Le carnet de vaccination est un téléversement facultatif. Vous pouvez laisser les champs de santé vides. Le texte de santé est chiffré au repos quand le serveur a une clé. PostHog, Sentry et le clavardage d’aide ne reçoivent pas ces champs. Les visiteurs ne les voient pas.",
            "Lieu de recherche : position GPS pendant la recherche, ou une adresse, une ville ou un code postal saisi.",
            "Demandes et messages : inquiry, visite et demande de place, plus le clavardage avec ce centre.",
            "Appels : audio en direct pour un appel KidEase, et audio et vidéo en direct pour un appel vidéo. Twilio transporte l’appel. KidEase ne l’enregistre pas. Votre numéro de téléphone reste caché.",
            "Revendication et inscription (directions) : identité du centre, photo du permis, code de vérification, et le formulaire (nom, courriel, centre, ville, téléphone, message).",
            "Paiements : montant, mode, statut et une référence KidEase: seulement si un dépôt est inscrit. Nous ne conservons pas les numéros de carte complets.",
            "Technique : témoins de session, données du navigateur nécessaires au site, et télémétrie de recherche (géohachage grossier, pas une adresse municipale).",
            "Alertes sur le téléphone, seulement quand elles sont actives et que vous les autorisez sur votre téléphone : un jeton de notification de l’appareil, pour que l’alerte arrive sur ce téléphone. Les alertes sur le téléphone sont éteintes aujourd’hui. Les désactiver dans les réglages du téléphone les arrête, et Supprimer le compte efface le jeton.",
          ],
        },
      ],
    },
    {
      id: "use",
      title: "Utilisation",
      blocks: [
        {
          type: "ul",
          items: [
            "Afficher les centres permis près du lieu choisi et filtrer par distance.",
            "Transmettre la demande de renseignement, de visite ou d’inscription à ce centre.",
            "Relier un appel vocal ou un appel vidéo entre vous et ce centre. La caméra et le microphone servent seulement pendant cet appel.",
            "Laisser une direction réclamée gérer places, tarifs, photos et messages.",
            "Aviser le soutien KidEase à support@kidease.ca des nouveaux comptes, revendications et demandes.",
            "Envoyer des courriels transactionnels (codes, réinitialisation, avis de demande).",
            "Enregistrer un dépôt lorsque le paiement dans l’appli est utilisé, et améliorer la recherche.",
            "Nous n’utilisons pas les profils d’enfants pour la publicité ni pour entraîner des modèles d’apprentissage automatique publics.",
            "Aucun centre ne peut payer pour être mieux classé. Nous ne vendons pas les renseignements des parents ou des enfants pour de la publicité.",
          ],
        },
      ],
    },
    {
      id: "processors",
      title: "Qui traite les données pour nous",
      blocks: [
        {
          type: "p",
          text: "KidEase est responsable des renseignements personnels sur kidease.ca. Ces entreprises ne traitent les données que pour la tâche nommée. Certaines sont aux États-Unis.",
        },
        {
          type: "processors",
          items: [
            {
              name: "Google Maps, quand une carte s’affiche",
              purpose:
                "La carte charge Google Maps dans votre navigateur. Google voit l’adresse IP de cette demande et peut déposer un témoin. Nous envoyons le point déjà enregistré du centre, pas le profil d’un enfant. Pas de publicité Google, et la page n’appelle pas la recherche d’adresse de Google. Si Google Maps ne charge pas, les tuiles OpenStreetMap prennent le relais.",
              href: "https://policies.google.com/privacy",
              hrefLabel: "Politique de confidentialité de Google",
            },
            {
              name: "OpenStreetMap (Fondation OpenStreetMap)",
              purpose:
                "Nous utilisons les données OpenStreetMap pour convertir une adresse ou un code postal en point de recherche. Si Google Maps ne charge pas, votre navigateur charge les tuiles OpenStreetMap à la place. Le serveur de tuiles voit votre adresse IP. OpenStreetMap ne reçoit ni votre compte ni les profils d’enfants.",
              href: "https://osmfoundation.org/wiki/Privacy_Policy",
              hrefLabel: "Politique de confidentialité de la Fondation OpenStreetMap",
            },
            {
              name: "Connexion Google (OAuth), si vous l’utilisez",
              purpose:
                "Si vous choisissez Continuer avec Google, Google partage le nom et le courriel de ce compte. Nous ne recevons pas votre mot de passe Google.",
              href: "https://policies.google.com/privacy",
              hrefLabel: "Politique de confidentialité Google",
            },
            {
              name: "Better Auth (logiciel que nous hébergeons)",
              purpose:
                "La session et le mot de passe tournent sur nos serveurs (Vercel + Neon). Better Auth est la bibliothèque: pas une entreprise distincte qui garde une copie de votre compte.",
            },
            {
              name: "Apple ou Facebook, seulement si ces boutons sont actifs",
              purpose:
                "Si un bouton Continuer avec Apple ou Facebook est affiché et que vous l’utilisez, ce fournisseur partage le nom et le courriel permis. Sinon, nous ne l’utilisons pas.",
            },
            {
              name: "Resend",
              purpose:
                "Courriels transactionnels : réinitialisation, codes de connexion, codes de revendication et avis de service.",
              href: "https://resend.com/legal/privacy-policy",
              hrefLabel: "Politique de confidentialité Resend",
            },
            {
              name: "Titan Email",
              purpose:
                "Titan Email : héberge notre boîte de soutien (support@kidease.ca).",
              href: "https://support.titan.email/hc/en-us/articles/360038535773-Titan-Privacy-Policy",
              hrefLabel: "Politique de confidentialité Titan",
            },
            {
              name: "HighLevel (GoHighLevel), notre propre liste de contacts, lorsqu’elle est branchée",
              purpose:
                "Quand vous créez un compte, prenez en charge une fiche ou envoyez un formulaire de contact, d’aide, de visite ou semblable, nous copions votre nom, votre courriel, votre téléphone si vous l’avez donné, le nom de l’organisme et une étiquette pour ce formulaire dans la liste de contacts de KidEase, pour que notre équipe puisse faire le suivi. Elle ne reçoit pas le message que vous avez écrit, les profils d’enfants ni les champs de santé. KidEase n’envoie pas de marketing à partir de cette liste, et une garderie ne voit jamais ces contacts. Les comptes d’examen des magasins et de test sont exclus.",
              href: "https://www.gohighlevel.com/privacy-policy",
              hrefLabel: "Politique de confidentialité HighLevel",
            },
            {
              name: "Vercel",
              purpose: "Héberge le site et les fonctions serveur (projet kidease-git).",
              href: "https://vercel.com/legal/privacy-policy",
              hrefLabel: "Politique de confidentialité Vercel",
            },
            {
              name: "Neon",
              purpose: "Base Postgres : comptes, fiches, messages, profils d’enfants et paiements.",
              href: "https://neon.tech/privacy-policy",
              hrefLabel: "Politique de confidentialité Neon",
            },
            {
              name: "Cloudflare, lorsque le trafic y est proxifié",
              purpose: "DNS ou protection en bordure. Si la requête n’est pas proxifiée, Cloudflare ne la voit pas.",
              href: "https://www.cloudflare.com/privacypolicy/",
              hrefLabel: "Politique de confidentialité Cloudflare",
            },
            {
              name: "Stripe",
              purpose:
                "Carte, Apple Pay et Google Pay pour les factures qu’une garderie vous envoie par KidEase (Stripe Connect paie la garderie), pour un dépôt du premier mois et pour les forfaits KidEase lorsqu’ils sont offerts. Nous envoyons le montant, le CAD, le courriel du parent pour la facture ou le reçu Stripe, et une référence de facture, de réservation ou de forfait : pas le numéro de carte complet. Stripe traite la carte. KidEase ne conserve pas le numéro complet.",
              href: "https://stripe.com/en-ca/privacy",
              hrefLabel: "Politique de confidentialité Stripe",
            },
            {
              name: "DocuSign, lorsque les documents du centre sont envoyés",
              purpose:
                "Signature électronique de l’entente du centre permis et des trousses d’inscription. KidEase envoie le nom et le courriel du fournisseur, le document ou le modèle, et le statut de l’enveloppe. Le PDF signé est déposé sur le profil KidEase de cette garderie pour l’exploitant et le personnel KidEase. Tant que les clés DocuSign ne sont pas définies, le centre peut signer dans l’appli.",
              href: "https://www.docusign.com/privacy",
              hrefLabel: "Politique de confidentialité DocuSign",
            },
            {
              name: "PostHog, lorsque l’analytique produit est active",
              purpose:
                "Pages vues, clics, drapeaux de fonctionnalité et replay de session masqué pour améliorer KidEase. Nous envoyons un identifiant anonyme ou l’identifiant de compte: pas le mot de passe, le courriel ni les profils d’enfants. Les champs de formulaire et le texte à l’écran sont masqués. Ce n’est pas un pixel publicitaire.",
              href: "https://posthog.com/privacy",
              hrefLabel: "Politique de confidentialité PostHog",
            },
            {
              name: "Sentry, lorsque le suivi des erreurs est actif",
              purpose:
                "Rapports de plantage et de performance pour corriger la production. Nous envoyons des traces, une route et la version de l’appli : pas les témoins, les en-têtes Authorization, les courriels, les numéros de téléphone, les jetons ni les noms d’enfants. Sentry n’est pas un pixel publicitaire. Sur le site web et dans l’appli iPhone et Android, les rapports de plantage de votre appareil démarrent seulement après Autoriser l’analytique. Les erreurs des serveurs de KidEase sont signalées sans ce choix, avec les mêmes détails retirés.",
              href: "https://sentry.io/privacy/",
              hrefLabel: "Politique de confidentialité Sentry",
            },
            {
              name: "Twilio, pour les appels vocaux et vidéo",
              purpose:
                "Audio en direct pour un appel vocal, et audio plus vidéo en direct pour un appel vidéo, entre un parent et une garderie. Twilio reçoit ce média pour que les deux personnes s’entendent et se voient. KidEase n’enregistre pas l’appel. Les numéros restent cachés. Les scripts Twilio se chargent seulement sur la page d’appel et la page vidéo.",
              href: "https://www.twilio.com/en-us/legal/privacy",
              hrefLabel: "Politique de confidentialité Twilio",
            },
            {
              name: "Aide parent, lorsque ce guide est actif",
              purpose:
                "Courtes réponses tirées des pages d’aide KidEase. Elle ne reçoit pas les renseignements de santé de l’enfant et n’invente ni place, ni frais, ni permis.",
              href: "/help",
              hrefLabel: "Aide KidEase",
            },
          ],
        },
        {
          type: "p",
          text: "Un centre contacté n’est pas notre sous-traitant. Il reçoit ce que vous envoyez pour répondre, visiter ou inscrire. Ensuite, son personnel en est responsable.",
        },
      ],
    },
    {
      id: "location",
      title: "Position",
      blocks: [
        {
          type: "p",
          text: "La position sert seulement à la recherche par distance. Nous ne la partageons pas avec d’autres parents.",
        },
        {
          type: "ul",
          items: [
            "GPS (position précise) : nous demandons une fois. Le texte indique une utilisation seulement pendant la recherche, jamais en arrière-plan. « Utiliser la position précise » autorise une position pendant l’usage. « Pas maintenant » vous laisse sur une ville, une adresse ou un code postal saisi.",
            "Tant que Explorer ou Recherche est ouvert et que vous avez autorisé la position, la carte peut se mettre à jour. Nous ne demandons pas une position permanente en arrière-plan et nous ne vous suivons pas après la fermeture de l’appli.",
            "Adresse, ville ou code postal saisi : nous le comparons aux données OpenStreetMap pour obtenir un point sur la carte. Si le GPS est aussi autorisé, nous pouvons envoyer une coordonnée proche pour des suggestions locales.",
            "La carte charge Google Maps dans le navigateur. Google voit l’adresse IP de cette demande et peut déposer un témoin. Nous n’envoyons ni votre compte ni le profil d’un enfant. Si Google Maps ne charge pas, la carte utilise les tuiles OpenStreetMap. Une adresse saisie est cherchée avec OpenStreetMap, pas avec Google.",
            "Conservation : dernier point de recherche et choix oui/non dans ce navigateur. La télémétrie peut garder un géohachage grossier: pas une adresse municipale.",
            "Le GPS brut servant à dessiner la carte reste dans la session.",
            "Désactivez la position dans le système ou le navigateur, choisissez « Pas maintenant », ou effacez les données du site.",
          ],
        },
      ],
    },
    {
      id: "cookies",
      title: "Témoins et stockage local",
      blocks: [
        {
          type: "p",
          text: "Nous utilisons des témoins et un stockage similaire pour vous garder connecté et mémoriser la recherche. Pas de pixels publicitaires. Sur le site web et dans l’appli iPhone et Android, une bannière vous demande de choisir Essentiel (témoins nécessaires seulement) ou Autoriser l’analytique avant de charger PostHog. Les rapports de plantage du navigateur ou de l’appli attendent aussi ce choix.",
        },
        { type: "link", to: "/cookies", label: "Lire la politique sur les témoins" },
      ],
    },
    {
      id: "sharing",
      title: "Ce qu’un parent partage avec un centre",
      blocks: [
        {
          type: "p",
          text: "Rien n’est envoyé à un centre tant que vous ne le contactez pas. Nous n’affichons pas votre enfant aux autres parents.",
        },
        {
          type: "ul",
          items: [
            `Renseignement (💬) : nom, courriel, message, nom et lien de la fiche. Le formulaire va à KidEase (${SUPPORT_INBOX_EMAIL}); nous pouvons le transmettre au centre.`,
            "Visite : nom du parent, le nom de l’enfant si vous l’ajoutez, date souhaitée et note facultative.",
            "Demande de place : nom du parent, nom et date de naissance de l’enfant, date de début, horaire, jours et message facultatif. Envoyer la demande est votre consentement pour que ce centre voie le profil joint.",
            "Partage explicite : vous cochez les centres et une case avant que nous envoyions allergies, épinéphrine, notes médicales, médicaments, médecin ou contacts d’urgence. Nous n’envoyons pas ce profil à un autre centre, à d’autres parents ou aux visiteurs.",
            "Les avis viennent de parents vérifiés. Nous ne publions pas le nom d’un enfant dans un avis public.",
            "Réutilisation : les profils restent sur votre compte. Nous les envoyons seulement aux centres que vous contactez. Pas pour la publicité.",
            "Une fois les détails reçus, le personnel du centre en est responsable. Servez-vous des messages KidEase pour le placement et la garde: pas pour des listes marketing.",
          ],
        },
      ],
    },
    {
      id: "centres",
      title: "Ce que nous attendons des centres",
      blocks: [
        {
          type: "p",
          text: "Les directions qui réclament une fiche gèrent une organisation. Les détails familiaux ou d’enfant que vous recevez ne sont pas à revendre ni à utiliser pour de la publicité.",
        },
        {
          type: "ul",
          items: [
            "Utilisez-les seulement pour répondre, visiter, inscrire et soigner cet enfant.",
            "Limitez l’accès au personnel qui en a besoin.",
            "N’affichez pas le nom, la photo ou des détails de santé d’un enfant sur une fiche publique. KidEase ne recueille pas ces détails.",
            "Gardez permis, places, heures et tarifs exacts. Une fausse revendication peut faire suspendre la fiche.",
            "Si un parent demande une correction ou une suppression, traitez la demande. Supprimer un compte KidEase n’efface pas vos dossiers papier.",
            "Les certificats de filtrage (secteur vulnérable, registre des mauvais traitements, contacts antérieurs) restent à la garderie et à l’équipe KidEase. Les parents ne voient jamais le PDF ni le nom de la personne. KidEase examine les dossiers ; il ne délivre pas de contrôles policiers.",
            "Vous restez responsable de vos obligations LPRPDE (ou provinciales) comme service de garde. KidEase est la plateforme, pas le fournisseur.",
          ],
        },
      ],
    },
    {
      id: "payments",
      title: "Paiements (Stripe)",
      blocks: [
        {
          type: "ul",
          items: [
            "Rôles : un parent peut verser un dépôt du premier mois après une offre de place. Le contrat de garde reste entre le parent et le centre. Ce n’est pas un achat numérique.",
            "Stripe traite la carte, Apple Pay ou Google Pay. KidEase ne conserve pas le numéro complet. Nous pouvons envoyer le montant, le CAD et des identifiants de réservation.",
            "Un parent peut noter un virement Interac sur la page de paiement. KidEase garde cette note en attente. La page de paiement ne peut pas marquer le virement payé.",
            `Les remboursements suivent la politique du centre. Pour un remboursement ou une contestation, écrivez à ${SUPPORT_INBOX_EMAIL}. Nommez le centre et la date. Les rétrofacturations passent par Stripe après examen par le personnel KidEase.`,
          ],
        },
      ],
    },
    {
      id: "children",
      title: "Données sensibles et comptes pour adultes",
      blocks: [
        {
          type: "ul",
          items: [
            "Un profil d’enfant est recueilli seulement si un parent l’écrit. Le but est la garde et l’inscription auprès d’un centre choisi : pas de publicité, pas de vente, pas d’entraînement de modèles publics. L’analytique se charge seulement après Autoriser l’analytique et ne reçoit pas les champs de santé.",
            "Consentement parental : vous ajoutez le profil. Un centre voit les détails de santé seulement après une inscription ou la case de partage. Vous pouvez effacer le profil. Supprimer le compte retire les profils que nous gardons.",
            "Limitation : placement et garde: pas de publicité, pas de vente, pas d’entraînement de modèles publicitaires ou publics.",
            "N’ajoutez qu’un enfant dont vous avez la charge.",
            "Les comptes sont pour les personnes de 18 ans et plus. KidEase n’est pas une appli pour enfants.",
            "Pas de diffusion continue d’enfants. Une visio, le cas échéant, est lancée par le parent.",
            "Un fournisseur doit être permis pour revendiquer et modifier une fiche.",
          ],
        },
      ],
    },
    {
      id: "matrix",
      title: "Fins et catégories",
      blocks: [
        {
          type: "table",
          caption: "À quoi sert chaque type de renseignement",
          headers: ["Catégorie", "Exemples", "Fin"],
          rows: [
            ["Compte", "Nom, courriel, connexion, rôle", "Session; espace parent ou direction"],
            ["Position", "GPS ou lieu saisi", "Recherche par distance seulement"],
            ["Profil d’enfant", "Nom, naissance, allergies et santé, vaccination, médicaments, médecin, contacts d’urgence", "Vous, et un centre où vous inscrivez ou partagez"],
            ["Demandes et messages", "Visite, place, clavardage", "Relier cette famille et ce centre"],
            ["Appels", "Audio en direct, et vidéo pour une visite", "Appel vocal ou vidéo avec ce centre. Pas d’enregistrement."],
            ["Pièces de revendication", "Photo du permis, code", "Vérifier que la direction exploite le centre"],
            ["Paiements", "Montant, mode, référence", "Retenir une place si un dépôt est utilisé"],
            ["Technique", "Témoin de session, géohachage, identifiant d’analytique", "Rester connecté; améliorer la recherche et le produit"],
          ],
        },
      ],
    },
    {
      id: "border",
      title: "Stockage et transferts hors Canada",
      blocks: [
        {
          type: "p",
          text: "KidEase est une entreprise canadienne. Les sous-traitants ci-dessus peuvent traiter des données aux États-Unis (Google, Vercel, Resend, Neon, Stripe, HighLevel lorsqu’il est branché, DocuSign si les documents du centre sont envoyés, Cloudflare si proxifié, PostHog si l’analytique est active, Sentry si le suivi des erreurs est actif, Twilio lorsqu’un appel vocal ou vidéo est ouvert). Aujourd’hui, notre base de données principale (Neon) est dans la région AWS us-east-1 (Virginie), le site et les fonctions serveur tournent dans la région de Vercel à Washington (iad1), et l’analytique PostHog utilise le nuage américain de PostHog : les comptes et les profils d’enfants sont donc stockés aux États-Unis. Nous les utilisons seulement pour le service. Nous ne vendons pas les données parce qu’elles passent par un serveur américain.",
        },
      ],
    },
    {
      id: "email",
      title: "Courriel, LCAP et alertes futures",
      blocks: [
        {
          type: "ul",
          items: [
            "Courriels transactionnels sans consentement marketing : codes, réinitialisation, codes de revendication, avis de demande et de soutien.",
            "Les alertes de recherche et toute nouvelle ou offre KidEase exigent une case LCAP non cochée par défaut. Nous enregistrons qui a consenti, quand, le texte vu, et le courriel ou le cellulaire. Désabonnement sur la page Se désabonner, dans le profil, ou en répondant STOP / ARRÊT.",
            "Nous n’envoyons pas de campagnes promotionnelles aujourd’hui. Les textos restent fermés tant que vous n’avez pas donné un consentement exprès dans votre profil ou vos alertes. Une fois activé, nous n’écrivons qu’aux personnes qui ont consenti, et nous honorons STOP tout de suite.",
            "Les notifications push, lorsqu’elles seront activées, seront facultatives sur l’appareil. Pas de publicité par push.",
          ],
        },
        { type: "link", to: "/unsubscribe", label: "Se désabonner des courriels ou textos marketing" },
      ],
    },
    {
      id: "keep",
      title: "Conservation, suppression et sécurité",
      blocks: [
        {
          type: "ul",
          items: [
            "Nous gardons le compte, les demandes, les messages et les paiements tant que le compte est ouvert.",
            "Supprimer le compte, sous Compte, planifie la fermeture. Vous pouvez restaurer le compte pendant 30 jours. Ensuite KidEase efface enfants, messages, demandes, centres enregistrés, liens de direction, profil et sessions. Nous gardons les dossiers de facturation exigés par la loi fiscale, ainsi que les journaux de fraude et de sécurité. La page Se désabonner arrête les messages marketing sans supprimer le compte.",
            "La suppression n’efface pas les copies déjà reçues par un centre, les courriels déjà envoyés à support@kidease.ca, ni les dossiers qu’une loi ou une rétrofacturation exige.",
            `Vous pouvez télécharger votre fichier dans Compte > Exporter. Vous pouvez aussi écrire à ${PRIVACY_CONTACT_EMAIL}.`,
            "Sécurité réelle : HTTPS; sessions en témoins internes; jetons OAuth chiffrés; codes par courriel; contrôles d’accès; les cartes restent chez Stripe; les journaux d’audit ne stockent pas les numéros de carte.",
            "Si une atteinte crée un risque réel de préjudice important, nous aviserons les personnes concernées et le Commissariat, comme l’exige la LPRPDE.",
          ],
        },
        { type: "link", to: "/delete-account", label: "Supprimer le compte" },
      ],
    },
    {
      id: "law-25",
      title: "Loi 25 du Québec",
      blocks: [
        {
          type: "p",
          text: "Cette section vise la Loi sur la protection des renseignements personnels dans le secteur privé, modernisée par la Loi 25. Les sections LPRPDE ci-dessus restent en vigueur.",
        },
        {
          type: "ul",
          items: [
            `Personne chargée de la protection des renseignements personnels : ${privacyOfficerLine("fr")}.`,
            `Accès : une personne connectée télécharge son fichier dans Compte > Exporter. Il est en JSON, avec un CSV pour les enfants, les inscriptions, les messages envoyés, les factures et les consentements. Il ne contient pas les messages des autres ni les numéros de carte. Correction : modifiez votre profil dans Compte, ou écrivez à ${PRIVACY_CONTACT_EMAIL}. Suppression : Supprimer le compte planifie la fermeture. Cela vous déconnecte, retire les profils d’enfant que nous gardons et révoque Connexion avec Apple lorsque cette connexion a été utilisée. Cela n’efface pas la copie d’un centre ni les dossiers que la loi exige. Quand l’outil de demande est activé, Compte > Exporter et la page Sécurité déposent aussi cette demande pour ${PRIVACY_CONTACT_EMAIL}. Ce formulaire n’envoie pas de courriel et ne supprime rien. S’il est désactivé, écrivez à ${PRIVACY_CONTACT_EMAIL}.`,
            "Consentement : un compte exige un courriel. Un profil d’enfant est facultatif et contrôlé par le parent. Les détails de santé sont partagés seulement avec un centre où vous inscrivez ou que vous partagez explicitement. Nous demandons avant d’utiliser la position précise. Les courriels et textos marketing restent désactivés tant que vous ne cochez pas la case. L’analytique se charge seulement après Autoriser l’analytique.",
            "Conservation : nous gardons le compte, les demandes, les messages et les paiements tant que le compte est ouvert. Supprimer le compte attend 30 jours, puis retire les enfants, les messages, les demandes, les centres enregistrés, les liens de direction, le profil et les sessions. Nous gardons les dossiers de facturation exigés par la loi fiscale. Nous gardons les journaux de fraude et de sécurité. Un centre qui a déjà reçu un message garde sa propre copie.",
            "Lieu de stockage : les comptes, les fiches, les messages, les profils d’enfants et les dossiers de paiement sont dans Neon Postgres, dans la région AWS us-east-1 (États-Unis). Le site et les fonctions serveur tournent sur Vercel dans la région iad1 (États-Unis). Quand Cloudflare R2 est configuré, les photos de fiche, les permis téléversés, les dossiers de filtrage et les contrats signés sont dans le seau kidease-media. Nos notes de configuration placent ce seau dans l’ouest de l’Amérique du Nord. Les courriels que nous envoyons passent par Resend. Les paiements par carte sont traités par Stripe. KidEase ne conserve pas le numéro complet de la carte. Les cartes de recherche chargent Google Maps dans le navigateur. Les tuiles OpenStreetMap servent de relève. La recherche d’adresse utilise les données OpenStreetMap. L’analytique PostHog (nuage américain) et les rapports d’erreur Sentry fonctionnent seulement quand ces outils sont activés. L’analytique et les rapports de plantage de l’appareil attendent Autoriser l’analytique. Les documents du centre peuvent utiliser DocuSign quand ce service est branché. Le courrier de soutien est hébergé dans Titan Email à support@kidease.ca.",
            "Incidents de confidentialité : si un incident crée un risque de préjudice sérieux, nous aviserons les personnes concernées. Nous aviserons la Commission d’accès à l’information du Québec quand la loi québécoise l’exige, et le Commissariat à la protection de la vie privée du Canada quand la LPRPDE l’exige.",
            `Communications hors du Québec : la loi québécoise exige une évaluation des facteurs relatifs à la vie privée avant de communiquer des renseignements personnels hors du Québec. Certains sous-traitants nommés sur cette page peuvent stocker ou voir des renseignements hors du Québec, y compris aux États-Unis. Nous n’envoyons que ce que la tâche exige et nous nous fions à leurs contrats. Nous ne publions pas un dossier d’évaluation distinct pour chaque sous-traitant sur ce site. Les questions sur un transfert vont à ${PRIVACY_CONTACT_EMAIL}.`,
          ],
        },
      ],
    },
    {
      id: "qc-home",
      title: "Milieux familiaux reconnus au Québec",
      blocks: [
        {
          type: "p",
          text: "KidEase est une entreprise canadienne. Quand nous publions un milieu familial reconnu au Québec, nous suivons la Loi 25 et la LPRPDE.",
        },
        {
          type: "ul",
          items: [
            "Ces fiches sont stockées à part des centres permis.",
            "Si le nom sur la page source est le nom d'une personne, la fiche publique dit Milieu familial reconnu et la municipalité.",
            "Nous montrons la municipalité, le quartier, ou les trois premiers caractères du code postal. Nous ne montrons pas d'adresse de rue ni d'épingle exacte. La carte, quand nous avons un point de ville, est un cercle de secteur.",
            "Un badge nomme le bureau coordonnateur et la date de vérification, et mène à la page du bureau.",
            "Le téléphone et le courriel restent cachés tant que le visiteur ne choisit pas de les afficher.",
            "Les places libres, quand la source donne un nombre, sont montrées avec la date. Le nombre peut ne plus être à jour. Nous n'inventons pas de nombre.",
            "Nous n'envoyons pas de courriel ni de texto à ces services. La LCAP s'applique. Le service peut demander une correction ou un retrait sur la fiche. Nous gardons la demande pour que le personnel KidEase la révise. Nous n'envoyons pas de message en retour.",
            "Le répertoire public est sur la page Milieux familiaux reconnus quand cette liste est activée.",
            `Personne responsable de la protection des renseignements personnels : ${privacyOfficerLine("fr")}. Vous pouvez aussi joindre la Commission d'accès à l'information du Québec, ou le Commissariat à la protection de la vie privée du Canada.`,
          ],
        },
      ],
    },
    {
      id: "home-address",
      title: "Adresses des garderies en milieu familial",
      blocks: [
        {
          type: "p",
          text: "Les milieux familiaux, les garderies de groupe en milieu familial et les services reconnus montrent la ville et les trois premiers caractères du code postal sur les pages publiques. La carte est un cercle de secteur, pas la porte. L’adresse exacte et l’épingle sont partagées avec un parent connecté après une visite réservée, une inscription, une place acceptée sur la liste d’attente, ou une réponse de la garderie dans la boîte de réception. Un propriétaire vérifié peut choisir d’afficher la rue sur la fiche publique. Les centres de garde permis gardent leur adresse.",
        },
      ],
    },
    {
      id: "rights",
      title: "Vos droits",
      blocks: [
        {
          type: "p",
          text: `Vous pouvez télécharger votre fichier dans Compte > Exporter. Vous pouvez corriger votre profil dans Compte. Vous pouvez planifier la suppression sur la page Supprimer le compte, ou en écrivant à ${PRIVACY_CONTACT_EMAIL}. Supprimer le compte n’efface pas la copie d’un centre ni les dossiers que la loi exige. Vous pouvez retirer le consentement marketing sur la page Se désabonner, en fermant le compte ou en coupant la position. Une plainte LPRPDE peut aussi aller au Commissariat à la protection de la vie privée du Canada.`,
        },
      ],
    },
    {
      id: "changes",
      title: "Modifications",
      blocks: [
        {
          type: "p",
          text: "Nous afficherons une nouvelle date ici. Si le changement est important et que nous avons votre courriel, nous enverrons un court avis.",
        },
      ],
    },
  ],
  storeLabel: "Ce que les boutiques nous demandent de déclarer",
  storeItems: [
    "Position: pour chercher des centres près de vous. Non partagée avec d’autres parents.",
    "Coordonnées: courriel et nom à la connexion.",
    "Contenu: messages, notes d’inscription et un profil d’enfant que vous ajoutez (nom, date de naissance et détails de santé). Lié à votre compte. Pas utilisé pour le suivi. Un centre voit la santé seulement après une inscription ou un partage.",
    "Identifiants: identifiant de compte.",
    "Paiements: montant et mode du dépôt. Aucun numéro de carte ici.",
  ],
  officialHref:
    "https://www.priv.gc.ca/fr/sujets-lies-a-la-protection-de-la-vie-privee/lois-sur-la-protection-des-renseignements-personnels-au-canada/la-loi-sur-la-protection-des-renseignements-personnels-et-les-documents-electroniques-lprpde/",
  officialLabel: "Lire la LPRPDE sur le site du Commissariat",
  contactLead: "Questions de confidentialité :",
  contactEmail: PRIVACY_CONTACT_EMAIL,
  showOperator: true,
  disclaimer: DISCLAIMER_FR,
};

export const COOKIES_EN: LegalDoc = {
  kicker: "Cookies",
  title: "Cookie Policy",
  updated: UPDATED_EN,
  intro: [
    "This page lists the cookies and similar storage KidEase uses. It is part of our Privacy notice.",
    "We do not use advertising cookies, ad pixels, or third-party marketing trackers. On the website and in the iPhone and Android app, optional product analytics (PostHog) loads only after you tap Allow analytics. Essential cookies still work if you choose Essential. We remember your choice on this device. Crash reports (Sentry) from the website and the app wait for the same Allow tap. Cookies do not store a child’s name, birthdate, or health details.",
  ],
  sections: [
    {
      id: "essential",
      title: "Essential cookies (required to run the site)",
      blocks: [
        {
          type: "ul",
          items: [
            "Signed-in session cookies from Better Auth on this site (first-party, Secure). They keep you logged in as a parent or director. Names look like a host-only session cookie.",
            "A short-lived two-factor cookie after email sign-in, when that check is on.",
            "These are strictly necessary. Turning them off in the browser will sign you out.",
          ],
        },
      ],
    },
    {
      id: "local",
      title: "Local storage and session storage (this device)",
      blocks: [
        {
          type: "p",
          text: "The browser can also keep small settings on this device. They are not ad profiles.",
        },
        {
          type: "ul",
          items: [
            "Language, distance unit (km or miles), map style, and whether you prefer live listings.",
            "Location choice (precise location allowed or not) and your last search point.",
            "Whether you last used KidEase as a parent or a director.",
            "Recent centres you opened, and a short-lived search cache.",
            "A random session id for first-party search telemetry (coarse geohash only).",
            "A sign-in token in session storage on some preview hosts: not used for ads.",
            "Your analytics choice (Essential or Allow), saved as kidease-analytics-consent, so we do not ask every visit. In the app a copy is kept in the app’s own settings.",
            "If you allowed analytics, PostHog may keep a first-party visitor id so page views and masked session replay stay on one browser.",
          ],
        },
      ],
    },
    {
      id: "google",
      title: "Map (Google Maps, functional)",
      blocks: [
        {
          type: "p",
          text: "When a map is shown, your browser loads Google Maps so you can see centres on a street map. Google may set a cookie. We do not use Google Ads tags or remarketing pixels. If Google Maps does not load, the map uses OpenStreetMap tiles through OpenFreeMap, and that backup does not set a Google cookie.",
        },
      ],
    },
    {
      id: "posthog",
      title: "PostHog (product analytics, not ads)",
      blocks: [
        {
          type: "p",
          text: "On the website and in the iPhone and Android app, PostHog loads only after you tap Allow analytics. Until then: or if you choose Essential: we do not initialize PostHog or session replay. If you allow it, PostHog records page views, in-app clicks, and privacy-masked session replay on the website. Replay stays off in the app unless a separate switch is on. It may set a first-party cookie on this site and send events through this site’s /ingest path (proxied to PostHog in the US). Passwords and form fields are masked. This is not an advertising or remarketing cookie.",
        },
      ],
    },
    {
      id: "optional",
      title: "Optional / advertising",
      blocks: [
        {
          type: "p",
          text: "KidEase does not set advertising, social, or cross-site marketing cookies. We do not run a Facebook pixel, Google Ads tag, or similar. Optional product analytics is not advertising; the website banner is how you allow or decline it.",
        },
      ],
    },
    {
      id: "control",
      title: "How to control them",
      blocks: [
        {
          type: "ul",
          items: [
            "Analytics on the website: tap Essential or Allow analytics on the banner. To choose again, clear this site’s data for kidease.ca.",
            "Browser settings: block or delete cookies and site data for kidease.ca.",
            "Location: OS or browser permission, or “Not now” in the app. Details are in Privacy → Location.",
            "Account: Delete account removes your profile and family data. Billing records stay for tax law. Fraud and security logs stay. It does not clear cookies already on this device until you sign out or clear site data.",
            "Map: KidEase loads Google Maps when a map is shown. Google may set a cookie. If that map does not load, KidEase uses OpenStreetMap through OpenFreeMap, which does not set a Google cookie.",
          ],
        },
      ],
    },
  ],
  contactLead: "Cookie questions:",
  disclaimer: DISCLAIMER_EN,
};

export const COOKIES_FR: LegalDoc = {
  kicker: "Témoins",
  title: "Politique sur les témoins",
  updated: UPDATED_FR,
  intro: [
    "Cette page dresse la liste des témoins et du stockage similaire. Elle complète l’avis de confidentialité.",
    "Nous n’utilisons pas de témoins publicitaires, de pixels ni de traceurs marketing. Sur le site web et dans l’appli iPhone et Android, l’analytique facultative (PostHog) se charge seulement après Autoriser l’analytique. Les témoins essentiels fonctionnent si vous choisissez Essentiel. Nous gardons votre choix sur cet appareil. Les rapports de plantage (Sentry) du site web et de l’appli attendent le même choix. Les témoins ne gardent pas le nom, la date de naissance ni la santé d’un enfant.",
  ],
  sections: [
    {
      id: "essential",
      title: "Témoins essentiels (nécessaires au site)",
      blocks: [
        {
          type: "ul",
          items: [
            "Témoins de session Better Auth sur ce site (première partie, Secure). Ils vous gardent connecté.",
            "Un témoin de vérification en deux étapes, lorsque cette étape est active.",
            "Ils sont strictement nécessaires. Les bloquer vous déconnecte.",
          ],
        },
      ],
    },
    {
      id: "local",
      title: "Stockage local et de session (cet appareil)",
      blocks: [
        {
          type: "p",
          text: "Le navigateur peut aussi garder de petits réglages. Ce ne sont pas des profils publicitaires.",
        },
        {
          type: "ul",
          items: [
            "Langue, unité de distance, style de carte, préférence pour les fiches en direct.",
            "Choix de position et dernier point de recherche.",
            "Dernier rôle utilisé (parent ou direction).",
            "Centres récemment ouverts et cache de recherche temporaire.",
            "Un identifiant de session pour la télémétrie de recherche (géohachage grossier seulement).",
            "Un jeton de connexion en stockage de session sur certains hôtes d’aperçu.",
            "Votre choix d’analytique (Essentiel ou Autoriser), enregistré sous kidease-analytics-consent, pour ne pas redemander à chaque visite. Dans l’appli, une copie est gardée dans les réglages de l’appli.",
            "Si vous avez autorisé l’analytique, PostHog peut garder un identifiant de visiteur pour relier les pages vues et le replay masqué.",
          ],
        },
      ],
    },
    {
      id: "google",
      title: "Carte (Google Maps, fonctionnelle)",
      blocks: [
        {
          type: "p",
          text: "Quand une carte s’affiche, votre navigateur charge Google Maps pour montrer les centres sur une carte. Google peut déposer un témoin. Nous n’utilisons pas les balises Google Ads ni de pixels de reciblage. Si Google Maps ne charge pas, la carte utilise les tuiles OpenStreetMap via OpenFreeMap, et cette relève ne dépose pas de témoin Google.",
        },
      ],
    },
    {
      id: "posthog",
      title: "PostHog (analytique produit, pas de publicité)",
      blocks: [
        {
          type: "p",
          text: "Sur le site web et dans l’appli iPhone et Android, PostHog se charge seulement après Autoriser l’analytique. Avant cela: ou si vous choisissez Essentiel: nous n’initialisons ni PostHog ni le replay. Si vous l’autorisez, PostHog enregistre les pages vues, les clics et, sur le site web, un replay masqué. Le replay reste éteint dans l’appli sauf si un interrupteur séparé est ouvert. Il peut déposer un témoin de première partie et envoyer les événements par le chemin /ingest de ce site (relayé vers PostHog aux États-Unis). Les mots de passe et les champs de formulaire sont masqués. Ce n’est pas un témoin publicitaire.",
        },
      ],
    },
    {
      id: "optional",
      title: "Facultatif / publicité",
      blocks: [
        {
          type: "p",
          text: "KidEase ne dépose pas de témoins publicitaires, sociaux ou marketing intersites. Pas de pixel Facebook ni de balise Google Ads. L’analytique produit n’est pas de la publicité; la bannière du site sert à l’autoriser ou à la refuser.",
        },
      ],
    },
    {
      id: "control",
      title: "Comment les contrôler",
      blocks: [
        {
          type: "ul",
          items: [
            "Analytique sur le site : Essentiel ou Autoriser l’analytique sur la bannière. Pour choisir de nouveau, effacez les données de kidease.ca.",
            "Réglages du navigateur : bloquer ou supprimer les témoins de kidease.ca.",
            "Position : permission du système ou « Pas maintenant ». Détails dans Confidentialité → Position.",
            "Compte : supprimer le compte efface le profil et les données familiales. Les dossiers de facturation restent pour la loi fiscale. Les journaux de fraude et de sécurité restent. Les témoins sur cet appareil restent jusqu’à la déconnexion ou l’effacement du site.",
            "Carte : KidEase charge Google Maps quand une carte s’affiche. Google peut déposer un témoin. Si cette carte ne charge pas, KidEase utilise OpenStreetMap via OpenFreeMap, qui ne dépose pas de témoin Google.",
          ],
        },
      ],
    },
  ],
  contactLead: "Questions sur les témoins :",
  disclaimer: DISCLAIMER_FR,
};

export const TERMS_EN: LegalDoc = {
  kicker: "Terms",
  title: "Terms of use",
  updated: UPDATED_EN,
  intro: [
    "These terms cover kidease.ca and the KidEase app. They are a two-sided marketplace: parents look for licensed care; centre directors list and manage a centre. KidEase is the platform, not the child care provider.",
  ],
  sections: [
    {
      id: "role",
      title: "KidEase’s role",
      blocks: [
        {
          type: "ul",
          items: [
            "We run a Canada-wide directory and enrolment tool for provincially or territorially licensed centres. We do not invent licences or registry numbers.",
            "We are not the care provider, employer, or insurer. Your service agreement, ratios, programming, and daily care are with the centre.",
            "Unclaimed cards may show public-registry facts and a storefront photo. Live (claimed) listings show spots and fees the director entered. Always confirm with the centre before you enrol.",
            "We may approve, pause, or remove a listing if a centre is unlicensed, a licence lapses, or these terms are broken.",
          ],
        },
      ],
    },
    {
      id: "accounts",
      title: "Accounts: 18 and over",
      blocks: [
        {
          type: "ul",
          items: [
            "You must be 18 or older to create an account (parent, guardian, or centre director).",
            "Keep your email and password to yourself. You are responsible for activity on your account.",
            "Only add a child you have the legal right to enrol. You can delete that profile. A centre sees health details only after you enrol or confirm a share.",
          ],
        },
      ],
    },
    {
      id: "listings",
      title: "Listing accuracy and licence claims",
      blocks: [
        {
          type: "ul",
          items: [
            "Directors who claim a listing warrant that they operate that licensed centre and that the licence photo and licence number are genuine.",
            "Spots, hours, fees, photos, and amenities must stay reasonably current. Do not invent a fee or an open spot.",
            "KidEase may check a claim against the provincial or territorial registry. A false claim, a borrowed licence, or an unlicensed operation can lead to immediate suspension of the listing and the director account.",
            "Parents: registry data and Google bits can lag. Treat KidEase as a starting point, not a government certificate.",
            "Listings are ordered by distance, search match, and data quality. No centre can pay to rank higher.",
          ],
        },
      ],
    },
    {
      id: "use",
      title: "Acceptable use",
      blocks: [
        {
          type: "ul",
          items: [
            "Do not scrape the directory, overload the service, or bypass sign-in.",
            "Do not harass families or staff, post other people’s children, or send illegal or sexual content.",
            "Do not use parent or child details you receive for advertising lists or resale.",
            "Do not pretend to be another centre or a licensing officer.",
            "We may remove content or close an account that breaks these rules.",
          ],
        },
      ],
    },
    {
      id: "photos",
      title: "Photos and content licence",
      blocks: [
        {
          type: "p",
          text: "If you upload a storefront photo, interior photos, a licence image, a profile photo, or listing text, you keep ownership. You grant KidEase a non-exclusive licence to host, display, and resize that content so the listing and the app work in Canada. You confirm you have the right to upload it (including any faces of staff or children). We may refuse or take down a photo that is misleading, unsafe, or not yours.",
        },
      ],
    },
    {
      id: "pay",
      title: "Deposits and refunds",
      blocks: [
        {
          type: "ul",
          items: [
            "In-app deposits, when offered, hold a spot after the centre accepts a request. Refunds follow that centre’s policy.",
            "Cards, Apple Pay, and Google Pay are processed by Stripe. KidEase does not store full card numbers.",
            "A parent can note an Interac e-Transfer on the pay page. KidEase stores that note as waiting. The pay page cannot mark the transfer paid.",
            "To ask for a refund or to dispute a charge, email support@kidease.ca. Name the centre and the date. Card refunds go through Stripe after KidEase staff review the request.",
          ],
        },
      ],
    },
    {
      id: "liability",
      title: "Liability and indemnity (small business)",
      blocks: [
        {
          type: "ul",
          items: [
            "The platform is provided as a directory and messaging tool. We do not warrant that a listing is complete, that a spot is still open, or that a centre will accept your child.",
            "To the extent Canadian law allows, KidEase is not liable for care incidents, waitlists, fees charged by a centre, or decisions a centre or parent makes after they meet.",
            "If we are liable for something we control (for example a confirmed billing error on our side), our aggregate responsibility is limited to the fees you actually paid to KidEase in the twelve months before the claim: or fifty Canadian dollars if you paid us nothing. This does not limit liability that Manitoba or Canada does not let us limit (including fraud or bodily injury we cause).",
            "You agree to indemnify KidEase against claims that arise from content you upload, a false licence claim, or misuse of family information you received on the platform.",
            "Parents and centres remain responsible for their own insurance, licensing, and duty of care.",
          ],
        },
      ],
    },
    {
      id: "suspend",
      title: "Suspension",
      blocks: [
        {
          type: "p",
          text: "We may suspend a listing or account for a false claim, an expired or missing licence, abuse, or a serious privacy breach. We will email the address on the account when we can. Repeat or serious cases may be closed without a further listing.",
        },
      ],
    },
    {
      id: "law",
      title: "Manitoba and Canada",
      blocks: [
        {
          type: "p",
          text: "These terms are governed by the laws of Manitoba and Canada. Courts in Manitoba have venue, except where a consumer-protection rule in your province requires otherwise.",
        },
      ],
    },
    {
      id: "changes",
      title: "Changes",
      blocks: [
        {
          type: "p",
          text: "We will post a new effective date on this page when the terms change. Continued use after that date means you accept the update. For a material change we will also email the address on the account when we have one.",
        },
      ],
    },
  ],
  contactLead: "Terms questions:",
  disclaimer: DISCLAIMER_EN,
};

export const TERMS_FR: LegalDoc = {
  kicker: "Conditions",
  title: "Conditions d’utilisation",
  updated: UPDATED_FR,
  intro: [
    "Ces conditions couvrent kidease.ca et l’appli KidEase. Il s’agit d’une place de marché à deux côtés : les parents cherchent une garde permise; les directions publient et gèrent un centre. KidEase est la plateforme, pas le fournisseur de garde.",
  ],
  sections: [
    {
      id: "role",
      title: "Rôle de KidEase",
      blocks: [
        {
          type: "ul",
          items: [
            "Nous tenons un répertoire pancanadien et un outil d’inscription pour des centres permis (permis provincial ou territorial). Nous n’inventons pas de permis ni de numéros de registre.",
            "Nous ne sommes pas le fournisseur, l’employeur ni l’assureur. Le contrat de garde est avec le centre.",
            "Les fiches non réclamées peuvent montrer des faits de registre public. Les fiches en direct montrent les places et tarifs saisis par la direction. Vérifiez toujours auprès du centre.",
            "Nous pouvons approuver, suspendre ou retirer une fiche si le centre n’est pas permis, si le permis expire ou si ces conditions sont rompues.",
          ],
        },
      ],
    },
    {
      id: "accounts",
      title: "Comptes: 18 ans et plus",
      blocks: [
        {
          type: "ul",
          items: [
            "Vous devez avoir 18 ans ou plus pour créer un compte (parent, tuteur ou direction).",
            "Gardez votre courriel et votre mot de passe pour vous. Vous êtes responsable de l’activité sur le compte.",
            "N’ajoutez qu’un enfant dont vous avez la charge. Vous pouvez effacer ce profil. Un centre voit les détails de santé seulement après une inscription ou un partage confirmé.",
          ],
        },
      ],
    },
    {
      id: "listings",
      title: "Exactitude des fiches et permis",
      blocks: [
        {
          type: "ul",
          items: [
            "La direction qui revendique une fiche déclare exploiter ce centre permis et que la photo et le numéro de permis sont authentiques.",
            "Places, heures, tarifs, photos et services doivent rester raisonnablement à jour. N’inventez pas un tarif ni une place.",
            "KidEase peut vérifier une revendication auprès du registre. Une fausse revendication, un permis emprunté ou un service sans permis peut entraîner la suspension immédiate de la fiche et du compte.",
            "Parents : les registres et les données Google peuvent être en retard. KidEase est un point de départ, pas un certificat gouvernemental.",
            "Les fiches sont classées selon la distance, la recherche et la qualité des données. Aucun centre ne peut payer pour être mieux classé.",
          ],
        },
      ],
    },
    {
      id: "use",
      title: "Usage acceptable",
      blocks: [
        {
          type: "ul",
          items: [
            "Ne moissonnez pas le répertoire, ne surchargez pas le service et ne contournez pas la connexion.",
            "Pas de harcèlement, pas de publication d’enfants d’autrui, pas de contenu illégal ou sexuel.",
            "N’utilisez pas les détails familiaux reçus pour des listes publicitaires ou la revente.",
            "Ne vous faites pas passer pour un autre centre ou un agent de permis.",
            "Nous pouvons retirer du contenu ou fermer un compte qui enfreint ces règles.",
          ],
        },
      ],
    },
    {
      id: "photos",
      title: "Photos et licence de contenu",
      blocks: [
        {
          type: "p",
          text: "Si vous téléversez une devanture, des photos intérieures, une image de permis, une photo de profil ou du texte, vous en restez titulaire. Vous accordez à KidEase une licence non exclusive pour héberger, afficher et redimensionner ce contenu afin que la fiche et l’appli fonctionnent au Canada. Vous confirmez avoir le droit de le téléverser. Nous pouvons refuser ou retirer une photo trompeuse, non sécuritaire ou qui ne vous appartient pas.",
        },
      ],
    },
    {
      id: "pay",
      title: "Dépôts et remboursements",
      blocks: [
        {
          type: "ul",
          items: [
            "Les dépôts dans l’appli, le cas échéant, retiennent une place après acceptation. Les remboursements suivent la politique du centre.",
            "Les paiements par carte, Apple Pay et Google Pay sont traités par Stripe. KidEase ne conserve pas les numéros complets.",
            "Un parent peut noter un virement Interac sur la page de paiement. KidEase garde cette note en attente. La page de paiement ne peut pas marquer le virement payé.",
            "Pour un remboursement ou une contestation, écrivez à support@kidease.ca. Nommez le centre et la date. Les remboursements par carte passent par Stripe après examen par le personnel KidEase.",
          ],
        },
      ],
    },
    {
      id: "liability",
      title: "Responsabilité et indemnisation (PME)",
      blocks: [
        {
          type: "ul",
          items: [
            "La plateforme est un répertoire et un outil de messages. Nous ne garantissons pas qu’une fiche est complète, qu’une place est encore ouverte ou qu’un centre acceptera votre enfant.",
            "Dans la mesure permise par le droit canadien, KidEase n’est pas responsable des incidents de garde, des listes d’attente, des tarifs du centre, ni des décisions prises après une rencontre.",
            "Si nous sommes responsables de quelque chose que nous contrôlons (par exemple une erreur de facturation confirmée de notre côté), notre responsabilité globale est limitée aux frais que vous nous avez réellement versés au cours des douze mois précédents: ou cinquante dollars canadiens si vous ne nous avez rien versé. Cela ne limite pas la responsabilité que le Manitoba ou le Canada nous interdit de limiter.",
            "Vous indemnisez KidEase contre les réclamations liées au contenu que vous téléversez, à une fausse revendication de permis ou à l’usage abusif de renseignements familiaux reçus sur la plateforme.",
            "Parents et centres restent responsables de leurs assurances, permis et devoir de diligence.",
          ],
        },
      ],
    },
    {
      id: "suspend",
      title: "Suspension",
      blocks: [
        {
          type: "p",
          text: "Nous pouvons suspendre une fiche ou un compte pour une fausse revendication, un permis expiré ou manquant, un abus ou une atteinte grave à la vie privée. Nous écrirons à l’adresse du compte lorsque c’est possible.",
        },
      ],
    },
    {
      id: "law",
      title: "Manitoba et Canada",
      blocks: [
        {
          type: "p",
          text: "Le droit du Manitoba et du Canada s’applique. Les tribunaux du Manitoba sont compétents, sauf si une règle de protection du consommateur de votre province l’exige autrement.",
        },
      ],
    },
    {
      id: "changes",
      title: "Modifications",
      blocks: [
        {
          type: "p",
          text: "Nous afficherons une nouvelle date ici. Continuer d’utiliser le service après cette date vaut acceptation. Pour un changement important, nous enverrons aussi un courriel si nous avons une adresse.",
        },
      ],
    },
  ],
  contactLead: "Questions sur les conditions :",
  disclaimer: DISCLAIMER_FR,
};

// Legal v2 (Nov 2026 audit): appended sections. Later ids replace earlier ones with the same id.
function withV2(doc: LegalDoc, add: LegalSection[], updated: string): LegalDoc {
  const ids = new Set(add.map((x) => x.id));
  return { ...doc, updated, sections: [...doc.sections.filter((x) => !ids.has(x.id)), ...add] };
}
const V2_EN = "Effective 3 November 2026 · KidEase · Canada";
const V2_FR = "En vigueur le 3 novembre 2026 · KidEase · Canada";
export const PRIVACY_V2_EN = withV2(PRIVACY_EN, PRIVACY_ADD_EN, V2_EN);
export const PRIVACY_V2_FR = withV2(PRIVACY_FR, PRIVACY_ADD_FR, V2_FR);
export const COOKIES_V2_EN = withV2(COOKIES_EN, COOKIES_ADD_EN, V2_EN);
export const COOKIES_V2_FR = withV2(COOKIES_FR, COOKIES_ADD_FR, V2_FR);
export const TERMS_V2_EN = withV2(TERMS_EN, TERMS_ADD_EN, V2_EN);
export const TERMS_V2_FR = withV2(TERMS_FR, TERMS_ADD_FR, V2_FR);
