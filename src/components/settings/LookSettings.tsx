import { looks, setLook, useLook } from '../../lib/look'
import { HeroArt } from '../Art'

export function LookSettings() {
  const current = useLook()
  return (
    <fieldset>
      <legend className="sr-only">Phong cách</legend>
      <div className="grid gap-3 sm:grid-cols-3">
        {looks.map(({ value, label, about }) => (
          <label
            key={value}
            // Shows the look's own colors, whichever look is on.
            data-look={value}
            className="block cursor-pointer overflow-hidden rounded-2xl border-2 border-line bg-card text-ink has-checked:border-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
          >
            <span className="hero relative block h-20 overflow-hidden">
              <HeroArt look={value} />
            </span>
            <span className="flex items-start gap-2 p-3 text-sm">
              <input
                type="radio"
                name="look"
                className="mt-0.5 accent-accent"
                checked={value === current}
                onChange={() => setLook(value)}
              />
              <span>
                <span className="block font-medium">{label}</span>
                <span className="block text-muted">{about}</span>
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
