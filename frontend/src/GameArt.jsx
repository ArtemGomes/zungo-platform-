const covers = { 'loud-races': '/games/loud-races/cover.svg', 'evening-quiz': '/games/evening-quiz/cover.svg', 'greetings-wall': '/games/greetings-wall/cover.svg', ceremony: '/games/ceremony/cover.svg', 'catch-moment': '/games/catch-moment/cover.svg', 'photo-tree': '/games/photo-tree/cover.svg' }

export function GameArt({ game, large = false }) {
  const cover = covers[game.id]
  if (cover) {
    return (
      <div className={`game-art cover-art ${large ? 'large-art' : ''}`} aria-hidden="true">
        <img src={cover} alt="" loading="lazy" />
      </div>
    )
  }
  return (
    <div className={`game-art ${game.color} ${large ? 'large-art' : ''}`} aria-hidden="true">
      <span className="art-orbit orbit-one" />
      <span className="art-orbit orbit-two" />
      <span className="art-spark spark-one">✦</span>
      <span className="art-spark spark-two">✧</span>
      <span className="art-tile back-tile" />
      <span className="art-tile front-tile">{game.symbol}</span>
    </div>
  )
}
