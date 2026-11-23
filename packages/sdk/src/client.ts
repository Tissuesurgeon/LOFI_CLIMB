import { SuiGrpcClient } from "@mysten/sui/grpc";

const FULLNODES = {
  testnet: "https://fullnode.testnet.sui.io:443",
} as const;

/** VERIFY: @mysten/sui 3 documents SuiGrpcClient for reads and execution. JSON-RPC is gone. */
export function makeSuiClient(network: "testnet" = "testnet"): SuiGrpcClient {
  return new SuiGrpcClient({
    network,
    baseUrl: FULLNODES[network],
  });
}
