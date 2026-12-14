export const n = new Intl.NumberFormat("en-US").format;
export const seconds = (ms: number) => `${(ms / 1000).toFixed(2)} s`;
export function delta(value: number, unit: "tokens" | "seconds") {
  const amount = unit === "tokens" ? `${n(Math.abs(value))} tokens` : seconds(Math.abs(value));
  return (value < 0 ? "−" : value > 0 ? "+" : "") + amount;
}
export const scopes = {
  T1: "Small, medium and large airports",
  T2: "Scheduled service · all types",
  T3: "All records, including closed sites",
  T4: "Namibia · country code NA",
  T5: "Europe and Asia · airport types",
  T6: "Canada · country code CA",
};
