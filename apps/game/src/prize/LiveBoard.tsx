/** A paid round's board from the server, for the leaderboard screen. Loaded only when it opens. */
import { api } from "@lofi/server/api";
import type { RoundKind } from "@lofi/sdk";
import { useWalletConnection } from "@mysten/dapp-kit-react";
import { useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { t } from "../i18n/index.js";
import { playersText, suiText, prizeMist, whenText } from "../screens/Rounds.js";
import { RoundBoard } from "../screens/RoundView.js";
import { Icon } from "../screens/ui.js";
import { Server } from "./convex.js";

interface Props {
  kind: RoundKind;
  onOpen: (id: string | null) => void;
}

function Live(props: Props) {
  const connection = useWalletConnection();
  const me = connection.isConnected ? connection.account.address : null;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5_000);
    return () => window.clearInterval(timer);
  }, []);
  const round = useQuery(api.rounds.latest, { kind: props.kind, ...(me ? { player: me } : {}) });
  if (round === undefined) return <p className="prize-quiet prize-waiting">{t("prizeLoading")}</p>;
  return (
    <>
      {round ? (
        <>
          <p className="round-count">
            <strong>{playersText(round.players)}</strong> {t("roundShare")} {suiText(prizeMist(round))} testnet SUI
          </p>
          <p className="prize-quiet">
            <Icon name="clock" /> {whenText(round, now)}
          </p>
          <RoundBoard r={round} me={me} now={now} />
        </>
      ) : (
        <p className="prize-quiet prize-waiting">{t("roundSoon")}</p>
      )}
      <button type="button" className="primary-btn" onClick={() => props.onOpen(round?.id ?? null)}>
        {t("roundOpen")}
      </button>
    </>
  );
}

export default function LiveBoard(props: Props) {
  return (
    <Server>
      <Live key={props.kind} {...props} />
    </Server>
  );
}
