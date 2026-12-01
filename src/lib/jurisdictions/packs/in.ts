/**
 * INDIA legal pack - DRAFT. Requires review by Indian counsel before launch.
 * English and Hindi (Hindi is a draft translation pending native review).
 * Behind FEATURE_JURISDICTION_IN (default off).
 *
 * Strict separation: nothing in this file is shared with, copied from, or
 * imported from the Canadian pack. scripts/jurisdictions.test.mjs fails if a
 * Canadian sentence or Canadian law name appears here.
 *
 * Never invent officer details. Grievance Officer fields come from the
 * registry and stay TODO_OWNER until Kyle supplies them.
 */
import type { LegalDoc } from "../../legal-copy";
import type { CountryPack, PackUi } from "./types.ts";

const p = (text: string) => ({ type: "p" as const, text });
const ul = (items: string[]) => ({ type: "ul" as const, items });

const DRAFT_EN = "Draft — requires review by Indian counsel before launch.";
const DRAFT_HI = "मसौदा — लॉन्च से पहले भारतीय वकील द्वारा समीक्षा आवश्यक।";
const UPD_EN = "Draft, not in force · KidEase · India";
const UPD_HI = "मसौदा, अभी लागू नहीं · KidEase · भारत";
const DISC_EN =
  "Plain-language draft. It is not legal advice and is not in force. Statute references are to the Digital Personal Data Protection Act, 2023 (DPDP Act) and the DPDP Rules, 2025, for Indian counsel to confirm.";
const DISC_HI =
  "सरल भाषा में मसौदा। यह कानूनी सलाह नहीं है और अभी लागू नहीं है। धाराओं के संदर्भ डिजिटल व्यक्तिगत डेटा संरक्षण अधिनियम, 2023 (DPDP अधिनियम) और DPDP नियम, 2025 के हैं, जिनकी पुष्टि भारतीय वकील करेंगे।";

/* ---------------- Terms of use (India) ---------------- */
const TERMS_EN: LegalDoc = {
  kicker: DRAFT_EN,
  title: "Terms of use for users in India",
  updated: UPD_EN,
  intro: [
    "These terms apply if you live in India, and to any booking with a daycare or crèche located in India.",
    "KidEase is a website and app that helps parents find daycares and crèches and contact them. KidEase does not look after children.",
  ],
  sections: [
    { id: "entity", title: "Who you contract with", blocks: [p("The Indian contracting entity will be named here before launch.")] },
    {
      id: "eligibility",
      title: "Who can use KidEase",
      blocks: [ul(["You must be 18 or older to open an account.", "A parent or lawful guardian adds a child's details. A child cannot open an account."])],
    },
    {
      id: "daycares",
      title: "Daycares and crèches",
      blocks: [
        ul([
          "Each daycare or crèche is responsible for its own registration, staff, safety, fees and the care it gives, under the rules of its state.",
          "A listing shows only facts that come from the daycare or an official source. Check fees and openings with the daycare.",
          "A daycare's rules follow the state where it is located. Those rules are shown on the listing when we have a sourced link.",
        ]),
      ],
    },
    {
      id: "bookings",
      title: "Bookings and payments",
      blocks: [
        ul([
          "Online payment is not available in India yet. KidEase does not charge you anything in India today.",
          "When payment opens, prices will be charged in Indian rupees (INR) and the payment partner will be named here first.",
          "A booking with a daycare in India is governed by Indian rules, wherever you live.",
        ]),
      ],
    },
    {
      id: "conduct",
      title: "Your conduct",
      blocks: [ul(["Give true information.", "Do not post photos of other people's children.", "Do not harass, threaten, or impersonate anyone.", "Do not upload unlawful content."])],
    },
    {
      id: "content",
      title: "Content and takedown",
      blocks: [p("If you see content that is unlawful or harms a child, tell the Grievance Officer. We acknowledge within 24 hours and act on it within 15 days.")],
    },
    {
      id: "ads",
      title: "No ads aimed at children",
      blocks: [p("KidEase shows no advertising directed at children and does not track or profile children.")],
    },
    {
      id: "liability",
      title: "Limits of our responsibility",
      blocks: [p("KidEase is a tool to find and contact daycares. To the extent Indian law allows, we are not responsible for the care a daycare gives. Indian counsel will finalise this clause.")],
    },
    { id: "changes", title: "Changes", blocks: [p("We will tell you before a material change takes effect, in the app and by email if we have your address.")] },
    { id: "law", title: "Governing law", blocks: [p("The laws of India. Courts and dispute steps will be confirmed by Indian counsel before launch.")] },
    { id: "language", title: "Language", blocks: [p("These terms are in English and Hindi. If they differ, Indian counsel will decide which version controls before launch.")] },
  ],
  contactLead: "Questions or complaints: contact the Grievance Officer.",
  disclaimer: DISC_EN,
};

