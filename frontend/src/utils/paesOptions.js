const LETTER_RANK = { A: 0, B: 1, C: 2, D: 3, E: 4 }

export function optionKey(opt) {
  return opt?.key || opt?.id || ""
}

export function optionText(opt) {
  return opt?.content || opt?.text || ""
}

// Official PDF extraction can store options out of order (e.g. A,C,D,B).
export function sortOptionsByKey(options) {
  if (!Array.isArray(options)) return []
  return [...options].sort((a, b) => {
    const ka = optionKey(a)
    const kb = optionKey(b)
    const ra = ka in LETTER_RANK ? LETTER_RANK[ka] : 99
    const rb = kb in LETTER_RANK ? LETTER_RANK[kb] : 99
    return ra - rb || String(ka).localeCompare(String(kb))
  })
}
