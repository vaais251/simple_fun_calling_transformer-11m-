export type ModelVersionId = "v2_11.5M" | "v1_3.7M";

export interface ModelMeta {
  version: ModelVersionId;
  name: string;
  fullLabel: string;
  params: string;
  arch: string;
  accuracy: string;
  description: string;
}

export const MODEL_CATALOG: Record<ModelVersionId, ModelMeta> = {
  "v2_11.5M": {
    version: "v2_11.5M",
    name: "Tera (11M)",
    fullLabel: "Tera (11M) — Scaled Transformer",
    params: "11.49M",
    arch: "6L / 6H / d=384",
    accuracy: "97.50%",
    description:
      "6-layer scaled Transformer with 97.50% unseen accuracy and 100% refusal accuracy. Recommended default.",
  },
  "v1_3.7M": {
    version: "v1_3.7M",
    name: "Luna (3M)",
    fullLabel: "Luna (3M) — Baseline Transformer",
    params: "3.72M",
    arch: "4L / 4H / d=256",
    accuracy: "77.47%",
    description:
      "Compact 4-layer baseline Transformer (fast ~170ms CPU inference), great for live comparison against Tera.",
  },
};

export const MODEL_LIST: ModelMeta[] = [MODEL_CATALOG["v2_11.5M"], MODEL_CATALOG["v1_3.7M"]];

export function getModelDisplayName(version?: string | null): string {
  if (!version) return "Tera (11M)";
  if (version in MODEL_CATALOG) {
    return MODEL_CATALOG[version as ModelVersionId].name;
  }
  return version;
}
