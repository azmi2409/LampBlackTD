import { Fragment } from 'react';
import FadeContent from './bits/FadeContent';
import SpotlightCard from './bits/SpotlightCard';

const edge = {
  kiln: 'Each hit an orc takes makes them hit harder, up to 40% more damage.',
  glass: 'Elves move and attack 25% faster, hit 14% harder and dodge every fifth hit.',
  night: 'Humans get twice the attack speed bonus from fighting side by side.',
  due: 'They cost 23% less oil and get back up once per wave until sudden death.',
};
type People = keyof typeof edge;
declare const __PEOPLES__: Record<People, { name: string; kin: string; units: Record<string, string> }>;
const peoples = Object.keys(edge) as People[];

export default function Peoples() {
  return <FadeContent className="selection">
    <h2 id="choose">Choose your people</h2>
    <fieldset aria-labelledby="choose">
      {peoples.map(id => {
        const { name, kin, units } = __PEOPLES__[id];
        return <Fragment key={id}>
          <label className="choice">
            <input type="radio" name="people" value={id} defaultChecked={id === 'kiln'} aria-controls={id} />
            <SpotlightCard spotlightColor="var(--lit)" spotlightSize={180} intensity={0.12} proximity={0}>
              <img src={`/images/${id}.webp`} width="80" height="80" alt="" loading="lazy" />
              <strong>{kin}</strong>
            </SpotlightCard>
          </label>
          <article id={id} aria-label={name}>
            <img className="crew" src={`/images/${id}-crew.webp`} width="780" height="562" loading="lazy"
              alt={`${name} fighters on their rooftop`} />
            <div className="profile">
              <h3>{name}</h3>
              <p>{edge[id]}</p>
              <ul aria-label="Fighters">{Object.values(units).map(unit => <li key={unit}>{unit}</li>)}</ul>
              <a className="guide-link" href={`/guide/fighters/#${id}`}>Stats and upgrade paths</a>
            </div>
          </article>
        </Fragment>;
      })}
    </fieldset>
  </FadeContent>;
}
