export const authorsText = (a) => (Array.isArray(a) ? a.join(', ') : a || 'Unknown')
export const dateText = (d) => (d ? String(d).slice(0, 10) : 'Unknown')

// Two keywords, because neighbouring topics often share their first one
export function topicLabel(topicMap, topicId) {
  const keywords = topicMap?.[topicId]
  if (Array.isArray(keywords) && keywords.length) return keywords.slice(0, 2).join(' · ')
  return Number(topicId) === -1 || topicId == null ? 'Ungrouped' : `Topic ${topicId}`
}

export const paperKey = (paper) => String(paper.id || paper.title || '').replace(/v\d+$/, '')
export const arxivUrl = (paper) => (paper.id ? `https://arxiv.org/abs/${paper.id}` : null)
export const citationsOf = (paper) => paper.citation_count ?? paper.citations ?? null

export function filterAndSortPapers(papers, { text = '', topic = 'all', sort = 'relevance' }) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean)
  const matches = papers.filter((paper) => {
    if (topic !== 'all' && String(paper.topic_id) !== topic) return false
    if (!words.length) return true
    const haystack = `${paper.title} ${authorsText(paper.authors)} ${paper.abstract ?? ''}`.toLowerCase()
    return words.every((word) => haystack.includes(word))
  })
  if (sort === 'newest') matches.sort((a, b) => String(b.published_date ?? '').localeCompare(String(a.published_date ?? '')))
  if (sort === 'citations') matches.sort((a, b) => (citationsOf(b) ?? -1) - (citationsOf(a) ?? -1))
  return matches
}

export function papersToCsv(papers, labelFor) {
  const safe = (v) => (/^[=+\-@]/.test(String(v)) ? `'${v}` : v) // avoid spreadsheet formula injection
  const rows = papers.map((paper) => [
    paper.title || paper.id || 'Untitled paper',
    authorsText(paper.authors),
    dateText(paper.published_date),
    labelFor(paper),
    citationsOf(paper) ?? 'N/A',
    arxivUrl(paper) ?? '',
  ])
  return [
    'Title,Authors,Published date,Topic,Citations,Link',
    ...rows.map((row) => row.map((v) => `"${String(safe(v)).replace(/"/g, '""')}"`).join(',')),
  ].join('\n')
}

const bibEscape = (v) => String(v).replace(/(?<!\\)([&%#])/g, '\\$1')

export function papersToBibtex(papers) {
  return papers.map((paper) => {
    const authors = Array.isArray(paper.authors) ? paper.authors : [paper.authors || 'Unknown']
    const id = paperKey(paper)
    const year = dateText(paper.published_date).slice(0, 4)
    const lastName = (authors[0] ?? '').split(' ').at(-1).normalize('NFKD').replace(/[^A-Za-z]/g, '').toLowerCase() || 'paper'
    const fields = [
      ['title', `{${bibEscape(paper.title || id)}}`],
      ['author', bibEscape(authors.join(' and '))],
      /^\d{4}$/.test(year) && ['year', year],
      paper.id && ['eprint', id],
      paper.id && ['archivePrefix', 'arXiv'],
      paper.id && ['url', arxivUrl(paper)],
    ].filter(Boolean)
    // The arXiv id keeps keys unique when an author has several papers in a year
    return `@misc{${lastName}_${id.replace(/[^A-Za-z0-9.]/g, '')},\n${fields.map(([k, v]) => `  ${k} = {${v}}`).join(',\n')}\n}`
  }).join('\n\n') + '\n'
}

export const fileSlug = (text) => String(text ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'papers'

export function downloadText(filename, text, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
