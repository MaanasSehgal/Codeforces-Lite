const ENCODE_CHUNK_SIZE = 0x8000;

/**
 * Encodes text as base64 of its UTF-8 bytes, the form Judge0 decodes.
 * Accepts any character, including those outside Latin1 that `btoa` rejects.
 */
export const encodeBase64Utf8 = (text: string): string => {
  const utf8Bytes = new TextEncoder().encode(text);

  // Build the binary string in chunks so a large source file cannot overflow the call stack.
  let binaryText = "";
  for (let offset = 0; offset < utf8Bytes.length; offset += ENCODE_CHUNK_SIZE) {
    binaryText += String.fromCharCode(...utf8Bytes.subarray(offset, offset + ENCODE_CHUNK_SIZE));
  }

  return btoa(binaryText);
};

/**
 * Decodes base64 of UTF-8 bytes back to text.
 * Returns an empty string for a missing value. Invalid UTF-8 becomes U+FFFD, never an error.
 *
 * @param {string | null} [encodedText] - Judge0 may include line breaks in the base64.
 */
export const decodeBase64Utf8 = (encodedText?: string | null): string => {
  if (!encodedText) {
    return "";
  }

  const binaryText = atob(encodedText);
  const utf8Bytes = Uint8Array.from(binaryText, (character) => character.charCodeAt(0));
  return new TextDecoder().decode(utf8Bytes);
};
