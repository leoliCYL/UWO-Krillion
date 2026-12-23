import Link from "next/link";
import { APP_TAGLINE, DAILY_PROMPT_COUNT, ROUND_SECONDS, TIERS } from "@darkhorse/core";
import { TierChip } from "@/components/TierChip";

export default function Home() {
  return (
    <div className="stack">
      <section>
        <p className="eyebrow">Western University trivia</p>
        <h1>Name the answer nobody else thinks of.</h1>
        <p className="muted">{APP_TAGLINE}</p>
        <div className="row" style={{ marginTop: 16 }}>
          <Link href="/play" className="btn">
            Play today&apos;s run
          </Link>
          <Link href="/stampede" className="btn secondary">
            Start a Stampede
          </Link>
        </div>
      </section>

      <section className="card">
        <h2 style={{ marginTop: 0 }}>How it works</h2>
        <ol className="stack" style={{ paddingLeft: 20, margin: 0 }}>
          <li>
            Every day there are {DAILY_PROMPT_COUNT} prompts, like &ldquo;Name a building on
            Western&apos;s main campus&rdquo;.
          </li>
          <li>
            You have {ROUND_SECONDS} seconds per prompt. Wrong guesses only cost you time. Your
            first correct answer locks in.
          </li>
          <li>The fewer players who would say your answer, the more points you get.</li>
        </ol>
      </section>

      <section className="card">
        <h2 style={{ marginTop: 0 }}>Rarity tiers</h2>
        <ul className="list">
          {TIERS.map((tier) => (
            <li key={tier.id}>
              <span>{tier.description}</span>
              <TierChip tier={tier.id} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
