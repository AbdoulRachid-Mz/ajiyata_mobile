// Structured OCR dictionaries (Phase 8).
// Keywords are stored accent-stripped + lower-case; matching normalizes the
// receipt text the same way, so "TOTAL À PAYER" and "total a payer" match.

export interface WeightedPhrase {
  phrase: string;
  weight: number;
}

/** Phrases that denote the amount actually due (highest trust). */
export const TOTAL_PHRASES: WeightedPhrase[] = [
  { phrase: "net a payer", weight: 1.0 },
  { phrase: "total a payer", weight: 1.0 },
  { phrase: "montant a payer", weight: 1.0 },
  { phrase: "montant du", weight: 0.95 },
  { phrase: "a payer", weight: 0.9 },
  { phrase: "amount due", weight: 1.0 },
  { phrase: "total due", weight: 1.0 },
  { phrase: "balance due", weight: 0.95 },
  { phrase: "grand total", weight: 0.95 },
  { phrase: "total ttc", weight: 0.9 },
  { phrase: "ttc", weight: 0.65 },
  { phrase: "total", weight: 0.75 },
  { phrase: "net payable", weight: 0.9 },
  { phrase: "payment due", weight: 0.9 },
];

/** Amount tendered by the customer (not necessarily the total). */
export const PAID_PHRASES = [
  "montant paye",
  "montant recu",
  "montant verse",
  "paye",
  "encaisse",
  "especes",
  "carte bancaire",
  "orange money",
  "airtel money",
  "mobile money",
  "wave",
  "amount paid",
  "payment received",
  "paid",
  "cash",
  "tendered",
];

/** Change returned — must never be mistaken for the total. */
export const CHANGE_PHRASES = [
  "monnaie rendue",
  "rendu",
  "reste a rendre",
  "change due",
  "change",
  "monnaie",
  "a rendre",
];

/** Subtotal before taxes/discounts. */
export const SUBTOTAL_PHRASES = [
  "sous-total",
  "sous total",
  "subtotal",
  "sub-total",
  "sub total",
  "total ht",
  "montant ht",
  "net ht",
];

/** Tax amounts (excluded from total candidates). */
export const TAX_PHRASES = ["tva", "taxe", "tax", "vat", "timbre"];

/** Discount lines. */
export const DISCOUNT_PHRASES = ["remise", "reduction", "discount", "promo"];

/** Lines whose numbers are references or quantities, never prices. */
export const NOT_MONEY_PHRASES = [
  "tel",
  "telephone",
  "phone",
  "whatsapp",
  "fax",
  "bp",
  "nif",
  "rccm",
  "siret",
  "ifu",
  "n°",
  "no",
  "ref",
  "reference",
  "ticket",
  "facture",
  "recu",
  "invoice",
  "receipt",
  "caisse",
  "caissier",
  "cashier",
];

/** "Total articles 12": a count, even next to the word "total". */
export const QUANTITY_PHRASES = ["article", "items", "qte", "quantite", "qty", "table"];

/** Header lines that are not the shop's name. */
export const GENERIC_HEADER_PHRASES = [
  "bienvenue",
  "welcome",
  "merci",
  "thank you",
  "duplicata",
  "copie",
  "client",
  "customer",
  "adresse",
  "address",
  "date",
  "heure",
  "www",
];

/** Currency tokens -> ISO code. */
export const CURRENCY_TOKENS: Array<{ token: string; code: string }> = [
  { token: "fcfa", code: "XOF" },
  { token: "f cfa", code: "XOF" },
  { token: "francs cfa", code: "XOF" },
  { token: "xof", code: "XOF" },
  { token: "xaf", code: "XAF" },
  { token: "cfa", code: "XOF" },
  { token: "ngn", code: "NGN" },
  { token: "naira", code: "NGN" },
  { token: "₦", code: "NGN" },
  { token: "usd", code: "USD" },
  { token: "$", code: "USD" },
  { token: "eur", code: "EUR" },
  { token: "euro", code: "EUR" },
  { token: "€", code: "EUR" },
];

/** Merchant/business keywords (fr + en + West-African commerce terms). */
export const MERCHANT_TYPE_KEYWORDS = [
  "boutique",
  "magasin",
  "alimentation",
  "epicerie",
  "restaurant",
  "pharmacie",
  "station-service",
  "station service",
  "garage",
  "supermarche",
  "super marche",
  "boulangerie",
  "hotel",
  "market",
  "store",
  "supermarket",
  "pharmacy",
  "fuel",
  "service station",
  "kiosque",
  "maquis",
  "cantine",
  "quincaillerie",
  "librairie",
  "bureau de change",
];

export interface CategoryRule {
  key: string;
  keywords: string[];
}

export const CATEGORY_RULES: CategoryRule[] = [
  {
    key: "food",
    keywords: [
      "supermarche",
      "super marche",
      "marche",
      "alimentation",
      "epicerie",
      "nourriture",
      "restaurant",
      "fast food",
      "pizza",
      "burger",
      "pain",
      "lait",
      "fromage",
      "auchan",
      "carrefour",
      "lidl",
      "boulangerie",
      "cantine",
      "maquis",
      "market",
      "supermarket",
      "grocery",
      "cafe",
      "pitanza",
    ],
  },
  {
    key: "transport",
    keywords: [
      "essence",
      "station",
      "service station",
      "parking",
      "taxi",
      "bus",
      "train",
      "peage",
      "carburant",
      "totalenergies",
      "shell",
      "uber",
      "fuel",
      "location voiture",
    ],
  },
  {
    key: "shopping",
    keywords: [
      "magasin",
      "boutique",
      "habillement",
      "vetement",
      "chaussure",
      "accessoire",
      "electronique",
      "zara",
      "fnac",
      "store",
      "mall",
    ],
  },
  {
    key: "health",
    keywords: [
      "pharmacie",
      "medicament",
      "clinique",
      "hopital",
      "docteur",
      "dentiste",
      "ordonnance",
      "pharmacy",
      "clinic",
      "hospital",
    ],
  },
  {
    key: "entertainment",
    keywords: ["cinema", "theatre", "concert", "bar", "boite de nuit", "jeux", "nightclub"],
  },
  {
    key: "bills",
    keywords: [
      "electricite",
      "eau",
      "internet",
      "telephone",
      "gaz",
      "assurance",
      "abonnement",
      "orange",
      "mtn",
      "moov",
      "telma",
      "senelec",
      "sonede",
      "nedco",
    ],
  },
  {
    key: "education",
    keywords: [
      "ecole",
      "universite",
      "formation",
      "cours",
      "livre",
      "scolaire",
      "school",
      "bookstore",
    ],
  },
];
