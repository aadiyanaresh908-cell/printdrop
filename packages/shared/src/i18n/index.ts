import en from "./en.json";

export const SUPPORTED_LOCALES = ["en"] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];

const dictionaries: Record<Locale, typeof en> = {
  en,
};

type NestedKeys<T, Prefix extends string = ""> = T extends string
  ? Prefix
  : {
      [K in keyof T & string]: NestedKeys<T[K], Prefix extends "" ? K : `${Prefix}.${K}`>;
    }[keyof T & string];

export type TranslationKey = NestedKeys<typeof en>;

function lookupValue(dict: Record<string, unknown>, key: string): string | null {
  const parts = key.split(".");
  let current: unknown = dict;
  for (const part of parts) {
    if (current && typeof current === "object" && part in current) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return null;
    }
  }
  return typeof current === "string" ? current : null;
}

/**
 * Translates a dot-separated key from the active locale dictionary (default: "en").
 * Replaces `{param}` placeholders safely with provided values.
 */
export function t(
  key: TranslationKey,
  params?: Record<string, string | number>,
  locale: Locale = "en"
): string {
  const activeDict = dictionaries[locale] ?? dictionaries.en;
  const raw = lookupValue(activeDict as unknown as Record<string, unknown>, key)
    ?? lookupValue(dictionaries.en as unknown as Record<string, unknown>, key)
    ?? key;

  if (!params) {
    return raw;
  }

  return raw.replace(/\{(\w+)\}/g, (_, token: string) => {
    const val = params[token];
    return val !== undefined ? String(val) : `{${token}}`;
  });
}

export function getDictionary(locale: Locale = "en"): typeof en {
  return dictionaries[locale] ?? dictionaries.en;
}
