// Purpose: the repository-relative paths that scripts read, named once, so a move changes one line.
// Cost: static
// Reads: nothing; it only names paths.
//
// Every path here is relative to the repository root. A script that moves one of these files
// changes the constant here and adds the old path to RETIRED_PATHS_CONFIG in the same commit.

export const KNOWN_FLAWS_REGISTER = 'audit/registers/known-flaws.md';
export const RELEASE_CLASSIFICATION = 'audit/registers/release-classification.csv';
export const RELEASE_BLOCKERS_DIR = 'audit/blockers';

export const KNOWLEDGE_BASE_DIR = 'knowledge-base';
export const KNOWLEDGE_BASE_INDEX_JSON = 'knowledge-base/index.json';
export const KNOWLEDGE_BASE_INDEX_MD = 'knowledge-base/index.md';
export const KNOWLEDGE_BASE_AUTHORED = 'knowledge-base/data/authored.json';

export const GUARD_INVENTORY_BASELINE = 'scripts/config/guard-inventory.json';
export const RETIRED_PATHS_CONFIG = 'scripts/config/retired-paths.json';
