/** Classes conditionnelles : les valeurs fausses sont ignorées */
export const cx = (...parts: (string | false | null | undefined | 0)[]) => parts.filter(Boolean).join(' ')