const TERMS_HI: LegalDoc = {
  kicker: DRAFT_HI,
  title: "भारत में उपयोगकर्ताओं के लिए उपयोग की शर्तें",
  updated: UPD_HI,
  intro: [
    "ये शर्तें तब लागू होती हैं जब आप भारत में रहते हैं, और भारत में स्थित किसी डेकेयर या क्रेच की हर बुकिंग पर।",
    "KidEase एक वेबसाइट और ऐप है जो माता-पिता को डेकेयर और क्रेच ढूँढने और उनसे संपर्क करने में मदद करता है। KidEase बच्चों की देखभाल नहीं करता।",
  ],
  sections: [
    { id: "entity", title: "आपका अनुबंध किससे है", blocks: [p("भारतीय अनुबंध इकाई का नाम लॉन्च से पहले यहाँ दिया जाएगा।")] },
    {
      id: "eligibility",
      title: "KidEase कौन उपयोग कर सकता है",
      blocks: [ul(["खाता खोलने के लिए आपकी आयु 18 वर्ष या अधिक होनी चाहिए।", "बच्चे की जानकारी माता-पिता या कानूनी अभिभावक जोड़ते हैं। बच्चा खाता नहीं खोल सकता।"])],
    },
    {
      id: "daycares",
      title: "डेकेयर और क्रेच",
      blocks: [
        ul([
          "हर डेकेयर या क्रेच अपने राज्य के नियमों के तहत अपने पंजीकरण, कर्मचारियों, सुरक्षा, शुल्क और देखभाल के लिए स्वयं ज़िम्मेदार है।",
          "लिस्टिंग में केवल वही तथ्य दिखते हैं जो डेकेयर या किसी आधिकारिक स्रोत से आते हैं। शुल्क और खाली जगह की पुष्टि डेकेयर से करें।",
          "डेकेयर के नियम उस राज्य के अनुसार होते हैं जहाँ वह स्थित है। स्रोत वाला लिंक होने पर वे नियम लिस्टिंग पर दिखाए जाते हैं।",
        ]),
      ],
    },
    {
      id: "bookings",
      title: "बुकिंग और भुगतान",
      blocks: [
        ul([
          "भारत में अभी ऑनलाइन भुगतान उपलब्ध नहीं है। KidEase आज भारत में आपसे कोई शुल्क नहीं लेता।",
          "भुगतान शुरू होने पर कीमतें भारतीय रुपये (INR) में ली जाएँगी और भुगतान भागीदार का नाम पहले यहाँ बताया जाएगा।",
          "भारत के किसी डेकेयर के साथ बुकिंग पर भारतीय नियम लागू होते हैं, चाहे आप कहीं भी रहते हों।",
        ]),
      ],
    },
    {
      id: "conduct",
      title: "आपका आचरण",
      blocks: [ul(["सही जानकारी दें।", "दूसरों के बच्चों की तस्वीरें पोस्ट न करें।", "किसी को परेशान, धमकी या उसका रूप धारण न करें।", "गैरकानूनी सामग्री अपलोड न करें।"])],
    },
    {
      id: "content",
      title: "सामग्री और हटाना",
      blocks: [p("अगर आपको कोई गैरकानूनी या बच्चे को नुकसान पहुँचाने वाली सामग्री दिखे, तो शिकायत अधिकारी को बताएँ। हम 24 घंटे में पावती देते हैं और 15 दिनों में कार्रवाई करते हैं।")],
    },
    {
      id: "ads",
      title: "बच्चों के लिए कोई विज्ञापन नहीं",
      blocks: [p("KidEase बच्चों को लक्षित कोई विज्ञापन नहीं दिखाता और बच्चों को ट्रैक या प्रोफ़ाइल नहीं करता।")],
    },
    {
      id: "liability",
      title: "हमारी ज़िम्मेदारी की सीमाएँ",
      blocks: [p("KidEase डेकेयर ढूँढने और उनसे संपर्क करने का साधन है। भारतीय कानून जितनी अनुमति देता है, उस हद तक हम डेकेयर द्वारा दी गई देखभाल के लिए ज़िम्मेदार नहीं हैं। यह धारा भारतीय वकील अंतिम रूप देंगे।")],
    },
    { id: "changes", title: "बदलाव", blocks: [p("किसी बड़े बदलाव के लागू होने से पहले हम ऐप में, और आपका ईमेल होने पर ईमेल से, आपको बताएँगे।")] },
    { id: "law", title: "लागू कानून", blocks: [p("भारत के कानून। न्यायालय और विवाद के चरण लॉन्च से पहले भारतीय वकील तय करेंगे।")] },
    { id: "language", title: "भाषा", blocks: [p("ये शर्तें अंग्रेज़ी और हिंदी में हैं। अंतर होने पर कौन-सा संस्करण मान्य होगा, यह लॉन्च से पहले भारतीय वकील तय करेंगे।")] },
  ],
  contactLead: "प्रश्न या शिकायत: शिकायत अधिकारी से संपर्क करें।",
  disclaimer: DISC_HI,
};

