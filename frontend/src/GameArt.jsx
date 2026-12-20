export function GameArt({ game, large = false }) {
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
