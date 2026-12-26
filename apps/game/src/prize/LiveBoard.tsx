/** The weekly board from the server, for the leaderboard screen. Loaded only when it opens. */
import { api } from "@lofi/server/api";
import { weekOf } from "@lofi/sim";
import { useWalletConnection } from "@mysten/dapp-kit-react";
import { useQuery } from "convex/react";
import { useState } from "react";
import { t } from "../i18n/index.js";
import { RankedList } from "../screens/RankedView.js";
import { Server } from "./convex.js";

function Live(props: { onPlay: () => void }) {
  const connection = useWalletConnection();
  const me = connection.isConnected ? connection.account.address : null;
  const [week] = useState(() => weekOf(Date.now()));
  const board = useQuery(api.ranked.board, { week, ...(me ? { player: me } : {}) });
  return (
    <>
      <RankedList board={board} me={me} />
      <button type="button" className="primary-btn" onClick={props.onPlay}>
        {t("rankedOpen")}
      </button>
    </>
  );
}

export default function LiveBoard(props: { onPlay: () => void }) {
  return (
    <Server>
      <Live {...props} />
    </Server>
  );
}