/* ---------------- Privacy notice (India, DPDP Act s. 5) ---------------- */
const PRIVACY_EN: LegalDoc = {
  kicker: DRAFT_EN,
  title: "Privacy notice for users in India",
  updated: UPD_EN,
  intro: [
    "This notice explains what personal data KidEase collects in India, why, and your rights under the Digital Personal Data Protection Act, 2023.",
  ],
  sections: [
    {
      id: "fiduciary",
      title: "Who is the data fiduciary",
      blocks: [p("KidEase decides why and how your personal data is processed, so it is the data fiduciary. The Indian legal entity will be named here before launch. Contact: the Grievance Officer below.")],
    },
    {
      id: "collect",
      title: "What we collect",
      blocks: [
        ul([
          "Account: name, email, phone if you add it, city and state.",
          "Child: first name, birth month and year, and care needs a parent chooses to share.",
          "Messages and tour or booking requests you send to a daycare.",
          "Device and security data: IP address, browser type, and sign-in times.",
        ]),
      ],
    },
    {
      id: "purposes",
      title: "Why we use it",
      blocks: [
        ul([
          "To run your account and show daycares near you.",
          "To send your requests and messages to the daycare you choose.",
          "To keep KidEase safe and stop fraud and abuse.",
          "To send product news only if you say yes. You can say no and still use KidEase.",
        ]),
        p("We ask for your consent for each purpose. Some uses are allowed by law without consent, such as meeting a legal duty. Counsel will list those here."),
      ],
    },
    {
      id: "children",
      title: "Children's data",
      blocks: [
        ul([
          "Under Indian law a child is anyone under 18.",
          "We process a child's data only after verifiable consent from a parent or lawful guardian.",
          "We do not track children, monitor their behaviour, or show them targeted ads.",
          "We run no analytics on child records and place no ads near child data.",
        ]),
      ],
    },
    {
      id: "rights",
      title: "Your rights",
      blocks: [
        ul([
          "Access: ask for a summary of your data and how it is used (s. 11).",
          "Correction and erasure: ask us to correct, complete, update, or erase your data (s. 12).",
          "Grievance: complain to our Grievance Officer and get a reply (s. 13).",
          "Nominate: name a person to act for you if you die or cannot act (s. 14).",
          "After using our grievance process, you may complain to the Data Protection Board of India.",
        ]),
      ],
    },
    {
      id: "withdraw",
      title: "Withdrawing consent",
      blocks: [p("You can withdraw consent at any time, as easily as you gave it, in Account settings or by writing to the Grievance Officer. We then stop that use, unless a law requires us to keep the data.")],
    },
    {
      id: "breach",
      title: "If there is a data breach",
      blocks: [p("We will tell each affected user and the Data Protection Board of India without delay, and send the Board a detailed report within 72 hours.")],
    },
    {
      id: "retention",
      title: "How long we keep data",
      blocks: [p("We erase personal data when it is no longer needed for the purpose you agreed to, or when you withdraw consent, unless a law requires us to keep it. Exact periods will be set out here after counsel review.")],
    },
    {
      id: "transfer",
      title: "Where data is stored",
      blocks: [p("Data is stored in the United States by our hosting and service providers, under contract. We will not transfer data to a country the Government of India restricts.")],
    },
    {
      id: "cookies",
      title: "Cookies",
      blocks: [p("We use cookies needed to sign you in and keep KidEase secure. Optional analytics cookies are used only if you allow them, and never on screens that show child data.")],
    },
    { id: "changes", title: "Changes to this notice", blocks: [p("We will tell you before a material change and ask again where consent is needed.")] },
  ],
  contactLead: "Privacy questions and complaints: contact the Grievance Officer.",
  disclaimer: DISC_EN,
};

