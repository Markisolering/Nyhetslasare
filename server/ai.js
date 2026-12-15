// AI-sortering, serverversionen. Själva logiken ligger i docs/shared/classify.js.
import Anthropic from "@anthropic-ai/sdk";
import * as store from "./store.js";
import { createClassifier } from "../docs/shared/classify.js";
import { createBriefer } from "../docs/shared/brief.js";
import { createAgendaMaker } from "../docs/shared/agenda.js";
import { recordUsage } from "../docs/shared/usage.js";

// Sparar tokens och kostnad för varje AI-anrop.
const onUsage = (res, kind, model) => {
  recordUsage(store.get(), res, kind, model);
  store.save();
};

export const { status, classifyPending, isConfigured } = createClassifier({
  Anthropic,
  getDb: store.get,
  save: store.save,
  getApiKey: () => process.env.ANTHROPIC_API_KEY || store.get().settings.apiKey,
  onUsage,
});

const briefer = createBriefer({
  Anthropic,
  getApiKey: () => process.env.ANTHROPIC_API_KEY || store.get().settings.apiKey,
  onUsage,
});

export const generateBrief = briefer.generateBrief;
export const { generateAgenda } = createAgendaMaker({
  Anthropic,
  getApiKey: () => process.env.ANTHROPIC_API_KEY || store.get().settings.apiKey,
  onUsage,
});
export const findOrigin = briefer.findOrigin;
// Nyckeln kan ligga i miljövariabeln i stället för i inställningarna.
generateBrief.keyFromEnv = Boolean(process.env.ANTHROPIC_API_KEY);
