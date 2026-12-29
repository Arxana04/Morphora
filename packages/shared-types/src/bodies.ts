/** The V3 template: one adult topology and UV layout for a woman and a man. */
export const adultBodies = { female: 'body_female_adult_v3', male: 'body_male_adult_v3' } as const;
export const ADULT_BODY_VERSION = '3.0.0';
export const isAdultTemplate = (id: string) => id === adultBodies.female || id === adultBodies.male;

/** Bodies with the full humanoid_v1 joints: they pose, play motion and wear designed hair and clothes. */
export const isRiggedBody = (id: string) => id === 'body_male_alex_v2' || id === 'body_female_anya_v2' || isAdultTemplate(id);
