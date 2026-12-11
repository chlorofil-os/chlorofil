/**
 * The assistant card's data limits (spec 08-assistant §1), apart from the turn loop so the card
 * type's pure part can check it without loading the loop.
 */

/** The conversation kept in an assistant card's data, serialised; oldest user turns go first. */
export const MAX_CONVERSATION_BYTES = 65536;

/** Cards one user message may pin as context (spec 08-assistant §1.1, decision 286). */
export const MAX_CARD_PARTS = 10;

/** Files one user message may attach (spec 08-assistant §1.1, decision 286). */
export const MAX_FILE_PARTS = 4;
