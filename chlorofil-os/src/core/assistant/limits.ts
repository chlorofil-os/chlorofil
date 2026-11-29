/**
 * The assistant card's data limit (spec 08-assistant §1), apart from the turn loop so the card
 * type's pure part can check it without loading the loop.
 */

/** The conversation kept in an assistant card's data, serialised; oldest user turns go first. */
export const MAX_CONVERSATION_BYTES = 65536;
