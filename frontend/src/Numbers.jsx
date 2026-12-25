import './Numbers.css'

// Картка «Генератор чисел» у «Помічниках ведучого». Сам генератор: public/games/random-number/.
export function NumbersShowcase({ text, href }) {
  return (
    <div className="offer-show num-show">
      <div>
        <h3>{text.title}</h3>
        <p className="offer-show-text">{text.text}</p>
        <ul>{text.points.map((p) => <li key={p}>{p}</li>)}</ul>
        <div className="offer-show-ctas"><a className="gold-button" href={href}>{text.cta}</a></div>
      </div>
      <div className="num-shots" role="img" aria-label={text.alt}>
        <img src="/games/random-number/claw.jpg" width="960" height="540" alt="" loading="lazy" />
        <img src="/games/random-number/rubber.jpg" width="960" height="540" alt="" loading="lazy" />
      </div>
    </div>
  )
}
