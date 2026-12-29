/**
 * The assistant card's data limit, apart from the turn loop so the card type's pure part can check
 * it without loading the loop.
 */

/** Serialised; the oldest user turns go first. */
export const MAX_CONVERSATION_BYTES = 65536;

export const MAX_CARD_PARTS = 10;
export const MAX_FILE_PARTS = 4;
