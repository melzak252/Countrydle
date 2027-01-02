import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import data from '../data/atlasLinkResearch.json';

// Unlinked, noindex article about the Atlas Link balancing work. Every number comes from
// server/scripts/atlas_link_research.py; rerun it after changing clues or clue selection.

const { players, experiments, countries, hardest, continents, example } = data;
const guesses = players.random.byGuess.length;
const current = experiments[0];
const oldLateGame = experiments.find(row => row.label.startsWith('Old late game'))!;
const africa = continents.find(row => row.name === 'Africa')!;

/** Countries left if every clue removed exactly half. */
const halving = Array.from({ length: guesses }, (_, i) => countries / 2 ** i);

const WIN_RATES = [
  { name: 'Random', text: 'clicks any highlighted country', rate: players.random.winRate, fill: 'bg-app-text-muted' },
  { name: 'Careful', text: 'knows the facts, clicks to split the map', rate: players.careful.winRate, fill: 'bg-app-accent' },
  { name: 'Expert', text: 'also asks why each clue was shown', rate: players.expert.winRate, fill: 'bg-[#a84436] dark:bg-[#ea8a7c]' },
];

const percent = (rate: number) => `${rate > 99 ? rate.toFixed(1) : Math.round(rate)}%`;

function Bar({ label, value, fill }: { label: ReactNode; value: number; fill: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4 text-sm">
        <span>{label}</span>
        <span className="tabular-nums">{percent(value)}</span>
      </div>
      <div aria-hidden="true" className="mt-1 h-2 bg-app-surface-muted">
        <div className={`h-full ${fill}`} style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

/** Text and figure side by side; `flip` puts the figure on the left. Phones read text first. */
function Row({ title, flip, caption, figure, children }: {
  title: string;
  flip?: boolean;
  caption: string;
  figure: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="grid items-center gap-6 border-t border-app-border/40 py-10 md:grid-cols-2 md:gap-14 md:py-14">
      <div className={`space-y-3 ${flip ? 'md:order-2' : ''}`}>
        <h2 className="font-serif text-2xl leading-snug sm:text-3xl">{title}</h2>
        {children}
      </div>
      <figure className="min-w-0">
        {figure}
        <figcaption className="mt-3 text-sm leading-6 text-app-text-muted">{caption}</figcaption>
      </figure>
    </section>
  );
}

function FunFact({ number, flip, children }: { number: string; flip?: boolean; children: ReactNode }) {
  return (
    <aside className="grid items-center gap-2 border-t border-app-border/40 py-8 md:grid-cols-2 md:gap-14">
      <p className={`font-serif text-5xl text-app-accent sm:text-6xl ${flip ? 'md:order-2' : 'md:text-right'}`}>{number}</p>
      <p className={`text-lg leading-8 text-app-text-secondary ${flip ? 'md:text-right' : ''}`}>{children}</p>
    </aside>
  );
}

export default function AtlasLinkResearchPage() {
  return (
    <article className="mx-auto max-w-4xl bg-app-canvas pb-12 text-base leading-7 text-app-text">
      <header className="max-w-2xl pb-10">
        <p className="mb-4 font-mono text-xs text-app-accent">Atlas Link research</p>
        <h1 className="font-serif text-4xl leading-tight tracking-tight sm:text-5xl">Binary search on a world map</h1>
        <p className="mt-4 text-lg leading-8 text-app-text-secondary">
          <Link to="/atlas-link" className="text-app-accent underline underline-offset-4">Atlas Link</Link> hides one
          country among {countries}. You have {guesses} guesses. Here is the idea that makes that possible.
        </p>
      </header>

      <Row
        title="The idea: keep halving"
        caption={`Halve ${countries} seven times and only one or two are left.`}
        figure={
          <ol className="space-y-1.5 font-mono text-xs">
            {halving.map((left, i) => (
              <li key={i} className="grid grid-cols-[4rem_1fr_2rem] items-center gap-3">
                <span className="text-app-text-muted">{i ? `Clue ${i}` : 'Start'}</span>
                <span aria-hidden="true">
                  <span className="block h-3 bg-app-accent" style={{ width: `${(100 * left) / countries}%` }} />
                </span>
                <span className="text-right tabular-nums">{Math.round(left)}</span>
              </li>
            ))}
          </ol>
        }
      >
        <p>
          Guess a number from 1 to 100 by asking "higher or lower?" and half the numbers disappear each time. That is
          binary search. We wanted the same feeling with countries.
        </p>
      </Row>

      <FunFact number={`1 in ${countries}`}>
        The chance your very first click is the answer. It happens, just not to you today.
      </FunFact>

      <Row
        flip
        title="Our twist: the game picks the question"
        caption={`An example game with real clues, where the answer was ${example.answer}. The bar shows how many countries are still possible.`}
        figure={
          <ol className="space-y-4">
            {example.steps.map((step, i) => (
              <li key={step.click} className="grid grid-cols-[1.25rem_1fr] gap-x-3">
                <span className="font-mono text-sm text-app-text-muted">{i + 1}</span>
                <div>
                  <p className="text-sm">You click <strong>{step.click}</strong></p>
                  {step.clue ? (
                    <>
                      <p className="text-sm text-app-text-secondary">
                        Game says "{step.clue}"
                      </p>
                      <div className="mt-1.5 flex items-center gap-3">
                        <span aria-hidden="true" className="h-2 flex-1 bg-app-surface-muted">
                          <span className="block h-full bg-app-accent" style={{ width: `${(100 * step.left) / countries}%` }} />
                        </span>
                        <span className="w-14 text-right text-xs tabular-nums text-app-text-muted">{step.left} left</span>
                      </div>
                    </>
                  ) : (
                    <p className="text-sm font-semibold text-app-accent">That is the answer</p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        }
      >
        <p>
          You never ask anything. You click a country, and if it is wrong the game tells you <strong>one</strong> thing
          it shares with the answer, such as a continent or a flag colour.
        </p>
        <p>
          A country shares many things with the answer, so the game can choose. It picks a fact that removes roughly
          half: never almost nothing, never almost everything.
        </p>
      </Row>

      <FunFact flip number={`${Math.round(africa.careful)}%`}>
        of a careful player's clicks land in Africa, though it has only {Math.round(africa.countries)}% of the
        countries.
      </FunFact>

      <Row
        title="Does it really halve?"
        caption="Average countries still highlighted in simulated games."
        figure={
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="border-b border-app-border/40 text-app-text-muted">
                <th scope="col" className="py-2 text-left font-medium">After clue</th>
                <th scope="col" className="py-2 text-right font-medium">Perfect</th>
                <th scope="col" className="py-2 text-right font-medium">Careful</th>
                <th scope="col" className="py-2 text-right font-medium">Random</th>
              </tr>
            </thead>
            <tbody>
              {[1, 3, 5, 7].map(clue => (
                <tr key={clue} className="border-b border-app-border/20">
                  <th scope="row" className="py-2 text-left font-normal">{clue}</th>
                  <td className="py-2 text-right text-app-text-muted">{Math.round(halving[clue])}</td>
                  <td className="py-2 text-right">{Math.round(players.careful.leftAfterMiss[clue - 1])}</td>
                  <td className="py-2 text-right">{Math.round(players.random.leftAfterMiss[clue - 1])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        }
      >
        <p>Nearly, after a slower first clue. Even random clicks shrink the map fast, because the game balances the clues.</p>
        <p>The gap between players opens near the end, which is where games are decided.</p>
      </Row>

      <Row
        flip
        title="Does thinking help?"
        caption="How often each computer player finds the country."
        figure={
          <div className="space-y-4">
            {WIN_RATES.map(player => (
              <Bar
                key={player.name}
                value={player.rate}
                fill={player.fill}
                label={<><strong>{player.name}</strong> <span className="text-app-text-muted">{player.text}</span></>}
              />
            ))}
          </div>
        }
      >
        <p>Yes. We let three computer players play thousands of games.</p>
        <p>Even clicking at random wins most of the time, and knowing your geography closes most of the rest.</p>
      </Row>

      <FunFact number={`${Math.round(hardest.random[0].random)}%`}>
        is how often random clicking finds {hardest.random[0].name}, the best hider against luck.
      </FunFact>

      <Row
        title="What surprised us"
        caption="Win rates with sharper late clues, and with the gentler ones used now."
        figure={
          <div className="space-y-4">
            <Bar label="Random, sharper clues" value={oldLateGame.random} fill="bg-app-text-muted/40" />
            <Bar label="Random, now" value={current.random} fill="bg-app-text-muted" />
            <Bar label="Careful, sharper clues" value={oldLateGame.careful} fill="bg-app-accent/40" />
            <Bar label="Careful, now" value={current.careful} fill="bg-app-accent" />
          </div>
        }
      >
        <p>We started with sharper clues near the end. They mostly helped luck.</p>
        <p>With gentler late clues random clicking wins less, so you have to think a bit more to finish.</p>
      </Row>

      <p className="border-t border-app-border/40 pt-4 text-sm leading-6 text-app-text-muted">
        These are computer simulations on Normal difficulty, not real players, so expect people to win less often.
        Run on {data.generatedOn}, version {data.version}.
      </p>
    </article>
  );
}
