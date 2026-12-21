import { de } from "./de.ts";
import { en, type MessageKey } from "./en.ts";
import type { Language } from "../types.ts";

const dictionaries = { en, de };

export function t(language: Language, key: MessageKey): string {
  return dictionaries[language][key];
}

export type { MessageKey };
