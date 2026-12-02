import { proof } from "../i18n/index.js";

export function OnChainProof(props: { address: string; packageId: string; digests: string[]; onOpen: (url: string) => void }) {
  return (
    <section>
      <h1>{proof("title")}</h1>
      <p>{props.address}</p>
      <p>{proof("network")}</p>
      <p>{proof("balanceLabel")}</p>
      <p>{proof("fair")}</p>
      <p>{proof("custody")}</p>
      <ul>
        {props.digests.slice(0, 10).map((digest) => (
          <li key={digest}>
            <button type="button" onClick={() => props.onOpen(`https://suiscan.xyz/testnet/tx/${digest}`)}>
              {digest.slice(0, 8)}
            </button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => props.onOpen(`https://suiscan.xyz/testnet/object/${props.packageId}`)}>
        Package
      </button>
      <button type="button">{proof("disconnect")}</button>
      <button type="button">{proof("switchAccount")}</button>
    </section>
  );
}
