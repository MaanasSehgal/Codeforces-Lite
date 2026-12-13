/**
 * @fileoverview Type guards for values of unknown shape, such as stored data and API replies.
 * Each guard narrows the type for TypeScript.
 */

/**
 * Returns true when the value is a string.
 */
export const isString = (value: unknown): value is string => typeof value === "string";

/**
 * Returns true when the value is a string with at least one non-space character.
 */
export const isValidString = (value: unknown): value is string =>
  isString(value) && value.trim().length > 0;

/**
 * Returns true when the value is a number. NaN is not a number here.
 */
export const isNumber = (value: unknown): value is number =>
  typeof value === "number" && !Number.isNaN(value);

/**
 * Returns true when the value is a boolean.
 */
export const isBoolean = (value: unknown): value is boolean => typeof value === "boolean";

/**
 * Returns true when the value can be called.
 */
export const isFunction = (value: unknown): value is (...args: unknown[]) => unknown =>
  typeof value === "function";

/**
 * Returns true when the value is undefined.
 */
export const isUndefined = (value: unknown): value is undefined => typeof value === "undefined";

/**
 * Returns true when the value is an object or an array. Null is not an object here.
 */
export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/**
 * Returns true when the value is an array with at least one item.
 */
export const isValidArray = (value: unknown): value is unknown[] =>
  Array.isArray(value) && value.length > 0;
