import { createDAppKit } from "@mysten/dapp-kit-react";
import { SuiGrpcClient } from "@mysten/sui/grpc";

// sdk.mystenlabs.com/dapp-kit — createDAppKit owns the Slush web wallet.
// sdk.mystenlabs.com/slush-wallet/dapp — do not also call registerSlushWallet.
// VERIFY: slushWalletConfig.appName is the documented display name. origin defaults to my.slush.app.
export const dAppKit = createDAppKit({
  networks: ["testnet"],
  defaultNetwork: "testnet",
  autoConnect: true,
  slushWalletConfig: { appName: "Lofi's Climb" },
  enableBurnerWallet: import.meta.env.DEV && import.meta.env.VITE_BURNER_WALLET === "true",
  createClient: (network) => new SuiGrpcClient({ network, baseUrl: "https://fullnode.testnet.sui.io:443" }),
});

declare module "@mysten/dapp-kit-core" {
  interface Register {
    dAppKit: typeof dAppKit;
  }
}
