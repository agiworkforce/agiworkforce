import OpenAI from 'openai';

const baseURL = process.env.AGI_BASE_URL;
const apiKey = process.env.AGI_API_KEY;
if (!baseURL || !apiKey) {
  console.error('Set AGI_BASE_URL and AGI_API_KEY. See .env.example.');
  process.exit(1);
}

const client = new OpenAI({ baseURL, apiKey });

interface GatewayModel {
  id: string;
  owned_by: string;
  tier: string;
  context_window: number;
  max_output: number;
  capabilities: Record<string, boolean | null>;
  request_parameters?: string[];
}

interface ModelList {
  data: GatewayModel[];
  x_agi_workforce?: {
    allowed_auto_modes?: string[];
    routing_profiles?: { id: string; label: string }[];
    total_available?: number;
  };
}

// The OpenAI SDK's models.list() drops the gateway's extra fields, so read the raw JSON.
const list = (await client.get('/models')) as ModelList;

console.log(`${list.data.length} models are available to this key.\n`);

const withTools = list.data.filter((model) => model.capabilities.function_calling === true);
const withJson = list.data.filter((model) => model.capabilities.structured_output === true);
const withImages = list.data.filter((model) => model.capabilities.image_input === true);
console.log('Accept tool calls:', withTools.length);
console.log('Support structured output:', withJson.length);
console.log('Accept image input:', withImages.length);

console.log('\nFirst five models:');
for (const model of list.data.slice(0, 5)) {
  console.log(
    `- ${model.id} | provider ${model.owned_by} | plan ${model.tier} | context ${model.context_window} | max output ${model.max_output}`,
  );
}

// Each model lists the optional sampling parameters it accepts. Sending one it does not accept
// answers 400 unsupported_parameter, so check this list first.
const first = list.data[0];
console.log(`\nOptional parameters ${first?.id} accepts:`, first?.request_parameters ?? []);

const meta = list.x_agi_workforce ?? {};
console.log('\nAuto modes you can send as the model:', meta.allowed_auto_modes);
console.log(
  'Routing profiles for Auto:',
  (meta.routing_profiles ?? []).map((profile) => profile.id),
);

if (list.data.length === 0) throw new Error('The gateway listed no models.');
