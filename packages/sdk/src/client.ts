import { SuiGrpcClient } from "@mysten/sui/grpc";

export const TESTNET_URL = "https://fullnode.testnet.sui.io:443";

/** `url` is only for a local network in tests. */
export function makeSuiClient(url: string = TESTNET_URL): SuiGrpcClient {
  return new SuiGrpcClient({ network: url === TESTNET_URL ? "testnet" : "localnet", baseUrl: url });
}
