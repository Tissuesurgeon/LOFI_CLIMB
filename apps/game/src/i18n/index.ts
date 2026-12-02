import en from "./en.json";

type StringKey = { [K in keyof typeof en]: (typeof en)[K] extends string ? K : never }[keyof typeof en];

export function t(key: StringKey): string {
  return en[key];
}

export function proof(key: keyof typeof en.proof): string {
  return en.proof[key];
}