const PRIVACY_HI: LegalDoc = {
  kicker: DRAFT_HI,
  title: "भारत में उपयोगकर्ताओं के लिए गोपनीयता सूचना",
  updated: UPD_HI,
  intro: ["यह सूचना बताती है कि KidEase भारत में कौन-सा व्यक्तिगत डेटा एकत्र करता है, क्यों, और डिजिटल व्यक्तिगत डेटा संरक्षण अधिनियम, 2023 के तहत आपके अधिकार क्या हैं।"],
  sections: [
    {
      id: "fiduciary",
      title: "डेटा फ़िड्यूशियरी कौन है",
      blocks: [p("आपके व्यक्तिगत डेटा को क्यों और कैसे संसाधित किया जाए, यह KidEase तय करता है, इसलिए वह डेटा फ़िड्यूशियरी है। भारतीय कानूनी इकाई का नाम लॉन्च से पहले यहाँ दिया जाएगा। संपर्क: नीचे दिए गए शिकायत अधिकारी।")],
    },
    {
      id: "collect",
      title: "हम क्या एकत्र करते हैं",
      blocks: [
        ul([
          "खाता: नाम, ईमेल, फ़ोन (यदि आप जोड़ें), शहर और राज्य।",
          "बच्चा: पहला नाम, जन्म का महीना और वर्ष, और देखभाल की ज़रूरतें जो माता-पिता साझा करना चुनें।",
          "डेकेयर को भेजे गए आपके संदेश और विज़िट या बुकिंग अनुरोध।",
          "डिवाइस और सुरक्षा डेटा: IP पता, ब्राउज़र का प्रकार और साइन-इन का समय।",
        ]),
      ],
    },
    {
      id: "purposes",
      title: "हम इसका उपयोग क्यों करते हैं",
      blocks: [
        ul([
          "आपका खाता चलाने और आपके पास के डेकेयर दिखाने के लिए।",
          "आपके अनुरोध और संदेश आपके चुने हुए डेकेयर तक पहुँचाने के लिए।",
          "KidEase को सुरक्षित रखने और धोखाधड़ी व दुरुपयोग रोकने के लिए।",
          "उत्पाद से जुड़ी खबरें केवल आपकी हाँ होने पर भेजने के लिए। आप मना करके भी KidEase का उपयोग कर सकते हैं।",
        ]),
        p("हम हर उद्देश्य के लिए आपकी सहमति माँगते हैं। कुछ उपयोग कानून बिना सहमति के भी अनुमति देता है, जैसे कानूनी दायित्व पूरा करना। वकील उन्हें यहाँ सूचीबद्ध करेंगे।"),
      ],
    },
    {
      id: "children",
      title: "बच्चों का डेटा",
      blocks: [
        ul([
          "भारतीय कानून में 18 वर्ष से कम आयु का हर व्यक्ति बच्चा है।",
          "हम बच्चे का डेटा केवल माता-पिता या कानूनी अभिभावक की सत्यापन योग्य सहमति के बाद ही संसाधित करते हैं।",
          "हम बच्चों को ट्रैक नहीं करते, उनके व्यवहार की निगरानी नहीं करते और उन्हें लक्षित विज्ञापन नहीं दिखाते।",
          "हम बच्चों के रिकॉर्ड पर कोई एनालिटिक्स नहीं चलाते और बच्चों के डेटा के पास कोई विज्ञापन नहीं रखते।",
        ]),
      ],
    },
    {
      id: "rights",
      title: "आपके अधिकार",
      blocks: [
        ul([
          "पहुँच: अपने डेटा और उसके उपयोग का सारांश माँगें (धारा 11)।",
          "सुधार और मिटाना: अपने डेटा को सुधारने, पूरा करने, अद्यतन करने या मिटाने के लिए कहें (धारा 12)।",
          "शिकायत: हमारे शिकायत अधिकारी से शिकायत करें और उत्तर पाएँ (धारा 13)।",
          "नामांकन: अपनी मृत्यु या असमर्थता की स्थिति में अपनी ओर से कार्य करने के लिए किसी व्यक्ति को नामित करें (धारा 14)।",
          "हमारी शिकायत प्रक्रिया के बाद, आप भारतीय डेटा संरक्षण बोर्ड से शिकायत कर सकते हैं।",
        ]),
      ],
    },
    {
      id: "withdraw",
      title: "सहमति वापस लेना",
      blocks: [p("आप किसी भी समय, उतनी ही आसानी से जितनी आसानी से दी थी, खाता सेटिंग में या शिकायत अधिकारी को लिखकर सहमति वापस ले सकते हैं। फिर हम वह उपयोग बंद कर देते हैं, जब तक कि किसी कानून के तहत डेटा रखना ज़रूरी न हो।")],
    },
    {
      id: "breach",
      title: "डेटा उल्लंघन होने पर",
      blocks: [p("हम हर प्रभावित उपयोगकर्ता और भारतीय डेटा संरक्षण बोर्ड को बिना देरी के बताएँगे, और 72 घंटों के भीतर बोर्ड को विस्तृत रिपोर्ट भेजेंगे।")],
    },
    {
      id: "retention",
      title: "हम डेटा कितने समय तक रखते हैं",
      blocks: [p("जब व्यक्तिगत डेटा आपकी सहमति वाले उद्देश्य के लिए ज़रूरी न रहे, या आप सहमति वापस ले लें, तो हम उसे मिटा देते हैं, जब तक कि किसी कानून के तहत रखना ज़रूरी न हो। सटीक अवधि वकील की समीक्षा के बाद यहाँ बताई जाएगी।")],
    },
    {
      id: "transfer",
      title: "डेटा कहाँ संग्रहीत होता है",
      blocks: [p("डेटा संयुक्त राज्य अमेरिका में हमारे होस्टिंग और सेवा प्रदाताओं द्वारा अनुबंध के तहत संग्रहीत किया जाता है। हम ऐसे किसी देश में डेटा नहीं भेजेंगे जिस पर भारत सरकार ने रोक लगाई हो।")],
    },
    {
      id: "cookies",
      title: "कुकीज़",
      blocks: [p("हम साइन-इन और सुरक्षा के लिए ज़रूरी कुकीज़ का उपयोग करते हैं। वैकल्पिक एनालिटिक्स कुकीज़ केवल आपकी अनुमति से उपयोग होती हैं, और बच्चों का डेटा दिखाने वाली स्क्रीन पर कभी नहीं।")],
    },
    { id: "changes", title: "इस सूचना में बदलाव", blocks: [p("किसी बड़े बदलाव से पहले हम आपको बताएँगे और जहाँ सहमति ज़रूरी हो, फिर से पूछेंगे।")] },
  ],
  contactLead: "गोपनीयता संबंधी प्रश्न और शिकायतें: शिकायत अधिकारी से संपर्क करें।",
  disclaimer: DISC_HI,
};

