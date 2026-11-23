import { OnChainProof } from "./OnChainProof.js";
import { canClaim } from "./meta.js";

export function Missions(props: { progress: number; target: number; bonusLeft: number; onClaim: () => void }) {
  const ready = canClaim(props.progress, props.target, props.bonusLeft);
  return (
    <section>
      <h1>Today</h1>
      <progress value={props.progress} max={props.target} />
      <button type="button" disabled={!ready} onClick={props.onClaim}>
        Claim +1 run
      </button>
    </section>
  );
}

export function BadgeView(props: { best: number }) {
  const next = props.best >= 500 ? null : props.best >= 200 ? 500 : 200;
  const name = props.best >= 500 ? "Summit Yeti" : props.best >= 200 ? "Ice Climber" : "Snow Pup";
  return (
    <section>
      <h1>{name}</h1>
      <p>{`Best ${props.best} m`}</p>
      {next ? <p>{`${next - props.best} m to the next badge`}</p> : <p>Top badge</p>}
    </section>
  );
}

export function Leaderboard(props: { rows: { address: string; best: number }[]; you: string }) {
  return (
    <ol>
      {props.rows.slice(0, 10).map((row) => (
        <li key={row.address} aria-current={row.address === props.you ? "true" : undefined}>
          {`${row.address.slice(0, 6)} ${row.best} m`}
        </li>
      ))}
    </ol>
  );
}

export function Settings() {
  return (
    <section>
      <h1>Settings</h1>
      <label>
        Sound <input type="checkbox" defaultChecked />
      </label>
      <label>
        Haptics <input type="checkbox" defaultChecked />
      </label>
      <label>
        Motion <input type="checkbox" defaultChecked />
      </label>
      <OnChainProof address="" packageId="" digests={[]} onOpen={() => undefined} />
    </section>
  );
}
