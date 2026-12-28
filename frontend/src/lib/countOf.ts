/** Such as "2 networks", or nothing for none. */
export const countOf = (n: number, noun: string) => (n > 0 ? `${n} ${noun}${n === 1 ? '' : 's'}` : undefined)
