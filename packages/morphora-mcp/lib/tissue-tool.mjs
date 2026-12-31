// Soft-tissue motion for agents. The studio decides whether the character qualifies. An agent cannot state an age.
const unit = { type: 'number', minimum: 0, maximum: 1 };
export const TISSUE_REGIONS = ['chest', 'glutes', 'thighs', 'calves', 'abdomen'];
export const TISSUE_COMMAND = 'tissue_motion';
export const TISSUE_TOOL = {
  name: 'morphora_tissue_motion',
  annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false, idempotentHint: false },
  title: 'Soft-tissue motion',
  description:
    'Turn soft-tissue motion on or off and set each body region. For adult characters only: the user must first confirm in the studio that the character is an adult, with a source. You cannot confirm it, and there is no override. If it is refused, tell the user the reason and stop. With no arguments it reports the current settings. Returns settings and access status. The studio may disable this feature.',
  inputSchema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      enabled: { type: 'boolean' },
      regions: {
        type: 'object',
        additionalProperties: false,
        description: 'Region → its five values from 0 to 1, or null to remove it.',
        properties: Object.fromEntries(TISSUE_REGIONS.map((region) => [region, {
          type: ['object', 'null'],
          additionalProperties: false,
          required: ['amount', 'firmness', 'weight', 'settle', 'contactSoftness'],
          properties: { amount: unit, firmness: unit, weight: unit, settle: unit, contactSoftness: unit },
        }])),
      },
    },
  },
};
