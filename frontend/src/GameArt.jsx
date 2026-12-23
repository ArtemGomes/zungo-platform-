const covers = { 'loud-races': '/games/loud-races/cover.jpg', 'evening-quiz': '/games/evening-quiz/cover.jpg', 'greetings-wall': '/games/greetings-wall/cover.jpg', ceremony: '/games/ceremony/cover.jpg', 'catch-moment': '/games/catch-moment/cover.jpg', 'photo-tree': '/games/photo-tree/cover.jpg', 'who-among-us': '/games/who-among-us/cover.jpg', 'winter-battle': '/games/winter-battle/cover.jpg' }

export function GameArt({ game, large = false, outline = false }) {
  const cover = covers[game.id]
  const outlineStyle = { outline: `3px solid ${outline ? 'var(--ac)' : 'transparent'}`, outlineOffset: '2px' }
  if (cover) {
    return (
      <div className={`game-art cover-art ${large ? 'large-art' : ''}`} style={outlineStyle} aria-hidden="true">
        <img src={cover} alt="" loading="lazy" />
      </div>
    )
  }
  return (
    <div className={`game-art ${game.color} ${large ? 'large-art' : ''}`} style={outlineStyle} aria-hidden="true">
      <span className="art-orbit orbit-one" />
      <span className="art-orbit orbit-two" />
      <span className="art-spark spark-one">✦</span>
      <span className="art-spark spark-two">✧</span>
      <span className="art-tile back-tile" />
      <span className="art-tile front-tile">{game.symbol}</span>
    </div>
  )
}
