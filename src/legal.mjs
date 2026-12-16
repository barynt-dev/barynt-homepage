// Who runs barynt.dev: the legal notice (§ 5 DDG) and the privacy policy
// (Art. 13 GDPR) read these. Fill in every field before the site goes live;
// a build for the public site (SITE_CNAME set) stops while one is empty.
export const OPERATOR = {
  name: "",
  street: "",
  /** Postcode and town, e.g. "10115 Berlin". */
  city: "",
  country: { de: "Deutschland", en: "Germany" },
  email: "",
  /** Optional: a second quick way to reach you, besides the e-mail. */
  phone: "",
};

/** When the privacy policy last changed (ISO date). */
export const PRIVACY_UPDATED = "2026-12-16";

/** The fields still empty. */
export const missingOperator = () => ["name", "street", "city", "email"].filter((k) => !OPERATOR[k].trim());

/** Paths of the two pages in a language; the German one is binding. */
export const legalPath = (page, de) => `${de ? "/de" : ""}/${page}/`;