/* ---------------- Grievance page (IT Rules 2021 r. 3(2); DPDP s. 13) ---------------- */
const GRIEVANCE_EN: LegalDoc = {
  kicker: DRAFT_EN,
  title: "Grievance Officer",
  updated: UPD_EN,
  intro: ["You can complain about KidEase, a daycare listing, or how we handle your personal data. Our Grievance Officer handles every complaint from India."],
  sections: [
    {
      id: "timeline",
      title: "What happens",
      blocks: [ul(["We acknowledge your complaint within 24 hours.", "We resolve it within 15 days.", "If you are not satisfied, you may complain to the Data Protection Board of India."])],
    },
    {
      id: "how",
      title: "How to complain",
      blocks: [ul(["Write to the Grievance Officer at the email or address below.", "Say who you are, what happened, and the listing or page it is about.", "Do not send a child's photo."])],
    },
  ],
  contactLead: "Grievance Officer:",
  disclaimer: DISC_EN,
};

const GRIEVANCE_HI: LegalDoc = {
  kicker: DRAFT_HI,
  title: "शिकायत अधिकारी",
  updated: UPD_HI,
  intro: ["आप KidEase, किसी डेकेयर लिस्टिंग, या हम आपके व्यक्तिगत डेटा को कैसे संभालते हैं, इसके बारे में शिकायत कर सकते हैं। भारत की हर शिकायत हमारे शिकायत अधिकारी देखते हैं।"],
  sections: [
    {
      id: "timeline",
      title: "आगे क्या होता है",
      blocks: [ul(["हम 24 घंटे के भीतर आपकी शिकायत की पावती देते हैं।", "हम 15 दिनों के भीतर उसका समाधान करते हैं।", "संतुष्ट न होने पर आप भारतीय डेटा संरक्षण बोर्ड से शिकायत कर सकते हैं।"])],
    },
    {
      id: "how",
      title: "शिकायत कैसे करें",
      blocks: [ul(["नीचे दिए गए ईमेल या पते पर शिकायत अधिकारी को लिखें।", "बताएँ कि आप कौन हैं, क्या हुआ, और यह किस लिस्टिंग या पेज के बारे में है।", "बच्चे की तस्वीर न भेजें।"])],
    },
  ],
  contactLead: "शिकायत अधिकारी:",
  disclaimer: DISC_HI,
};

