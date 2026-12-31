const LETTERS = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';

/** A short name for this library in the codes for friends. It says nothing about the student. */
export const newId = () => [...crypto.getRandomValues(new Uint8Array(6))].map((byte) => LETTERS[byte % LETTERS.length]).join('');
export const isId = (id: string) => /^[A-Z2-9]{6}$/.test(id);
