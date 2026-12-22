/**
 * The length every admin key must be: the length of the key generated for the
 * device label. Checked by the settings screen and by the API, so a direct API
 * call cannot set a key of another length.
 *
 * Only setting a key is checked. Signing in with an existing key is not, so a
 * key of another length set before this rule still works until it is changed.
 */
export const ADMIN_KEY_LENGTH = 8;

export const ADMIN_KEY_WRONG_LENGTH = `Admin key must be exactly ${ADMIN_KEY_LENGTH} characters`;
