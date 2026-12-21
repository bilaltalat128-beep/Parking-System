import rawRules from '../../data/rules.json';
import { RulesFileSchema, type RulesFile } from './schema';

let cachedRules: RulesFile | null = null;

export function parseRules(input: unknown): RulesFile {
  return RulesFileSchema.parse(input);
}

export function loadRules(): RulesFile {
  if (!cachedRules) {
    cachedRules = parseRules(rawRules);
  }
  return cachedRules;
}

export * from './schema';
