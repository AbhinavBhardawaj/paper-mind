const TOPICS = [
  ['Which papers are included?', 'Up to 150 arXiv papers from about the last six months that match every word in your query. Fewer words usually find more papers.'],
  ['What is publication velocity?', 'How quickly a topic is growing or shrinking from week to week. Above zero means growing.'],
  ['What is momentum?', 'The average of publication velocity and citation velocity. Very new papers often have no citations yet, which pulls it toward zero.'],
  ['How reliable is the forecast?', 'It extends a straight line from recent scores, so treat it as a rough guide. It cannot foresee a breakthrough or a sudden drop.'],
  ['Why did my analysis fail?', 'arXiv sometimes limits or drops requests. Wait a few minutes and try again; a failure on our side does not count toward your daily limit.'],
]

export default function SupportPage() {
  return (
    <div className="page-section">
      <div className="section-heading"><h2>Support</h2><p>How to read your results.</p></div>
      <div className="glass-card support-list">
        {TOPICS.map(([question, answer]) => (
          <details key={question}><summary>{question}</summary><p>{answer}</p></details>
        ))}
      </div>
    </div>
  )
}