const UI_EN: PackUi = {
  docName: { terms: "terms", privacy: "privacy notice", cookies: "cookie notice", grievance: "grievance page" },
  viewing: "You're viewing the India {doc}",
  change: "Change",
  chooseCountry: "Choose a country",
  termsForUsers: "Terms for users in India",
  draftBanner: DRAFT_EN,
  marketChip: "Daycares in India",
  bookingGoverned: "This booking is governed by India rules.",
  chargedIn: "Charged in {currency}",
  grievanceUnavailableTitle: "Grievance details are not published yet",
  grievanceUnavailableBody: "This page opens once the Grievance Officer is named. You can still read the privacy notice.",
  officerLabels: { name: "Name", email: "Email", address: "Address", phone: "Phone", ack: "Acknowledgement", resolve: "Resolution" },
  officerPending: "To be published before launch",
  hours: "{n} hours",
  days: "{n} days",
  languageLabel: "Language",
  emailFooter: "KidEase · India · Grievance Officer details: see the grievance page.",
  backToPrivacy: "Read the privacy notice",
};

const UI_HI: PackUi = {
  docName: { terms: "शर्तें", privacy: "गोपनीयता सूचना", cookies: "कुकी सूचना", grievance: "शिकायत पेज" },
  viewing: "आप भारत की {doc} देख रहे हैं",
  change: "बदलें",
  chooseCountry: "देश चुनें",
  termsForUsers: "भारत में उपयोगकर्ताओं के लिए शर्तें",
  draftBanner: DRAFT_HI,
  marketChip: "भारत में डेकेयर",
  bookingGoverned: "इस बुकिंग पर भारत के नियम लागू होते हैं।",
  chargedIn: "{currency} में लिया जाएगा",
  grievanceUnavailableTitle: "शिकायत विवरण अभी प्रकाशित नहीं हैं",
  grievanceUnavailableBody: "शिकायत अधिकारी का नाम तय होने पर यह पेज खुलेगा। आप अभी गोपनीयता सूचना पढ़ सकते हैं।",
  officerLabels: { name: "नाम", email: "ईमेल", address: "पता", phone: "फ़ोन", ack: "पावती", resolve: "समाधान" },
  officerPending: "लॉन्च से पहले प्रकाशित किया जाएगा",
  hours: "{n} घंटे",
  days: "{n} दिन",
  languageLabel: "भाषा",
  emailFooter: "KidEase · भारत · शिकायत अधिकारी का विवरण: शिकायत पेज देखें।",
  backToPrivacy: "गोपनीयता सूचना पढ़ें",
};

export const IN_PACK: CountryPack = {
  country: "IN",
  docs: {
    "in.terms": { en: TERMS_EN, hi: TERMS_HI },
    "in.privacy": { en: PRIVACY_EN, hi: PRIVACY_HI },
    "in.grievance": { en: GRIEVANCE_EN, hi: GRIEVANCE_HI },
  },
  ui: { en: UI_EN, hi: UI_HI },
};
